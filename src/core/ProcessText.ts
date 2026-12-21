/**
 * ============================================================
 * ProcessText.ts - 过程 / 思考的【解析 + 本地化】
 * ============================================================
 *
 * 后端（容器）推送和落库的 content 只有 4 种形状，全是"标签 + 原文"：
 *
 *   [TOOL] read_file，[PARAM]：{"path":"a.md"}      ← 调用工具（工具名和参数是一条）
 *   [TOOL] read_file [RESULT] : <工具返回全文>       ← 工具返回
 *   [TOOL] read_file [PROCESS FAILED] : <错误信息>   ← 工具失败
 *   <没有标签的文字>                                  ← 思考原文
 *
 * 这个模块只做两件事：
 *   ① 按上面 4 种形状解析成 { kind, tool, args, text }
 *   ② 用 SystemText 把"这行是什么"翻成当前语言（title）
 *
 * ★ 正文（参数 JSON / 工具返回 / 思考原文）是【数据】，不翻译 ★
 *   中英文只影响 title（"调用工具 read_file" / "Tool call: read_file"）。
 *
 * ★ 谁说了算：msgType 优先，标签只是"process 内部怎么细分" ★
 *   实时推送：WS 的 type（'process' / 'thinking'）是整个消息的 msgType
 *     → parseItemsByMsgType()：thinking 全条直通（不解析标签，思考正文里出现
 *       "[TOOL] …" 也不会被误判）；process 才按标签细分
 *   历史同步：trace 元素【每条自带 msgType】
 *     → parseHistoryItems()：逐条按自己的 msgType 走
 *   两个入口出来的 ProcessItem 形状完全一样 ⇒ 主题一套渲染逻辑吃两边
 *
 * ⚠️ 标签格式是【和后端约定死的】。后端改标签（比如换成半角逗号），这里必须同步：
 *   容器的写法在 container/agent-runner/src/messageHandler.ts，
 *   宿主同库的读法没有 —— 它只存原文，解析只发生在这里和容器内工具。
 *
 * @module core/ProcessText
 */

import type { SystemText } from './SystemText.js';

/** 四种形状 */
export type ProcessKind = 'toolCall' | 'toolResult' | 'toolFailed' | 'thinking';

/** 解析 + 本地化之后的一条（给主题直接渲染用） */
export interface ProcessItem {
  /** 这一行是什么 */
  kind: ProcessKind;
  /** 工具名（thinking 没有） */
  tool?: string;
  /** 参数原文（JSON 字符串；只有 toolCall 有） */
  args?: string;
  /** 正文：工具返回全文 / 失败信息 / 思考原文（toolCall 时为空串） */
  text: string;
  /** 已本地化的短标题，如 '调用工具 read_file' / 'Tool call: read_file' */
  title: string;
  /** 后端原始那一行（主题想显示原文时用；也是解析失败的兜底） */
  raw: string;
  /** 时间戳（历史同步带了就带；实时推送没有，由主题补本地时间） */
  ts?: number;
}

// ============================================================================
// 标签匹配
// ============================================================================

/**
 * 三种带标签的行。
 *
 * 工具名里排除【全角逗号】和【方括号】是刻意的：
 *   · 排除全角逗号 → 不会把 "x [RESULT] : 正文里有，[PARAM]：…" 误判成调用
 *   · 排除方括号   → 不会把 "[RESULT]" / "[PROCESS FAILED]" 吞进工具名
 * 所以三种模式之间不会互相误匹配，顺序无所谓（这里按"最具体→最一般"排）。
 */
const RE_TOOL_CALL = /^\[TOOL\]\s+([^，\[\n]+)，\[PARAM\]：([\s\S]*)$/;
const RE_TOOL_FAILED = /^\[TOOL\]\s+([^\[\n]+?)\s+\[PROCESS FAILED\]\s*:\s*([\s\S]*)$/;
const RE_TOOL_RESULT = /^\[TOOL\]\s+([^\[\n]+?)\s+\[RESULT\]\s*:\s*([\s\S]*)$/;

/** 从 items / trace 的一条里取正文（兼容字符串与 {content} 两种） */
function pickContent(item: any): string {
  if (typeof item === 'string') return item;
  return String(item?.content ?? '');
}

/** 从一条里取时间戳（兼容 ts / timestamp） */
function pickTs(item: any): number | undefined {
  const t = Number(item?.ts ?? item?.timestamp);
  return Number.isFinite(t) && t > 0 ? t : undefined;
}

// ============================================================================
// 解析
// ============================================================================

/**
 * 解析一行 content → 本地化的一条
 *
 * 认不出标签的一律当【思考】（后端不加标签的只有思考）。
 *
 * @param content - 后端那一行原文
 * @param text - SystemText 实例（决定中英文）
 */
export function parseProcessContent(content: string, text: SystemText): ProcessItem {
  const raw = String(content ?? '');

  const mCall = raw.match(RE_TOOL_CALL);
  if (mCall) {
    const tool = mCall[1].trim();
    return { kind: 'toolCall', tool, args: mCall[2], text: '', title: text.fillKey('process.toolCall', { tool }), raw };
  }

  const mFailed = raw.match(RE_TOOL_FAILED);
  if (mFailed) {
    const tool = mFailed[1].trim();
    return { kind: 'toolFailed', tool, text: mFailed[2], title: text.fillKey('process.toolFailed', { tool }), raw };
  }

  const mResult = raw.match(RE_TOOL_RESULT);
  if (mResult) {
    const tool = mResult[1].trim();
    return { kind: 'toolResult', tool, text: mResult[2], title: text.fillKey('process.toolResult', { tool }), raw };
  }

  return { kind: 'thinking', text: raw, title: text.get('process.thinking'), raw };
}

/**
 * 批量解析的公共实现
 *
 * 兼容三种输入：字符串数组、[{content}]、[{content, ts}]。
 * 空行直接丢掉（不发空条目）。
 *
 * @param msgTypeOf - 每一条的 msgType 怎么定（实时=整条统一；历史=看元素自己）
 */
function parseList(
  items: any,
  text: SystemText,
  msgTypeOf: (it: any) => 'process' | 'thinking',
): ProcessItem[] {
  const list = Array.isArray(items) ? items : [];
  const out: ProcessItem[] = [];
  for (const it of list) {
    const content = pickContent(it);
    if (!content) continue;
    const item = buildItem(content, msgTypeOf(it), text);
    const ts = pickTs(it);
    if (ts !== undefined) item.ts = ts;
    out.push(item);
  }
  return out;
}

/**
 * 内容 → 本地化的一条
 *
 * ★ msgType 说了算 ★
 *   'thinking' → 直通当思考（不解析标签 —— 思考正文里出现 "[TOOL] …" 也不会被误判）
 *   'process'  → 按标签细分成 toolCall / toolResult / toolFailed（认不出标签就当思考兜底）
 */
function buildItem(content: string, msgType: 'process' | 'thinking', text: SystemText): ProcessItem {
  if (msgType === 'thinking') {
    return { kind: 'thinking', text: content, title: text.get('process.thinking'), raw: content };
  }
  return parseProcessContent(content, text);
}

/**
 * 【实时推送】用：整条消息一个 msgType（就是 WS 的 type）
 *
 * @param items   WS 消息里的 items（[{content}] 或字符串数组）
 * @param msgType 'process' | 'thinking'（来自消息的 type）
 * @param text    SystemText 实例（决定中英文）
 */
export function parseItemsByMsgType(
  items: any,
  msgType: 'process' | 'thinking',
  text: SystemText,
): ProcessItem[] {
  return parseList(items, text, () => msgType);
}

/**
 * 【历史同步】用：trace 元素【每条自带 msgType】，逐条按自己的走
 *
 * @param trace 接口返回的 turns[].trace
 * @param text  SystemText 实例
 */
export function parseHistoryItems(trace: any, text: SystemText): ProcessItem[] {
  return parseList(trace, text, (it) => (it?.msgType === 'thinking' ? 'thinking' : 'process'));
}
