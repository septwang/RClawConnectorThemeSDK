/**
 * WebSocketClient - WebSocket 通信客户端
 * 
 * 封装 WebSocket 连接和消息收发
 * 自动处理消息类型识别（PROCESS/THINKING/TRUEUSE）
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

import type { WSMessage } from '../types/index.js';

export class WebSocketClient {
    private debug: boolean;
    private listeners: Map<string, Array<(data: any) => void>> = new Map();
    private currentAgentId: string | null = null;
    private subscribed: boolean = false;
    private pollInterval: ReturnType<typeof setInterval> | null = null;

    /**
     * 构造函数
     * @param debug - 是否开启调试日志
     */
    constructor(debug: boolean = false) {
        this.debug = debug;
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
     */
    private handleMessage(rawMsg: any): void {
        const type = rawMsg.type || 'message';
        
        const msg: WSMessage = {
            type: type,
            id: rawMsg.id || '',
            to: rawMsg.to || '',
            items: rawMsg.items || [],
            timestamp: rawMsg.timestamp || Date.now(),
            raw: rawMsg
        };
        
        if (type === 'process' || type === 'thinking') {
            this.emit(type, msg);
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
    send(items: Array<{ content: string; caption?: string; text?: string }>, agentId?: string, msgType?: string): Promise<void> {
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
            }, 30000);

            window.parent.postMessage({
                type: 'ws-send',
                requestId,
                payload: { 
                    msgType: msgType || 'message', 
                    data: { 
                        items: items,
                        agent: target, 
                        userTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone 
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
    sendFile(filename: string, base64: string, index: number, total: number, agentId?: string): Promise<void> {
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
            }, 120000);

            window.parent.postMessage({
                type: 'file-upload',
                requestId,
                payload: {
                    agent: target,
                    filename: filename,
                    data: base64,
                    index: index,
                    total: total
                }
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
     * 注册事件监听
     * 
     * @param event - 事件名: 'message' | 'process' | 'thinking'
     * @param callback - 回调函数
     * 
     * @example
     * ws.on('message', (msg) => {
     *     console.log(msg.content);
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
}