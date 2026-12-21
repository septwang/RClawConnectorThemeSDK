/**
 * AskCard.ts - 问答卡（ask_user）
 *
 * 【职责】
 * 把主题里的「问答卡」整块收进 SDK：状态 + 纯逻辑 + 造 DOM + 交互 + 上报。
 *   · 数据：apply(view) 接收两条来源（WS 推送 type:'ask' / 状态接口 status:'asking' 的 ask 字段），
 *           按 jid 存与就地合并
 *   · 渲染：自己造 DOM（rclaw-ask-dock-card 等类名一字不改），挂进宿主的 #rclawAskDock
 *   · 交互：选项点击 / 自由输入 / ‹ › 翻页 / 跳过 / 下一题 / 提交 / ✕取消作答 / ⌄⌃收起·展开
 *   · 上报：window.parent.postMessage({ type: 'ws-ask-answer', payload }, '*')
 *           action ∈ { 'save' | 'submit' | 'cancel' }
 *
 * 【与主题的分工】
 *   SDK  ：卡片【长什么样、怎么反应、报什么】—— DOM 结构 / 类名 / 交互 / 上报协议；
 *          另外独占"纯逻辑"（取答案、打补丁、合法性、当前题、合并、同形判定、label 拆分）
 *   主题 ：卡片【挂在哪、怎么占用输入区】—— 选宿主并 mount(hostEl)、
 *          `.hv-input-area` 的 'rclaw-ask-mode' 加/减、`.hv-input-wrap` 的隐藏与恢复、
 *          等待条 / 忙碌锁 / 状态轮询（由 on('change'|'done'|'cancel') 通知）
 *   SDK 不判超时（30 分钟超时 / 过期由后端管），只按 status / doneReason 渲染。
 *
 * 【必须保持不变的 6 条不变式】（违反任何一条主题就会坏）
 *   ① DOM 结构与 CSS 类名一字不改（rclaw-ask-dock-card / rclaw-ask-topbar /
 *      rclaw-ask-topbar-actions / rclaw-ask-header / rclaw-ask-question / rclaw-ask-options /
 *      rclaw-ask-option / rclaw-ask-opt-main / rclaw-ask-arrow / rclaw-ask-close /
 *      rclaw-ask-collapse / rclaw-ask-skip / rclaw-ask-submit / rclaw-ask-next /
 *      rclaw-ask-rec / rclaw-ask-progress / rclaw-ask-count / rclaw-ask-check /
 *      rclaw-ask-label / rclaw-ask-idx / rclaw-ask-desc / rclaw-ask-mode / rclaw-ask-custom /
 *      rclaw-ask-actions / rclaw-ask-done-* 等）；本文件所有字符串常量原样搬运
 *   ② 「shape 变了才重建卡片」的优化原样保留（对应原 :1913 / :1924）：apply 里先算
 *      shapeChanged，再决定是否 render；否则会丢用户正在填的草稿
 *   ③ 卡片状态按 jid 隔离（原 _askMap[jid] 语义）：切 agent 不串台
 *   ④ _askCollapsed / _askCancelled 是纯前端态（不落库、不上报），语义不变
 *   ⑤ 上报协议不变：window.parent.postMessage({ type:'ws-ask-answer', payload }, '*')，
 *      payload 字段（callId / action / currentIndex / answers）与 action 取值照原样
 *   ⑥ 超时 / 过期由后端管 —— SDK 不自己判超时，只按 status / doneReason 渲染
 *
 * 【公开 API】（挂在 sdk.ask）
 *   mount(hostEl)     在宿主里建 / 接管停靠容器（元素 id 仍为 rclawAskDock），返回 this
 *   apply(view, toJid?) 数据进：推送路径与状态接口路径都走它（= 原 _applyAskPayload）
 *   occupiesInput()   卡片是否正占用输入区：判定仍基于 .hv-input-area 是否有 'rclaw-ask-mode'
 *   on(event, fn)     'change' | 'done' | 'cancel'，返回取消订阅函数
 *   reset(jid)        切会话 / 切 agent（对应主题原先 :702 的重挂，兼作 _refreshAskCard）
 *   umount()          摘除卡片与停靠容器（清理 DOM 与状态，语义同原 :2074 / :2293 / :2295）
 *
 * @module core/AskCard
 */

import type { SystemText } from './SystemText.js';
import { escapeHtml } from '../utils/helpers.js';

// ============================================================================
// 类型（后端契约形状）
// ============================================================================

/** 一个选项 */
export interface AskOption {
  label?: string;
  description?: string;
  [key: string]: unknown;
}

/** 一道题 */
export interface AskQuestion {
  id: string;
  header?: string;
  question?: string;
  options?: AskOption[];
  multi_select?: boolean;
  [key: string]: unknown;
}

/** 一条答案（与后端 normalize 后的契约形状一致） */
export interface AskAnswer {
  id: string;
  selected?: string[];
  custom?: string;
  skipped?: boolean;
  [key: string]: unknown;
}

/** 一份 ask 视图（推送 / 状态接口两条来源共用） */
export interface AskView {
  callId: string;
  status?: string;
  doneReason?: string | null;
  currentIndex?: number;
  total?: number;
  questions?: AskQuestion[];
  answers?: AskAnswer[];
  cancelling?: boolean;
  [key: string]: unknown;
}

/** 对某道题答案的局部补丁 */
export interface AskPatch {
  selected?: string[];
  custom?: string;
  skipped?: boolean;
}

/** 事件名 */
export type AskEvent = 'change' | 'done' | 'cancel';

/** 事件回调：change 可能是 null（当前 jid 没有卡片，主题应收起接管） */
export type AskListener = (view: AskView | null) => void;

// ============================================================================
// 纯逻辑（不碰 DOM）—— 对应主题 app-chat.js 的 _ask* 函数
// ============================================================================

/** 推荐选项的英文后缀（后端约定，展示时只留「推荐」徽标）—— 原 :1757 */
const ASK_RECOMMENDED_SUFFIX = /\s*\(recommended\)\s*$/i;

/** 停靠容器的元素 id（与主题一致，一字不改） */
const DOCK_ID = 'rclawAskDock';

/** 取某道题当前的答案对象 —— 原 :1760 _askAnswerOf */
function askAnswerOf(ask: AskView | null | undefined, qid: string | undefined): AskAnswer | null {
  const list = (ask && ask.answers) || [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === qid) return list[i];
  }
  return null;
}

/**
 * 在某道题的答案上打补丁（局部更新草稿）—— 原 :1780 _askPatchAnswer
 *
 * 【互斥】选项 与 自由文本 不能共存（与后端校验一致）：
 *   - 写 selected → 清掉 custom
 *   - 写 custom   → 清掉 selected
 *   - skipped     → 清掉两边（显式跳过），selected 归一为 []
 * 【空答案】三者皆无 = 该题没答：直接从草稿里删掉这条。
 */
function askPatchAnswer(ask: AskView, qid: string, patch: AskPatch): AskAnswer {
  const list = (ask.answers || []).slice();
  let idx = -1;
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === qid) { idx = i; break; }
  }
  let cur: AskAnswer = idx >= 0 && list[idx] ? list[idx] : { id: qid };

  if (patch.selected !== undefined) {
    cur.selected = patch.selected || [];
    delete cur.custom;
    delete cur.skipped;
  }
  if (patch.custom !== undefined) {
    if (patch.custom) {
      cur.custom = patch.custom;
      delete cur.selected;    // 互斥：带 custom 的 item 不再带 selected
      delete cur.skipped;
    } else {
      delete cur.custom;
      if (!cur.selected) cur.selected = [];
    }
  }
  if (patch.skipped !== undefined) {
    if (patch.skipped) {
      cur.selected = [];   // 跳过也带空的 selected（后端 normalize 后的契约形状）
      delete cur.custom;
      cur.skipped = true;
    } else {
      delete cur.skipped;
    }
  }

  const hasCustom = !!(cur.custom && String(cur.custom).trim());
  if (!(cur.selected && cur.selected.length) && !hasCustom && !cur.skipped) {
    if (idx >= 0) list.splice(idx, 1);   // 空答案 = 没答：不留空 item
  } else if (idx >= 0) {
    list[idx] = cur;
  } else {
    list.push(cur);
  }
  ask.answers = list;
  return cur;
}

/** 一条 answer item 是否合法（后端契约：selected 非空 / custom 非空 / skipped）—— 原 :1826 */
function askLegalItem(a: AskAnswer | null | undefined): boolean {
  if (!a) return false;
  if (a.skipped === true) return true;
  if (a.selected && a.selected.length) return true;
  return !!(a.custom && String(a.custom).trim());
}

/** 本批是否每道题都已落定（作答或显式跳过）—— submit 必须覆盖全部题目 —— 原 :1834 */
function askAllSettled(ask: AskView | null | undefined): boolean {
  const qs = (ask && ask.questions) || [];
  for (let i = 0; i < qs.length; i++) {
    if (!askLegalItem(askAnswerOf(ask, qs[i] && qs[i].id))) return false;
  }
  return qs.length > 0;
}

/** 当前题目对象（越界时兜底到第一题）—— 原 :1843 */
function askCurrentQuestion(ask: AskView | null | undefined): AskQuestion | null {
  const qs = (ask && ask.questions) || [];
  if (qs.length === 0) return null;
  let k = Number(ask && ask.currentIndex) || 1;
  if (k < 1) k = 1;
  if (k > qs.length) k = qs.length;
  return qs[k - 1];
}

/** 该题是否已有作答（选了选项 / 写了自由文本 / 显式跳过即算已答）—— 原 :1853 */
function askAnswered(ask: AskView, qid: string | undefined): boolean {
  return askLegalItem(askAnswerOf(ask, qid));
}

/**
 * 把服务端视图就地合并进本地 ask 对象（**绝不换对象引用**）—— 原 :1870
 *
 * 【真机 bug 的根因】卡片上的事件闭包持有的是渲染那一刻的 ask 对象。
 * 以前这里是 `_askMap[jid] = ask`（换成服务端推来的新对象），
 * 同时用 _askSameShape 短路掉重渲染 —— 于是卡片闭包继续改【旧对象】，
 * 上报读的是【新对象】，两边从此脱钩。
 * 因此这里只做"就地合并"：同一个批次永远复用同一个对象。
 */
function askMergeView(dst: AskView, src: AskView): AskView {
  dst.status = src.status;
  dst.doneReason = src.doneReason === undefined ? null : src.doneReason;
  if (src.total !== undefined) dst.total = src.total;
  if (src.questions) dst.questions = src.questions;

  const serverAnswers = (src.answers && src.answers.length) ? src.answers : null;
  const localAnswers = (dst.answers && dst.answers.length) ? dst.answers : null;
  // 草稿回推（pending）：服务端有答案才覆盖，服务端空而本地有草稿 → 保住本地草稿；
  // 结算（done）：服务端是最终结论，无条件采纳（超时/取消就是空）。
  if (dst.status === 'done' || serverAnswers || !localAnswers) {
    dst.answers = Array.isArray(src.answers) ? src.answers : [];
  }

  const si = Number(src.currentIndex);
  if (Number.isFinite(si) && si >= 1) dst.currentIndex = si;
  if (!Number(dst.currentIndex)) dst.currentIndex = 1;
  return dst;
}

/** label 拆成 { text, recommended }（推荐后缀只影响展示，不改提交值）—— 原 :1934 */
function askLabelParts(label: string | null | undefined): { text: string; recommended: boolean } {
  const raw = label === undefined || label === null ? '' : String(label);
  const recommended = ASK_RECOMMENDED_SUFFIX.test(raw);
  return {
    text: recommended ? raw.replace(ASK_RECOMMENDED_SUFFIX, '') : raw,
    recommended: recommended,
  };
}

/** 两份 ask 数据是否"看起来一样"（用于抑制自己 save 的回声重渲染）—— 原 :1944 */
function askSameShape(a: AskView | null | undefined, b: AskView | null | undefined): boolean {
  if (!a || !b) return false;
  return a.callId === b.callId
    && a.status === b.status
    && (a.doneReason || null) === (b.doneReason || null)
    && (Number(a.currentIndex) || 1) === (Number(b.currentIndex) || 1)
    && (Number(a.total) || 0) === (Number(b.total) || 0)
    && JSON.stringify(a.answers || []) === JSON.stringify(b.answers || []);
}

// ============================================================================
// AskCard
// ============================================================================

/**
 * 问答卡管理器（挂在 sdk.ask 上）
 *
 * @example
 * const sdk = window.RClawSDK;
 * sdk.ask.mount(document.querySelector('.hv-input-area'));
 * sdk.ask.on('change', (view) => { 主题按 view 决定是否加 'rclaw-ask-mode' });
 * sdk.ask.on('done', () => { 主题启动状态轮询 });
 * sdk.ask.on('cancel', () => { 主题显示等待条 / 置忙碌 });
 * sdk.ask.reset(jid);              // 切 agent / 历史重建后重挂
 * sdk.ask.apply(askView, jid);     // 推送路径
 * sdk.ask.apply(statusS.ask, jid); // 状态接口路径
 */
export class AskCard {
  // ------------------------------------------------------------------------
  // 依赖
  // ------------------------------------------------------------------------

  /** 系统文案（卡片里的中文/英文一律走它） */
  private text: SystemText;

  /** 是否打印调试日志 */
  private debug: boolean;

  // ------------------------------------------------------------------------
  // 状态（对应原 :123 / :128 / :134）
  // ------------------------------------------------------------------------

  /** jid → 最新一条 ask 数据；草稿（answers）就存在这里 */
  private map: Record<string, AskView> = {};

  /** jid → 是否折叠；纯前端 UI 态（不落库、不上报） */
  private collapsed: Record<string, boolean> = {};

  /** jid → 本地已点 ✕ 取消作答的 callId（挡住取消生效前回弹的 asking） */
  private cancelled: Record<string, string> = {};

  /** 当前 jid（相当于主题的 _getCurrentJid()，由 reset(jid) 设置） */
  private currentJid: string = '';

  /** 停靠容器的宿主（由 mount(hostEl) 给出；"挂哪"是主题的决策） */
  private host: HTMLElement | null = null;

  /** 事件订阅者 */
  private listeners: Record<AskEvent, AskListener[]> = {
    change: [],
    done: [],
    cancel: [],
  };

  /**
   * 构造函数
   * @param text - 系统文案（sdk.text）
   * @param debug - 是否打印调试日志
   */
  constructor(text: SystemText, debug: boolean = false) {
    this.text = text;
    this.debug = debug;
  }

  // ========================================================================
  // 公开 API
  // ========================================================================

  /**
   * 建 / 接管停靠容器（#rclawAskDock）到宿主里，返回 this
   *
   * 【分工】"挂在哪"由主题决定：主题选好宿主（原 _askDockHost 的兜底策略、
   * 以及插到 .hv-input-wrap 之前的顺序）后把宿主传进来；SDK 只负责建元素。
   *
   * @param hostEl - 宿主元素
   */
  mount(hostEl: HTMLElement): this {
    if (!hostEl) return this;
    this.host = hostEl;
    this.ensureDock();
    return this;
  }

  /**
   * 数据进：推送路径（type:'ask'）与状态接口路径（status:'asking' 的 ask）都走它
   *
   * 语义 = 原 :1895 _applyAskPayload：
   *   · 收到别的 Agent 的题目只记状态、不渲染（切回去时由 reset 补渲染）
   *   · 同一批次就地合并、保住对象引用（否则上报会退化成初始快照）
   *   · shape 未变且卡片已在 → 直接返回，不重建（保住正在填的草稿）
   *
   * @param view - ask 视图
   * @param toJid - 这条数据属于哪个 jid；缺省用当前 jid
   * @returns this
   */
  apply(view: AskView, toJid?: string): this {
    if (!view || !view.callId) return this;
    const jid = toJid || this.currentJid;
    if (!jid) return this;

    // 本地已点过 ✕ 取消作答：服务端还没处理完的那段时间里，
    // 状态对账可能又回一条 asking —— 直接忽略，避免卡片"复活"。
    // 真正的 done 到了才放行（用于只读回显），并清掉本地取消标记。
    if (this.cancelled[jid] === view.callId) {
      if (view.status !== 'done') return this;
      delete this.cancelled[jid];
    } else if (this.cancelled[jid]) {
      // 换成新的一批题目了：旧的取消标记作废
      delete this.cancelled[jid];
    }

    const prev = this.map[jid];
    // 形状差异要在合并【之前】算：合并后 prev 就是同一个对象，比不出差异
    const shapeChanged = !(prev && prev.callId === view.callId) || !askSameShape(prev, view);
    let current: AskView;
    if (prev && prev.callId === view.callId) {
      current = askMergeView(prev, view);   // 同一批：就地合并，保住对象引用
    } else {
      current = view;
      this.map[jid] = current;
    }

    if (jid !== this.currentJid) return this;
    // 本地刚改过的草稿回声（save 回推）不重渲染：否则输入框会丢焦点
    if (!shapeChanged && this.dockForJid(jid)) return this;
    this.render(current);

    // 题目结算（提交/超时/取消）后，主题据此恢复对账（原 _startStatusPoll）
    if (String(current.status) === 'done') this.emit('done', current);
    return this;
  }

  /** 卡片是否正占用着底部输入区（判定仍是 .hv-input-area 上有没有 'rclaw-ask-mode'）—— 原 :1972 */
  occupiesInput(): boolean {
    const area = document.querySelector('.hv-input-area');
    return !!(area && area.classList.contains('rclaw-ask-mode'));
  }

  /**
   * 订阅卡片事件
   *
   * @param event - 'change'（视图变了 / 该接管或交还输入区）| 'done'（结算，主题可恢复对账）
   *                | 'cancel'（用户点了 ✕ 取消作答）
   * @param fn - 回调，收到当前 ask 视图（change 可能为 null = 当前 jid 没卡片）
   * @returns 取消订阅函数
   */
  on(event: AskEvent, fn: AskListener): () => void {
    if (!Object.prototype.hasOwnProperty.call(this.listeners, event)) return () => {};
    const arr = this.listeners[event];
    arr.push(fn);
    return () => {
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    };
  }

  /**
   * 切会话 / 切 agent：按新 jid 重挂卡片 —— 原 :701-702 + _refreshAskCard(:2085)
   *
   * @param jid - 新的当前 jid
   * @returns this
   */
  /**
   * ★切语言后重画当前卡片★（用户 2026-10-14 报的"切英文答题卡按钮不变"）
   *
   *   为什么需要：卡片的文字（跳过/下一题/提交/上一题/占位符/aria-label）
   *   是【渲染那一刻】用 this.t(...) 定死在 DOM 里的 ✗ —— 主题的 i18n.apply()
   *   只扫主题自己的 data-i18n 节点，扫不到 SDK 画的这些 ✗
   *   ⇒ 切语言时主题调一下这里，用【同一份数据】重画一次即可 ✓
   *
   *   安全性：用户已填的内容不会丢 ——
   *     · 选项勾选 / 自定义文本都存在 this.map[jid] 的 answers 里 ✓
   *     · 当前题号存在 view.currentIndex 里 ✓
   *   重画只是把同一份数据重新渲染一遍 ✓
   */
  relocalize(): this {
    const jid = this.currentJid;
    if (!jid) return this;
    const view = this.map[jid];
    if (!view || !view.callId) return this;
    if (this.collapsed[jid]) return this;      // 折叠态只是一个小条：没有需要换的文字 ✓
    this.render(view);
    return this;
  }

  reset(jid: string): this {
    this.currentJid = String(jid || '');
    this.removeCard(false);
    const view: AskView | undefined = this.currentJid ? this.map[this.currentJid] : undefined;
    if (view && view.callId) {
      this.render(view);
    } else {
      this.emit('change', null);   // 没卡片：主题交还输入区
    }
    return this;
  }

  /**
   * 摘除卡片与停靠容器，清理当前 jid 的前端状态 —— 原 :2074 + :2293 + :2295
   *
   * 语义：移除 dock DOM；删掉 collapsed / cancelled 纯前端态；
   * 当前批次已 done 时一并删掉 map[jid]（未结算的草稿保留，便于重挂恢复）。
   */
  umount(): void {
    const jid = this.currentJid;
    if (jid) {
      delete this.collapsed[jid];
      delete this.cancelled[jid];
      const cur = this.map[jid];
      if (cur && cur.status === 'done') delete this.map[jid];
    }
    const dock = this.dockEl();
    if (dock && dock.parentElement) dock.parentElement.removeChild(dock);
    this.emit('change', null);
  }

  // ========================================================================
  // DOM：停靠容器
  // ========================================================================

  /** 已挂载的停靠容器（#rclawAskDock）—— 原 :1955 的内部等价物 */
  private dockEl(): HTMLElement | null {
    return document.getElementById(DOCK_ID);
  }

  /** 当前是否已挂着一张属于 jid 的卡片（只认停靠容器）—— 原 :1964 的内部等价物 */
  private dockForJid(jid: string): HTMLElement | null {
    const dock = this.dockEl();
    if (!dock) return null;
    if (jid && dock.getAttribute('data-ask-jid') !== jid) return null;
    return dock;
  }

  /**
   * 确保停靠容器存在并挂在宿主里 —— 原 :1999 的核心（宿主发现交给主题）
   *
   * 组件被整体重建也没关系：找不到就重新创建 / 搬回宿主。
   */
  private ensureDock(): HTMLElement | null {
    const host = this.host;
    let dock = this.dockEl();
    if (dock) {
      if (host && dock.parentElement !== host) host.appendChild(dock);
      return dock;
    }
    if (!host) return null;
    dock = document.createElement('div');
    dock.id = DOCK_ID;
    dock.className = 'rclaw-ask-dock';
    host.appendChild(dock);
    return dock;
  }

  /**
   * 撤掉卡片 DOM —— 原 :2072 _removeAskCard 的 DOM 部分
   *
   * 注意：SDK 不碰 'rclaw-ask-mode' / .hv-input-wrap（主题布局职责），
   * 交还输入区由 'change' 事件（view = null）通知主题完成。
   *
   * @param emitChange - 是否广播 change(null)
   */
  private removeCard(emitChange: boolean): void {
    const dock = this.dockEl();
    if (dock && dock.parentElement) dock.parentElement.removeChild(dock);
    if (emitChange) this.emit('change', null);
  }

  // ========================================================================
  // 渲染
  // ========================================================================

  /**
   * 渲染 / 更新问答卡片 —— 原 :2144 _renderAskCard
   *
   * pending  ：可交互（进度 ‹ k/n › / 选项 / 跳过 / 自由文本 / 下一题或提交 / ⌄ 折叠 / ✕ 取消）
   * collapsed：收成"标题 + 题干全文"（右上角 ⌃ 展开 / ✕ 取消）
   * done     ：只读回显（每题显示 你选了 X / 跳过 / 自由文本）
   *
   * 【分工】原函数里的 _enterAskMode() / _exitAskMode() 改由 'change' 事件通知主题。
   */
  private render(ask: AskView): void {
    if (!ask || !ask.callId) return;

    const jid = this.currentJid;
    const done = ask.status === 'done';

    const total = (ask.questions || []).length;
    let k = Number(ask.currentIndex) || 1;
    if (k < 1) k = 1;
    if (total > 0 && k > total) k = total;

    const q = askCurrentQuestion(ask);
    // pending 但一道题都没有：撤掉卡片 + 交还输入区（不能把输入区锁死）
    if (!done && !q) { this.removeCard(true); return; }

    // done（提交完成 / 取消 / 超时）强制展开，保证结果看得见
    if (done) this.collapsed[jid] = false;
    const collapsed = !done && !!this.collapsed[jid];

    const dock = this.ensureDock();
    if (!dock) return;
    dock.setAttribute('data-ask-jid', jid);
    dock.setAttribute('data-ask-call', ask.callId);
    dock.setAttribute('data-ask-state', done ? 'done' : (collapsed ? 'collapsed' : 'pending'));

    // 重渲染会重建自由文本框：它正被编辑时保住焦点与光标
    const focused = document.activeElement as HTMLElement | null;
    let keepFocus: { start: number | null; end: number | null } | null = null;
    if (!done && !collapsed && q && focused && focused.classList
      && focused.classList.contains('rclaw-ask-custom')
      && focused.getAttribute('data-ask-qid') === q.id) {
      const focusedInput = focused as HTMLInputElement;
      keepFocus = { start: focusedInput.selectionStart, end: focusedInput.selectionEnd };
    }

    const body = done
      ? this.renderDoneBody(ask)
      : (collapsed ? this.renderCollapsedBody(q as AskQuestion, k, total) : this.renderPendingBody(ask, q as AskQuestion, k, total));

    const card = document.createElement('div');
    card.className = 'rclaw-ask-card rclaw-ask-dock-card'
      + (done ? ' is-done' : (collapsed ? ' is-collapsed' : ''));
    card.innerHTML = body;

    dock.innerHTML = '';
    dock.appendChild(card);

    // done 回显也要绑：右上角 ✕ 收起回显（纯 UI，不发消息）
    this.bindCard(card, ask);

    if (keepFocus) {
      const input = card.querySelector('.rclaw-ask-custom') as HTMLInputElement | null;
      if (input) {
        try {
          input.focus();
          if (keepFocus.start !== null && keepFocus.start !== undefined) {
            input.setSelectionRange(keepFocus.start, keepFocus.end);
          }
        } catch (e) { /* 焦点恢复失败不影响作答 */ }
      }
    }

    // 主题据此决定：加/减 'rclaw-ask-mode'、隐藏/恢复 .hv-input-wrap、显隐等待条
    this.emit('change', ask);
  }

  /** 折叠态正文 —— 原 :2224 _renderAskCollapsedBody */
  private renderCollapsedBody(q: AskQuestion, k: number, total: number): string {
    const question = q || ({} as AskQuestion);

    let html = '<div class="rclaw-ask-topbar" data-ask-expand="1" role="button" tabindex="0"'
      + ' title="' + this.esc(this.t('expand')) + '" aria-label="' + this.esc(this.t('expand')) + '">'
      + '<div class="rclaw-ask-header">' + (question.header ? this.esc(question.header) : '') + '</div>'
      + '<div class="rclaw-ask-progress"><span class="rclaw-ask-count">' + k + '/' + total + '</span></div>'
      + '<div class="rclaw-ask-topbar-actions">'
      + '<button type="button" class="rclaw-ask-collapse" data-ask-expand="1"'
      + ' title="' + this.esc(this.t('expand')) + '" aria-label="' + this.esc(this.t('expand')) + '">⌃</button>'
      + '<button type="button" class="rclaw-ask-close" data-ask-cancel="1"'
      + ' title="' + this.esc(this.t('cancel')) + '" aria-label="' + this.esc(this.t('cancel')) + '">✕</button>'
      + '</div>'
      + '</div>';

    // 题干全文：不截断（.rclaw-ask-question 自带 word-break 换行）
    html += '<div class="rclaw-ask-question" data-ask-expand="1" role="button" tabindex="0"'
      + ' title="' + this.esc(this.t('expand')) + '">' + this.esc(question.question) + '</div>';

    return html;
  }

  /** pending 卡片正文 —— 原 :2306 _renderAskPendingBody */
  private renderPendingBody(ask: AskView, q: AskQuestion, k: number, total: number): string {
    /** 该题已落定（作答过 / 显式跳过）→ 才允许前进 */
    const answered = askAnswered(ask, q.id);
    /** 提交还要求整批都落定（后端会拒绝不完整的批次） */
    const canSubmit = answered && askAllSettled(ask);

    let html = '<div class="rclaw-ask-topbar">';

    // 进度 ‹ k/n ›（可来回切换题目；未作答时 › 不可点，唯一出路是"跳过"）
    if (total > 1) {
      html += '<div class="rclaw-ask-progress">'
        + '<button type="button" class="rclaw-ask-arrow" data-ask-goto="' + (k - 1) + '"'
        + (k <= 1 ? ' disabled' : '') + ' aria-label="' + this.esc(this.t('prev')) + '">‹</button>'
        + '<span class="rclaw-ask-count">' + k + '/' + total + '</span>'
        + '<button type="button" class="rclaw-ask-arrow" data-ask-goto="' + (k + 1) + '"'
        + (k >= total || !answered ? ' disabled' : '') + ' aria-label="' + this.esc(this.t('next')) + '">›</button>'
        + '</div>';
    } else {
      html += '<div class="rclaw-ask-progress"><span class="rclaw-ask-count">' + k + '/' + total + '</span></div>';
    }

    // 标题 / header（可选；占位撑开，保证 ⌄ ✕ 永远在右端）
    html += '<div class="rclaw-ask-header">' + (q.header ? this.esc(q.header) : '') + '</div>';

    // 折叠 ⌄ / 关闭 ✕（关闭 = 取消作答，只掐这一批题目）
    html += '<div class="rclaw-ask-topbar-actions">'
      + '<button type="button" class="rclaw-ask-collapse" data-ask-collapse="1"'
      + ' title="' + this.esc(this.t('collapse')) + '" aria-label="' + this.esc(this.t('collapse')) + '">⌄</button>'
      + '<button type="button" class="rclaw-ask-close" data-ask-cancel="1"'
      + ' title="' + this.esc(this.t('cancel')) + '" aria-label="' + this.esc(this.t('cancel')) + '">✕</button>'
      + '</div>';

    html += '</div>';

    html += '<div class="rclaw-ask-question">' + this.esc(q.question) + '</div>';

    const answer: AskAnswer = askAnswerOf(ask, q.id) || { id: q.id, selected: [] };
    const selected = answer.selected || [];
    const options = q.options || [];

    if (options.length) {
      html += '<div class="rclaw-ask-options" data-ask-multi="' + (q.multi_select ? '1' : '0') + '">';
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const rawLabel = opt && opt.label;
        const value = rawLabel === undefined || rawLabel === null ? '' : String(rawLabel);
        const parts = askLabelParts(rawLabel);
        const on = selected.indexOf(value) !== -1;
        html += '<div class="rclaw-ask-option' + (on ? ' is-selected' : '') + '"'
          + ' data-ask-option="' + this.esc(value) + '" role="button" tabindex="0">'
          + '<span class="rclaw-ask-idx">' + (i + 1) + '</span>'
          + '<span class="rclaw-ask-opt-main">'
          + '<span class="rclaw-ask-label">' + this.esc(parts.text)
          + (parts.recommended ? '<em class="rclaw-ask-rec">' + this.esc(this.t('recommended')) + '</em>' : '')
          + '</span>'
          + (opt && opt.description
            ? '<span class="rclaw-ask-desc">' + this.esc(opt.description) + '</span>'
            : '')
          + '</span>'
          + '<span class="rclaw-ask-check">' + (on ? '✓' : '') + '</span>'
          + '</div>';
      }
      html += '</div>';
    }

    // 自由文本（与选项互斥：点它 / 打字都会清掉已勾选的选项）
    // data-ask-qid 用于重渲染后判断该不该把焦点还回来
    html += '<input type="text" class="rclaw-ask-custom" data-ask-custom="1"'
      + ' data-ask-qid="' + this.esc(q.id) + '"'
      + ' placeholder="' + this.esc(this.t('customPlaceholder')) + '"'
      + ' value="' + this.esc(answer.custom || '') + '">';

    // 底部：跳过（永远可点）/ 下一题或提交（未作答时 disabled）
    // 【下一题】= 落库时机之一：带当前题答案前进（data-ask-next 与 ‹ › 翻页区分开）
    html += '<div class="rclaw-ask-actions">'
      // ★上一题（用户 2026-10-14 要的：原来只有跳过/下一题，少了它）★
      //   直接复用箭头的翻页属性 data-ask-goto ⇒ 不用写新逻辑 ✓
      + (total > 1
        ? '<button type="button" class="rclaw-ask-prev" data-ask-goto="' + (k - 1) + '"'
          + (k <= 1 ? ' disabled' : '') + '>' + this.esc(this.t('prev')) + '</button>'
        : '')
      + '<button type="button" class="rclaw-ask-skip" data-ask-skip="1">' + this.esc(this.t('skip')) + '</button>'
      + (k >= total
        ? '<button type="button" class="rclaw-ask-submit" data-ask-submit="1"'
          + (canSubmit ? '' : ' disabled') + '>' + this.esc(this.t('submit')) + '</button>'
        : '<button type="button" class="rclaw-ask-next" data-ask-next="1"'
          + (answered ? '' : ' disabled') + '>' + this.esc(this.t('next')) + '</button>')
      + '</div>';

    return html;
  }

  /** done 卡片正文（只读回显 + 右上角 ✕ 收起回显）—— 原 :2391 _renderAskDoneBody */
  private renderDoneBody(ask: AskView): string {
    const reason = ask.doneReason || '';
    const badge = reason === 'timeout'
      ? this.t('done.timeout')
      : (reason === 'cancelled' ? this.t('done.cancelled') : this.t('done.submitted'));

    let html = '<div class="rclaw-ask-topbar">'
      + '<div class="rclaw-ask-done-badge">' + this.esc(badge) + '</div>'
      + '<div class="rclaw-ask-topbar-actions">'
      + '<button type="button" class="rclaw-ask-close" data-ask-dismiss="1"'
      + ' title="' + this.esc(this.t('close')) + '" aria-label="' + this.esc(this.t('close')) + '">✕</button>'
      + '</div>'
      + '</div>';

    const qs = ask.questions || [];
    for (let i = 0; i < qs.length; i++) {
      const q = qs[i] || ({} as AskQuestion);
      const answer = askAnswerOf(ask, q.id);
      const picked = (answer && answer.selected) || [];
      const custom = answer && answer.custom ? String(answer.custom).trim() : '';

      let result: string;
      if (picked.length) {
        const labels: string[] = [];
        for (let j = 0; j < picked.length; j++) labels.push(askLabelParts(picked[j]).text);
        const joined = labels.join(this.t('listSeparator'));
        result = custom
          ? this.text.fillKey('ask.result.pickedWithCustom', { labels: joined, custom: custom })
          : this.text.fillKey('ask.result.picked', { labels: joined });
      } else if (custom) {
        result = this.text.fillKey('ask.result.custom', { custom: custom });
      } else if (reason === 'timeout') {
        result = this.t('result.timeout');
      } else {
        result = this.t('result.skipped');
      }

      html += '<div class="rclaw-ask-done-item">'
        + '<div class="rclaw-ask-done-q">' + this.esc(q.question || '') + '</div>'
        + '<div class="rclaw-ask-done-a">' + this.esc(result) + '</div>'
        + '</div>';
    }
    return html;
  }

  // ========================================================================
  // 交互
  // ========================================================================

  /**
   * 绑定卡片的交互（每次重渲染都是一张新卡，所以监听挂卡上，不会重复累加）
   * —— 原 :2443 _bindAskCard
   *
   * 上报时机（只有这三个动作会落库，"每次恰好 1 条"）：
   *   - 【下一题】→ save（当前题答案 + 已答累计，currentIndex = 下一题序号）
   *   - 【跳过】  → save（该题 {id, selected:[], skipped:true} + 前进）
   *   - 【提交】  → submit（整批 answers 一起发）
   *   - ✕ → cancel（只掐这批题目，不发 ws-cancel）
   * 只改本地草稿、**不上报**的动作：点选项 / 聚焦或输入自由文本 / ‹ › 翻页 / ⌄⌃ / done 上的 ✕
   */
  private bindCard(card: HTMLElement, ask: AskView): void {
    const q = askCurrentQuestion(ask);

    /** 就地刷新"前进按钮"的可用性（不重渲染，保住输入框焦点） */
    const syncActions = (): void => {
      if (!q) return;
      const answered = askAnswered(ask, q.id);
      const total = (ask.questions || []).length;
      const k = Number(ask.currentIndex) || 1;
      const submitBtn = card.querySelector('[data-ask-submit]') as HTMLButtonElement | null;
      if (submitBtn) submitBtn.disabled = !(answered && askAllSettled(ask));
      const nextBtn = card.querySelector('.rclaw-ask-next') as HTMLButtonElement | null;
      if (nextBtn) nextBtn.disabled = !answered;
      // 前进箭头用稳定的 data-ask-goto 定位（aria-label 现在会随语言变，不能再当选择器）
      const fwdArrow = card.querySelector('.rclaw-ask-arrow[data-ask-goto="' + (k + 1) + '"]') as HTMLButtonElement | null;
      if (fwdArrow) fwdArrow.disabled = (k >= total) || !answered;
    };

    /**
     * 落库前把自由文本框里的当前值同步进草稿
     *
     * 正常情况下 input 事件已经写进草稿；这里只是兜底（输入法 composition
     * 未结束 / 事件丢失），保证点【下一题】【提交】时带走的是框里真实内容。
     */
    const commitTyping = (): void => {
      if (!q) return;
      const inputEl = card.querySelector('.rclaw-ask-custom') as HTMLInputElement | null;
      if (!inputEl) return;
      const typed = String(inputEl.value === undefined || inputEl.value === null ? '' : inputEl.value);
      if (typed) askPatchAnswer(ask, q.id, { custom: typed });
    };

    /** 就地取消所有选项的选中态（互斥：进自由输入框时用，不重渲染） */
    const clearOptionMarks = (): void => {
      const opts = card.querySelectorAll('.rclaw-ask-option');
      for (let i = 0; i < opts.length; i++) {
        opts[i].classList.remove('is-selected');
        const mark = opts[i].querySelector('.rclaw-ask-check');
        if (mark) mark.textContent = '';
      }
    };

    const toggleOption = (value: string, multi: boolean): void => {
      if (!q) return;
      const answer: AskAnswer = askAnswerOf(ask, q.id) || { id: q.id, selected: [] };
      let selected = (answer.selected || []).slice();
      const at = selected.indexOf(value);
      if (multi) {
        if (at === -1) selected.push(value);
        else selected.splice(at, 1);
      } else {
        selected = at === -1 ? [value] : [];
      }
      // 点选项 = 与自由文本互斥：清掉该题的自由文本（_askPatchAnswer 负责）
      // 纯本地草稿：不上报，只有【下一题】/【跳过】/【提交】才落库
      askPatchAnswer(ask, q.id, { selected: selected });
      this.render(ask);
    };

    card.addEventListener('click', (ev: MouseEvent) => {
      const t = ev.target as Element | null;
      if (!t || !t.closest) return;

      // ✕ 关闭 = 取消作答（只掐这批题目，不掐整轮）
      const cancelEl = t.closest('[data-ask-cancel]');
      if (cancelEl) {
        ev.preventDefault();
        this.cancelAsk(ask);
        return;
      }

      // 折叠态细条上的展开（输入区仍被占用，只是把卡片展开回来）
      const expandEl = t.closest('[data-ask-expand]');
      if (expandEl) {
        ev.preventDefault();
        this.setCollapsed(ask, false);
        return;
      }

      // ⌄ 折叠成一条细条
      const collapseEl = t.closest('[data-ask-collapse]');
      if (collapseEl) {
        ev.preventDefault();
        this.setCollapsed(ask, true);
        return;
      }

      // done 回显上的 ✕：只收起回显（不发消息）
      const dismissEl = t.closest('[data-ask-dismiss]');
      if (dismissEl) {
        ev.preventDefault();
        this.dismiss();
        return;
      }

      // 下面都是 pending 卡片才有的交互（done 回显没有题目可答）
      if (!q) return;
      const qid = q.id;

      // 点自由输入框 = 与选项互斥：本地清掉已勾选的选项（不上报）
      const customEl = t.closest('.rclaw-ask-custom');
      if (customEl) {
        const curAnswer = askAnswerOf(ask, qid);
        if (curAnswer && curAnswer.selected && curAnswer.selected.length) {
          askPatchAnswer(ask, qid, { selected: [] });
          clearOptionMarks();
          syncActions();
        }
        return;   // 不 preventDefault：输入框要正常聚焦
      }

      const optEl = t.closest('.rclaw-ask-option');
      if (optEl) {
        ev.preventDefault();
        toggleOption(optEl.getAttribute('data-ask-option') || '', !!q.multi_select);
        return;
      }

      // 【下一题】= 落库时机之一：当前题答案 + 已答累计一起 save，再前进
      // （与 ‹ › 翻页区分：翻页只改本地 currentIndex，不上报）
      const nextEl = t.closest('[data-ask-next]') as HTMLButtonElement | null;
      if (nextEl) {
        if (nextEl.disabled) return;   // 空着不能前进（只能【跳过】）
        ev.preventDefault();
        commitTyping();                 // 兜底带上框里已输入的内容
        if (!askAnswered(ask, qid)) return;
        const nextTotal = (ask.questions || []).length;
        const nk = Number(ask.currentIndex) || 1;
        if (nk < nextTotal) ask.currentIndex = nk + 1;
        this.render(ask);
        this.reportAskAnswer('save');       // 恰好 1 条：currentIndex 已是下一题
        return;
      }

      // ‹ › 翻页：纯本地切题，不上报
      const gotoEl = t.closest('[data-ask-goto]') as HTMLButtonElement | null;
      if (gotoEl && !gotoEl.disabled) {
        ev.preventDefault();
        this.goto(ask, parseInt(gotoEl.getAttribute('data-ask-goto') || '', 10));
        return;
      }

      const skipEl = t.closest('[data-ask-skip]');
      if (skipEl) {
        ev.preventDefault();
        // 跳过 = 显式跳过该题（{id, selected:[], skipped:true}），算已答，可继续前进
        // 跳过也是一次保存：恰好 1 条 save
        askPatchAnswer(ask, qid, { skipped: true });
        const total = (ask.questions || []).length;
        const k = Number(ask.currentIndex) || 1;
        if (k < total) ask.currentIndex = k + 1;
        this.render(ask);
        this.reportAskAnswer('save');
        return;
      }

      const submitEl = t.closest('[data-ask-submit]') as HTMLButtonElement | null;
      if (submitEl) {
        if (submitEl.disabled) return;   // 未作答 / 未全部落定：不允许提交
        ev.preventDefault();
        commitTyping();                  // 兜底带上最后一题框里已输入的内容
        this.reportAskAnswer('submit');
        // 【前端优先】本地立刻黄→蓝 + 卡片转 done 回显（后端照常记录 submit）
        const j = this.currentJid;
        const a = j ? this.map[j] : null;
        if (a) {
          a.status = 'done';
          a.doneReason = a.doneReason || 'submitted';
          this.render(a);
        }
        this.emit('done', a || null);    // 主题据此显示等待条 + 恢复对账
        return;
      }
    });

    // 键盘可达：折叠态的 header 行 / 题干 / ⌃ 上回车 / 空格 = 展开
    card.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key !== 'Enter' && ev.key !== ' ' && ev.key !== 'Spacebar') return;
      const t = ev.target as Element | null;
      if (!t || !t.closest) return;
      // 其他按钮（折叠态里的 ✕ 等）交回它们自己的 click：
      // 折叠态的 ✕ 是 ⌃ 的兄弟节点，若不先挡，回车会变成"展开"而不是"取消"
      if (t.closest('button:not([data-ask-expand])')) return;
      if (t.closest('[data-ask-expand]')) {
        ev.preventDefault();
        this.setCollapsed(ask, false);
      }
    });

    const input = card.querySelector('.rclaw-ask-custom') as HTMLInputElement | null;
    if (input && q) {
      const qid = q.id;
      // 聚焦（含键盘 Tab）也走互斥：本地清掉已勾选的选项，不上报
      input.addEventListener('focus', () => {
        const a = askAnswerOf(ask, qid);
        if (a && a.selected && a.selected.length) {
          askPatchAnswer(ask, qid, { selected: [] });
          clearOptionMarks();
          syncActions();
        }
      });
      input.addEventListener('input', () => {
        // 只更新本地草稿，绝不重渲染（否则丢焦点）/ 绝不上报
        // 落库统一发生在【下一题】/【跳过】/【提交】
        askPatchAnswer(ask, qid, { custom: input.value });
        syncActions();          // 打字即恢复"下一题/提交"可用
      });
    }
  }

  /**
   * 切题（‹ › 可来回翻页 / 折叠重渲染后定位）—— 原 :2124 _askGoto
   *
   * 纯本地 UI 态：只改 currentIndex 并重渲染，**不上报**。
   */
  private goto(ask: AskView, index: number): void {
    const total = (ask.questions || []).length;
    if (total === 0) return;
    let k = Number(index) || 1;
    if (k < 1) k = 1;
    if (k > total) k = total;
    if (k === (Number(ask.currentIndex) || 1)) return;
    ask.currentIndex = k;
    this.render(ask);
  }

  /**
   * 折叠 / 展开（纯前端 UI 态：不上报、不落库、刷新后回到展开）—— 原 :2251 _askSetCollapsed
   *
   * 折叠时输入区仍被占用 —— 避免"问题还挂着却发了消息"的混乱（由主题按 change 事件维持）。
   */
  private setCollapsed(ask: AskView, collapsed: boolean): void {
    const jid = this.currentJid;
    if (jid) this.collapsed[jid] = !!collapsed;
    this.render(ask);
  }

  /**
   * ✕ 关闭 = 取消作答：只掐这一批题目，不掐整个回合 —— 原 :2264 _askCancel
   *
   * 上报 action:'cancel'（绝不发 ws-cancel）；本地立刻把这批题标成
   * done(cancelled) 并交还底部输入区，服务端随后推的 done(cancelled)
   * 只用于对账回显（cancelled 标记挡住取消生效前回弹的 asking）。
   *
   * 【分工】原 _showWaiting / _setAgentBusy / _startStatusPoll 由事件交给主题：
   *   'cancel' → 置忙碌 + 显示等待条；'done' → 恢复状态对账。
   */
  private cancelAsk(ask: AskView): void {
    if (!ask || !ask.callId) return;
    const jid = this.currentJid;

    this.reportAskAnswer('cancel');

    if (jid) {
      this.cancelled[jid] = ask.callId;
      this.collapsed[jid] = false;
    }
    // 【前端优先】本地立刻收尾（黄→蓝 + 卡片 done 回显），后端照常记录 cancel
    ask.status = 'done';
    ask.doneReason = 'cancelled';
    ask.cancelling = false;
    if (jid) this.map[jid] = ask;

    this.emit('cancel', ask);   // 主题：置忙碌 + 显示等待条
    this.render(ask);           // → done 回显 + 还回输入区（内部 emit change）
    this.emit('done', ask);     // 主题：后端记录回来后只做校正
  }

  /** done 回显上的 ✕：收起回显（纯 UI，不发消息）—— 原 :2289 _askDismiss */
  private dismiss(): void {
    const jid = this.currentJid;
    if (jid) {
      delete this.cancelled[jid];
      delete this.collapsed[jid];
      const cur = this.map[jid];
      if (cur && cur.status === 'done') delete this.map[jid];
    }
    this.removeCard(true);
  }

  // ========================================================================
  // 上报 / 事件 / 文案
  // ========================================================================

  /**
   * 问答卡片上报 —— 原 :2100 _reportAskAnswer
   *
   * 只上报【合法】的 answer item（有选项 / 有自由文本 / 显式跳过）：
   * 后端会拒绝空 item，前端不留空 item 就不会自找拒绝。
   *
   * action ∈ { 'save' | 'submit' | 'cancel' }；协议一字不改。
   */
  private reportAskAnswer(action: string): void {
    const jid = this.currentJid;
    const ask = jid ? this.map[jid] : null;
    if (!ask || !ask.callId) return;
    const answers = (ask.answers || []).filter(askLegalItem);
    const payload = {
      callId: ask.callId,
      action: action,
      currentIndex: Number(ask.currentIndex) || 1,
      answers: answers,
    };
    try {
      window.parent.postMessage({ type: 'ws-ask-answer', payload: payload }, '*');
    } catch (e) {
      console.warn('[AskCard] failed to report ask answer:', e);
    }
  }

  /** 广播事件（订阅者抛错不影响其它订阅者） */
  private emit(event: AskEvent, view: AskView | null): void {
    const arr = this.listeners[event];
    if (!arr || !arr.length) return;
    const snapshot = arr.slice();
    for (let i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i](view);
      } catch (e) {
        console.warn('[AskCard] listener threw:', e);
      }
    }
    if (this.debug) {
      console.log('[AskCard] emit', event, view ? view.callId : null);
    }
  }

  /** 取 ask.* 系统文案 */
  private t(key: string): string {
    return this.text.get('ask.' + key);
  }

  /** 转义 HTML（与主题 _escHtml 行为一致） */
  private esc(value: string | null | undefined): string {
    return escapeHtml(value);
  }
}
