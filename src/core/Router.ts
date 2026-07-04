/**
 * Router - 路由管理器
 * 
 * @module Router
 * @description 管理页面路由，实现单页应用的路由切换
 * 
 * 原理：
 *   把路由路径（如 /chat/:agentId）转成正则表达式，
 *   匹配当前 URL 的 pathname，提取路径参数和查询参数。
 * 
 * 开发者只需要：
 *   - router.add('/path', { component: 'ComponentName', onEnter: () => {} })
 *   - router.start()
 * 
 * SDK 自动处理：
 *   - URL 变化监听（popstate）
 *   - 路径参数解析（/chat/:agentId → { agentId: 'xxx' }）
 *   - 组件自动加载和销毁
 */

import type { RouteConfig } from '../types/index.js';

/**
 * 解析后的路由信息
 */
interface ParsedRoute {
    /** 匹配到的路由配置 */
    config: RouteConfig;
    /** 路径参数，如 { agentId: '001' } */
    params: Record<string, string>;
    /** 查询参数，如 { tab: 'chat' } */
    query: Record<string, string>;
}

/**
 * 路由管理器类
 * 
 * @example
 * const router = new Router();
 * router.add('/', { component: 'Home', onEnter: () => {} });
 * router.add('/chat/:agentId', { component: 'Chat', onEnter: (params) => {} });
 * router.start();
 */
export class Router {
    /** 是否开启调试模式 */
    private debug: boolean;

    /** 已注册的路由列表 */
    private routes: RouteConfig[] = [];

    /** 当前匹配到的路由 */
    private currentRoute: ParsedRoute | null = null;

    /** 组件管理器引用（用于渲染/销毁组件） */
    private componentManager: any = null;

    /**
     * 构造函数
     * @param debug - 是否开启调试模式，开启后控制台打印路由变化日志
     */
    constructor(debug: boolean = false) {
        this.debug = debug;
        this.setupPopState();
    }

    /**
     * 设置组件管理器引用
     * 由 SDK 初始化时注入，用于路由切换时渲染对应组件
     * @param componentManager - 组件管理器实例
     */
    setComponentManager(componentManager: any): void {
        this.componentManager = componentManager;
    }

    /**
     * 监听浏览器前进/后退按钮
     * 用户点击浏览器的前进后退时，重新匹配当前路径
     */
    private setupPopState(): void {
        window.addEventListener('popstate', () => {
            if (this.debug) {
                console.log('[Router] popstate 触发');
            }
            this.handleCurrentPath();
        });
    }

    /**
     * 注册一个路由
     * 
     * @param path - 路由路径，支持参数，如 '/user/:id'
     * @param config - 路由配置（不含 path 字段，path 单独传）
     * 
     * @example
     * router.add('/', { component: 'Home' });
     * router.add('/chat/:agentId', { 
     *     component: 'Chat',
     *     onEnter: (params) => console.log(params.agentId)
     * });
     */
    add(path: string, config: Omit<RouteConfig, 'path'>): void {
        this.routes.push({
            path,
            ...config
        });

        if (this.debug) {
            console.log('[Router] 添加路由:', path);
        }
    }

    /**
     * 将路由路径转为正则表达式，并匹配当前 pathname
     * 
     * 例如：
     *   路由路径：'/chat/:agentId'
     *   转成正则：/^\/chat\/([^/]+)$/
     *   匹配 URL：'/chat/agent_001'
     *   提取参数：{ agentId: 'agent_001' }
     * 
     * @param pathname - 当前页面的路径（window.location.pathname）
     * @returns 匹配结果，包含路由配置、路径参数、查询参数；未匹配返回 null
     */
    private matchRoute(pathname: string): ParsedRoute | null {
        // 遍历所有已注册的路由
        for (const route of this.routes) {
            // 收集路径中的参数名（如 :agentId → 'agentId'）
            const paramNames: string[] = [];

            // 把 :param 替换为正则捕获组 ([^/]+)
            // 例如 /chat/:agentId → /chat/([^/]+)
            const regexPath = route.path.replace(/:([^/]+)/g, (_, paramName) => {
                paramNames.push(paramName);
                return '([^/]+)';
            });

            // 拼接完整正则：^/chat/([^/]+)$
            const regex = new RegExp('^' + regexPath + '$');

            // 用正则匹配当前路径
            const match = pathname.match(regex);

            if (match) {
                // 提取路径参数
                const params: Record<string, string> = {};
                paramNames.forEach((name, index) => {
                    params[name] = match[index + 1];
                });

                return {
                    config: route,
                    params,
                    query: this.parseQuery()
                };
            }
        }

        return null;
    }

    /**
     * 解析 URL 中的查询参数
     * 例如 ?tab=chat&id=123 → { tab: 'chat', id: '123' }
     */
    private parseQuery(): Record<string, string> {
        const query: Record<string, string> = {};
        const search = window.location.search;

        if (search) {
            const params = new URLSearchParams(search);
            params.forEach((value, key) => {
                query[key] = value;
            });
        }

        return query;
    }

    /**
     * 处理当前路径
     * 匹配路由 → 离开旧路由 → 销毁旧组件 → 进入新路由 → 渲染新组件
     */
    private async handleCurrentPath(): Promise<void> {
        const pathname = window.location.pathname;
        const matched = this.matchRoute(pathname);

        if (this.debug) {
            console.log('[Router] 处理路径:', pathname, matched);
        }

        if (matched) {
            // 离开旧路由（调用 onLeave 回调）
            if (this.currentRoute?.config.onLeave) {
                this.currentRoute.config.onLeave();
            }

            // 销毁旧组件
            if (this.currentRoute && this.componentManager) {
                this.componentManager.destroyComponent(this.currentRoute.config.component);
            }

            // 进入新路由（调用 onEnter 回调）
            if (matched.config.onEnter) {
                await matched.config.onEnter(matched.params, matched.query);
            }

            // 渲染新组件
            if (matched.config.component && this.componentManager) {
                this.componentManager.renderComponent(
                    matched.config.component,
                    '#app',
                    matched.params
                );
            }

            this.currentRoute = matched;
        } else {
            console.warn('[Router] 未找到匹配的路由:', pathname);
        }
    }

    /**
     * 编程式导航到指定路径
     * 
     * @param path - 目标路径，如 '/chat/agent_001'
     * @param replace - 是否替换当前历史记录（不增加新条目），默认 false
     * 
     * @example
     * router.navigate('/chat/agent_001');        // 新增历史记录
     * router.navigate('/settings', true);         // 替换当前历史记录
     */
    navigate(path: string, replace: boolean = false): void {
        if (replace) {
            window.history.replaceState(null, '', path);
        } else {
            window.history.pushState(null, '', path);
        }

        this.handleCurrentPath();

        if (this.debug) {
            console.log('[Router] 导航:', path);
        }
    }

    /**
     * 启动路由
     * 立即处理当前路径，开始监听路由变化
     */
    start(): void {
        this.handleCurrentPath();

        if (this.debug) {
            console.log('[Router] 启动完成');
        }
    }

    /**
     * 获取当前匹配到的路由信息
     */
    getCurrentRoute(): ParsedRoute | null {
        return this.currentRoute;
    }
}