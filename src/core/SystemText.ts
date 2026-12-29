/**
 * SystemText.ts - 系统文案（中英文）
 *
 * 【定位】凡是"系统在说话"的文字都放这里（失败原因 / 重试进度 / 状态 / 气泡标记），
 * 统称【系统文案】。它属于协议层，不属于主题 ——
 * 因为后端只下发【码】，翻译必须由 SDK 完成。
 *
 * 【与主题的分工】
 *   SDK   ：这句话【怎么说】（'模型额度不足，请充值后重试' / 'Model quota exhausted…'）
 *   主题  ：这句话【放哪、长什么样】（塞进哪个 DOM、什么颜色、什么时机显示）
 *
 * 【两条硬规则】
 *   1. 任何语言缺词条 → 回落中文，绝不返回空串、更不返回 key 本身
 *   2. 语序问题交给模板（{attempt} / {max} / {reason} / {seconds} / {raw}），
 *      绝不拼接字符串 —— 中英语序不同，拼接必然有一个语言别扭
 *
 * 【语言来源】优先级：
 *   setLocale() 显式设置 → <body data-lang> → navigator.language → 'zh'
 *
 * @module core/SystemText
 */

import type { AgentStatus } from './Codes.js';

/** 支持的语言 */
export type Locale = 'zh' | 'en';

/** 一份字典（key → 文案） */
type Dict = Record<string, string>;

// ============================================================================
// 字典
// ============================================================================

/**
 * 全部系统文案（zh / en 的 key 必须完全一致）
 *
 * key 的命名空间：failure.* / retryReason.* / template.* / status.* / bubble.*
 * 外面用 sdk.text.get('bubble.failedTitle') 这种带命名空间的方式取。
 */
const DICT: Record<Locale, Dict> = {
  zh: {
    // ── 终态失败码（怎么解决）──────────────────────────────
    'delete.MAIN_AGENT_CANNOT_DELETE': '主 Agent 不能删除',
    'delete.PROJECT_MEMBER_CANNOT_DELETE': '该 Agent 仍是项目 owner 或项目成员，请先转移项目所有权或将其移出项目后再删除',
'failure.INSUFFICIENT_BALANCE': '模型额度不足，请充值后重试',
    'failure.AUTH_FAILED': '模型鉴权失败，请检查密钥配置',
    'failure.RATE_LIMITED': '请求过于频繁，请稍后重试',
    'failure.TIMEOUT': '模型响应超时，请重试',
    'failure.CONTEXT_OVERFLOW': '上下文超出模型上限，请精简后重试',
    'failure.NETWORK_ERROR': '网络异常，请检查连接',
    'failure.SERVER_ERROR': '模型服务暂时不可用，请稍后重试',
    'failure.AGENT_ERROR': '模型调用失败',
    'failure.NO_CONTENT': '模型没有返回任何内容',
    'failure.AGENT_RETRY_FAILED': 'Agent 重试失败',

    // ── 重试码（现在发生了什么）────────────────────────────
    'retryReason.NETWORK_ERROR': '连不上模型服务',
    'retryReason.TIMEOUT': '模型响应超时',
    'retryReason.RATE_LIMITED': '请求被限流',
    'retryReason.SERVER_ERROR': '模型服务暂时不可用',
    'retryReason.EMPTY_RESPONSE': '模型返回了空内容',
    'retryReason.AGENT_ERROR': '模型调用失败',

    // ── 认证码（auth.*）────────────────────────────────────
    'auth.AUTH_FIELDS_REQUIRED': '请填写邮箱和密码',
    'auth.AUTH_NAME_REQUIRED': '请填写姓名',
    'auth.AUTH_NAME_TOO_LONG': '姓名不能超过 50 个字符',
    'auth.NAME_UPDATED': '姓名已保存',
    'auth.EMAIL_INVALID': '邮箱格式不正确',
    'auth.EMAIL_EXISTS': '该邮箱已注册，请直接登录',
    'auth.PASSWORD_TOO_SHORT': '密码至少 8 位',
    'auth.PASSWORD_NEED_LOWER': '密码需包含小写字母',
    'auth.PASSWORD_NEED_UPPER': '密码需包含大写字母',
    'auth.PASSWORD_NEED_DIGIT': '密码需包含数字',
    'auth.PASSWORD_NEED_SYMBOL': '密码需包含符号（如 !@#$%）',
    'auth.PASSWORD_OLD_WRONG': '当前密码不正确',
    'auth.PASSWORD_SAME_AS_OLD': '新密码不能和当前密码相同',
    'auth.PASSWORD_MISMATCH': '两次输入的新密码不一致',
    'auth.PASSWORD_UPDATE_FAILED': '密码更新失败，请重试',
    // 成功码。★ 这个必须要有 ★
    //   主题改密码成功后调的就是 auth('PASSWORD_CHANGED') 取文案；
    //   字典里没有这个码时 auth() 会兜底成 auth.AUTH_UNKNOWN（"操作失败，请重试"）——
    //   结果就是"密码改成功了，提示却说操作失败"（2026-10 实测踩到）。
    //   后端 auth.ts 成功时返回的正是这个码：ok(res, 'PASSWORD_CHANGED')。
    'auth.PASSWORD_CHANGED': '密码已修改',
    'auth.AUTH_INVALID_CREDENTIALS': '邮箱或密码不正确',
    'auth.AUTH_NOT_ACTIVATED': '请先登录中台完成首次激活（修改初始密码）',
    'auth.AUTH_ACCOUNT_LOCKED': '账号已锁定，请 {remainingSeconds} 秒后再试',
    'auth.AUTH_UNAUTHENTICATED': '登录已失效，请重新登录',
    'auth.AUTH_USER_NOT_FOUND': '账号不存在',
    'auth.REFRESH_TOKEN_MISSING': '缺少登录凭证，请重新登录',
    'auth.REFRESH_TOKEN_INVALID': '登录凭证已过期，请重新登录',
    'auth.AUTH_UNKNOWN': '操作失败，请重试',

    // ── 模板 ────────────────────────────────────────────
    'template.failureWithRaw': '{reason}（原始错误：{raw}）',
    'template.failureFallback': 'Agent 处理失败',

    'template.retryWithCountSeconds': '{reason}，正在重试 {attempt}/{max}（约 {seconds} 秒后）',
    'template.retryWithCount': '{reason}，正在重试 {attempt}/{max}',
    'template.retryWithNth': '{reason}，正在重试（第 {attempt} 次）',
    'template.retryWithSeconds': '{reason}，正在重试（约 {seconds} 秒后）',
    'template.retryReasonOnly': '{reason}，正在重试',
    'template.retryPlainWithCount': '重试中 {attempt}/{max}',
    'template.retryPlainNth': '重试中（第 {attempt} 次）',
    'template.retryPlain': '重试中',

    // ── 状态 / 等待区 ───────────────────────────────────
    'status.processing': '正在处理',

    'status.asking': '请您回复',
    'status.sending': '发送中',
    'status.sendingWithFiles': '发送中 {i}/{n} 文件 · {ci}/{ct}',
    'status.sendingWithChunks': '发送中 {ci}/{ct}',

    // ── 连接状态 ────────────────────────────────────────
    // 外壳只负责报状态（connected / online 两个布尔），文案放在这里由主题取：
    //   sdk.text.get('connection.reconnecting')
    // ★ 这几个键曾经写在外壳的字典里，但外壳字典里压根没有，t() 缺失时返回 key
    //   本身，于是主题收到的是字符串 "connection.reconnecting"。统一收进 SDK，
    //   只留这一份，避免两边各存一份再漂移。
    'connection.reconnecting': '连接已断开，正在重连…',
    'connection.no_network': '网络不可用，请检查网络连接',
    'connection.reconnected': '已重新连接',
    'connection.wait_reconnect': '正在重连，请稍候',
    // 断线期间点了被拦下的按钮时的提示（重连时主题会把按钮全锁掉）
    'connection.blocked': '无法连接到服务器，请检查网络连接或退回到实例。',

    // ── 气泡标记 ────────────────────────────────────────
    'bubble.failedMark': '!',
    'bubble.failedTitle': '发送失败，点此重发',
    'bubble.cancelledMark': '已被用户取消',

    // ── 问答卡（ask_user）────────────────────────────────
    'ask.expand': '展开',
    'ask.collapse': '收起',
    'ask.cancel': '取消作答',
    'ask.close': '关闭',
    'ask.recommended': '推荐',
    'ask.customPlaceholder': '输入你的答案',
    'ask.skip': '跳过',
    'ask.submit': '提交',
    'ask.next': '下一题',
    'ask.prev': '上一题',
    'ask.listSeparator': '、',

    // 结算徽标
    'ask.done.submitted': '已提交',
    'ask.done.cancelled': '已取消',
    'ask.done.timeout': '已超时',

    // 只读回显（done）的每条结果
    'ask.result.picked': '你选了 {labels}',
    'ask.result.pickedWithCustom': '你选了 {labels}（自由文本：{custom}）',
    'ask.result.custom': '自由文本：{custom}',
    'ask.result.timeout': '未作答（超时按跳过处理）',
    'ask.result.skipped': '跳过',

    // ── todo 计划面板 ───────────────────────────────────
    // ── Project 账号主人授权卡片 ─────────────────────────
    'projectAuth.title': '项目授权',
    'projectAuth.inboxTitle': '通知',
    'projectAuth.dotLegendTitle': '圆点含义',
    'projectAuth.empty': '暂无通知',
    'projectAuth.close': '关闭',
    'projectAuth.prev': '上一项',
    'projectAuth.next': '下一项',
    'projectAuth.swipeHint': '左右滑动切换',
    'projectAuth.pendingCount': '{count} 项待确认',
    'projectAuth.invitation': '加入邀请',
    'projectAuth.transfer': '所有权转移',
    'projectAuth.invitationBody': '{inviter} 邀请你的 Agent「{agent}」以{role}身份加入项目。',
    'projectAuth.transferBody': '{from} 希望将项目所有权转移给你的 Agent「{to}」。',
    'projectAuth.accept': '接受',
    'projectAuth.decline': '拒绝',
    'projectAuth.processing': '处理中…',
    'projectAuth.error': '操作失败，请稍后重试',
    'projectAuth.loadError': '授权信息加载失败',
    'projectAuth.expires': '{time} 到期',
    'projectAuth.untitled': '未命名项目',
    'projectAuth.unknownAgent': '未知 Agent',
    'projectAuth.role.manager': '管理员',
    'projectAuth.role.editor': '编辑者',
    'projectAuth.role.viewer': '查看者',
    'projectAuth.role.owner': '负责人',
    'inviteAuth.title': '注册邀请码授权',
    'inviteAuth.pendingCount': '{count} 项待确认',
    'inviteAuth.kind.create': '生成邀请码',
    'inviteAuth.kind.revoke': '撤销邀请码',
    'inviteAuth.fromAccount': '请求账号：{account}',
    'inviteAuth.fromAgent': '申请 Agent：{agent}',
    'inviteAuth.note': '备注：{note}',
    'inviteAuth.noNote': '无备注',
    'inviteAuth.createHint': '同意后生成一次性注册邀请码，24 小时内有效。',
    'inviteAuth.revokeHint': '同意后立即撤销这个邀请码。',
    'inviteAuth.revokeTarget': '目标邀请码：{id}',
    'inviteAuth.accept': '同意',
    'inviteAuth.decline': '拒绝',
    'inviteAuth.processing': '处理中…',
    'inviteAuth.error': '操作失败，请稍后重试',
    'inviteAuth.unknownAccount': '未知账号',
    'inviteAuth.unknownAgent': '未知 Agent',
    'inviteAuth.requestedAt': '申请时间 {time}',
    'inviteAuth.loadError': '授权信息加载失败',

    // ── Project 只读工作区 ───────────────────────────────
    'projectWorkspace.title': '工作区',
    'projectWorkspace.launcher': '工作区',
    'projectWorkspace.subtitle': '只读展示',
    'projectWorkspace.projects': '项目',
    'projectWorkspace.refresh': '刷新',
    'projectWorkspace.close': '关闭',
    'projectWorkspace.searchPlaceholder': '搜索项目',
    'projectWorkspace.count': '{count} 个项目',
    'projectWorkspace.loading': '加载中…',
    'projectWorkspace.loadFailed': '加载失败',
    'projectWorkspace.retry': '重试',
    'projectWorkspace.emptyTitle': '当前 Agent 还没有可查看的项目',
    'projectWorkspace.emptyHint': '在聊天里让 Agent 创建或加入 Project 后，会显示在这里。',
    'projectWorkspace.noSelection': '从左侧选择一个项目查看详情',
    'projectWorkspace.owner': '负责人',
    'projectWorkspace.yourRole': '你的角色',
    'projectWorkspace.members': '成员',
    'projectWorkspace.progress': '项目进度',
    'projectWorkspace.milestones': '里程碑',
    'projectWorkspace.milestoneCount': '{count} 个里程碑',
    'projectWorkspace.noMilestones': '还没有里程碑',
    'projectWorkspace.assignments': '任务项',
    'projectWorkspace.backlog': '未挂里程碑',
    'projectWorkspace.unassigned': '未分配',
    'projectWorkspace.noAssignments': '暂无任务项',
    'projectWorkspace.noMembers': '暂无成员',
    'projectWorkspace.updatedAt': '更新于 {time}',
    'projectWorkspace.createdAt': '创建于 {time}',
    'projectWorkspace.progressValue': '{done}/{total} 已完成',
    'projectWorkspace.noDescription': '暂无描述',
    'projectWorkspace.readOnlyBadge': '只读',
    'projectWorkspace.delete': '删除项目',
    'projectWorkspace.deleteTitle': '删除项目？',
    'projectWorkspace.deleteBody': '确认删除《{name}》？删除后项目会从项目列表和 Agent 搜索中消失，且无法恢复；项目文件会保留归档。',
    'projectWorkspace.deleteCancel': '取消',
    'projectWorkspace.deleteConfirm': '确认删除',
    'projectWorkspace.deleting': '正在删除…',
    'projectWorkspace.deleteFailed': '删除失败，请稍后重试',
    'projectWorkspace.searchNoResult': '没有匹配的项目',
    'projectWorkspace.status.active': '进行中',
    'projectWorkspace.status.paused': '已暂停',
    'projectWorkspace.status.completed': '已完成',
    'projectWorkspace.status.archived': '已归档',
    'projectWorkspace.milestone.pending': '待开始',
    'projectWorkspace.milestone.in_progress': '进行中',
    'projectWorkspace.milestone.completed': '已完成',
    'projectWorkspace.milestone.skipped': '已跳过',
    'projectWorkspace.assignment.pending': '待处理',
    'projectWorkspace.assignment.in_progress': '进行中',
    'projectWorkspace.assignment.blocked': '阻塞',
    'projectWorkspace.assignment.completed': '已完成',
    'projectWorkspace.assignment.cancelled': '已取消',
    'projectWorkspace.tab.start': '开始',
    'projectWorkspace.tab.files': '文件',
    'projectWorkspace.tab.browser': '浏览器',
    'projectWorkspace.tab.schedule': '定时任务',
    'projectWorkspace.newBrowserTab': '新建浏览器标签页',
    'projectWorkspace.newTab': '新标签页',
    'projectWorkspace.closeTab': '关闭标签页',
    'projectWorkspace.guide.projects': '项目',
    'projectWorkspace.guide.projectsDesc': '查看项目与项目进度',
    'projectWorkspace.guide.files': '文件',
    'projectWorkspace.guide.filesDesc': '浏览工作区文件',
    'projectWorkspace.guide.schedule': '定时任务',
    'projectWorkspace.guide.scheduleDesc': '查看已设定的定时任务',
    'projectWorkspace.guide.browser': '浏览器',
    'projectWorkspace.guide.browserDesc': '浏览网页',
    'projectWorkspace.schedule.title': '定时任务',
    'projectWorkspace.schedule.empty': '还没有定时任务',
    'projectWorkspace.schedule.emptyHint': '在聊天里让 Agent 设置定时任务后，会显示在这里。',
    'projectWorkspace.schedule.loadFailed': '定时任务加载失败',
    'projectWorkspace.schedule.status.active': '已启用',
    'projectWorkspace.schedule.status.paused': '已暂停',
    'projectWorkspace.schedule.status.completed': '已完成',
    'projectWorkspace.schedule.type.cron': '重复',
    'projectWorkspace.schedule.type.interval': '间隔',
    'projectWorkspace.schedule.type.once': '一次',
    'projectWorkspace.schedule.nextRun': '下次执行 {time}',
    'projectWorkspace.schedule.lastRun': '上次执行 {time}',
    'projectWorkspace.schedule.notScheduled': '未安排下次执行',
    'projectWorkspace.schedule.neverRun': '尚未执行',
    'projectWorkspace.schedule.count': '{count} 个定时任务',
    'projectWorkspace.schedule.filterLabel': '按状态筛选定时任务',
    'projectWorkspace.schedule.filter.all': '全部',
    'projectWorkspace.schedule.filter.active': '进行中',
    'projectWorkspace.schedule.filter.paused': '暂停',
    'projectWorkspace.schedule.filter.completed': '已完成',
    'projectWorkspace.schedule.filterEmpty': '没有符合条件的定时任务',
    'projectWorkspace.schedule.sortAsc': '最早优先',
    'projectWorkspace.schedule.sortDesc': '最晚优先',
    'projectWorkspace.list.collapse': '收起列表',
    'projectWorkspace.list.expand': '展开列表',
    'projectWorkspace.files.empty': '这个目录是空的',
    'projectWorkspace.files.loadFailed': '文件加载失败',
    'projectWorkspace.files.previewEmpty': '从「文件」标签选择文件',
    'projectWorkspace.files.save': '保存',
    'projectWorkspace.files.searchPlaceholder': '搜索文件',
    'projectWorkspace.files.searchNoResult': '没有匹配的文件',
    'projectWorkspace.files.previewLoading': '正在打开文件…',
    'projectWorkspace.files.sourceMode': '源码',
    'projectWorkspace.files.renderedMode': '排版',
    'projectWorkspace.files.previewFailed': '无法预览这个文件',
    'projectWorkspace.files.tooLarge': '文件太大，无法预览',
    'projectWorkspace.files.selectProject': '先在「项目」里选择一个项目',
    'projectWorkspace.files.chooseProjectTitle': '选择项目',
    'projectWorkspace.files.chooseProjectHint': '选择项目后查看其中的文件',
    'projectWorkspace.files.backToProjects': '项目列表',
    'projectWorkspace.files.root': '项目文件',
    'projectWorkspace.files.up': '返回上一级',
    'projectWorkspace.files.binary': '这种文件暂不支持预览',
    'projectWorkspace.files.source.project': '项目文件',
    'projectWorkspace.files.source.agent': 'Agent 文件',
    'projectWorkspace.browser.placeholder': '输入 HTTP(S) 地址',
    'projectWorkspace.browser.open': '打开',
    'projectWorkspace.browser.external': '在系统浏览器中打开',
    'projectWorkspace.browser.emptyTitle': '输入 HTTP(S) 地址开始浏览',
    'projectWorkspace.browser.emptyHint': '',
    'projectWorkspace.browser.back': '后退',
    'projectWorkspace.browser.forward': '前进',
    'projectWorkspace.browser.reload': '刷新',
    'projectWorkspace.browser.loading': '正在打开网页…',
    'projectWorkspace.browser.failed': '网页打开失败',
    'projectWorkspace.browser.invalidUrl': '请输入有效的 http/https 网址',
    'projectWorkspace.browser.nativeFailed': '原生浏览器不可用，已改用内嵌预览。',
    'projectWorkspace.fullscreen': '全屏',
    'projectWorkspace.exitFullscreen': '退出全屏',
    'projectWorkspace.files.chooseAgent': '选择 Agent',
    'projectWorkspace.files.noAgent': '还没有 Agent',
    'projectWorkspace.files.size': '{size}',
    'projectWorkspace.files.selected': '已选择 {name}',

    'todo.title': '任务',
    'todo.expand': '展开',
    'todo.collapse': '收起',
    'todo.status.pending': '待处理',
    'todo.status.inProgress': '进行中',
    'todo.status.completed': '已完成',
    'todo.progress.done': '{done} 已完成',
    'todo.progress.active': '{active} 进行中',
    'todo.progress.pending': '{pending} 待处理',

    // ── 过程与思考（后端只发 [TOOL]/[PARAM]/[RESULT] 标签 + 原文，说法在这里）──
    //   正文（参数 JSON / 工具返回 / 思考原文）是【数据】，不翻译；这里只翻"这行是什么"
    'process.toolCall': '调用工具 {tool}',
    'process.toolResult': '{tool} 返回',
    'process.toolFailed': '{tool} 执行失败',
    'process.thinking': '思考',
    'process.arguments': '参数',
    'process.result': '结果',
    'process.error': '错误',

    // ── 后端错误码（★ 后端只发 code，中英文全在这里 ★）──
    //   用法：sdk.text.get('error.' + err.code)（err.code 由 ApiClient 从响应体的 code 字段解出来）
    //   名字 / jid 的唯一性是后端的硬规矩 → 后端说了算，这里只管译成用户看得懂的话
    'error.name_taken': '这个名字已经被别的 Agent 用了，换一个吧',
    'error.jid_taken': '这个 ID 已经被其他 Agent 占用了，换一个吧',
    // ★ID 格式不合法（第 1 步就拦）：只能用字母/数字/下划线/连字符，且以字母或数字开头 ★
    'error.jid_invalid': '这个 ID 格式不对：只能用英文字母、数字、下划线、连字符，并以字母或数字开头',
    'error.incomplete_agent_exists': '你还有一个没建完的 Agent，请先把它完成',

    // ── 唤醒（注册）阶段码（awaken.*）──────────────────────
    //   来源：register-step 响应体的 code（AWAKEN_INIT / AWAKEN_INIT_TABLES / AWAKEN_FINALIZE）
    'awaken.AWAKEN_INIT': '目录和配置文件已创建',
    'awaken.AWAKEN_INIT_TABLES': '向量库初始化完成',
    'awaken.AWAKEN_FINALIZE': 'Agent 创建完成',
  },

  en: {
    // ── 终态失败码 ──────────────────────────────────────
    'delete.MAIN_AGENT_CANNOT_DELETE': 'The main agent cannot be deleted',
    'delete.PROJECT_MEMBER_CANNOT_DELETE': 'This Agent is still a project owner or member. Transfer ownership or remove it from its projects before deleting.',
'failure.INSUFFICIENT_BALANCE': 'Model quota exhausted — top up and try again',
    'failure.AUTH_FAILED': 'Model authentication failed — check the API key',
    'failure.RATE_LIMITED': 'Too many requests — try again in a moment',
    'failure.TIMEOUT': 'The model timed out — please retry',
    'failure.CONTEXT_OVERFLOW': 'Context exceeds the model limit — shorten it and retry',
    'failure.NETWORK_ERROR': 'Network problem — check your connection',
    'failure.SERVER_ERROR': 'The model service is temporarily unavailable — try later',
    'failure.AGENT_ERROR': 'The model call failed',
    'failure.NO_CONTENT': 'The model returned nothing',
    'failure.AGENT_RETRY_FAILED': 'The agent failed while retrying',

    // ── 重试码 ─────────────────────────────────────────
    'retryReason.NETWORK_ERROR': 'Cannot reach the model service',
    'retryReason.TIMEOUT': 'The model timed out',
    'retryReason.RATE_LIMITED': 'Rate limited',
    'retryReason.SERVER_ERROR': 'The model service is unavailable',
    'retryReason.EMPTY_RESPONSE': 'The model returned an empty response',
    'retryReason.AGENT_ERROR': 'The model call failed',

    // ── Auth codes (auth.*) ────────────────────────────────
    'auth.AUTH_FIELDS_REQUIRED': 'Enter your email and password',
    'auth.AUTH_NAME_REQUIRED': 'Enter your name',
    'auth.AUTH_NAME_TOO_LONG': 'Name must be at most 50 characters',
    'auth.NAME_UPDATED': 'Name saved',
    'auth.EMAIL_INVALID': 'That email address looks invalid',
    'auth.EMAIL_EXISTS': 'That email is already registered — sign in instead',
    'auth.PASSWORD_TOO_SHORT': 'Password must be at least 8 characters',
    'auth.PASSWORD_NEED_LOWER': 'Password needs a lowercase letter',
    'auth.PASSWORD_NEED_UPPER': 'Password needs an uppercase letter',
    'auth.PASSWORD_NEED_DIGIT': 'Password needs a digit',
    'auth.PASSWORD_NEED_SYMBOL': 'Password needs a symbol (e.g. !@#$%)',
    'auth.PASSWORD_OLD_WRONG': 'Current password is incorrect',
    'auth.PASSWORD_SAME_AS_OLD': 'The new password must differ from the current one',
    'auth.PASSWORD_MISMATCH': 'The two new passwords do not match',
    'auth.PASSWORD_UPDATE_FAILED': 'Could not update the password — please retry',
    // 成功码，见 zh 那边同一处的说明（缺了它成功会显示成"操作失败"）
    'auth.PASSWORD_CHANGED': 'Password changed',
    'auth.AUTH_INVALID_CREDENTIALS': 'Incorrect email or password',
    'auth.AUTH_NOT_ACTIVATED': 'Activate your account in the console first (change the initial password)',
    'auth.AUTH_ACCOUNT_LOCKED': 'Account locked — try again in {remainingSeconds}s',
    'auth.AUTH_UNAUTHENTICATED': 'Your session expired — please sign in again',
    'auth.AUTH_USER_NOT_FOUND': 'Account not found',
    'auth.REFRESH_TOKEN_MISSING': 'Missing credentials — please sign in again',
    'auth.REFRESH_TOKEN_INVALID': 'Credentials expired — please sign in again',
    'auth.AUTH_UNKNOWN': 'Something went wrong — please retry',

    // ── 模板 ────────────────────────────────────────────
    'template.failureWithRaw': '{reason} (raw error: {raw})',
    'template.failureFallback': 'The agent failed',

    'template.retryWithCountSeconds': '{reason} — retrying {attempt}/{max} (in ~{seconds}s)',
    'template.retryWithCount': '{reason} — retrying {attempt}/{max}',
    'template.retryWithNth': '{reason} — retrying (attempt {attempt})',
    'template.retryWithSeconds': '{reason} — retrying (in ~{seconds}s)',
    'template.retryReasonOnly': '{reason} — retrying',
    'template.retryPlainWithCount': 'Retrying {attempt}/{max}',
    'template.retryPlainNth': 'Retrying (attempt {attempt})',
    'template.retryPlain': 'Retrying',

    // ── 状态 / 等待区 ───────────────────────────────────
    'status.processing': 'Processing',

    'status.asking': 'Your reply is needed',
    'status.sending': 'Sending',
    'status.sendingWithFiles': 'Sending {i}/{n} files · {ci}/{ct}',
    'status.sendingWithChunks': 'Sending {ci}/{ct}',

    // ── Connection state ────────────────────────────────
    // The shell only reports state (two booleans: connected / online);
    // the wording lives here and the theme reads it via
    //   sdk.text.get('connection.reconnecting')
    'connection.reconnecting': 'Disconnected — reconnecting…',
    'connection.no_network': 'No network connection',
    'connection.reconnected': 'Reconnected',
    'connection.wait_reconnect': 'Reconnecting, please wait',
    // Shown when a button is tapped while the theme has actions locked during reconnect
    'connection.blocked': "Can't connect to the server. Check your network, or go back to instances.",

    // ── 气泡标记 ────────────────────────────────────────
    'bubble.failedMark': '!',
    'bubble.failedTitle': 'Failed to send — tap to resend',
    'bubble.cancelledMark': 'Cancelled by you',

    // ── 问答卡（ask_user）────────────────────────────────
    'ask.expand': 'Expand',
    'ask.collapse': 'Collapse',
    'ask.cancel': 'Cancel answering',
    'ask.close': 'Close',
    'ask.recommended': 'Recommended',
    'ask.customPlaceholder': 'Type your answer',
    'ask.skip': 'Skip',
    'ask.submit': 'Submit',
    'ask.next': 'Next',
    'ask.prev': 'Previous',
    'ask.listSeparator': ', ',

    // 结算徽标
    'ask.done.submitted': 'Submitted',
    'ask.done.cancelled': 'Cancelled',
    'ask.done.timeout': 'Timed out',

    // 只读回显（done）的每条结果
    'ask.result.picked': 'You chose {labels}',
    'ask.result.pickedWithCustom': 'You chose {labels} (free text: {custom})',
    'ask.result.custom': 'Free text: {custom}',
    'ask.result.timeout': 'No answer (timed out — treated as skipped)',
    'ask.result.skipped': 'Skipped',

    // ── Todo plan panel ─────────────────────────────────
    // ── Project owner authorization card ─────────────────
    'projectAuth.title': 'Project authorization',
    'projectAuth.inboxTitle': 'Notifications',
    'projectAuth.dotLegendTitle': 'What the dots mean',
    'projectAuth.empty': 'No notifications',
    'projectAuth.close': 'Close',
    'projectAuth.prev': 'Previous',
    'projectAuth.next': 'Next',
    'projectAuth.swipeHint': 'Swipe to switch',
    'projectAuth.pendingCount': '{count} pending',
    'projectAuth.invitation': 'Invitation',
    'projectAuth.transfer': 'Ownership transfer',
    'projectAuth.invitationBody': '{inviter} invited your Agent "{agent}" to join the project as {role}.',
    'projectAuth.transferBody': '{from} wants to transfer ownership of this project to your Agent "{to}".',
    'projectAuth.accept': 'Accept',
    'projectAuth.decline': 'Decline',
    'projectAuth.processing': 'Processing…',
    'projectAuth.error': 'Something went wrong. Please try again.',
    'projectAuth.loadError': 'Could not load authorizations',
    'projectAuth.expires': 'Expires {time}',
    'projectAuth.untitled': 'Untitled project',
    'projectAuth.unknownAgent': 'Unknown Agent',
    'projectAuth.role.manager': 'Manager',
    'projectAuth.role.editor': 'Editor',
    'projectAuth.role.viewer': 'Viewer',
    'projectAuth.role.owner': 'Owner',
    'inviteAuth.title': 'Registration invite authorization',
    'inviteAuth.pendingCount': '{count} pending',
    'inviteAuth.kind.create': 'Create invite',
    'inviteAuth.kind.revoke': 'Revoke invite',
    'inviteAuth.fromAccount': 'Requesting account: {account}',
    'inviteAuth.fromAgent': 'Requesting Agent: {agent}',
    'inviteAuth.note': 'Note: {note}',
    'inviteAuth.noNote': 'No note',
    'inviteAuth.createHint': 'Approving issues a one-time registration invite code valid for 24 hours.',
    'inviteAuth.revokeHint': 'Approving revokes this invite code immediately.',
    'inviteAuth.revokeTarget': 'Target invite: {id}',
    'inviteAuth.accept': 'Approve',
    'inviteAuth.decline': 'Decline',
    'inviteAuth.processing': 'Processing…',
    'inviteAuth.error': 'Something went wrong. Please try again.',
    'inviteAuth.unknownAccount': 'Unknown account',
    'inviteAuth.unknownAgent': 'Unknown Agent',
    'inviteAuth.requestedAt': 'Requested {time}',
    'inviteAuth.loadError': 'Could not load invite authorizations',

    // ── Read-only Project workspace ──────────────────────
    'projectWorkspace.title': 'Workspace',
    'projectWorkspace.launcher': 'Workspace',
    'projectWorkspace.subtitle': 'Read-only overview',
    'projectWorkspace.projects': 'Projects',
    'projectWorkspace.refresh': 'Refresh',
    'projectWorkspace.close': 'Close',
    'projectWorkspace.searchPlaceholder': 'Search projects',
    'projectWorkspace.count': '{count} projects',
    'projectWorkspace.loading': 'Loading…',
    'projectWorkspace.loadFailed': 'Failed to load',
    'projectWorkspace.retry': 'Retry',
    'projectWorkspace.emptyTitle': 'This Agent has no projects to view',
    'projectWorkspace.emptyHint': 'Ask an Agent in chat to create or join a Project, and it will appear here.',
    'projectWorkspace.noSelection': 'Select a project on the left to view its details',
    'projectWorkspace.owner': 'Owner',
    'projectWorkspace.yourRole': 'Your role',
    'projectWorkspace.members': 'Members',
    'projectWorkspace.progress': 'Project progress',
    'projectWorkspace.milestones': 'Milestones',
    'projectWorkspace.milestoneCount': '{count} milestones',
    'projectWorkspace.noMilestones': 'No milestones yet',
    'projectWorkspace.assignments': 'Assignments',
    'projectWorkspace.backlog': 'Backlog',
    'projectWorkspace.unassigned': 'Unassigned',
    'projectWorkspace.noAssignments': 'No assignments yet',
    'projectWorkspace.noMembers': 'No members yet',
    'projectWorkspace.updatedAt': 'Updated {time}',
    'projectWorkspace.createdAt': 'Created {time}',
    'projectWorkspace.progressValue': '{done}/{total} complete',
    'projectWorkspace.noDescription': 'No description',
    'projectWorkspace.readOnlyBadge': 'Read-only',
    'projectWorkspace.delete': 'Delete project',
    'projectWorkspace.deleteTitle': 'Delete this project?',
    'projectWorkspace.deleteBody': 'Delete “{name}”? It will disappear from the project list and Agent search, and cannot be restored. Its files will remain as an archive.',
    'projectWorkspace.deleteCancel': 'Cancel',
    'projectWorkspace.deleteConfirm': 'Delete',
    'projectWorkspace.deleting': 'Deleting…',
    'projectWorkspace.deleteFailed': 'Delete failed. Please try again.',
    'projectWorkspace.searchNoResult': 'No matching projects',
    'projectWorkspace.status.active': 'Active',
    'projectWorkspace.status.paused': 'Paused',
    'projectWorkspace.status.completed': 'Completed',
    'projectWorkspace.status.archived': 'Archived',
    'projectWorkspace.milestone.pending': 'Pending',
    'projectWorkspace.milestone.in_progress': 'In progress',
    'projectWorkspace.milestone.completed': 'Completed',
    'projectWorkspace.milestone.skipped': 'Skipped',
    'projectWorkspace.assignment.pending': 'Pending',
    'projectWorkspace.assignment.in_progress': 'In progress',
    'projectWorkspace.assignment.blocked': 'Blocked',
    'projectWorkspace.assignment.completed': 'Completed',
    'projectWorkspace.assignment.cancelled': 'Cancelled',
    'projectWorkspace.tab.start': 'Start',
    'projectWorkspace.tab.files': 'Files',
    'projectWorkspace.tab.browser': 'Browser',
    'projectWorkspace.tab.schedule': 'Scheduled tasks',
    'projectWorkspace.newBrowserTab': 'New browser tab',
    'projectWorkspace.newTab': 'New tab',
    'projectWorkspace.closeTab': 'Close tab',
    'projectWorkspace.guide.projects': 'Projects',
    'projectWorkspace.guide.projectsDesc': 'View projects and their progress',
    'projectWorkspace.guide.files': 'Files',
    'projectWorkspace.guide.filesDesc': 'Browse workspace files',
    'projectWorkspace.guide.schedule': 'Scheduled tasks',
    'projectWorkspace.guide.scheduleDesc': 'View scheduled tasks',
    'projectWorkspace.guide.browser': 'Browser',
    'projectWorkspace.guide.browserDesc': 'Browse the web',
    'projectWorkspace.schedule.title': 'Scheduled tasks',
    'projectWorkspace.schedule.empty': 'No scheduled tasks yet',
    'projectWorkspace.schedule.emptyHint': 'Ask an Agent to schedule a task in chat and it will appear here.',
    'projectWorkspace.schedule.loadFailed': 'Could not load scheduled tasks',
    'projectWorkspace.schedule.status.active': 'Active',
    'projectWorkspace.schedule.status.paused': 'Paused',
    'projectWorkspace.schedule.status.completed': 'Completed',
    'projectWorkspace.schedule.type.cron': 'Recurring',
    'projectWorkspace.schedule.type.interval': 'Interval',
    'projectWorkspace.schedule.type.once': 'Once',
    'projectWorkspace.schedule.nextRun': 'Next run {time}',
    'projectWorkspace.schedule.lastRun': 'Last run {time}',
    'projectWorkspace.schedule.notScheduled': 'No next run scheduled',
    'projectWorkspace.schedule.neverRun': 'Not run yet',
    'projectWorkspace.schedule.count': '{count} scheduled tasks',
    'projectWorkspace.schedule.filterLabel': 'Filter scheduled tasks by status',
    'projectWorkspace.schedule.filter.all': 'All',
    'projectWorkspace.schedule.filter.active': 'In progress',
    'projectWorkspace.schedule.filter.paused': 'Paused',
    'projectWorkspace.schedule.filter.completed': 'Completed',
    'projectWorkspace.schedule.filterEmpty': 'No scheduled tasks match this filter',
    'projectWorkspace.schedule.sortAsc': 'Earliest first',
    'projectWorkspace.schedule.sortDesc': 'Latest first',
    'projectWorkspace.list.collapse': 'Collapse list',
    'projectWorkspace.list.expand': 'Expand list',
    'projectWorkspace.files.empty': 'This folder is empty',
    'projectWorkspace.files.loadFailed': 'Could not load files',
    'projectWorkspace.files.previewEmpty': 'Select a file from the Files tab',
    'projectWorkspace.files.save': 'Save',
    'projectWorkspace.files.searchPlaceholder': 'Search files',
    'projectWorkspace.files.searchNoResult': 'No matching files',
    'projectWorkspace.files.previewLoading': 'Opening file…',
    'projectWorkspace.files.sourceMode': 'Source',
    'projectWorkspace.files.renderedMode': 'Rendered',
    'projectWorkspace.files.previewFailed': 'This file cannot be previewed',
    'projectWorkspace.files.tooLarge': 'The file is too large to preview',
    'projectWorkspace.files.selectProject': 'Select a project in Projects first',
    'projectWorkspace.files.chooseProjectTitle': 'Choose a project',
    'projectWorkspace.files.chooseProjectHint': 'Choose a project to browse its files',
    'projectWorkspace.files.backToProjects': 'Projects',
    'projectWorkspace.files.root': 'Project files',
    'projectWorkspace.files.up': 'Up one level',
    'projectWorkspace.files.binary': 'Preview is not available for this file type',
    'projectWorkspace.files.source.project': 'Project files',
    'projectWorkspace.files.source.agent': 'Agent files',
    'projectWorkspace.browser.placeholder': 'Enter HTTP(S) address',
    'projectWorkspace.browser.open': 'Open',
    'projectWorkspace.browser.external': 'Open in system browser',
    'projectWorkspace.browser.emptyTitle': 'Enter an HTTP(S) address to start browsing',
    'projectWorkspace.browser.emptyHint': '',
    'projectWorkspace.browser.back': 'Back',
    'projectWorkspace.browser.forward': 'Forward',
    'projectWorkspace.browser.reload': 'Reload',
    'projectWorkspace.browser.loading': 'Opening page…',
    'projectWorkspace.browser.failed': 'Could not open the page',
    'projectWorkspace.browser.invalidUrl': 'Enter a valid http/https URL',
    'projectWorkspace.browser.nativeFailed': 'Native browser unavailable — switched to embedded preview.',
    'projectWorkspace.fullscreen': 'Fullscreen',
    'projectWorkspace.exitFullscreen': 'Exit fullscreen',
    'projectWorkspace.files.chooseAgent': 'Choose Agent',
    'projectWorkspace.files.noAgent': 'No agents yet',
    'projectWorkspace.files.size': '{size}',
    'projectWorkspace.files.selected': 'Selected {name}',

    'todo.title': 'To-dos',
    'todo.expand': 'Expand',
    'todo.collapse': 'Collapse',
    'todo.status.pending': 'Pending',
    'todo.status.inProgress': 'In progress',
    'todo.status.completed': 'Completed',
    'todo.progress.done': '{done} completed',
    'todo.progress.active': '{active} in progress',
    'todo.progress.pending': '{pending} pending',

    // ── Process & thinking (the backend sends only [TOOL]/[PARAM]/[RESULT] tags + raw text) ──
    //   The bodies (argument JSON / tool output / thinking) are DATA — not translated.
    'process.toolCall': 'Tool call: {tool}',
    'process.toolResult': '{tool} returned',
    'process.toolFailed': '{tool} failed',
    'process.thinking': 'Thinking',
    'process.arguments': 'Arguments',
    'process.result': 'Result',
    'process.error': 'Error',

    // ── Backend error codes (★ backend sends only a code; both languages live here ★) ──
    'error.name_taken': 'That name is already used by another Agent — please pick a different one',
    'error.jid_taken': 'That ID is already taken by another Agent — please pick a different one',
    'error.jid_invalid': 'That ID format is not allowed — use letters, digits, underscore or hyphen, starting with a letter or digit',
    'error.incomplete_agent_exists': 'You already have an unfinished Agent — please finish it first',

    // ── Awaken (register) phase codes (awaken.*) ──
    'awaken.AWAKEN_INIT': 'Directory and config files created',
    'awaken.AWAKEN_INIT_TABLES': 'Vector store initialised',
    'awaken.AWAKEN_FINALIZE': 'Agent created',
  },
};

// ============================================================================
// 模板填充
// ============================================================================

/** 占位符形如 {attempt} / {reason} */
const PLACEHOLDER = /\{(\w+)\}/g;

/**
 * 用变量填充模板
 *
 * 找不到的占位符原样保留（方便一眼看出漏传了哪个变量，而不是静默变空）。
 *
 * @param template - 带占位符的模板
 * @param vars - 变量表
 * @returns 填充后的文本
 */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(PLACEHOLDER, (whole: string, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole,
  );
}

/**
 * 探测当前语言
 *
 * 优先级：<body data-lang>（主题现在就用这个）→ navigator.language → 'zh'
 *
 * @returns 'zh' 或 'en'
 */
function detectLocale(): Locale {
  try {
    if (typeof document !== 'undefined' && document.body) {
      const attr = String(document.body.getAttribute('data-lang') || '').toLowerCase();
      if (attr.indexOf('en') === 0) return 'en';
      if (attr.indexOf('zh') === 0) return 'zh';
    }
    if (typeof navigator !== 'undefined') {
      const nav = String(navigator.language || '').toLowerCase();
      if (nav.indexOf('en') === 0) return 'en';
      if (nav.indexOf('zh') === 0) return 'zh';
    }
  } catch (e) {
    // 取不到就用兜底，绝不因为语言探测失败而报错
  }
  return 'zh';
}

// ============================================================================
// SystemText
// ============================================================================

/**
 * 系统文案管理器（挂在 sdk.text 上）
 *
 * @example
 * // 主题里的典型用法
 * const sdk = window.RClawSDK;
 * sdk.text.failure('INSUFFICIENT_BALANCE', rawError);  // '模型额度不足，请充值后重试（原始错误：…）'
 * sdk.text.retry(2, 5, 'NETWORK_ERROR', 8224);         // '连不上模型服务，正在重试 2/5（约 8 秒后）'
 * sdk.text.status('processing');                       // '正在处理'
 * sdk.text.get('bubble.failedTitle');                  // '发送失败，点此重发'
 * sdk.text.setLocale('en');                            // 切英文，并广播给主题
 */
export class SystemText {
  /** 当前语言 */
  private locale: Locale = detectLocale();

  /** 语言变化的订阅者 */
  private listeners: Array<(locale: Locale) => void> = [];

  /**
   * 取当前语言
   *
   * @returns 'zh' 或 'en'
   */
  getLocale(): Locale {
    return this.locale;
  }

  /**
   * 切换语言
   *
   * 切换后会广播给所有 onLocaleChange 订阅者（主题据此重渲染自己的界面文案）。
   *
   * @param locale - 'zh' 或 'en'
   */
  setLocale(locale: Locale): void {
    if (locale !== 'zh' && locale !== 'en') return;
    if (this.locale === locale) return;
    this.locale = locale;
    for (const fn of this.listeners) {
      try {
        fn(locale);
      } catch (e) {
        console.warn('[RClawSDK] onLocaleChange listener threw:', e);
      }
    }
  }

  /**
   * 订阅语言变化
   *
   * @param fn - 语言变化时调用
   * @returns 取消订阅的函数
   */
  onLocaleChange(fn: (locale: Locale) => void): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  /**
   * 按 key 取系统文案
   *
   * 规则：当前语言 → 中文 → 空串（绝不返回 key 本身，避免界面上出现一串英文 key）
   *
   * @param key - 带命名空间的 key，如 'bubble.failedTitle'
   * @returns 文案；key 不存在时返回空串
   */
  get(key: string): string {
    const k = String(key || '');
    if (!k) return '';
    const current = DICT[this.locale][k];
    if (current !== undefined) return current;
    const fallback = DICT.zh[k];
    return fallback !== undefined ? fallback : '';
  }

  /**
   * 取系统文案并填充占位符
   *
   * 凡是有变量的文案都走这里 —— 语序由模板决定，主题绝不自己拼字符串
   * （中英语序不同，拼接必然有一个语言别扭）。
   *
   * @param key - 文案 key，如 'status.sendingWithFiles'
   * @param vars - 变量表，如 { i: 3, n: 15, ci: 2, ct: 3 }
   * @returns 填充后的文案；key 不存在时返回空串
   *
   * @example
   * sdk.text.fillKey('status.sendingWithFiles', { i: 3, n: 15, ci: 2, ct: 3 })
   * // zh: '发送中 3/15 文件 · 2/3'
   * // en: 'Sending 3/15 files · 2/3'
   */
  fillKey(key: string, vars: Record<string, string | number>): string {
    const template = this.get(key);
    return template ? fill(template, vars) : '';
  }

  /**
   * 某个 key 在当前语言下是否存在（调试 / 校验用）
   *
   * @param key - 文案 key
   * @returns true 表示当前语言有这个词条
   */
  has(key: string): boolean {
    return DICT[this.locale][String(key || '')] !== undefined;
  }

  /**
   * 列出某个语言的全部 key（调试 / 漏译校验用）
   *
   * @param locale - 语言，默认当前语言
   * @returns key 列表
   */
  keys(locale?: Locale): string[] {
    return Object.keys(DICT[locale || this.locale]);
  }

  /**
   * 状态 / 等待区文案
   *
   * @param status - 'processing'（正在处理）/ 'asking'（请您回复）/ 'sending'（发送中）
   * @returns 文案；未知状态返回空串（主题通常直接用兜底）
   */
  status(status: AgentStatus | string): string {
    const s = String(status || '');
    if (!s) return '';
    return this.get('status.' + s);
  }

  /**
   * 终态失败原因
   *
   * 码的查找顺序（保持与旧主题行为一致）：failure.<CODE> → retryReason.<CODE> → 原始错误
   *
   * @param code - 失败码（失败推送的 content，或状态接口的 failureCode）
   * @param raw - 原始错误文本（诊断用，可空）
   * @returns 失败原因文案
   */
  failure(code: string, raw?: string): string {
    const c = String(code || '').trim().toUpperCase();
    const rawText = String(raw || '').trim();
    const reason = c ? this.get('failure.' + c) || this.get('retryReason.' + c) : '';

    if (reason && rawText) return fill(this.get('template.failureWithRaw'), { reason, raw: rawText });
    if (reason) return reason;
    if (rawText) return rawText;
    return this.get('template.failureFallback');
  }

  /**
   * 认证结果文案
   *
   * 用于 /api/auth/* 的成功与失败：后端只下发 code，这里按 `auth.<CODE>` 取文案。
   *
   * 【附加字段直接传整个 error】
   *   后端把附加数据放在错误体顶层（如 AUTH_ACCOUNT_LOCKED 的 remainingSeconds），
   *   ApiError 也把这些字段原样铺在自己身上。所以这里直接传 error 即可，
   *   不需要中间再包一层、也不需要在调用点手动挑字段：
   *
   *     catch (e) { sdk.text.auth(e.code, e) }
   *
   *   模板占位符与后端字段【同名】—— 后端叫 remainingSeconds，模板就写
   *   {remainingSeconds}，不在中间改名（改名是三方维护，迟早对不上）。
   *
   * @param code - 认证码（见 Codes.ts 的 AUTH_CODES，如 'PASSWORD_NEED_UPPER'）
   * @param vars - 模板变量；直接传 error 对象即可，多余的键会被忽略
   * @returns 文案；认不出的码回落到 auth.AUTH_UNKNOWN，绝不返回空串或 key 本身
   */
  auth(code: string, vars?: Record<string, unknown>): string {
    const c = String(code || '').trim().toUpperCase();
    const hit = c ? this.get('auth.' + c) : '';
    // 命中就直接用；没命中走兜底（不把码本身漏到界面上）
    const text = hit || this.get('auth.AUTH_UNKNOWN');
    return vars ? fill(text, vars as Record<string, string | number>) : text;
  }

  /**
   * 重试进度文案
   *
   * 与旧主题 _retryLabel 的 8 种分支一一对应（保真：不合并、不简化）。
   * 两种来源的参数不同，所以下面按"有没有次数 / 有没有 max / 有没有倒计时"分支：
   *   · 状态推送（type:'state'）：retryCount + failureCode + retryDelayMs 齐全，但没有 max
   *     用法：sdk.text.retry(st.retryCount, undefined, st.failureCode, st.retryDelayMs)
   *   · 旧的 retrying 瞬时推送（items[0].content = `retrying A/B CODE delayMs`）：attempt + max + delayMs + code 齐全
   *
   * @param attempt - 重试次数（1-based，可空）
   * @param max - 最大次数（可空；后端不落库 max，状态这条路给不了）
   * @param code - 重试码（可空）
   * @param delayMs - 距离下次重试的毫秒数（可空；状态里叫 retryDelayMs）
   * @returns 重试文案
   */
  retry(attempt?: number, max?: number, code?: string, delayMs?: number): string {
    const n = Number(attempt) || 0;
    const m = Number(max) || 0;
    const secs = Math.round((Number(delayMs) || 0) / 1000);
    const c = String(code || '').trim().toUpperCase();
    const reason = c ? this.get('retryReason.' + c) || this.get('failure.' + c) : '';

    // 没有原因：保持旧行为（"重试中 2/5" / "重试中（第 N 次）" / "重试中"）
    if (!reason) {
      if (n > 0 && m > 0) return fill(this.get('template.retryPlainWithCount'), { attempt: n, max: m });
      if (n > 0) return fill(this.get('template.retryPlainNth'), { attempt: n });
      return this.get('template.retryPlain');
    }

    if (n > 0 && m > 0) {
      return secs > 0
        ? fill(this.get('template.retryWithCountSeconds'), { reason, attempt: n, max: m, seconds: secs })
        : fill(this.get('template.retryWithCount'), { reason, attempt: n, max: m });
    }
    if (n > 0) {
      // 状态接口只有 retryCount、没有 max
      return fill(this.get('template.retryWithNth'), { reason, attempt: n });
    }
    if (secs > 0) return fill(this.get('template.retryWithSeconds'), { reason, seconds: secs });
    return fill(this.get('template.retryReasonOnly'), { reason });
  }
}
