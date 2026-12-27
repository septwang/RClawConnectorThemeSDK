/**
 * WebSocketClient - WebSocket 通信客户端
 * 
 * 封装 WebSocket 连接和消息收发
 * 自动处理消息类型识别（PROCESS/THINKING/TRUEUSE）
 * 
 * ★ Agent 状态（state）也走这里，两条路【同一形状】★
 *   · 服务端状态一变就推：ws.on('state', (msg) => { msg.to / msg.state })
 *   · 连上那一刻的全量最小状态：ws.on('state_snapshot', (msg) => { msg.states })
 *   · 需要完整状态（比如点进聊天框要拿 asking 的问答全量包）：await ws.queryState(jid)
 *   msg.state 与 HTTP 接口 sdk.api.getSessionStatus(jid) 的返回【逐字段相同】
 *   （后端就是同一个 buildAgentState ⇒ 客户端一个处理函数吃两条路）
 *
 * ★ todo 快照也一样走这里 ★
 *   · 实时：ws.on('todo', (msg) => { msg.snapshot })  （todo_write 写的整表）
 *   · 恢复：state.todo（state_query / 状态接口里）
 * 
 * @example
 * const ws = new WebSocketClient();
 * ws.on('message', (msg) => {
 *     if (msg.type === 'process') {
 *         console.log('过程:', msg.content);
 *     } else {
 *         console.log('回复:', msg.content);
 *     }
 * });
 * ws.send('你好', 'agent_001');
 */

import type {
    WSMessage, WSProcessMessage, WSStateMessage, WSStateSnapshotMessage, WSTodoMessage,
    AgentState, TodoSnapshot,
} from '../types/index.js';
import { SystemText } from './SystemText.js';
import { parseItemsByMsgType } from './ProcessText.js';

export class WebSocketClient {
    private debug: boolean;
    /** 系统文案（解析过程/思考时翻 title 用；和 SDK 主实例共用一个，语言切换才同步） */
    private text: SystemText;
    private listeners: Map<string, Array<(data: any) => void>> = new Map();
    private currentAgentId: string | null = null;
    private subscribed: boolean = false;
    private pollInterval: ReturnType<typeof setInterval> | null = null;

    /**
     * ★ 最近一次收到的 Agent 状态（jid → state）★
     *
     * 为什么 SDK 要自己留一份：
     *   SDK 在 init() 时就把 ws 订阅挂上了（shell 也是收到 ws-subscribe 才开始取队列），
     *   而主题要到 __rclaw_sdk_ready__ 之后才 boot、才注册 on('state'/'state_snapshot')。
     *   中间这几百毫秒里，【鉴权后的第一份 state_snapshot】和紧跟的状态推送就到了 ——
     *   没有缓存的话，它们 emit 给 0 个监听者 ⇒ 刚进 App 那一下状态全丢 ✗
     *   （列表点点全空、预览写不出原因，而且不会有第二次快照来救 ✗）
     *
     * ⇒ 收到就存，主题注册监听后先 getStates() 补一份，再听后续推送 ✓
     * （state_snapshot 是权威全量 ⇒ 直接整份替换；state 是单点更新 ⇒ 覆盖那一个 ✓）
     */
    private stateCache: Record<string, AgentState> = {};

    /**
     * 构造函数
     * @param debug - 是否开启调试日志
     * @param text  - 系统文案实例（不传就自己 new 一个；SDK 会把主实例传进来）
     */
    constructor(debug: boolean = false, text?: SystemText) {
        this.debug = debug;
        this.text = text ?? new SystemText();
        this.setupMessageListener();
        this.subscribe();
    }

    /**
     * 设置消息监听器，接收 WebSocket 消息
     */
    private setupMessageListener(): void {
        window.addEventListener('message', (event) => {
            const data = event.data;
            if (data?.type !== 'ws-message') return;
            
            if (this.debug) {
                console.log('[WebSocketClient] 收到消息:', data.data);
            }
            this.handleMessage(data.data);
        });
    }


    /**
     * 处理收到的消息，v3.0 结构化 - 直接用 msg.type 字段
     *
     * ★ 分流规则（每种载荷一个事件，绝不混在一起）★
     *   process / thinking → 解析 + 本地化后 emit 同名事件
     *   state              → emit('state')           状态推送 / queryState 的答复
     *   state_snapshot     → emit('state_snapshot')  连上后的全量最小状态
     *   todo               → emit('todo')            todo 快照推送（msg.snapshot）
     *   其它（含 message） → emit('message')
     *   ⇒ 状态不会再被当成一条【聊天消息】派发 ✓
     */
    private handleMessage(rawMsg: any): void {
        const type = rawMsg.type || 'message';
        
        const msg: WSMessage = {
            type: type,
            id: rawMsg.id || '',
            to: rawMsg.to || '',
            ...(rawMsg.project_id ? { project_id: String(rawMsg.project_id) } : {}),
            items: rawMsg.items || [],
            timestamp: rawMsg.timestamp || Date.now(),
            // ★role 必须原样带出来★（后端用它说明"这条是用户侧的还是 agent 的"）
            //   原来这里只挑了 5 个字段 ⇒ role 在这一层就被丢掉了 ✗
            role: rawMsg.role || '',
            raw: rawMsg
        };
        
        if (type === 'process' || type === 'thinking') {
            // ★ 按消息的 msgType 分流解析 + 本地化 ★
            //   thinking → 整条直通当思考（不解析标签）；process → 按标签细分
            const procMsg: WSProcessMessage = {
                ...msg,
                type: type as 'process' | 'thinking',
                items: parseItemsByMsgType(msg.items, type as 'process' | 'thinking', this.text),
            };
            this.emit(type, procMsg);
        } else if (type === 'state') {
            // ★ Agent 状态（状态一变就推；也是 queryState 的答复）★
            //   形状与 HTTP 接口一致：msg.state 就是 buildAgentState 的返回
            //   id 用于配对（queryState 时由客户端给、后端原样带回）
            const stateMsg: WSStateMessage = {
                type: 'state',
                to: rawMsg.to || '',
                id: rawMsg.id || '',
                state: rawMsg.state || { status: '' },
                timestamp: rawMsg.timestamp || Date.now(),
                raw: rawMsg,
            };
            if (stateMsg.to) this.stateCache[stateMsg.to] = stateMsg.state;   // ★先存再发★
            this.emit('state', stateMsg);
        } else if (type === 'state_snapshot') {
            // ★ 鉴权通过后的一次全量最小状态（断线重连会再来一次 ⇒ 重连即自动对账）★
            const snapMsg: WSStateSnapshotMessage = {
                type: 'state_snapshot',
                states: rawMsg.states || {},
                timestamp: rawMsg.timestamp || Date.now(),
                raw: rawMsg,
            };
            // 权威全量 ⇒ 整份替换（不只是 merge：上级删掉的 agent 也该从这里消失 ✓）
            this.stateCache = Object.assign({}, snapMsg.states);
            this.emit('state_snapshot', snapMsg);
        } else if (type === 'todo') {
            // ★ todo 快照推送（todo_write → .todo.json → host IPC → WS）★
            //   host 的通用通道把 tool 写的 items[0].content 原样带过来；
            //   这里解析成 { todos, updatedAt } 再 emit('todo')，主题/时间线不用自己 JSON.parse
            const snapshot = parseTodoSnapshot(rawMsg);
            if (!snapshot) return;
            const todoMsg: WSTodoMessage = {
                type: 'todo',
                id: rawMsg.id || '',
                to: rawMsg.to || '',
                timestamp: rawMsg.timestamp || Date.now(),
                snapshot,
                raw: rawMsg,
            };
            this.emit('todo', todoMsg);
        } else if (type === 'project_authorizations_changed') {
            // 账号主人的 Project 授权卡片数据变了（新邀请 / 新转移 / 已处理 / 被取消）。
            // 事件只做提醒，卡片会重新 GET /api/projects/authorizations/pending 取权威列表。
            this.emit('project_authorizations_changed', {
                type: 'project_authorizations_changed',
                timestamp: rawMsg.timestamp || Date.now(),
                raw: rawMsg,
            });
        } else if (type === 'account_invite_authorizations_changed') {
            this.emit('account_invite_authorizations_changed', {
                type: 'account_invite_authorizations_changed',
                timestamp: rawMsg.timestamp || Date.now(),
                raw: rawMsg,
            });
        } else {
            this.emit('message', msg);
        }
    }

    /**
     * 订阅消息推送
     */
    private subscribe(): void {
        if (this.subscribed) return;
        this.subscribed = true;
        
        window.parent.postMessage({ type: 'ws-subscribe' }, '*');
        
        this.pollInterval = setInterval(() => {
            window.parent.postMessage({ type: 'ws-get-messages' }, '*');
        }, 500);
    }

   /**
     * 发送消息
     * 
     * @param content - 消息内容
     * @param agentId - 目标 Agent ID（可选，默认使用当前 Agent）
     * @returns Promise<void>
     * 
     * @example
     * await ws.send('你好', 'agent_001');
     */
    send(items: Array<{ content: string; caption?: string; text?: string }>, agentId?: string, msgType?: string, clientMsgId?: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const target = agentId || this.currentAgentId;
            if (!target) {
                reject(new Error('未指定目标 Agent'));
                return;
            }
            
            const requestId = `msg-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            
            const handler = (event: MessageEvent) => {
                if (event.data?.type === 'ws-send-response' && event.data?.requestId === requestId) {
                    window.removeEventListener('message', handler);
                    const result = event.data.result;
                    if (result?.ok) {
                        resolve();
                    } else {
                        reject(new Error(result?.error || '消息发送失败'));
                    }
                }
            };
            window.addEventListener('message', handler);

            setTimeout(() => {
                window.removeEventListener('message', handler);
                reject(new Error('消息发送超时'));
            }, 330000);   // 必须 > Rust 侧 ACK_TIMEOUT_SECS_BULK(300s)，否则 JS 先超时又触发重发

            window.parent.postMessage({
                type: 'ws-send',
                requestId,
                payload: { 
                    msgType: msgType || 'message', 
                    // 【阶段 3 / 幂等键】由调用方传入；重发时必须复用同一个值
                    clientMsgId: clientMsgId || undefined,
                    data: { 
                        items: items,
                        agent: target, 
                        // 上下文由 Connector 外壳注入（原生时区/位置/设备）；时区兜底用浏览器 Intl
                        user_current_timezone: (((window as any).__RCLAW_CTX || {}).timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone,
                        user_current_location: (((window as any).__RCLAW_CTX || {}).location) || 'cannot locate user position',
                        user_current_device: (((window as any).__RCLAW_CTX || {}).device) || ''
                    } 
                }
            }, '*');
        });
    }


    /**
     * 发送文件（分片上传）
     * 
     * @param filename - 文件名
     * @param base64 - 文件内容的 base64 编码
     * @param index - 当前文件序号（从 1 开始）
     * @param total - 总文件数
     * @param agentId - 目标 Agent ID
     * @returns Promise<void>
     */
    sendFile(filename: string, base64: string, index: number, total: number, agentId?: string, clientMsgId?: string): Promise<void> {
        return new Promise((resolve, reject) => {
            const target = agentId || this.currentAgentId;
            if (!target) {
                reject(new Error('未指定目标 Agent'));
                return;
            }
            
            const requestId = `file-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
            
            const handler = (event: MessageEvent) => {
                if (event.data?.type === 'file-upload-response' && event.data?.requestId === requestId) {
                    window.removeEventListener('message', handler);
                    const result = event.data.result;
                    if (result?.ok) {
                        resolve();
                    } else {
                        reject(new Error(result?.error || '文件上传失败'));
                    }
                }
            };
            window.addEventListener('message', handler);

            setTimeout(() => {
                window.removeEventListener('message', handler);
                reject(new Error('文件上传超时'));
            }, 330000);   // 与「消息发送超时」保持一致：慢网速下大文件不能按分钟级卡死

            window.parent.postMessage({
                type: 'file-upload',
                requestId,
                payload: {
                    agent: target,
                    filename: filename,
                    data: base64,
                    index: index,
                    total: total,
                    // 【阶段 3 / 幂等键】由调用方传入；重发时必须复用同一个值
                    clientMsgId: clientMsgId || undefined
                }
            }, '*');
        });
    }
    /**
     * 【阶段 5.3】发送**一个字节分片**。
     *
     * 与 sendFile 的区别（两组字段并存，绝不能混）：
     *   - sendFile 的 index/total      = **文件**序号（这次选了第几个文件 / 共几个）
     *   - 本方法的 chunkIndex/chunkTotal = **字节分片**序号（这个文件被切成第几片 / 共几片）
     *
     * 服务端按 chunkIndex 落成 `<文件名>.part-<n>`，收齐 chunkTotal 片才拼装成成品。
     * 这样做换来三件事：
     *   1. 每片一个 ACK → 进度可以一片一片报（"服务端已收到第几片"，不是"浏览器写进 socket"）
     *   2. 超时只跟**片大小**有关，与文件总大小彻底解耦
     *   3. 可以在片边界取消
     *
     * @param opts.chunkData - 该片的 base64（不带 `data:...;base64,` 前缀）
     */
    sendFileChunk(opts: {
        filename: string;
        chunkData: string;
        chunkIndex: number;
        chunkTotal: number;
        fileIndex: number;
        fileTotal: number;
        agentId?: string;
        clientMsgId?: string;
    }): Promise<void> {
        return new Promise((resolve, reject) => {
            const target = opts.agentId || this.currentAgentId;
            if (!target) {
                reject(new Error('未指定目标 Agent'));
                return;
            }

            const requestId = `chunk-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

            const handler = (event: MessageEvent) => {
                if (event.data?.type === 'file-upload-response' && event.data?.requestId === requestId) {
                    window.removeEventListener('message', handler);
                    const result = event.data.result;
                    if (result?.ok) {
                        resolve();
                    } else {
                        reject(new Error(result?.error || '文件分片上传失败'));
                    }
                }
            };
            window.addEventListener('message', handler);

            setTimeout(() => {
                window.removeEventListener('message', handler);
                reject(new Error('文件分片上传超时'));
            }, 330000);   // 单片的超时；片很小，正常远用不到这么久

            window.parent.postMessage({
                type: 'file-upload',
                requestId,
                payload: {
                    agent: target,
                    filename: opts.filename,
                    data: opts.chunkData,
                    index: opts.fileIndex,
                    total: opts.fileTotal,
                    chunkIndex: opts.chunkIndex,
                    chunkTotal: opts.chunkTotal,
                    // 【阶段 3 / 幂等键】每片有自己稳定的 id，重发必须复用
                    clientMsgId: opts.clientMsgId || undefined,
                },
            }, '*');
        });
    }

   /**
     * 读取文件列表，校验类型和大小并转为 base64
     * 
     * 支持的类型：图片（jpg/png/gif/webp/bmp）、PDF、文本（txt/md/json/csv）
     * 不支持的格式会跳过，前端应提前提示用户
     * 
     * @param files - 用户选择的文件列表
     * @returns 处理后的文件数据数组
     * 
     * @example
     * const files = await ws.readFiles(input.files);
     */
    async readFiles(files: FileList | File[]): Promise<Array<{ name: string; size: number; base64: string; type: string }>> {
        const results: Array<{ name: string; size: number; base64: string; type: string }> = [];
        const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB
        const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', 
                     '.mp4', '.webm', '.mp3', '.wav',
                     '.pdf', '.txt', '.md', '.json', '.csv', '.log',
                     '.xml', '.yaml', '.yml',
                     '.js', '.ts', '.html', '.css', '.py', '.rs', '.go',
                     '.sh', '.java', '.c', '.cpp', '.h', '.rb', '.php',
                     '.swift', '.kt', '.scala', '.dart', '.lua', '.r', '.sql',
                     '.vue', '.svelte', '.toml', '.ini', '.cfg',
                     '.docx', '.xlsx', '.pptx'];

        for (let i = 0; i < files.length; i++) {
            const file = files[i];

            // 类型校验
            const ext = '.' + file.name.split('.').pop()?.toLowerCase();
            if (!ALLOWED_EXTENSIONS.includes(ext)) {
                console.warn('[WebSocketClient] ' + file.name + ' 格式不支持，跳过（支持：' + ALLOWED_EXTENSIONS.join(', ') + '）');
                continue;
            }

            // 大小校验
            if (file.size > MAX_FILE_SIZE) {
                console.warn('[WebSocketClient] ' + file.name + ' 超过 20MB，跳过');
                continue;
            }

            // 读取并转 base64
            try {
                const base64 = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => {
                        const result = reader.result as string;
                        resolve(result.split(',')[1]); // 去掉 data:xxx;base64, 前缀
                    };
                    reader.onerror = () => reject(new Error('文件读取失败: ' + file.name));
                    reader.readAsDataURL(file);
                });

                results.push({
                    name: file.name,
                    size: file.size,
                    base64: base64,
                    type: file.type
                });
            } catch (err) {
                console.error('[WebSocketClient] 读取文件失败: ' + file.name, err);
            }
        }

        return results;
    }


    /**
     * 切换当前 Agent
     * 
     * @param agentId - Agent ID
     * 
     * @example
     * ws.switchAgent('agent_002');
     */
    switchAgent(agentId: string): void {
        this.currentAgentId = agentId;
        if (this.debug) {
            console.log('[WebSocketClient] 切换 Agent:', agentId);
        }
    }

    /**
     * 按需问服务器要某个 agent 的【完整状态】
     *
     * 【什么时候用】
     *   点进聊天框那一刻。列表上的点点/预览只有"最小状态"（见 state_snapshot），
     *   而进聊天框需要完整对象 —— 尤其是 asking 时那张问答卡的全量包（ask）。
     *
     * 【为什么不用 HTTP】
     *   连上 WS 就说明这条路已经通了：一次 WS 往返（约几十毫秒），
     *   不用再为一个状态单独发请求（Rust 侧每个 api_request 前还要先刷一次 token ⇒ 两个往返）。
     *   真要在进 webview 时兜底同步，也可以用 sdk.api.getSessionStatus(jid)，两者形状完全相同。
     *
     * 【配对方式】
     *   客户端生成一个 id 随请求发上去，后端【原样带回】在那条 state 的 id 字段里；
     *   只有 id 对得上的那条才 resolve 本次 Promise（其它 state 推送不干扰）。
     *
     * @param jid - Agent ID
     * @param timeoutMs - 超时（默认 8 秒；超时 reject，调用方可以退回 HTTP 那条路）
     * @returns 完整状态对象（和 HTTP 接口的返回逐字段相同，asking 时含 ask）
     *
     * @example
     * const st = await sdk.ws.queryState('yanjingge');
     * if (st.status === 'asking' && st.ask) sdk.ask.apply(st.ask, 'yanjingge');
     */
    queryState(jid: string, timeoutMs: number = 8000): Promise<AgentState> {
        return new Promise((resolve, reject) => {
            if (!jid) {
                reject(new Error('未指定目标 Agent'));
                return;
            }

            // 相关 id：只用于"这次问的答复"配对（后端原样带回 ✓）
            const id = `state-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;

            // 答复 = 一条 id 对得上的 state 推送 ✓（流程走通时走这条）
            const onState = (msg: WSStateMessage) => {
                if (!msg || msg.id !== id) return;   // 对不上 ⇒ 是实时的别人的状态，交给常规监听 ✓
                cleanup();
                resolve(msg.state);
            };

            // 外壳的执行回执：连不上 WS 这类"根本发不出去"的错，立刻报错，不用等超时 ✓
            const onReply = (event: MessageEvent) => {
                if (event.data?.type !== 'ws-state-query-response' || event.data?.requestId !== id) return;
                const result = event.data.result;
                if (result && result.ok === false) {
                    cleanup();
                    reject(new Error(result.error || '状态查询失败'));
                }
            };

            let timer: ReturnType<typeof setTimeout> | null = null;
            const cleanup = () => {
                if (timer) { clearTimeout(timer); timer = null; }
                this.off('state', onState);
                window.removeEventListener('message', onReply);
            };

            this.on('state', onState);
            window.addEventListener('message', onReply);
            timer = setTimeout(() => {
                cleanup();
                reject(new Error('状态查询超时'));
            }, timeoutMs);

            window.parent.postMessage({
                type: 'ws-state-query',
                requestId: id,
                payload: { jid, id }
            }, '*');
        });
    }

    /**
     * 注册事件监听
     * 
     * @param event - 事件名：
     *                'message'       聊天消息（其它类型都落这里）
     *                'process'       过程（工具调用/结果/失败）
     *                'thinking'      思考
     *                'state'         Agent 状态（状态一变就推 + queryState 的答复）
     *                'state_snapshot' 连上后的全量最小状态
     * @param callback - 回调函数
     * 
     * @example
     * ws.on('message', (msg) => {
     *     console.log(msg.content);
     * });
     * 
     * @example
     * // 状态：一处绑定，列表点点 / 聊天页等待条都从它更新
     * ws.on('state', (msg) => applyAgentState(msg.to, msg.state));
     * ws.on('state_snapshot', (msg) => {
     *     Object.keys(msg.states).forEach(jid => applyAgentState(jid, msg.states[jid]));
     * });
     */
    on(event: string, callback: (data: any) => void): void {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, []);
        }
        this.listeners.get(event)!.push(callback);
    }

    /**
     * 移除事件监听
     * 
     * @param event - 事件名
     * @param callback - 要移除的回调函数
     */
    off(event: string, callback: (data: any) => void): void {
        const callbacks = this.listeners.get(event);
        if (callbacks) {
            const index = callbacks.indexOf(callback);
            if (index !== -1) {
                callbacks.splice(index, 1);
            }
        }
    }

    /**
     * 触发事件
     */
    private emit(event: string, data: any): void {
        const callbacks = this.listeners.get(event);
        if (callbacks) {
            callbacks.forEach(cb => {
                try {
                    cb(data);
                } catch (err) {
                    console.error('[WebSocketClient] 事件处理错误:', err);
                }
            });
        }
    }

    /**
     * 关闭 WebSocket 连接
     * 
     * @example
     * ws.close();
     */
    close(): void {
        if (this.pollInterval) {
            clearInterval(this.pollInterval);
            this.pollInterval = null;
        }
        window.parent.postMessage({ type: 'ws-close' }, '*');
        this.subscribed = false;
        this.currentAgentId = null;
    }

    /**
     * 获取当前 Agent ID
     */
    getCurrentAgent(): string | null {
        return this.currentAgentId;
    }

    /**
     * ★ 当前已知的全部 Agent 状态（jid → state）★
     *
     * 【什么时候必须用它】
     *   主题刚 boot 时（注册监听之前可能已经到过一份 state_snapshot ✗）。
     *   正确姿势：
     *     ws.on('state', …); ws.on('state_snapshot', …);      // ① 先挂监听
     *     Object.keys(ws.getStates()).forEach(jid => apply(jid, ws.getState(jid)));   // ② 再补历史
     *   （先挂后补 ⇒ 边界上最多重复应用一次，状态落地是幂等的 ✓ 不会漏 ✓）
     *
     * 注意：返回的是【SDK 内部的活对象】，只读别改（改它不会同步到服务端 ✗）。
     *   快照 = 最小集（status + 可能的 failureCode / retryDelayMs）；
     *   state 推送 = 完整对象（含 failureText / retryCount / ask …）✓
     */
    getStates(): Record<string, AgentState> {
        return this.stateCache;
    }

    /**
     * 某个 Agent 最近一次的状态（没有就是 null）
     *
     * @param jid - Agent ID
     */
    getState(jid: string): AgentState | null {
        return this.stateCache[String(jid || '')] || null;
    }
}

/**
 * 解析 todo WS 帧里的快照
 *
 * host 的通用消息通道里，todo 的载荷是 items[0].content = '{"todos":[…],"updatedAt":…}'。
 *
 * @param rawMsg - 原始 WS 帧
 * @returns 快照；解析不了或形状不对 → null
 */
function parseTodoSnapshot(rawMsg: any): TodoSnapshot | null {
    try {
        const raw = rawMsg && Array.isArray(rawMsg.items) && rawMsg.items[0] ? rawMsg.items[0].content : '';
        const parsed = JSON.parse(String(raw || ''));
        if (!parsed || !Array.isArray(parsed.todos)) return null;
        return {
            todos: parsed.todos,
            ...(typeof parsed.updatedAt === 'number' ? { updatedAt: parsed.updatedAt } : {}),
        };
    } catch (e) {
        return null;
    }
}
