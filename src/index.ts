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

    /** WebSocket 客户端，用于实时消息 */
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
        this.api = new ApiClient(this.debug);
        console.log('[RClawSDK] ApiClient 创建完成');

        console.log('[RClawSDK] 创建 WebSocketClient...');
        // WebSocket 客户端
        this.ws = new WebSocketClient(this.debug);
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
     * console.log(RClawSDK.getVersion()); // '1.0.0'
     */
    getVersion(): string {
        return '1.0.0';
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