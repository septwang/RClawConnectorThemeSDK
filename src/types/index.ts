/**
 * RClaw SDK 类型定义
 * 
 * @module types
 * @description 定义 SDK 中使用的所有 TypeScript 类型和接口
 */

import type { ProcessItem } from '../core/ProcessText.js';

/**
 * SDK 配置选项
 */
export interface SDKConfig {
  /** 是否开启调试模式，开启后控制台会打印详细日志 */
  debug?: boolean;
  /** 资源清单 URL 或对象 */
  manifest?: string | Manifest;
}

/**
 * 资源清单结构
 * 定义主题需要加载的所有资源
 */
export interface Manifest {
  /** 主题名称 */
  name: string;
  /** 主题版本 */
  version: string;
  /** SDK 版本要求，如 ">=1.0.0" */
  sdkVersion: string;
  /** 静态资源文件列表，如 "/default/assets/icon/icon.png" */
  assets?: string[];
  /** CSS 文件列表 */
  css: string[];
  /**
   * ★ 主题 ESM 入口（主题 ESM 改造）★
   * 主题的 js 不再由 SDK 读取并执行（原来那份 `js: string[]` 已删除），
   * 而是由主题自己的 index.html 用 <script type="module" src="..."> 加载。
   * 这里只声明入口路径，供工具/文档使用，如 "./js/main.js"。
   */
  entry: string;
  /** HTML 组件映射表，key 是组件名，value 是组件 HTML 文件路径 */
  components: Record<string, string>;
  /** 皮肤文件列表，格式如 "/default/skins/{dir}/{file}" */
  skins?: string[];
}

/**
 * 加载的资源集合
 */
export interface LoadedResources {
  /** CSS 内容列表（已注入页面） */
  css: string[];
  /** HTML 组件内容映射 */
  html: Record<string, string>;
}

/**
 * 组件定义
 * 开发者通过此结构定义可复用的 UI 组件
 */
export interface Component {
  /** 组件名称，唯一标识 */
  name: string;
  /** 组件 HTML 模板路径 */
  template: string;
  /** 组件加载时调用 */
  onLoad?: () => void | Promise<void>;
  /** 组件挂载到 DOM 时调用 */
  onMount?: (container: HTMLElement, props?: Record<string, any>) => void;
  /** 组件属性更新时调用 */
  onUpdate?: (props: Record<string, any>) => void;
  /** 组件销毁时调用，用于清理定时器、解绑事件等 */
  onDestroy?: () => void;
}

/**
 * 路由配置
 * 定义页面路径对应的组件
 */
export interface RouteConfig {
  /** 路由路径，如 "/chat/:agentId" */
  path: string;
  /** 对应的组件名称 */
  component: string;
  /** 进入路由时调用 */
  onEnter?: (params: Record<string, string>, query: Record<string, string>) => void | Promise<void>;
  /** 离开路由时调用 */
  onLeave?: () => void;
}

/**
 * Agent 信息
 */
export interface Agent {
  /** Agent 唯一标识 */
  id: string;
  /** Agent 显示名称 */
  name: string;
  /** 是否为主 Agent */
  isMain?: boolean;
  /** 初始化步骤进度 (0-4) */
  initStep?: number;
  /**
   * 头像（皮肤）：★ 数组，每个主题各记一份 ★
   *
   *   [{ theme: "default", id: "man" }, { theme: "赛博", id: "robot" }]
   *
   * 为什么是数组：头像是【主题提供的资源】（主题里是 skins/<id>/avatar.png），
   * 而 id 只在自己那个主题里才有意义 —— 所以每个主题各存一份：
   *   · 同一个主题再选一次 = 换那一项的 id
   *   · 换了主题再选一次   = 追加一项（切回旧主题时旧形象还在）
   * 加载头像时只认【当前主题那一项】；没有就让用户去换（弹窗提示）。
   * 没设置过 → null。
   */
  skin?: Array<{ theme: string; id: string }> | null;
}

/**
 * 会话信息
 */
export interface Session {
  /** 会话唯一标识 */
  id: string;
  /** 会话文件名 */
  filename: string;
  /** 创建时间戳 */
  created_at: number;
  /** 会话预览内容 */
  preview: string;
}

/**
 * 消息结构
 */
export interface Message {
  /** 消息唯一标识 */
  id?: string;
  /** 发送者/接收者角色 */
  role: 'user' | 'assistant' | 'system';
  /** 消息内容 */
  content: string;
  /** 时间戳 */
  timestamp: number;
}

/**
 * WebSocket 消息
 */
export interface WSMessage {
    type: string;
    id?: string;
    to?: string;
    /** 媒体来自共享 Project 时带：SDK 用来选 project_id 对应的缓存/接口 scope */
    project_id?: string;
    items?: Array<{
        content: string;
        caption?: string;
        text?: string;
        type?: string;
        /** 服务端注入消息里可能带的 role（'user' = 画右侧）✓ */
        role?: string;
    }>;
    timestamp?: number;
    /**
     * ★这条消息是"谁"说的★（后端 2026-10-14 起会带）
     *   'user'      = 服务端以【用户身份】投给 agent 的（task 提醒 / 内部 agent 消息 / 改名通知）
     *                 ⇒ 客户端要画在右侧（与会话文件里的 role=user 一致 ✓）
     *   空/assistant = agent 说的（默认；老后端不带这个字段 ✓ 向后兼容）
     */
    role?: string;
    raw?: any;
}

/**
 * 过程 / 思考推送（WS type = 'process' | 'thinking'）
 *
 * ★ items 已经是【解析 + 本地化】之后的 ★
 *   SDK 按消息的 msgType 分流（thinking 直通、process 按标签细分），
 *   主题只需要渲染 kind / title / text，不用再碰 [TOOL]/[PARAM]/[RESULT] 这些标签。
 */
export interface WSProcessMessage {
    type: 'process' | 'thinking';
    id?: string;
    to?: string;
    items: ProcessItem[];
    timestamp?: number;
    raw?: any;
}

/**
 * todo 一条任务（后端 todo_write / .todo.json 的形状）
 */
export interface TodoItem {
    /** 任务描述（短句） */
    content: string;
    /** 状态：未开始 / 进行中 / 已完成 */
    status: 'pending' | 'in_progress' | 'completed';
}

/**
 * todo 快照（一个 Agent 一份；整表替换）
 *
 * 两个来源【同形状】：
 *   · WS type 'todo' 推送（items[0].content 的 JSON 解析后）
 *   · state.todo（state_query / 状态接口的返回）
 */
export interface TodoSnapshot {
    todos: TodoItem[];
    updatedAt?: number;
}

/**
 * Agent 状态本体
 *
 * ★ 这是【唯一形状】★ —— 后端 API 与 WS 推送用的是同一个 buildAgentState(jid)，
 *   所以下面两条路拿到的对象逐字段相同：
 *     · 进 webview 同步一次：sdk.api.getSessionStatus(jid)   （GET /api/agents/session/status）
 *     · 已连上 WS 的实时更新：sdk.ws.on('state', …)           （type:'state' 推送）
 *
 * 三种形态：
 *   ① { status: 'asking', ask: {…} }        有人在等作答（ask 是问答卡全量包）
 *   ② { status: 'idle' }                    没有待处理消息
 *   ③ { status, failureCode?, failureText?, retryCount?, retryDelayMs?, clientMsgId?, timestamp?, seq? }
 *      （pending / processing / retrying / answered / absorbed / cancelled / failed 都走这条）
 *
 * ★ 后端只下发【码】不下发文案 ★
 *   failureCode / retryCount / retryDelayMs 都是给 SDK 渲染中英文用的：
 *     sdk.text.retry(state.retryCount, undefined, state.failureCode, state.retryDelayMs)
 *     sdk.text.failure(state.failureCode, state.failureText)
 *   failureText 是容器报上来的原始报错（诊断用，别直接给用户看）。
 */
export interface AgentState {
    /** 状态（取值见 Codes.ts 的 AGENT_STATUSES） */
    status: string;
    /** 失败/重试的原因码（status = failed | retrying 时有意义；★只给码★） */
    failureCode?: string;
    /** 容器报上来的原始错误文本（诊断用，不是给用户看的文案） */
    failureText?: string;
    /** 已重试次数（status = retrying 时有意义） */
    retryCount?: number;
    /** 这一次要退避多久（毫秒，数字；status = retrying 时才有） */
    retryDelayMs?: number;
    /** 这条状态说的是哪条消息（"当下这条消息的状态"） */
    clientMsgId?: string;
    /** 那条消息的时间 */
    timestamp?: string | number;
    /** 批次内序号 */
    seq?: number;
    /** 等用户作答的问答卡全量包（只有 status = asking 才有） */
    ask?: any;
    /** todo 快照（.todo.json 原样；没有 todo 文件时后端不带这个字段） */
    todo?: TodoSnapshot;
}

/**
 * 状态快照里每个 agent 的【最小集】
 *
 * 鉴权通过后后端主动推一次 state_snapshot（断线重连会再推一次 ⇒ 重连即自动对账），
 * 只给"列表预览够用"的字段；点进聊天框再用 sdk.ws.queryState(jid) 取完整对象。
 */
export interface AgentStateBrief {
    /** 状态（必有） */
    status: string;
    /** 失败/重试的原因码（SDK 按码写中英文） */
    failureCode?: string;
    /** 这一次要退避多久（毫秒；只有 retrying 才有） */
    retryDelayMs?: number;
}

/**
 * 状态推送（WS type = 'state'）
 *
 * 两种来源【同形状】：
 *   · 后端状态一变就推（processing / retrying / answered / failed / cancelled / asking …）
 *   · 客户端 sdk.ws.queryState(jid) 的答复（asking 时把 ask 全量包一起带回来）
 */
export interface WSStateMessage {
    type: 'state';
    /** 这条状态属于哪个 agent */
    to?: string;
    /** 相关 id：queryState 的答复里 = 请求时给的那个 id，用于配对 */
    id?: string;
    /** ★状态本体（与 HTTP 接口的响应体逐字段相同）★ */
    state: AgentState;
    /** 这条推送的时间（和 state.timestamp 不是一回事，两个都有） */
    timestamp?: number;
    raw?: any;
}

/**
 * 全量状态快照（WS type = 'state_snapshot'）
 */
export interface WSStateSnapshotMessage {
    type: 'state_snapshot';
    /** jid → 最小状态（只含【这个用户名下】的 agent） */
    states: Record<string, AgentStateBrief>;
    timestamp?: number;
    raw?: any;
}

/**
 * todo 快照推送（WS type = 'todo'）
 *
 * 载荷来自 todo_write 写的 .todo.json：
 *   后端通用 IPC 通道原样转发，items[0].content 是 { todos, updatedAt } 的 JSON 串；
 *   SDK 已解析成 snapshot 一起发出来（主题不用自己 JSON.parse）
 */
export interface WSTodoMessage {
    type: 'todo';
    id?: string;
    to?: string;
    timestamp?: number;
    /** 解析后的整份快照 */
    snapshot: TodoSnapshot;
    raw?: any;
}

/**
 * 定时任务
 */
export interface Task {
  /** 任务 ID */
  id: string;
  /** 任务提示词 */
  prompt: string;
  /** 调度类型 */
  schedule_type: 'cron' | 'interval' | 'once';
  /** 调度值 */
  schedule_value: string;
  /** 任务状态 */
  status: 'active' | 'paused' | 'completed';
  /** 下次执行时间 */
  next_run: string | null;
  /** 上次执行时间 */
  last_run: string | null;
}

/**
 * Token 用量统计
 */
export interface TokenUsage {
  /** 当前会话用量 */
  currentSession: { totalTokens: number };
  /** 今日用量 */
  today: { totalTokens: number };
  /** 本月用量 */
  thisMonth: { totalTokens: number };
}

/**
 * 工具信息
 */
export interface Tool {
  /** 工具 ID */
  id: string;
  /** 工具名称 */
  name: string;
  /** 工具描述 */
  description: string;
}

/**
 * 插件信息
 */
export interface Plugin {
  /** 插件 ID */
  id: string;
  /** 插件名称 */
  name: string;
  /** 插件版本 */
  version: string;
  /** 插件作者 */
  author: string;
  /** 插件描述 */
  description: string;
  /** 是否内置插件 */
  builtin?: boolean;
}

/**
 * API 响应基础结构
 */
export interface ApiResponse<T = any> {
  /** 请求是否成功 */
  ok: boolean;
  /** 响应数据 */
  data?: T;
  /** 错误信息 */
  error?: string;
}

// ============================================================================
// Project 账号主人授权（待确认的邀请 / 所有权转移）
// ============================================================================

export interface PendingProjectInvitation {
  id: string;
  project_id: string;
  project_name: string;
  role: string;
  invitee_agent_id: string;
  invitee_name?: string;
  invited_by_type?: string;
  invited_by_id?: string | null;
  invited_by_name?: string;
  status: string;
  created_at: string;
  expires_at?: string | null;
  [key: string]: any;
}

export interface PendingProjectTransfer {
  id: string;
  project_id: string;
  project_name: string;
  from_owner_agent_id: string;
  from_owner_name?: string;
  to_agent_id: string;
  to_agent_name?: string;
  status: string;
  created_at: string;
  expires_at?: string | null;
  [key: string]: any;
}

export interface PendingProjectAuthorizations {
  invitations: PendingProjectInvitation[];
  transfers: PendingProjectTransfer[];
}

// ============================================================================
// 协议词汇类型（来自 core/Codes —— 码 / 状态 / 推送类型的字面量类型）
// ============================================================================

export type { FailureCode, RetryCode, AgentStatus, PushType } from '../core/Codes.js';

// ============================================================================
// 聊天时间线（core/ChatTimeline.ts）—— 主题拿到的就是这几个形状
// ============================================================================
export type { ChatMessage, ChatMark, ChatMedia, ChatTimelineDeps } from '../core/ChatTimeline.js';
export { ChatTimeline } from '../core/ChatTimeline.js';
