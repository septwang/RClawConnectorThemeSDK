/**
 * Codes.ts - 协议词汇（码与状态的唯一来源）
 *
 * 【与后端的约定】后端只下发【码】，不下发文案 ——
 * 凡是给用户看的文字，一律由 SDK 按码渲染（见 SystemText.ts）。
 *
 * 因此主题里不允许再出现 'retrying' / 'failed' / 'NETWORK_ERROR' 这类裸字符串，
 * 一律用本文件导出的常量。这样后端加码 / 改语义时，只需要升级 SDK。
 *
 * 改动本文件时要同步核对后端（跨仓库无法共享代码，只能靠注释互相指认）：
 *   · 终态失败码 → 后端 src/container-runner.ts 的 KNOWN_CONTAINER_FAILURE_CODES
 *                 （外加后端自己产生的 AGENT_ERROR / NO_CONTENT / AGENT_RETRY_FAILED）
 *   · 重试码     → 容器 container/agent-runner 的 classifyLlmError()
 *   · 状态       → 后端 messages.agent_status 的取值
 *   · 推送类型   → 后端 channel.sendMessage({ type }) 的取值
 *
 * @module core/Codes
 */

// ============================================================================
// 终态失败码
// ============================================================================

/**
 * 终态失败码
 *
 * 来源：failed 终态推送的 `items[0].content`，
 *       以及状态接口 GET /api/agents/session/status 的 `failureCode`。
 */
export const FAILURE_CODES = {
  /** 模型额度不足 */
  INSUFFICIENT_BALANCE: 'INSUFFICIENT_BALANCE',
  /** 模型鉴权失败 */
  AUTH_FAILED: 'AUTH_FAILED',
  /** 请求被限流 */
  RATE_LIMITED: 'RATE_LIMITED',
  /** 模型响应超时 */
  TIMEOUT: 'TIMEOUT',
  /** 上下文超出模型上限 */
  CONTEXT_OVERFLOW: 'CONTEXT_OVERFLOW',
  /** 网络异常 */
  NETWORK_ERROR: 'NETWORK_ERROR',
  /** 模型服务端错误（5xx） */
  SERVER_ERROR: 'SERVER_ERROR',
  /** 未知失败（通用兜底） */
  AGENT_ERROR: 'AGENT_ERROR',
  /** 跑完一回合但没有产出任何内容 */
  NO_CONTENT: 'NO_CONTENT',
  /** 容器在重试途中退出（用户视角：Agent 重试失败） */
  AGENT_RETRY_FAILED: 'AGENT_RETRY_FAILED',
} as const;

/** 终态失败码字面量类型 */
export type FailureCode = (typeof FAILURE_CODES)[keyof typeof FAILURE_CODES];

// ============================================================================
// 重试码
// ============================================================================

/**
 * 重试码（"正在重试"时的原因）
 *
 * 来源：retrying 瞬时推送的 `items[0].content`（形如 `retrying 2/5 NETWORK_ERROR 8224`），
 *       以及状态接口的 `failureCode`（status = 'retrying' 时有意义）。
 */
export const RETRY_CODES = {
  /** 连不上模型服务 */
  NETWORK_ERROR: 'NETWORK_ERROR',
  /** 模型响应超时 */
  TIMEOUT: 'TIMEOUT',
  /** 被限流 */
  RATE_LIMITED: 'RATE_LIMITED',
  /** 模型服务暂时不可用 */
  SERVER_ERROR: 'SERVER_ERROR',
  /** 模型返回了空内容（软失败，容器会重试一次） */
  EMPTY_RESPONSE: 'EMPTY_RESPONSE',
  /** 未知（通用兜底） */
  AGENT_ERROR: 'AGENT_ERROR',
} as const;

/** 重试码字面量类型 */
export type RetryCode = (typeof RETRY_CODES)[keyof typeof RETRY_CODES];

// ============================================================================
// Agent 状态
// ============================================================================

/**
 * Agent 状态（状态接口的 `status` 字段，后端直接透传 messages.agent_status）
 */
export const AGENT_STATUSES = {
  /** 没有待处理消息 */
  IDLE: 'idle',
  /** 已入库、等待派发 */
  PENDING: 'pending',
  /** 正在处理（含重试成功后恢复） */
  PROCESSING: 'processing',
  /** 正在退避重试 */
  RETRYING: 'retrying',
  /** 正在等用户作答（ask_user） */
  ASKING: 'asking',
  /** 已回复 */
  ANSWERED: 'answered',
  /** 已被后续回复吸收 */
  ABSORBED: 'absorbed',
  /** 失败 */
  FAILED: 'failed',
  /** 已被用户取消 */
  CANCELLED: 'cancelled',
} as const;

/** Agent 状态字面量类型 */
export type AgentStatus = (typeof AGENT_STATUSES)[keyof typeof AGENT_STATUSES];

/**
 * 哪些状态算"Agent 占用中"
 *
 * 主题据此显示"停止"按钮、让等待条转圈。
 * 注意：retrying 也算占用中 —— 重试期间输入框不该解锁。
 */
export const BUSY_STATUSES: readonly AgentStatus[] = [
  AGENT_STATUSES.PENDING,
  AGENT_STATUSES.PROCESSING,
  AGENT_STATUSES.ASKING,
  AGENT_STATUSES.RETRYING,
];

/**
 * 判断某个状态是否算"Agent 占用中"
 *
 * @param status - 状态字符串（来自状态接口，可能是任意值）
 * @returns true 表示占用中（按钮显示停止、等待条转圈）
 */
export function isBusyStatus(status: string): boolean {
  return (BUSY_STATUSES as readonly string[]).indexOf(String(status || '')) >= 0;
}

// ============================================================================
// 推送类型
// ============================================================================

/**
 * 推送类型（后端 channel.sendMessage 的 `type`）
 *
 * 这些是"瞬时消息"：不进聊天记录、不新增历史气泡，只用于驱动界面状态。
 *
 * ★ 状态类载荷从 'failed' / 'cancelled' 起统一成 STATE 一个值 ★
 *   早期是"状态名当 type"（type:'retrying' / 'failed' / 'cancelled'），
 *   现在统一成 { type:'state', state:{ status, … } } —— 状态在 state.status 里。
 *   于是"状态"和"过程（process/thinking）"、"聊天（message）"彻底分开，不再互相借道。
 *
 * 三类状态载荷（形状见 types 里的 WSStateMessage / WSStateSnapshotMessage / AgentState）：
 *   STATE          状态一变就推（也是 state_query 的答复）→ state 是完整对象
 *   STATE_SNAPSHOT 鉴权通过后主动推一次（重连会再来）→ states 是 jid → 最小状态
 *   STATE_QUERY    客户端按需问（上行）→ 服务器用 STATE 回（点进聊天框用）
 */
export const PUSH_TYPES = {
  /** 正在重试（content = `retrying A/B CODE delayMs`）★旧格式，后端保留 ★ */
  RETRYING: 'retrying',
  /** ★状态推送（新）★ 载荷 = { type:'state', to, id?, state:{…} }，状态在 state.status */
  STATE: 'state',
  /** ★连上后的一次全量最小状态★ 载荷 = { type:'state_snapshot', states:{ jid: {status,…} } } */
  STATE_SNAPSHOT: 'state_snapshot',
  /** ★客户端按需问完整状态（上行）★ 载荷 = { type:'state_query', jid, id } */
  STATE_QUERY: 'state_query',
  /** 终态失败 ★旧格式，已并入 STATE（state.status === 'failed'）★ */
  FAILED: 'failed',
  /** 已被用户取消 ★旧格式，已并入 STATE（state.status === 'cancelled'）★ */
  CANCELLED: 'cancelled',
  /** 问答卡片（content = 题目 JSON） */
  ASK: 'ask',
  /** 取消已受理（乐观取消的确认；★是回执不是状态，保持独立★） */
  CANCEL_ACK: 'cancel-ack',
  /** ★todo 快照推送★ 载荷 = { type:'todo', to, items:[{content: JSON}] }，SDK 解析后 emit('todo') */
  TODO: 'todo',
  /** 账号主人的 Project 邀请 / 所有权转移待确认数据变化，SDK emit('project_authorizations_changed') */
  PROJECT_AUTHORIZATIONS_CHANGED: 'project_authorizations_changed',
} as const;

/** 推送类型字面量类型 */
export type PushType = (typeof PUSH_TYPES)[keyof typeof PUSH_TYPES];

// ============================================================================
// 认证码（HTTP /api/auth/* 的成功与失败）
// ============================================================================

/**
 * 认证码
 *
 * 【与后端的约定】后端 src/channels/handlers/auth.ts 只下发 `code`，
 * 不下发给用户看的文案（`message` 只用于日志排查）。
 * 文案由 SystemText 按 `auth.<CODE>` 渲染 —— 和 failure.* 同一套思路。
 *
 * 为什么拆这么细：
 *   注册要能逐条告诉用户"差哪一项"（长度 / 小写 / 大写 / 数字 / 符号），
 *   而不是笼统一句"密码太弱"。拆分后前端只认码，改文案不用动前端。
 *
 * 改动本文件时要同步核对后端 auth.ts 的所有 res.json 分支。
 */
export const AUTH_CODES = {
  // ── 成功 ────────────────────────────────────────────────
  /** 注册成功 */
  REGISTER_OK: 'REGISTER_OK',
  /** 登录成功 */
  LOGIN_OK: 'LOGIN_OK',
  /** Access Token 刷新成功 */
  REFRESH_OK: 'REFRESH_OK',
  /** 登出成功 */
  LOGOUT_OK: 'LOGOUT_OK',
  /** 取当前用户信息成功 */
  ME_OK: 'ME_OK',
  /** 是否有注册用户（首次启动判断） */
  CHECK_USERS_OK: 'CHECK_USERS_OK',
  /** 密码修改成功 */
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  /** 姓名修改成功 */
  NAME_UPDATED: 'NAME_UPDATED',

  // ── 表单校验 ────────────────────────────────────────────
  /** 邮箱或密码为空 */
  AUTH_FIELDS_REQUIRED: 'AUTH_FIELDS_REQUIRED',
  /** 邮箱格式不合法 */
  EMAIL_INVALID: 'EMAIL_INVALID',
  /** 邮箱已被注册 */
  EMAIL_EXISTS: 'EMAIL_EXISTS',
  /** 姓名为空 */
  AUTH_NAME_REQUIRED: 'AUTH_NAME_REQUIRED',
  /** 姓名超过最大长度 */
  AUTH_NAME_TOO_LONG: 'AUTH_NAME_TOO_LONG',

  // ── 密码强度（逐条给出，便于明确提示）─────────────────────
  /** 不足最小长度 */
  PASSWORD_TOO_SHORT: 'PASSWORD_TOO_SHORT',
  /** 缺小写字母 */
  PASSWORD_NEED_LOWER: 'PASSWORD_NEED_LOWER',
  /** 缺大写字母 */
  PASSWORD_NEED_UPPER: 'PASSWORD_NEED_UPPER',
  /** 缺数字 */
  PASSWORD_NEED_DIGIT: 'PASSWORD_NEED_DIGIT',
  /** 缺符号 */
  PASSWORD_NEED_SYMBOL: 'PASSWORD_NEED_SYMBOL',

  // ── 改密 ────────────────────────────────────────────────
  /** 旧密码不正确 */
  PASSWORD_OLD_WRONG: 'PASSWORD_OLD_WRONG',
  /** 新密码与旧密码相同 */
  PASSWORD_SAME_AS_OLD: 'PASSWORD_SAME_AS_OLD',
  /** 两次输入不一致（前端本地校验，保留码以便统一）*/
  PASSWORD_MISMATCH: 'PASSWORD_MISMATCH',
  /** 写入失败 */
  PASSWORD_UPDATE_FAILED: 'PASSWORD_UPDATE_FAILED',

  // ── 登录态 ──────────────────────────────────────────────
  /** 账号或密码不正确 */
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  /** 账号已锁定（附 remainingSeconds）*/
  AUTH_ACCOUNT_LOCKED: 'AUTH_ACCOUNT_LOCKED',
  /** 未登录 / token 无效或过期 */
  AUTH_UNAUTHENTICATED: 'AUTH_UNAUTHENTICATED',
  /** 用户不存在 */
  AUTH_USER_NOT_FOUND: 'AUTH_USER_NOT_FOUND',
  /** 账号还没激活：必须先登录中台改掉初始密码 */
  AUTH_NOT_ACTIVATED: 'AUTH_NOT_ACTIVATED',

  // ── Refresh Token ───────────────────────────────────────
  /** 请求里没带 refresh token */
  REFRESH_TOKEN_MISSING: 'REFRESH_TOKEN_MISSING',
  /** refresh token 无效或已过期 */
  REFRESH_TOKEN_INVALID: 'REFRESH_TOKEN_INVALID',

  // ── 兜底 ────────────────────────────────────────────────
  /** 认不出的码（网络层失败、路由不存在等）*/
  AUTH_UNKNOWN: 'AUTH_UNKNOWN',
} as const;

/** 认证码字面量类型 */
export type AuthCode = (typeof AUTH_CODES)[keyof typeof AUTH_CODES];

// ============================================================================
// 删除 Agent 的错误码
// ============================================================================

/**
 * 删除 Agent 时后端可能返回的错误码
 *
 * 来源：DELETE /api/agents/delete 的响应体 `{ error: '<CODE>' }`
 *       后端不允许下发文案，主题拿这里的码去 SystemText 取文字（中英由 SDK 管）
 */
export const DELETE_ERROR_CODES = {
  /** Agent 仍是项目 owner / manager / editor，需先处理项目关系（后端返回 409） */
  PROJECT_MEMBER_CANNOT_DELETE: 'PROJECT_MEMBER_CANNOT_DELETE',
  /** 主 Agent 不允许删除（后端 registered_groups.is_main = 1 时返回 403） */
  MAIN_AGENT_CANNOT_DELETE: 'MAIN_AGENT_CANNOT_DELETE',
} as const;

// ============================================================================
// Agent 注册（唤醒）阶段码
// ============================================================================

/**
 * 分步注册（唤醒）的阶段码
 *
 * 来源：POST /api/agents/register-step 响应体的 `code` 字段
 *       （后端 src/channels/handlers/agents/manageAgent/registerStep.ts）
 *
 * 后端只发码、不发文案；这三句人话在 SystemText.ts 的 awaken.*
 */
export const AWAKEN_CODES = {
  /** Phase 1：目录和配置文件已创建 */
  INIT: 'AWAKEN_INIT',
  /** Phase 2：向量库初始化完成 */
  INIT_TABLES: 'AWAKEN_INIT_TABLES',
  /** Phase 3：Agent 注册完成 */
  FINALIZE: 'AWAKEN_FINALIZE',
} as const;

/** 唤醒阶段码字面量类型 */
export type AwakenCode = (typeof AWAKEN_CODES)[keyof typeof AWAKEN_CODES];
