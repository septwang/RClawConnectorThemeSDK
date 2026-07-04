/**
 * ResourceLoader - 本地资源加载器
 *
 * 职责：
 *   加载主题 manifest.json 中声明的所有本地资源（CSS、JS、HTML 组件、皮肤）
 *   通过 postMessage → Rust read_theme_file 命令读取文件内容
 *
 * 不负责：
 *   - 后端 API 调用（由 ApiClient 负责）
 *
 * 工作流程：
 *   1. loadManifest('/default/manifest.json') → 获取资源清单
 *   2. loadAll() → 逐项加载 CSS/JS/HTML 组件
 *      - CSS：读取内容，注入 <style> 到 <head>
 *      - JS：读取内容，new Function() 执行
 *      - HTML 组件：读取内容，缓存到内存
 *
 * @example
 * const loader = new ResourceLoader(debug);
 * await loader.loadManifest('/default/manifest.json');
 * await loader.loadAll();
 */

import type { Manifest, LoadedResources } from '../types/index.js';

export class ResourceLoader {
    /** 是否开启调试模式 */
    private debug: boolean;

    /** 当前加载的清单 */
    private manifest: Manifest | null = null;

    /** 已加载的资源集合 */
    private resources: LoadedResources = {
        css: [],
        js: [],
        html: {}
    };

    /** 请求 ID 自增计数器 */
    private requestId: number = 0;

    /**
     * 构造函数
     * @param debug - 是否开启调试模式
     */
    constructor(debug: boolean = false) {
        this.debug = debug;
    }

    /**
     * 通过 postMessage 向 Connector 请求读取本地文件
     *
     * @param filePath - 文件路径，如 '/default/manifest.json'
     * @returns 文件内容字符串
     */
    private async readFile(filePath: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const id = `file-${Date.now()}-${++this.requestId}`;

            // 从路径中提取主题名称
            // 路径格式：/{theme}/xxx/yyy
            const parts = filePath.replace(/^\//, '').split('/');
            const theme = parts[0] || 'default';
            const path = parts.slice(1).join('/');

            if (this.debug) {
                console.log('[ResourceLoader] 读取文件:', theme, path);
            }

            // 监听响应
            const handler = (event: MessageEvent) => {
                if (event.data?.type === 'read-file-response' && event.data?.requestId === id) {
                    window.removeEventListener('message', handler);
                    const result = event.data.result;
                    if (result.ok) {
                        resolve(result.data);
                    } else {
                        reject(new Error(result.error || '读取文件失败'));
                    }
                }
            };
            window.addEventListener('message', handler);

            // 发送请求
            window.parent.postMessage({
                type: 'read-file',
                requestId: id,
                payload: { theme, path }
            }, '*');

            // 10 秒超时
            setTimeout(() => {
                window.removeEventListener('message', handler);
                reject(new Error(`读取文件超时: ${filePath}`));
            }, 10000);
        });
    }

        /**
     * 加载主题目录下的二进制文件（图片等），返回 base64
     * 通过 postMessage → Rust read_theme_media 命令读取文件内容
     *
     * @param theme - 主题名称，如 "default"
     * @param path - 相对于主题目录的文件路径，如 "skins/girl/avatar.png"
     * @returns base64 编码的文件内容
     *
     * @example
     * const base64 = await loader.loadMedia('default', 'skins/girl/avatar.png');
     * img.src = 'data:image/png;base64,' + base64;
     */
        async loadMedia(theme: string, path: string): Promise<string> {
            return new Promise((resolve, reject) => {
                const id = `media-${Date.now()}-${++this.requestId}`;
    
                if (this.debug) {
                    console.log('[ResourceLoader] 加载媒体文件:', theme, path);
                }
    
                const handler = (event: MessageEvent) => {
                    if (event.data?.type === 'read-media-response' && event.data?.requestId === id) {
                        window.removeEventListener('message', handler);
                        const result = event.data.result;
                        if (result.ok) {
                            resolve(result.data);
                        } else {
                            reject(new Error(result.error || '读取文件失败'));
                        }
                    }
                };
                window.addEventListener('message', handler);
    
                window.parent.postMessage({
                    type: 'read-media',
                    requestId: id,
                    payload: { theme, path }
                }, '*');
    
                setTimeout(() => {
                    window.removeEventListener('message', handler);
                    reject(new Error(`读取文件超时: ${path}`));
                }, 10000);
            });
        }

    // ========================================================================
    // 清单加载
    // ========================================================================

    /**
     * 加载资源清单（manifest.json）
     *
     * @param manifestUrl - manifest.json 文件路径，如 '/default/manifest.json'
     * @returns 清单对象
     *
     * @example
     * const manifest = await loader.loadManifest('/default/manifest.json');
     * console.log(manifest.name); // "RClaw Default Theme"
     */
    async loadManifest(manifestUrl: string): Promise<Manifest> {
        if (this.debug) {
            console.log('[ResourceLoader] 加载清单:', manifestUrl);
        }

        const text = await this.readFile(manifestUrl);
        const manifest = JSON.parse(text);
        this.manifest = manifest;

        if (this.debug) {
            console.log('[ResourceLoader] 清单加载完成:', manifest.name);
        }

        return manifest;
    }

    // ========================================================================
    // 批量加载
    // ========================================================================

    /**
     * 加载清单中声明的所有资源（CSS、JS、HTML 组件）
     *
     * @returns 已加载的资源集合
     *
     * @example
     * await loader.loadAll();
     */
    async loadAll(): Promise<LoadedResources> {
        if (!this.manifest) {
            throw new Error('请先调用 loadManifest() 加载清单');
        }

        const tasks: Promise<any>[] = [];

        // 并行加载所有 CSS
        for (const cssUrl of this.manifest.css) {
            tasks.push(this.loadCSS(cssUrl));
        }

        // 并行加载所有 JS
        for (const jsUrl of this.manifest.js) {
            tasks.push(this.loadJS(jsUrl));
        }

        // 并行加载所有 HTML 组件
        for (const [name, htmlUrl] of Object.entries(this.manifest.components)) {
            tasks.push(this.loadHTML(name, htmlUrl));
        }

        await Promise.all(tasks);

        // 异步预加载静态资源和皮肤图片（不阻塞资源加载）
        this._preloadAssets();
        this._preloadSkinImages();

        if (this.debug) {
            console.log('[ResourceLoader] 所有资源加载完成');
        }

        return this.resources;
    }

    /**
     * 预加载静态资源（如 icon 等）到内存缓存
     */
    private _preloadAssets(): void {
        if (!this.manifest || !Array.isArray(this.manifest.assets)) return;

        for (const assetPath of this.manifest.assets) {
            const parts = assetPath.replace(/^\/+/, '').split('/');
            const theme = parts[0] || 'default';
            const relativePath = parts.slice(1).join('/');
            const fileName = parts[parts.length - 1];

            this.loadMedia(theme, relativePath)
                .then((b64) => {
                    if (!(window as any).__rclaw_asset_cache__) {
                        (window as any).__rclaw_asset_cache__ = {};
                    }
                    (window as any).__rclaw_asset_cache__[fileName] = b64;
                })
                .catch(() => {});
        }
    }

    /**
     * 预加载皮肤目录下的所有文件到内存缓存
     * 在 loadAll() 时自动调用，确保用户打开皮肤选择时资源已就绪
     */
    private _preloadSkinImages(): void {
        if (!this.manifest || !Array.isArray(this.manifest.skins)) return;

        // 提取皮肤目录名
        const dirSet = new Set<string>();
        for (const skinPath of this.manifest.skins) {
            const parts = skinPath.replace(/^\/+/, '').split('/');
            const skinsIdx = parts.indexOf('skins');
            if (skinsIdx !== -1 && parts.length > skinsIdx + 1) {
                const dirName = parts[skinsIdx + 1];
                if (dirName && !dirName.includes('.')) {
                    dirSet.add(dirName);
                }
            }
        }

        // 异步加载每个皮肤目录下的所有文件
        for (const dir of dirSet) {
            const dirFiles = this.manifest.skins.filter(p => p.includes('/skins/' + dir + '/'));
            for (const filePath of dirFiles) {
                const parts = filePath.replace(/^\/+/, '').split('/');
                const skinsIdx = parts.indexOf('skins');
                const relativePath = parts.slice(skinsIdx).join('/');
                const fileName = parts[parts.length - 1];
                const isJson = fileName.endsWith('.json');

                const loadPromise = isJson
                    ? this.readThemeFile('default', relativePath)
                    : this.loadMedia('default', relativePath);

                loadPromise
                    .then((data) => {
                        if (!(window as any).__rclaw_skin_cache__) {
                            (window as any).__rclaw_skin_cache__ = {};
                        }
                        if (!(window as any).__rclaw_skin_cache__[dir]) {
                            (window as any).__rclaw_skin_cache__[dir] = {};
                        }
                        // JSON 文件解析后存对象，其他文件存 base64
                        (window as any).__rclaw_skin_cache__[dir][fileName] = isJson ? JSON.parse(data as string) : data;
                    })
                    .catch(() => {});
            }
        }
    }

    // ========================================================================
    // CSS 加载
    // ========================================================================

    /**
     * 加载 CSS 文件并自动注入到页面 <head> 中
     *
     * @param url - CSS 文件路径，如 '/default/css/main.css'
     * @returns CSS 内容字符串
     *
     * @example
     * await loader.loadCSS('/default/css/main.css');
     */
    async loadCSS(url: string): Promise<string> {
        if (this.debug) {
            console.log('[ResourceLoader] 加载 CSS:', url);
        }

        const cssText = await this.readFile(url);
        this.resources.css.push(cssText);

        // 创建 <style> 标签注入到页面
        const style = document.createElement('style');
        style.textContent = cssText;
        document.head.appendChild(style);

        return cssText;
    }

    // ========================================================================
    // JS 加载
    // ========================================================================

    /**
     * 加载 JS 文件并执行
     *
     * 使用 new Function() 执行代码，比 eval() 更安全。
     * 传入 exports 对象，模块的导出可以通过 exports.xxx 访问。
     *
     * @param url - JS 文件路径，如 '/default/js/app.js'
     * @returns 模块的 exports 对象
     *
     * @example
     * const module = await loader.loadJS('/default/js/app.js');
     */
    async loadJS(url: string): Promise<any> {
        if (this.debug) {
            console.log('[ResourceLoader] 加载 JS:', url);
        }

        const jsText = await this.readFile(url);

        // 用 Function 执行 JS 代码，传入 exports 对象
        const moduleExports: any = {};
        const func = new Function('exports', jsText);
        func(moduleExports);

        this.resources.js.push(moduleExports);
        return moduleExports;
    }

    // ========================================================================
    // HTML 组件加载
    // ========================================================================

    /**
     * 加载 HTML 组件模板并缓存
     *
     * @param name - 组件名称，如 'ChatArea'
     * @param url - HTML 文件路径，如 '/default/components/ChatArea.html'
     * @returns HTML 内容字符串
     *
     * @example
     * const html = await loader.loadHTML('ChatArea', '/default/components/ChatArea.html');
     */
    async loadHTML(name: string, url: string): Promise<string> {
        if (this.debug) {
            console.log('[ResourceLoader] 加载 HTML 组件:', name, url);
        }

        const html = await this.readFile(url);
        this.resources.html[name] = html;
        return html;
    }
    
    /**
     * 写入文件到主题目录
     *
     * 通过 postMessage → Connector main.js → invoke('write_theme_file')
     * 写入 ~/.rclaw/themes/{theme}/{path}
     *
     * @param theme - 主题名称，如 'default'
     * @param path - 相对于主题目录的文件路径，如 'agents/001/skin.json'
     * @param content - 文件内容字符串
     *
     * @example
     * await loader.writeThemeFile('default', 'agents/001/skin.json', '{"skin":"girl"}');
     */
    async writeThemeFile(theme: string, path: string, content: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const id = `write-${Date.now()}-${++this.requestId}`;

            const handler = (event: MessageEvent) => {
                if (event.data?.type === 'write-file-response' && event.data?.requestId === id) {
                    window.removeEventListener('message', handler);
                    const result = event.data.result;
                    if (result.ok) {
                        resolve();
                    } else {
                        reject(new Error(result.error || '写入文件失败'));
                    }
                }
            };
            window.addEventListener('message', handler);

            window.parent.postMessage({
                type: 'write-file',
                requestId: id,
                payload: { theme, path, content }
            }, '*');

            setTimeout(() => {
                window.removeEventListener('message', handler);
                reject(new Error(`写入文件超时: ${path}`));
            }, 10000);
        });
    }
    
    /**
     * 读取主题目录下的文件
     *
     * 通过 postMessage → Connector main.js → invoke('read_theme_file')
     * 读取 ~/.rclaw/themes/{theme}/{path}，找不到则回退到内置主题
     *
     * @param theme - 主题名称，如 'default'
     * @param path - 相对于主题目录的文件路径，如 'agents/001/skin.json'
     * @returns 文件内容字符串
     *
     * @example
     * const content = await loader.readThemeFile('default', 'agents/001/skin.json');
     * const config = JSON.parse(content);
     */
    async readThemeFile(theme: string, path: string): Promise<string> {
        return new Promise((resolve, reject) => {
            const id = `read-${Date.now()}-${++this.requestId}`;

            const handler = (event: MessageEvent) => {
                if (event.data?.type === 'read-file-response' && event.data?.requestId === id) {
                    window.removeEventListener('message', handler);
                    const result = event.data.result;
                    if (result.ok) {
                        resolve(result.data);
                    } else {
                        reject(new Error(result.error || '读取文件失败'));
                    }
                }
            };
            window.addEventListener('message', handler);

            window.parent.postMessage({
                type: 'read-file',
                requestId: id,
                payload: { theme, path }
            }, '*');

            setTimeout(() => {
                window.removeEventListener('message', handler);
                reject(new Error(`读取文件超时: ${path}`));
            }, 10000);
        });
    }

    // ========================================================================
    // 查询方法
    // ========================================================================

    /**
     * 获取已加载的组件 HTML
     * @param name - 组件名称
     */
    getComponentHTML(name: string): string | undefined {
        return this.resources.html[name];
    }

    /**
     * 获取已加载的所有资源
     */
    getResources(): LoadedResources {
        return this.resources;
    }

    /**
     * 获取当前清单
     */
    getManifest(): Manifest | null {
        return this.manifest;
    }
}