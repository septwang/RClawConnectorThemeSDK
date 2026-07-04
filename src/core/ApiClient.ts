/**
 * ApiClient - 后端 API 调用客户端
 *
 * 职责：
 *   只负责调用后端业务 API（Agent、消息、工具、插件等）
 *   通过 postMessage 发送 api-request，由 Connector 代理到服务器
 *
 * 不负责：
 *   - 本地资源加载（由 ResourceLoader 负责）
 *   - WebSocket 实时通信（由 WebSocketClient 负责）
 *
 * 通信机制：
 *   window.parent.postMessage({ type: 'api-request', requestId, payload })
 *   Connector 接收后转发到 Rust 侧，Rust 发起 HTTP 请求，再通过 postMessage 返回
 *
 * 所有 API 端点来源：g:\workspace\RClaw-linux\src\channels\handlers
 */

import type { Agent, Session, Message, Task, TokenUsage, Tool, Plugin } from '../types/index.js';

export class ApiClient {
    /** 是否开启调试模式，开启后控制台打印请求/响应日志 */
    private debug: boolean;

    /** 请求 ID 自增计数器，用于唯一标识每个请求 */
    private requestId: number = 0;

    /** 
     * 待处理请求映射表
     * key: requestId, value: { resolve, reject }
     * 收到响应时根据 requestId 找到对应的 Promise 并 resolve/reject
     */
    private pendingRequests: Map<string, {
        resolve: (value: any) => void;
        reject: (reason: any) => void;
    }> = new Map();

    /**
     * 构造函数
     * @param debug - 是否开启调试模式
     */
    constructor(debug: boolean = false) {
        this.debug = debug;
        this.setupMessageListener();
    }

    /**
     * 设置 postMessage 响应监听器
     * 
     * 监听来自 Connector 的 api-response 消息，
     * 根据 requestId 找到对应的 pending Promise 并 resolve
     * 
     * 消息格式：
     *   { type: 'api-response', requestId: 'xxx', result: { ... } }
     */
    private setupMessageListener(): void {
        window.addEventListener('message', (event) => {
            const data = event.data;
            // 只处理 api-response 类型的消息
            if (data?.type !== 'api-response') return;

            const pending = this.pendingRequests.get(data.requestId);
            if (pending) {
                this.pendingRequests.delete(data.requestId);
                if (this.debug) {
                    console.log('[ApiClient] 收到响应:', data.requestId, data.result);
                }
                // Connector 返回 { ok: true, data: {...} }，自动解包取出 data
                var result = data.result;
                if (result && result.ok && result.data !== undefined) {
                    pending.resolve(result.data);
                } else {
                    pending.resolve(result);
                }
            }
        });
    }

    /**
     * 发送 API 请求（底层方法）
     * 
     * 通过 postMessage 向 Connector 发送 api-request，
     * 返回一个 Promise，在收到对应 api-response 时 resolve
     * 
     * @param endpoint - API 路径，如 '/api/agents/list'
     * @param method - HTTP 方法，默认 'GET'
     * @param body - 请求体（仅 POST/PUT/PATCH 时使用）
     * @returns Promise，resolve 为后端响应的 JSON 数据
     * 
     * 超时机制：10分钟未收到响应则 reject
     */
    private async request(endpoint: string, method: string = 'GET', body?: any): Promise<any> {
        return new Promise((resolve, reject) => {
            // 生成唯一请求 ID：时间戳 + 自增序号
            const id = `${Date.now()}-${++this.requestId}`;
            this.pendingRequests.set(id, { resolve, reject });

            // 构建请求负载
            const payload = {
                endpoint,
                method,
                body: body ? JSON.stringify(body) : null,
                headers: {}
            };

            if (this.debug) {
                console.log('[ApiClient] 发送请求:', { endpoint, method, body });
            }

            // 通过 postMessage 发送到 Connector
            window.parent.postMessage({
                type: 'api-request',
                requestId: id,
                payload
            }, '*');

            // 10 分钟超时
            setTimeout(() => {
                if (this.pendingRequests.has(id)) {
                    this.pendingRequests.delete(id);
                    reject(new Error(`请求超时: ${endpoint}`));
                }
            }, 600000);
        });
    }


        // ========================================================================
    // 用户信息
    // ========================================================================

    /**
     * 获取当前用户信息（含 wizardData）
     * 
     * 路由：GET /api/auth/me
     * 
     * @returns 用户信息对象，包含 id、email、role、wizardData
     * 
     * wizardData 结构：
     *   { "agents": { "jid1": { "name": "...", "initStep": 2, ... }, ... } }
     * 
     * @example
     * const user = await api.getMe();
     * const agents = user.wizardData?.agents || {};
     */
    async getMe(): Promise<any> {
        return await this.request('/api/auth/me');
    }

    // ========================================================================
    // Agent 核心管理
    // ========================================================================

    /**
     * 获取当前用户的所有 Agent 列表
     * 
     * 路由：GET /api/agents/list
     * 
     * @returns Agent 对象数组，每个 Agent 包含 id、name、isMain、initStep
     * 
     * @example
     * const agents = await api.getAgents();
     * console.log(agents[0].name); // "助手1"
     */
    async getAgents(): Promise<Agent[]> {
        const result = await this.request('/api/agents/list');
        return result?.agents || [];
    }

    /**
     * 删除 Agent
     * 
     * 路由：POST /api/agents/delete
     * 
     * @param jid - Agent ID
     * 
     * 说明：
     *   - 删除内容包括 Docker 容器、groups/{jid}/ 目录、
     *     data/ipc/{jid}/ 目录、data/sessions/{jid}/ 目录、
     *     messages.db 中的相关记录、wizard_data 中的配置
     * 
     * @example
     * await api.deleteAgent('001');
     */
    async deleteAgent(jid: string): Promise<void> {
        await this.request('/api/agents/delete', 'POST', { jid });
    }

    /**
     * 重命名 Agent
     * 
     * 路由：POST /api/agents/rename
     * 
     * @param jid - Agent ID
     * @param name - 新名称
     * 
     * 说明：
     *   - 同时更新 wizard_data 和 registered_groups 表中的名称
     * 
     * @example
     * await api.renameAgent('001', '我的助手');
     */
    async renameAgent(jid: string, name: string): Promise<void> {
        await this.request('/api/agents/rename', 'POST', { jid, name });
    }

    /**
     * 重启 Agent 容器
     * 
     * 路由：POST /api/agents/restart
     * 
     * @param jid - Agent ID
     * 
     * 说明：
     *   - 执行 docker restart 命令重启 Agent 容器
     *   - 配置变更后需要调用此方法才能生效
     * 
     * @example
     * await api.restartAgent('001');
     */
    async restartAgent(jid: string): Promise<void> {
        await this.request('/api/agents/restart', 'POST', { jid });
    }

    /**
     * 分步注册 Agent
     * 
     * 路由：POST /api/agents/register-step
     * 
     * @param jid - Agent ID
     * @param phase - 步骤：init | memories | tools | skills | finalize
     * @param batch - 批次号（仅 tools/skills 需要）
     * @returns 注册进度信息
     */
    async registerAgentStep(jid: string, phase: string, batch?: number): Promise<any> {
        const body: any = { jid, phase };
        if (batch !== undefined) body.batch = batch;
        return await this.request('/api/agents/register-step', 'POST', body);
    }

    // ========================================================================
    // Agent 初始化步骤（向导进度保存/读取）
    // ========================================================================

    /**
     * 获取 Agent 初始化步骤配置
     * 
     * 路由：GET /api/agents/init-step?jid=001
     * 
     * @param jid - Agent ID
     * @returns 当前已保存的配置对象，包含 config 字段
     * 
     * 说明：
     *   - 返回 { config: { name, model, tools, ... } } 格式
     *   - config 可能为 null（尚未保存任何步骤）
     * 
     * @example
     * const result = await api.getInitStep('001');
     * console.log(result.config?.name);
     */
    async getInitStep(jid: string): Promise<any> {
        return await this.request('/api/agents/init-step?jid=' + encodeURIComponent(jid));
    }

    /**
     * 保存 Agent 初始化步骤配置（每步自动调用）
     * 
     * 路由：POST /api/agents/init-step
     * 
     * @param jid - Agent ID
     * @param config - 配置对象，会与已有配置合并
     * 
     * 说明：
     *   - 前端创建 Agent 时分多步填写信息，每完成一步就调用此方法保存进度
     *   - config 中的字段会合并到已有配置中（浅合并）
     * 
     * @example
     * await api.saveInitStep('001', { name: '我的助手', initStep: 2 });
     */
    async saveInitStep(jid: string, config: any): Promise<void> {
        await this.request('/api/agents/init-step', 'POST', { jid, config });
    }

    // ========================================================================
    // 会话相关
    // ========================================================================

    /**
     * 获取指定 Agent 的会话历史列表
     * 
     * 路由：GET /api/agents/sessions?jid=001
     * 
     * @param jid - Agent ID
     * @returns Session 对象数组，按创建时间倒序排列
     * 
     * 说明：
     *   - 扫描 Agent 的 sessions/ 目录下的 .json 文件
     *   - 每个 session 包含 id、filename、created_at、preview
     *   - preview 是第一条用户消息的前 50 字符
     * 
     * @example
     * const sessions = await api.getSessions('001');
     * sessions.forEach(s => console.log(s.preview));
     */
    async getSessions(jid: string): Promise<Session[]> {
        const result = await this.request('/api/agents/sessions?jid=' + encodeURIComponent(jid));
        return result?.sessions || [];
    }

    /**
     * 获取指定会话的消息列表（分页）
     * 
     * 路由：GET /api/agents/session/messages
     * 
     * @param jid       - Agent ID
     * @param sessionId - 会话 ID（可选，不传则扫描所有会话文件）
     * @param limit     - 每页条数，默认 50
     * @param offset    - 偏移量，默认 0
     * @param date      - 日期筛选，格式 YYYY-MM-DD（可选）
     * @returns { messages, total, hasMore }
     */
    async getMessages(
        jid: string,
        sessionId?: string,
        limit: number = 50,
        offset: number = 0,
        date?: string
    ): Promise<{ messages: Message[]; total: number; hasMore: boolean }> {
        let url = '/api/agents/session/messages?jid=' + encodeURIComponent(jid);
        if (sessionId) {
            url += '&sessionId=' + encodeURIComponent(sessionId);
        }
        url += '&limit=' + limit + '&offset=' + offset;
        if (date) {
            url += '&date=' + encodeURIComponent(date);
        }
        return await this.request(url);
    }

    // ========================================================================
    // 工具相关
    // ========================================================================

    /**
     * 获取 Agent 已安装的工具列表
     * 
     * 路由：GET /api/agents/tools/list?jid=001
     * 
     * @param jid - Agent ID
     * @returns Tool 对象数组，每个工具包含 id、name、description
     * 
     * 说明：
     *   - 扫描 Agent 的 plugins/tools/ 目录
     *   - 从每个工具的 tool.json 读取名称和描述
     * 
     * @example
     * const tools = await api.getTools('001');
     * tools.forEach(t => console.log(t.name, t.description));
     */
    async getTools(jid: string): Promise<Tool[]> {
        const result = await this.request('/api/agents/tools/list?jid=' + encodeURIComponent(jid));
        return result?.tools || [];
    }

    /**
     * 为 Agent 添加工具
     * 
     * 路由：POST /api/agents/tools/add
     * 
     * @param jid - Agent ID
     * @param toolId - 工具 ID（目录名），如 'web_search'
     * 
     * 说明：
     *   - 从本地仓库复制工具到 Agent 的 plugins/tools/ 目录
     *   - 优先从用户下载的 plugins/tools/ 找，其次从 builtin/tools/ 找
     *   - 读取 tool.json，向量化写入 tools 表
     * 
     * @example
     * await api.addTool('001', 'web_search');
     */
    async addTool(jid: string, toolId: string): Promise<void> {
        await this.request('/api/agents/tools/add', 'POST', { jid, toolId });
    }

    /**
     * 从 Agent 移除工具
     * 
     * 路由：POST /api/agents/tools/remove
     * 
     * @param jid - Agent ID
     * @param toolId - 工具 ID
     * 
     * 说明：
     *   - 删除 Agent 的 plugins/tools/{toolId}/ 目录
     *   - 从向量库的 tools 表中删除对应记录
     * 
     * @example
     * await api.removeTool('001', 'web_search');
     */
    async removeTool(jid: string, toolId: string): Promise<void> {
        await this.request('/api/agents/tools/remove', 'POST', { jid, toolId });
    }

    // ========================================================================
    // 技能相关
    // ========================================================================

    /**
     * 获取 Agent 已安装的技能列表
     * 
     * 路由：GET /api/agents/skills/list?jid=001
     * 
     * @param jid - Agent ID
     * @returns Skill 对象数组，每个 skill 包含 id、name、description
     * 
     * 说明：
     *   - 扫描 Agent 的 skills/ 目录
     *   - 从每个 Skill 的 SKILL.md 读取描述
     * 
     * @example
     * const skills = await api.getSkills('001');
     * skills.forEach(s => console.log(s.name));
     */
    async getSkills(jid: string): Promise<any[]> {
        const result = await this.request('/api/agents/skills/list?jid=' + encodeURIComponent(jid));
        return result?.skills || [];
    }

    /**
     * 为 Agent 添加 Skill
     * 
     * 路由：POST /api/agents/skills/add
     * 
     * @param jid - Agent ID
     * @param skillId - Skill ID（目录名），如 'deep-research'
     * 
     * 说明：
     *   - 从本地仓库复制 Skill 到 Agent 的 skills/ 目录
     *   - 优先从用户下载的 plugins/skills/ 找，其次从 builtin/skills/ 找
     *   - 读取 SKILL.md，向量化写入 skills 表
     * 
     * @example
     * await api.addSkill('001', 'deep-research');
     */
    async addSkill(jid: string, skillId: string): Promise<void> {
        await this.request('/api/agents/skills/add', 'POST', { jid, skillId });
    }

    /**
     * 从 Agent 移除 Skill
     * 
     * 路由：POST /api/agents/skills/remove
     * 
     * @param jid - Agent ID
     * @param skillId - Skill ID
     * 
     * 说明：
     *   - 删除 Agent 的 skills/{skillId}/ 目录
     *   - 从向量库的 skills 表中删除对应记录
     * 
     * @example
     * await api.removeSkill('001', 'deep-research');
     */
    async removeSkill(jid: string, skillId: string): Promise<void> {
        await this.request('/api/agents/skills/remove', 'POST', { jid, skillId });
    }

    // ========================================================================
    // Agent 模型相关
    // ========================================================================

    /**
     * 获取 Agent 已安装的模型列表
     * 
     * 路由：GET /api/agents/model/list?jid=001
     * 
     * @param jid - Agent ID
     * @returns 模型对象数组，每个模型包含 id、name、description
     * 
     * 说明：
     *   - 扫描 Agent 的 plugins/models/ 目录
     *   - 从每个模型的 config.json 读取名称和描述
     * 
     * @example
     * const models = await api.getAgentModels('001');
     * models.forEach(m => console.log(m.name));
     */
    async getAgentModels(jid: string): Promise<any[]> {
        const result = await this.request('/api/agents/model/list?jid=' + encodeURIComponent(jid));
        return result?.models || [];
    }

    /**
     * 为 Agent 安装模型
     * 
     * 路由：POST /api/agents/model/add
     * 
     * @param jid - Agent ID
     * @param modelId - 模型 ID（目录名），如 'deepseek'
     * @returns 安装结果，包含 name
     * 
     * 说明：
     *   - 从本地仓库（优先 plugins/models/，其次 builtin/models/）复制模型到 Agent 目录
     *   - 读取 config.json 获取显示名称
     * 
     * @example
     * const result = await api.addAgentModel('001', 'deepseek');
     * console.log(result.name); // "DeepSeek"
     */
    async addAgentModel(jid: string, modelId: string): Promise<{ success: boolean; name: string }> {
        return await this.request('/api/agents/model/add', 'POST', { jid, modelId });
    }

    /**
     * 从 Agent 卸载模型
     * 
     * 路由：POST /api/agents/model/remove
     * 
     * @param jid - Agent ID
     * @param modelId - 模型 ID
     * 
     * 说明：
     *   - 删除 Agent 的 plugins/models/{modelId}/ 目录
     * 
     * @example
     * await api.removeAgentModel('001', 'deepseek');
     */
    async removeAgentModel(jid: string, modelId: string): Promise<void> {
        await this.request('/api/agents/model/remove', 'POST', { jid, modelId });
    }

    /**
     * 设置 Agent 当前使用的模型
     * 
     * 路由：POST /api/agents/model/set
     * 
     * @param jid - Agent ID
     * @param modelId - 模型 ID
     * @param apiKey - API Key（可选，不传则保留原值）
     * @param modelName - 模型名称（可选，不传则使用模型的默认值）
     * @param baseUrl - API 地址（可选，不传则使用模型的默认值或保留原值）
     * @param temperature - 温度参数（可选，0-2）
     * @param maxTokens - 最大 Token 数（可选）
     * 
     * 说明：
     *   - 更新 Agent 的 .env 文件中的模型相关配置
     *   - 内置模型不需要提前安装，仓库模型首次切换时自动复制
     *   - 配置变更后下次对话即生效，无需重启
     * 
     * @example
     * // 仅切换模型（使用默认配置）
     * await api.setAgentModel('001', 'deepseek');
     * 
     * @example
     * // 切换模型并自定义配置
     * await api.setAgentModel('001', 'deepseek', 'sk-xxx', 'deepseek-chat', 'https://api.deepseek.com', 0.7, 4096);
     */
    async setAgentModel(
        jid: string, 
        modelId: string, 
        apiKey?: string, 
        modelName?: string, 
        baseUrl?: string, 
        temperature?: number, 
        maxTokens?: number
    ): Promise<void> {
        const body: any = { jid, modelId };
        if (apiKey !== undefined) body.apiKey = apiKey;
        if (modelName !== undefined) body.modelName = modelName;
        if (baseUrl !== undefined) body.baseUrl = baseUrl;
        if (temperature !== undefined) body.temperature = temperature;
        if (maxTokens !== undefined) body.maxTokens = maxTokens;
        await this.request('/api/agents/model/set', 'POST', body);
    }

    /**
     * 获取 Agent 当前模型的配置
     * 
     * 路由：GET /api/agents/model/get?jid=001
     * 
     * @param jid - Agent ID
     * @returns 模型配置对象，包含 provider、modelName、baseUrl、modelId
     * 
     * 说明：
     *   - 读取 Agent 的 .env 配置和 wizard_data 中的模型信息
     *   - 返回当前正在使用的模型提供商标识和名称
     * 
     * @example
     * const config = await api.getAgentModelConfig('001');
     * console.log(config.provider, config.modelName);
     */
    async getAgentModelConfig(jid: string): Promise<any> {
        return await this.request('/api/agents/model/get?jid=' + encodeURIComponent(jid));
    }

    // ========================================================================
    // 插件市场相关（工具/模型/技能）
    // ========================================================================

    /**
     * 获取已安装的插件列表
     * 
     * 路由：GET /api/plugins/list?type=tool|model|skill
     * 
     * @param type - 插件类型：'tool' | 'model' | 'skill'
     * @returns 插件列表对象，包含 plugins 数组
     * 
     * 说明：
     *   - 扫描内置插件目录和用户安装的插件目录
     *   - 用户插件会覆盖同名的内置插件
     *   - 每个插件包含 id、name、version、author、description、builtin
     * 
     * @example
     * const result = await api.getPluginList('tool');
     * result.plugins.forEach(p => console.log(p.name, p.version));
     */
    async getPluginList(type: 'tool' | 'model' | 'skill'): Promise<{ plugins: Plugin[] }> {
        return await this.request('/api/plugins/list?type=' + encodeURIComponent(type));
    }

    /**
     * 获取插件市场列表（从官网 API 获取）
     * 
     * 路由：GET /api/plugins/market?type=tool|model|skill
     * 
     * @param type - 插件类型：'tool' | 'model' | 'skill'
     * @returns 市场列表数据
     * 
     * 说明：
     *   - 从 api.rclaw.me 获取可安装的插件列表
     *   - 用于展示插件商店内容
     * 
     * @example
     * const result = await api.getPluginMarket('tool');
     * console.log(result.plugins);
     */
    async getPluginMarket(type: 'tool' | 'model' | 'skill'): Promise<any> {
        return await this.request('/api/plugins/market?type=' + encodeURIComponent(type));
    }

    /**
     * 安装插件
     * 
     * 路由：POST /api/plugins/install
     * 
     * @param type - 插件类型：'tool' | 'model' | 'skill'
     * @param pluginId - 插件 ID
     * @param downloadUrl - 下载地址（必须来自官方域名 rclaw.me）
     * @param signature - 签名（Pro 版本需要）
     * @returns 安装结果，包含 version 和 updated 标志
     * 
     * 说明：
     *   - 下载插件包 → 验签 → 解压 → 验证 manifest.json → 安装到目标目录
     *   - 如果同版本已安装会返回 409 错误
     * 
     * @example
     * const result = await api.installPlugin('tool', 'web_search', 'https://cdn.rclaw.me/tools/web_search.tar.gz');
     * console.log(result.version);
     */
    async installPlugin(
        type: 'tool' | 'model' | 'skill',
        pluginId: string,
        downloadUrl: string,
        signature?: string
    ): Promise<{ success: boolean; version: string; updated: boolean }> {
        return await this.request('/api/plugins/install', 'POST', {
            type, pluginId, downloadUrl, signature
        });
    }

    /**
     * 卸载插件
     * 
     * 路由：POST /api/plugins/uninstall
     * 
     * @param type - 插件类型：'tool' | 'model' | 'skill'
     * @param pluginId - 插件 ID
     * 
     * 说明：
     *   - 从 plugins/{type}/{pluginId}/ 目录删除插件文件
     * 
     * @example
     * await api.uninstallPlugin('tool', 'web_search');
     */
    async uninstallPlugin(type: 'tool' | 'model' | 'skill', pluginId: string): Promise<void> {
        await this.request('/api/plugins/uninstall', 'POST', { type, pluginId });
    }

    /**
     * 检查插件更新
     * 
     * 路由：POST /api/plugins/check-update
     * 
     * @param type - 插件类型：'tool' | 'model' | 'skill'
     * @param pluginId - 插件 ID
     * @param currentVersion - 当前版本号
     * @returns 更新检查结果，包含 hasUpdate、latestVersion、changelog、downloadUrl
     * 
     * @example
     * const result = await api.checkPluginUpdate('tool', 'web_search', '1.0.0');
     * if (result.hasUpdate) {
     *     console.log('新版本:', result.latestVersion);
     * }
     */
    async checkPluginUpdate(
        type: 'tool' | 'model' | 'skill',
        pluginId: string,
        currentVersion: string
    ): Promise<{
        pluginId: string;
        currentVersion: string;
        latestVersion: string;
        hasUpdate: boolean;
        changelog: string | null;
        releaseDate: string | null;
        downloadUrl: string | null;
    }> {
        return await this.request('/api/plugins/check-update', 'POST', {
            type, pluginId, currentVersion
        });
    }

    /**
     * 获取模型插件的配置信息
     * 
     * 路由：GET /api/plugins/model-config?pluginId=deepseek
     * 
     * @param pluginId - 模型插件 ID，如 'deepseek'
     * @returns 模型配置对象，包含 name、defaultModel、defaultBaseUrl 等
     * 
     * 说明：
     *   - 优先从内置模型目录读取 config.json
     *   - 其次从用户安装的模型目录读取
     *   - 用于在安装模型前预览其配置
     * 
     * @example
     * const config = await api.getPluginModelConfig('deepseek');
     * console.log(config.defaultModel);
     */
    async getPluginModelConfig(pluginId: string): Promise<any> {
        return await this.request('/api/plugins/model-config?pluginId=' + encodeURIComponent(pluginId));
    }

    // ========================================================================
    // 模型测试
    // ========================================================================

    /**
     * 测试模型连接（验证 API Key 是否正确）
     * 
     * 路由：POST /api/models/test
     * 
     * @param provider - 模型提供商，如 'deepseek' | 'openai' | 'claude' | 'gemini' | 'ollama' | 'zhipu'
     * @param apiKey - API Key（Ollama 不需要）
     * @param model - 模型名称，如 'deepseek-chat'
     * @param baseUrl - 自定义 API 地址（可选，不传则使用提供商默认地址）
     * @returns 测试结果，success 为 true 表示连接成功
     * 
     * 说明：
     *   - 发送测试消息 "test" 到模型，验证 API Key 和模型配置
     *   - 5 秒超时
     * 
     * @example
     * const result = await api.testModel('deepseek', 'sk-xxx', 'deepseek-chat');
     * if (result.success) {
     *     console.log('模型连接成功');
     * } else {
     *     console.log('错误:', result.error);
     * }
     */
    async testModel(
        provider: string,
        apiKey: string,
        model: string,
        baseUrl?: string
    ): Promise<{ success: boolean; error?: string }> {
        return await this.request('/api/models/test', 'POST', {
            provider,
            apiKey,
            model,
            baseUrl: baseUrl || ''
        });
    }

    // ========================================================================
    // 定时任务相关
    // ========================================================================

    /**
     * 获取 Agent 的定时任务列表
     * 
     * 路由：GET /api/tasks/list?jid=001
     * 
     * @param jid - Agent ID
     * @returns Task 对象数组，按创建时间倒序排列
     * 
     * 说明：
     *   - 返回所有状态的任务（active/paused/completed）
     *   - 每个 task 包含 id、prompt、schedule_type、schedule_value、status、next_run、last_run
     * 
     * @example
     * const tasks = await api.getTasks('001');
     * tasks.forEach(t => console.log(t.prompt, t.status));
     */
    async getTasks(jid: string): Promise<Task[]> {
        const result = await this.request('/api/tasks/list?jid=' + encodeURIComponent(jid));
        return result?.tasks || [];
    }

    /**
     * 获取 Agent 的已完成任务列表
     * 
     * 路由：GET /api/tasks/completed?jid=001
     * 
     * @param jid - Agent ID
     * @returns 已完成的任务数组，按最后执行时间倒序排列
     * 
     * 说明：
     *   - 只返回 status = 'completed' 的任务
     *   - 用于查看历史执行记录
     * 
     * @example
     * const completed = await api.getCompletedTasks('001');
     * console.log('已完成任务数:', completed.length);
     */
    async getCompletedTasks(jid: string): Promise<Task[]> {
        const result = await this.request('/api/tasks/completed?jid=' + encodeURIComponent(jid));
        return result?.tasks || [];
    }

    /**
     * 获取 Agent 的待执行任务列表
     * 
     * 路由：GET /api/tasks/pending?jid=001
     * 
     * @param jid - Agent ID
     * @returns 待执行的任务数组，按下次执行时间正序排列
     * 
     * 说明：
     *   - 只返回 status = 'active' 或 'paused' 的任务
     *   - 暂停的任务也会显示，但不会被执行
     * 
     * @example
     * const pending = await api.getPendingTasks('001');
     * console.log('待执行任务数:', pending.length);
     */
    async getPendingTasks(jid: string): Promise<Task[]> {
        const result = await this.request('/api/tasks/pending?jid=' + encodeURIComponent(jid));
        return result?.tasks || [];
    }

    /**
     * 获取所有 Agent 的任务概览
     * 
     * 路由：GET /api/tasks/all
     * 
     * @returns 按 Agent 分组的任务数组，每个 Agent 包含 jid 和 tasks
     * 
     * 说明：
     *   - 返回所有 Agent 的所有任务
     *   - 按 Agent 分组，用于管理员查看全局任务情况
     * 
     * @example
     * const result = await api.getAllTasks();
     * result.tasks.forEach(group => {
     *     console.log(group.jid, group.tasks.length);
     * });
     */
    async getAllTasks(): Promise<{ tasks: { jid: string; tasks: Task[] }[] }> {
        return await this.request('/api/tasks/all');
    }

    // ========================================================================
    // Token 用量相关
    // ========================================================================

    /**
     * 获取 Agent 的 Token 使用统计
     * 
     * 路由：GET /api/token/usage?jid=001
     * 
     * @param jid - Agent ID
     * @returns Token 用量对象，包含 currentSession、today、thisMonth
     * 
     * 说明：
     *   - currentSession: 最近 24 小时的用量
     *   - today: 今日零点至今的用量
     *   - thisMonth: 本月 1 日至今的用量
     * 
     * @example
     * const usage = await api.getTokenUsage('001');
     * console.log('今日 Token:', usage.today.totalTokens);
     */
    async getTokenUsage(jid: string): Promise<TokenUsage> {
        return await this.request('/api/token/usage?jid=' + encodeURIComponent(jid));
    }

    /**
     * 获取 Token 使用历史（按天统计）
     * 
     * 路由：GET /api/token/history?jid=001&range=week
     * 
     * @param jid - Agent ID
     * @param range - 时间范围：'week'（最近7天）| 'month'（最近30天），默认 'week'
     * @returns 使用历史对象，包含 range 和 data 数组
     * 
     * 说明：
     *   - data 数组中每个元素包含 date（YYYY-MM-DD）和 total（当日用量）
     *   - 按日期倒序排列
     * 
     * @example
     * const history = await api.getTokenHistory('001', 'week');
     * history.data.forEach(d => console.log(d.date, d.total));
     */
    async getTokenHistory(
        jid: string,
        range: 'week' | 'month' = 'week'
    ): Promise<{ range: string; data: { date: string; total: number }[] }> {
        return await this.request(
            '/api/token/history?jid=' + encodeURIComponent(jid) + '&range=' + encodeURIComponent(range)
        );
    }

    /**
     * 获取所有 Agent 的 Token 用量汇总
     * 
     * 路由：GET /api/token/summary
     * 
     * @returns 汇总对象，包含 agents 数组和 totalToday、totalThisMonth
     * 
     * 说明：
     *   - 遍历 groups 目录下所有 Agent
     *   - 每个 Agent 包含 jid、name、today、thisMonth
     * 
     * @example
     * const summary = await api.getTokenSummary();
     * console.log('全局今日用量:', summary.totalToday);
     */
    async getTokenSummary(): Promise<{
        agents: { jid: string; name: string; today: number; thisMonth: number }[];
        totalToday: number;
        totalThisMonth: number;
    }> {
        return await this.request('/api/token/summary');
    }

    // ========================================================================
    // 文件管理相关
    // ========================================================================

    /**
     * 获取 Agent 工作区的文件列表
     * 
     * 路由：GET /api/agents/files?jid=001&subpath=media
     * 
     * @param jid - Agent ID
     * @param subpath - 子路径（可选，默认为空表示根目录）
     * @returns 文件/文件夹列表，每个元素包含 name 和 type（'dir' | 'file'）
     * 
     * 说明：
     *   - 隐藏文件（以 . 开头）不会被列出
     *   - 防止路径遍历攻击
     * 
     * @example
     * const files = await api.getFiles('001');
     * files.forEach(f => console.log(f.name, f.type));
     * 
     * @example
     * const mediaFiles = await api.getFiles('001', 'media');
     */
    async getFiles(jid: string, subpath: string = ''): Promise<{ name: string; type: string }[]> {
        const result = await this.request(
            '/api/agents/files?jid=' + encodeURIComponent(jid) + '&subpath=' + encodeURIComponent(subpath)
        );
        return result?.files || [];
    }

    /**
     * 读取 Agent 工作区的文件内容
     * 
     * 路由：GET /api/agents/files/read?jid=001&filename=CLAUDE.md
     * 
     * @param jid - Agent ID
     * @param filename - 文件路径（相对于 Agent 工作区根目录）
     * @returns 文件内容（UTF-8 字符串），文件不存在时返回空字符串
     * 
     * 说明：
     *   - 支持读取子目录中的文件（如 'logs/agent.log'）
     *   - 仅支持文本文件，UTF-8 编码
     * 
     * @example
     * const content = await api.readFile('001', 'CLAUDE.md');
     * console.log(content);
     */
    async readFile(jid: string, filename: string): Promise<string> {
        const result = await this.request(
            '/api/agents/files/read?jid=' + encodeURIComponent(jid) + '&filename=' + encodeURIComponent(filename)
        );
        return result?.content || '';
    }

    /**
     * 写入文件到 Agent 工作区
     * 
     * 路由：POST /api/agents/files/write
     * 
     * @param jid - Agent ID
     * @param filename - 文件路径（相对于 Agent 工作区根目录）
     * @param content - 文件内容
     * 
     * 说明：
     *   - 如果文件已存在，会被覆盖
     *   - 支持写入子目录中的文件（如 'logs/agent.log'）
     *   - 自动创建不存在的父目录
     *   - 仅支持文本内容，UTF-8 编码
     * 
     * @example
     * await api.writeFile('001', 'notes.txt', 'Hello World');
     */
    async writeFile(jid: string, filename: string, content: string): Promise<void> {
        await this.request('/api/agents/files/write', 'POST', { jid, filename, content });
    }

    // ========================================================================
    // 媒体文件
    // ========================================================================

    /**
     * 获取 Agent 的媒体文件
     * 
     * 路由：GET /api/agents/media?jid=001&filename=photo.jpg
     * 
     * @param jid - Agent ID
     * @param filename - 文件名
     * @returns 文件内容（根据扩展名设置正确的 Content-Type）
     * 
     * 说明：
     *   - 支持图片（jpg/png/gif/webp）、视频（mp4/webm）、音频（mp3/wav）、文档（pdf/txt/md）
     *   - 使用 path.basename 防止路径遍历攻击
     *   - 文件路径限制在 Agent 的 media/ 目录内
     * 
     * @example
     * // 注意：此方法返回的是二进制数据，通常不通过 ApiClient 调用
     * // 建议直接在 <img src="/api/agents/media?jid=001&filename=photo.jpg"> 中使用
     */
    async getMedia(jid: string, filename: string): Promise<any> {
        return await this.request(
            '/api/agents/media?jid=' + encodeURIComponent(jid) + '&filename=' + encodeURIComponent(filename)
        );
    }

    // ========================================================================
    // 系统管理
    // ========================================================================

    /**
     * 系统重置（恢复出厂状态）
     * 
     * 路由：POST /api/system/reset
     * 
     * @param email - 管理员邮箱
     * @param password - 管理员密码
     * @returns 重置结果，包含 success 和 message
     * 
     * 说明：
     *   - 只有拥有主 Agent 的用户可以执行重置
     *   - 清空所有数据：数据库、Agent、IPC、密钥等
     *   - 重置后需要重新创建管理员账号
     *   - 此操作不可逆
     * 
     * @example
     * const result = await api.systemReset('admin@test.com', '123456');
     * console.log(result.message);
     */
    async systemReset(email: string, password: string): Promise<{ success: boolean; message: string }> {
        return await this.request('/api/system/reset', 'POST', { email, password });
    }

    
}