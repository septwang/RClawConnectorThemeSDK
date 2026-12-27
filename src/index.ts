/**
 * RClaw SDK - 前端开发工具包
 * 
 * 本文件是 SDK 的入口文件，编译后生成 IIFE 格式的 JavaScript 文件，
 * 直接挂载到 window.RClawSDK 全局对象上。
 * 
 * 使用方式：
 *   1. Connector 将编译后的代码注入到主题 HTML 中
 *   2. SDK 自动初始化，完成后在 window.__rclaw_sdk_ready__ 留下状态标记
 *   3. 主题检查 window.__rclaw_sdk_ready__ 或 window.RClawSDK 即可
 * 
 * @example
 * // 主题中的使用方式
 * function waitForSDK() {
 *     if (window.__rclaw_sdk_ready__) {
 *         const sdk = window.RClawSDK;
 *         sdk.api.getAgents().then(agents => { ... });
 *     } else {
 *         setTimeout(waitForSDK, 50);
 *     }
 * }
 * waitForSDK();
 */

// ============================================================================
// 扩展 Window 接口
// ============================================================================

declare global {
    interface Window {
        RClawSDK: RClawSDKClass;
        __rclaw_sdk_ready__: boolean;
    }
}

// ============================================================================
// 依赖导入
// ============================================================================

import { ApiClient } from './core/ApiClient.js';
import { WebSocketClient } from './core/WebSocketClient.js';
import { ResourceLoader } from './core/ResourceLoader.js';
import { UIManager } from './core/UIManager.js';
import { Router } from './core/Router.js';
import { ComponentManager } from './core/ComponentManager.js';
import { SystemText } from './core/SystemText.js';
import { AskCard } from './core/AskCard.js';
import { ProjectAuthorizationCard } from './core/ProjectAuthorizationCard.js';
import { AccountInviteAuthorizationCard } from './core/AccountInviteAuthorizationCard.js';
import { ProjectWorkspace } from './core/ProjectWorkspace.js';
import { ChatTimeline } from './core/ChatTimeline.js';
import { PlanPanel } from './core/PlanPanel.js';
import {
    FAILURE_CODES,
    RETRY_CODES,
    AGENT_STATUSES,
    AUTH_CODES,
    PUSH_TYPES,
    isBusyStatus,
} from './core/Codes.js';

// 工具函数导入
import { 
    escapeHtml,
    formatDate,
    formatTime,
    getRelativeTime,
    debounce,
    throttle,
    generateId,
    safeJsonParse,
    copyToClipboard,
    sleep,
    setStorage,
    getStorage,
    removeStorage
} from './utils/helpers.js';
import { md as rclawMarkdown } from './core/Markdown';

// ============================================================================
// SDK 主类
// ============================================================================

/**
 * RClaw SDK 主类
 * 
 * 封装了所有与 Connector 和后端通信的功能：
 * - api: API 调用客户端
 * - ws: WebSocket 客户端
 * - ui: UI 管理器（弹窗、提示等）
 * - loader: 资源加载器
 * - router: 路由管理器
 * - components: 组件管理器
 * 
 * 同时提供了常用的工具函数（挂载在实例上）
 */
class RClawSDKClass {
    // ========================================================================
    // 属性
    // ========================================================================

    /** 是否开启调试模式，开启后控制台会打印详细日志 */
    public debug: boolean = false;

    /** API 调用客户端，用于与后端通信 */
    public api!: ApiClient;

    /**
     * WebSocket 客户端：实时消息 + 过程/思考 + Agent 状态
     *
     * Agent 状态（两条路【同一形状】，后端同一个 buildAgentState）：
     *   ws.on('state', (msg) => applyAgentState(msg.to, msg.state))          // 状态一变就推
     *   ws.on('state_snapshot', (msg) => { … msg.states … })                 // 连上后一次全量最小状态
     *   await ws.queryState(jid)                                             // 按需取完整状态（含 asking 的 ask）
     *   await api.getSessionStatus(jid)                                      // 同形状，HTTP 兜底
     */
    public ws!: WebSocketClient;

    /** 资源加载器，用于加载 CSS、JS、HTML 组件 */
    public loader!: ResourceLoader;

    /** UI 管理器，用于弹窗、提示等 */
    public ui!: UIManager;

    /** 路由管理器，用于页面路由 */
    public router!: Router;

    /** 组件管理器，用于组件的注册、渲染、生命周期 */
    public components!: ComponentManager;

    // ========================================================================
    // 工具函数（挂载到实例上，方便主题调用）
    // ========================================================================

    /** 转义 HTML 特殊字符，防止 XSS 攻击 */
    public escapeHtml = escapeHtml;

    /** 格式化时间戳为本地时间字符串 */
    public formatDate = formatDate;

    /** 格式化时间为短时间格式（时:分） */
    public formatTime = formatTime;

    /** 获取相对时间描述（如"刚刚"、"5分钟前"） */
    public getRelativeTime = getRelativeTime;

    /** 防抖函数 */
    public debounce = debounce;

    /** 节流函数 */
    public throttle = throttle;

    /** 生成随机 ID */
    public generateId = generateId;

    /** 安全解析 JSON */
    public safeJsonParse = safeJsonParse;

    /** 复制文本到剪贴板 */
    public copyToClipboard = copyToClipboard;

    /** 延迟等待 */
    public sleep = sleep;

    /** 保存数据到 localStorage */
    public setStorage = setStorage;

    /** 从 localStorage 读取数据 */
    public getStorage = getStorage;

    /** 删除 localStorage 数据 */
    public removeStorage = removeStorage;

    /** SDK 是否已初始化 */
    public initialized: boolean = false;

    // ========================================================================
    // 协议词汇 + 系统文案（后端只下发码，文案由 SDK 渲染）
    // ========================================================================

    /**
     * 系统文案（中英文）
     *
     * 失败原因 / 重试进度 / 状态 / 气泡标记，全部由它给出。
     * 主题只负责"放哪、长什么样"，不持有任何一句系统文字。
     *
     * @example
     * sdk.text.failure('INSUFFICIENT_BALANCE', raw);
     * sdk.text.retry(2, 5, 'NETWORK_ERROR', 8224);
     * sdk.text.status('processing');
     * sdk.text.get('bubble.failedTitle');
     */
    public text: SystemText = new SystemText();

    /**
     * 协议词汇常量（主题里不要再出现裸字符串）
     *
     * @example
     * sdk.codes.failure.AGENT_RETRY_FAILED
     * sdk.codes.status.RETRYING
     * sdk.codes.pushType.STATE
     * sdk.codes.isBusyStatus(status)
     */
    public codes = {
        /** 终态失败码 */
        failure: FAILURE_CODES,
        /** 重试码 */
        retry: RETRY_CODES,
        /** Agent 状态 */
        status: AGENT_STATUSES,
        /** 认证码（/api/auth/* 的成功与失败） */
        auth: AUTH_CODES,
        /** 推送类型 */
        pushType: PUSH_TYPES,
        /** 状态是否算"Agent 占用中" */
        isBusyStatus: isBusyStatus,
    };

    /**
     * 问答卡（ask_user）
     *
     * 卡片的状态、纯逻辑、DOM 与交互、上报协议都在 SDK 里；
     * 主题只负责"挂在哪、怎么占用输入区"（mount + on(...)）。
     *
     * @example
     * sdk.ask.mount(document.querySelector('.hv-input-area'));
     * sdk.ask.on('change', (view) => { ... });
     * sdk.ask.reset(jid);
     * sdk.ask.apply(askView, jid);
     */
    public ask: AskCard = new AskCard(this.text);

    /**
     * todo 计划面板（SDK 版）
     *
     * 与 ask 卡同一分工：SDK 造 DOM + 中英文文案 + 折叠交互；主题给宿主 + CSS。
     *
     * @example
     * sdk.plan.mount(document.querySelector('.hv-input-area'));
     * tl.on('change', () => sdk.plan.render(tl.todo()));
     */
    public plan: PlanPanel = new PlanPanel(this.text);

    /**
     * Project 账号主人授权卡片。
     * SDK init 时会自动挂到 body 右上角；pending 为空时自动隐藏。
     */
    public projectAuth!: ProjectAuthorizationCard;

    /** 注册邀请码授权卡片（SDK 自带全局浮层，右下角）。 */
    public inviteAuth!: AccountInviteAuthorizationCard;

    /**
     * Project 只读工作区（SDK 自带悬浮入口，只展示 / 查看）。
     * 也可直接 `await sdk.projectWorkspace.open(projectId)`。
     */
    public projectWorkspace!: ProjectWorkspace;

    /**
     * 聊天时间线（消息 + 过程合一份，主题只渲染）
     *
     * ★ 规则 ★
     *   · 一页 50 条消息 / 50 轮过程，两条流各自翻页：load() 进页面、loadMore() 上滑
     *   · 每一轮的过程挂在【它那条 user 消息】下面（process 数组）
     *     锚点 = trace.db 的 id = 会话文件里那条用户消息的 id（后端契约）
     *   · 找不到锚点消息的轮直接丢弃；正在跑的那一轮实时追加到"最后一条 user 消息"
     *   · 标记只给码（cancelled / failed）⇒ 文案问 sdk.text，切语言才跟得上
     *
     * @example
     * const tl = sdk.chat.timeline('yanjingge');
     * tl.on('change', () => render(tl.items()));
     * await tl.load();                    // 进页面
     * await tl.loadMore();                // 上滑翻更早
     * tl.pushLocal('你好', clientMsgId);   // 自己刚发的那条（乐观回显）
     */
    public chat = {
        /**
         * @param jid   Agent 的 jid
         * @param limit 每页条数（消息 / 轮各一页，默认 50 —— 与后端默认一致 ✓）
         */
        timeline: (jid: string, limit?: number): ChatTimeline =>
            new ChatTimeline({ api: this.api, ws: this.ws, text: this.text, limit }).agent(jid),
    };
    /** Markdown 渲染（marked + shiki，与 DSH 同一套 ✓） */
    public md = rclawMarkdown;

    // ========================================================================
    // 方法
    // ========================================================================

    /**
     * 初始化 SDK
     * 
     * 必须在使用任何功能之前调用此方法。
     * 
     * @param config - 配置选项
     * @param config.debug - 是否开启调试模式，默认 false
     * @param config.manifest - 资源清单 URL 或对象
     * 
     * @example
     * // 基本用法
     * await RClawSDK.init({ debug: true });
     * 
     * @example
     * // 带资源清单
     * await RClawSDK.init({ 
     *     debug: true, 
     *     manifest: '/default/manifest.json' 
     * });
     */
    async init(config: { debug?: boolean; manifest?: string | object } = {}): Promise<void> {
        console.log('[RClawSDK] init 开始', config);
        // 防止重复初始化
        if (this.initialized) {
            console.warn('[RClawSDK] SDK 已初始化，跳过');
            return;
        }

        // 设置调试模式
        this.debug = config.debug || false;

        if (this.debug) {
            console.log('[RClawSDK] 初始化 SDK, 配置:', config);
        }

        // ================================================================
        // 初始化各个模块
        // ================================================================
        console.log('[RClawSDK] 创建 ApiClient...');
        // API 客户端
        this.api = new ApiClient(this.debug, this.text);
        console.log('[RClawSDK] ApiClient 创建完成');

        console.log('[RClawSDK] 创建 WebSocketClient...');
        // WebSocket 客户端
        this.ws = new WebSocketClient(this.debug, this.text);
        console.log('[RClawSDK] WebSocketClient 创建完成');


        // 等 DOM 加载完再初始化 UI 管理器
        if (document.readyState === 'loading') {
            console.log('[RClawSDK] DOM 加载中，等待 DOMContentLoaded...');
            await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve));
            console.log('[RClawSDK] DOMContentLoaded 事件触发');
        }
        console.log('[RClawSDK] 创建 UIManager...');
        this.ui = new UIManager(this.debug);
        console.log('[RClawSDK] UIManager 创建完成');

        // 账号主人的 Project 邀请 / 所有权转移授权卡片：SDK 自带全局浮层。
        this.projectAuth = new ProjectAuthorizationCard(this.api, this.ws, this.text);
        this.projectAuth.mount(document.body);
        this.inviteAuth = new AccountInviteAuthorizationCard(this.api, this.ws, this.text);
        this.projectWorkspace = new ProjectWorkspace(this.api, this.text);
        this.projectWorkspace.mount(document.body);

        // 资源加载器
        console.log('[RClawSDK] 创建 ResourceLoader...');
        this.loader = new ResourceLoader(this.debug);
        console.log('[RClawSDK] ResourceLoader 创建完成');

        // 路由管理器
        console.log('[RClawSDK] 创建 Router...');
        this.router = new Router(this.debug);
        console.log('[RClawSDK] Router 创建完成');

        // 组件管理器 
        console.log('[RClawSDK] 创建 ComponentManager...');
        this.components = new ComponentManager(this.loader, this.debug);
        console.log('[RClawSDK] ComponentManager 创建完成');


        // 将组件管理器注入到路由中
        console.log('[RClawSDK] 将组件管理器注入到路由中...');
        this.router.setComponentManager(this.components);
        console.log('[RClawSDK] 组件管理器注入到路由中完成');

        // ================================================================
        // 加载资源清单（如果提供）
        // ================================================================
        if (config.manifest) {
            console.log('[RClawSDK] 加载 manifest:', config.manifest);
            if (typeof config.manifest === 'string') {
                // 从 URL 加载
                await this.loader.loadManifest(config.manifest);
            } else {
                // 直接使用传入的对象
                (this.loader as any).manifest = config.manifest;
            }
            // 加载所有资源（CSS、JS、组件）
            console.log('[RClawSDK] 加载所有资源...');
            await this.loader.loadAll();
            console.log('[RClawSDK] 所有资源加载完成');
        }

        // 标记为已初始化
        this.initialized = true;
        console.log('[RClawSDK] init 完成，设置 __rclaw_sdk_ready__');

        if (this.debug) {
            console.log('[RClawSDK] 初始化完成');
        }
    }

    /**
     * 检查 SDK 是否已初始化
     * 
     * @returns true 表示已初始化，false 表示未初始化
     * 
     * @example
     * if (RClawSDK.isInitialized()) {
     *     console.log('SDK 已就绪');
     * }
     */
    isInitialized(): boolean {
        return this.initialized;
    }

    /**
     * 获取 SDK 版本号
     * 
     * @returns 版本号字符串
     * 
     * @example
     * console.log(RClawSDK.getVersion()); // '2.1.0'
     */
    getVersion(): string {
        return '2.1.0';
    }
}

// ============================================================================
// 创建全局单例并挂载到 window
// ============================================================================

/**
 * 创建 SDK 单例实例
 */
const RClawSDKInstance = new RClawSDKClass();

/**
 * 挂载到全局 window 对象，并自动初始化。
 * 初始化完成后设置 window.__rclaw_sdk_ready__ = true，
 * 主题通过轮询检查此标记即可知道 SDK 是否就绪，无需监听事件。
 */
if (typeof window !== 'undefined') {
    window.RClawSDK = RClawSDKInstance;
    RClawSDKInstance.init({ debug: true }).then(() => {
        console.log('[RClawSDK] init 完成，设置 __rclaw_sdk_ready__');
        window.__rclaw_sdk_ready__ = true;
        console.log('[RClawSDK] __rclaw_sdk_ready__ 设置为 true');
    });
}

// ============================================================================
// 导出（让 esbuild --global-name 能正确返回 SDK 实例）
// ============================================================================
export { RClawSDKInstance };
