/**
 * ============================================================
 * ChatTimeline.ts - 聊天时间线（消息 + 过程 → 合成一份可直接渲染的数据）
 * 位置：core/ChatTimeline.ts
 * ============================================================
 * ★ 为什么这一层在 SDK 里，而不是在每个主题里 ★
 *   · 两份数据本来都归 SDK 管：
 *       消息 = api.getMessages(jid, 无 sid, limit, offset)
 *       过程 = api.getSessionTrace({ jid, limit, offset })
 *       实时 = ws.on('message' | 'process' | 'thinking')
 *   · "过程挂在它那条用户消息下面"是【后端契约】：
 *       trace.db 的 id = 这一轮的锚点 = 会话文件里那条用户消息的 id
 *       （后端 src/channels/internalUtils/traceDatabase.ts:19 明写）
 *     ⇒ 这条规则放 SDK = 一份实现、所有主题共享；主题只负责渲染 ✓
 *
 * ★ 数据规则（用户 2026-10-14 定，逐条对应代码）★
 *   ① 一页 50 条消息 / 50 轮过程，两条流【各自】翻页：
 *        进页面 load()、上滑 loadMore()
 *   ② 只做一件事：把每一轮的过程塞进【它那条 user 消息的 process 数组】
 *   ③ 找不到锚点消息的轮 ⇒ ★直接丢弃★（不 pending、不兜底）
 *      为什么丢不坏：轮数 ≤ 这页里的 user 消息条数 ≤ 50，
 *      而一次拉回来的就是【最新 50 轮】⇒ 需要的那几轮必然在里面 ✓
 *   ④ 正在跑的那一轮：trace 接口里还没有 ⇒ 实时 process/thinking 追加到
 *      【最后一条 user 消息】（锚点用位置、不用 id —— 刚发出去那条本地还没有真 id ✓）
 *   ⑤ 标记只给【码】（cancelled / failed + code）：
 *      文案由主题问 sdk.text（bubble.cancelledMark / failure(code, raw)）
 *      ⇒ 切中英文时才跟得上（SDK 不许把文案冻成字符串 ✗）
 *   ⑥ items() 每次现算 process —— 后到的轮会自动挂上（不用重排消息）✓
 * ============================================================
 */

import type { ApiClient } from './ApiClient.js';
import type { WebSocketClient } from './WebSocketClient.js';
import type { SystemText } from './SystemText.js';
import { parseProcessContent, type ProcessItem } from './ProcessText.js';
import type { TodoSnapshot } from '../types/index.js';

/** 消息上的状态标记（★只给码★，文案问 sdk.text） */
export interface ChatMark {
    /** 被取消：cancelReason 码（如 'USER_STOPPED'） */
    cancelled?: string;
    /** 失败：failureCode 码（如 'TIMEOUT'） */
    failed?: string;
    /** 失败时后端给的原始报错文本（给 sdk.text.failure 的第二参用） */
    raw?: string;
}

/** 媒体消息（content 里是文件名，不是给人看的话 ✗） */
export interface ChatMedia {
    /** image / video / voice / file */
    type: string;
    /** 文件名 */
    name: string;
    /** ★描述★（协议里的 caption：文件卡第二行 ✓ 2026-10-14） */
    caption?: string;
    /** ★附带文字★（协议里的 text：媒体消息的正文 ✓ 2026-10-14） */
    text?: string;
    /** 媒体文件在共享 Project 中时的 Project id（旧私有 media 消息没有） */
    project_id?: string;
}

/** 时间线上的一条（主题直接遍历渲染） */
/** One item of a structured message (server-provided; passed through untouched). */
export interface ChatItem {
    content?: string;
    caption?: string;
    text?: string;
}

export interface ChatMessage {
    kind: 'message';
    id: string;
    role: 'user' | 'assistant' | 'system';
    /** 已解码的正文：普通消息=content；媒体消息=caption || text（★绝不是文件名★） */
    text: string;
    /** 媒体消息才有 */
    media: ChatMedia | null;
    /** 媒体文件来自共享 Project 时：缓存/接口都按 project_id 隔离（普通私有 media 消息没有） */
    project_id?: string;
    /**
     * 结构化消息类型（undefined = 普通文字 ✓）
     *   · message                    —— 最终回复（send_final_reply ✓）
     *   · report                     —— 中途汇报（send_progress ✓）
     *   · image / file / video / voice —— 媒体（send_media ✓）
     *   · link / location / payment / order —— 卡片（send_media ✓）
     */
    type?: string;
    /** Items of a structured message (same shape as the server sends). */
    items?: ChatItem[];
    ts: number;
    /** 取消 / 失败（没有就 null） */
    marks: ChatMark | null;
    /** ★这一轮的过程★（空数组 = 没有 ⇒ 主题不画过程块 ✓） */
    process: ProcessItem[];
    /** 是不是本地乐观回显（真身还没回来） */
    local?: boolean;
    /** 乐观回显带的幂等键（发消息时给服务端的那个） */
    clientMsgId?: string;
}

export interface ChatTimelineDeps {
    api: ApiClient;
    ws: WebSocketClient | null;
    text: SystemText;
    /** 每页条数（消息 / 轮 各一页，默认 50 —— 与后端默认一致 ✓） */
    limit?: number;
}

/** content 里剥出来的几块（服务端存的是 [{content,caption,text}] 这种 JSON 串） */
interface ContentParts { body: string; caption: string; text: string; }

const MEDIA_TYPES: Record<string, true> = { image: true, video: true, voice: true, file: true };

export class ChatTimeline {
    private api: ApiClient;
    private ws: WebSocketClient | null;
    private text: SystemText;
    private limit: number;

    private jid = '';
    /** 消息（按 ts 升序；去重过） */
    private msgs: ChatMessage[] = [];
    /** 锚点 id → 这一轮的过程（★就是"塞进去"的那个袋子★） */
    private turns: Map<string, ProcessItem[]> = new Map();

    /**
     * ★某一轮"实时推送"攒下来的过程（2026-10-14 修）★
     *   问题：一直停在聊天页面时，推送帧里【没有轮次 id】⇒ 原来所有轮共用一个 live ✗
     *         ⇒ 连着聊几轮就会"堆在一起"，全挂在最后一条 user 消息下面 ✗
     *   修法：在【轮次边界】把 live 封进【它自己那一轮】的袋子 ✓（锚点 = 当时最后那条 user 消息）
     */
    private turnProcess: Map<string, ProcessItem[]> = new Map();
    /** this.live 当前属于哪一轮（最后那条 user 消息的 id） */
    private liveTurnId: string | null = null;
    /** 正在跑的那一轮的过程（挂在"最后一条 user 消息"上，⑥ 见注释） */
    private live: ProcessItem[] = [];
    /** 当前 Agent 的 todo 快照（null = 还没有 / 未知） */
    private todoSnapshot: TodoSnapshot | null = null;
    /** 已经见过的消息 id / 本地回显 keys（去重） */
    private seen: Record<string, true> = {};

    private msgsOffset = 0;
    private msgsHasMore = true;
    private turnsOffset = 0;
    private turnsHasMore = true;
    private loading = false;

    private listeners: Array<(tl: ChatTimeline) => void> = [];
    private bound = false;

    constructor(deps: ChatTimelineDeps) {
        this.api = deps.api;
        this.ws = deps.ws;
        this.text = deps.text;
        this.limit = deps.limit && deps.limit > 0 ? deps.limit : 50;
    }

    // ========================================================================
    // 对外：换会话 / 拉取 / 数据 / 订阅
    // ========================================================================

    /** 换 Agent（切会话）：清空 + 立即拉第一页 */
    agent(jid: string): this {
        this.jid = String(jid || '');
        this.msgs = [];
        this.turns = new Map();
        this.turnProcess = new Map();
        this.liveTurnId = null;
        this.live = [];
        this.todoSnapshot = null;
        this.seen = {};
        this.msgsOffset = 0;
        this.msgsHasMore = true;
        this.turnsOffset = 0;
        this.turnsHasMore = true;
        this.loading = false;
        this.bindWs();
        return this;
    }

    /**
     * 进页面：最新一页消息 + 最新一页过程
     *
     * ★ 重拉时【留下两样东西】★
     *   · 本地乐观回显（还没拿到真 id 的那几条）—— 留着，等真身来了由
     *     absorbMsg → dropLocalEcho 换掉 ✓（清掉的话你刚发的话会当场消失 ✗）
     *   · 实时那一轮的过程（this.live）—— 留着，mergeItems 会和新拉到的轮去重合并 ✓
     */
    async load(): Promise<ChatMessage[]> {
        if (!this.jid) return [];
        const locals = this.msgs.filter((m) => m.local);
        this.msgs = [];
        this.seen = {};
        for (const m of locals) {
            this.msgs.push(m);
            this.seen['local:' + m.id] = true;
        }
        this.turns = new Map();
        this.turnProcess = new Map();
        this.liveTurnId = null;
        this.msgsOffset = 0;
        this.msgsHasMore = true;
        this.turnsOffset = 0;
        this.turnsHasMore = true;
        return this.fetchPages(false);
    }

    /** 上滑：两条流各往前翻一页（各自游标） */
    async loadMore(): Promise<ChatMessage[]> {
        if (!this.jid) return [];
        if (!this.msgsHasMore && !this.turnsHasMore) return this.items();
        return this.fetchPages(true);
    }

    /** 当前时间线（★现算 process ⇒ 后到的轮自动挂上★） */
    items(): ChatMessage[] {
        const out: ChatMessage[] = [];
        for (const m of this.msgs) {
            const items = m.role === 'user'
                ? mergeItems(this.turns.get(m.id) || [], this.turnProcess.get(m.id) || [])
                : [];
            out.push({
                kind: 'message',
                id: m.id,
                role: m.role,
                text: m.text,
                media: m.media,
                project_id: m.project_id,
                // ★结构化消息字段必须在这里也带出去★（2026-10-14 修）
                //   buildMessage 里解析出来的 type / items 只存在内部 msgs 里 ✗；
                //   主题消费的是【items() 现算出来的这份新对象】✓ ⇒ 这里漏了就等于
                //   又把 type/items 丢了一次 ⇒ 订单/链接/位置/支付四种卡片永远画不出来 ✓
                type: m.type,
                items: m.items,
                ts: m.ts,
                marks: m.marks,
                process: items,
                local: m.local,
                clientMsgId: m.clientMsgId,
            });
        }
        // ★ 实时那一轮 ★
        //   ★锚点优先用 liveTurnId★（= 那一轮 user 消息的 id ✓ 与 onWsProcess 的分袋口径一致 ✓）
        //     ★只有拿不到 / 找不到那条消息时，才退回"最后一条 user 消息"★（兼容老容器 ✓）
        //   以前这里写死"最后一条 user 消息" ✗ ⇒ 与按 id 分袋不一致 ⇒
        //   过程块会先挂错位置、几秒后（或滑动后）才归位 ✗（用户实测 2026-10-14 23:09 那条丢了过程块）
        if (this.live.length) {
            let target = -1;
            if (this.liveTurnId) {
                target = out.findIndex((m) => m.id === this.liveTurnId);
            }
            if (target < 0) {
                for (let i = out.length - 1; i >= 0; i--) {
                    if (out[i].role === 'user') {
                        target = i;
                        break;
                    }
                }
            }
            if (target >= 0) {
                out[target] = Object.assign({}, out[target], {
                    process: mergeItems(out[target].process, this.live),
                });
            }
        }
        return out;
    }

    /** 订阅变化（拉了新页 / 来了实时消息都会喊一声） */
    on(_ev: 'change', fn: (tl: ChatTimeline) => void): () => void {
        this.listeners.push(fn);
        return () => {
            const i = this.listeners.indexOf(fn);
            if (i >= 0) this.listeners.splice(i, 1);
        };
    }

    /**
     * 当前 Agent 的 todo 快照
     *
     *   · null = 还没有 todo（或老后端不带）
     *   · { todos, updatedAt } = 最新一份整表
     *
     * 来源（同形状）：WS 'todo' 推送，或 state / state_query 的 state.todo。
     */
    todo(): TodoSnapshot | null {
        return this.todoSnapshot;
    }

    /**
     * 直接设置 todo 快照（主题用 state_query 的返回值初始化 / 兜底时用）
     *
     * @param snapshot - 快照；null / undefined = 清空
     */
    setTodo(snapshot: TodoSnapshot | null | undefined): void {
        this.applyTodoSnapshot(snapshot ?? null);
    }

    /**
     * 还有没有更早的（主题据此决定要不要再触发 loadMore ✓）
     *   ★以消息为主★（消息是密集流）：消息没了就是真到头了
     *   例外：消息刚好拉完、但手里备用轮不够而过程还有 ⇒ 也算还有
     *        （不然最后那几条消息会永远缺过程块 ✗）
     */
    hasMore(): boolean {
        return this.msgsHasMore || (this.turnsHasMore && this.spareTurns() <= 0);
    }

    /**
     * 本地乐观回显：主题按下发送就调它（服务端真身回来时会被替换掉 ✓）
     * 返回这条本地消息的 id（主题拿它去渲染"发送中"之类的可以，但别当锚点用 ✗）
     */
    pushLocal(content: string, clientMsgId?: string, media?: ChatMedia | null): ChatMessage {
        const ts = Date.now();
        const m: ChatMessage = {
            kind: 'message',
            id: 'local-' + ts + '-' + Math.random().toString(36).slice(2, 8),
            role: 'user',
            text: String(content || ''),
            media: media || null,
            ts,
            marks: null,
            process: [],
            local: true,
            clientMsgId: clientMsgId || undefined,
        };
        this.seen['local:' + m.id] = true;
        this.msgs.push(m);
        this.sortMsgs();
        this.emit();
        return m;
    }

    /**
     * 切语言后重新本地化过程标题（★为什么需要★）
     *   ProcessItem.title 是 SDK 解析那一刻本地化好的字符串 ⇒ 不重解析就停在旧语言 ✗
     *   元素里带了 raw ⇒ 按 raw 重解析一遍即可（纯函数、很便宜 ✓）
     */
    relocalize(): void {
        const fix = (items: ProcessItem[]) => {
            for (const it of items) {
                if (it.kind === 'thinking') {
                    it.title = this.text.get('process.thinking');
                    continue;
                }
                const re = parseProcessContent(it.raw, this.text);
                it.kind = re.kind;
                it.tool = re.tool;
                it.args = re.args;
                it.text = re.text;
                it.title = re.title;
            }
        };
        this.turns.forEach((items) => fix(items));
        this.turnProcess.forEach((items) => fix(items));
        fix(this.live);
        this.emit();
    }

    // ========================================================================
    // 拉取
    // ========================================================================

    /**
     * 两条流的翻页节奏（★按真实算术来★）
     *
     *   实测（真会话）：17 条消息 / 9 轮 = 1.89 条消息每轮
     *   ⇒ 一轮 ≈ 2 条会话消息 ⇒ ★50 轮 ≈ 95 条会话消息★
     *   ⇒ 消息是【密集流】（主驱动），轮是【稀疏流】（一次就富余）
     *   ⇒ 所以：
     *      · 进页面：消息一页 + 轮一页（要那份更深的窗口 ✓）
     *      · 上滑：消息每页必拉；★轮只在"备用不够"时才拉★
     *        （备用 = 已经拿到的轮 − 已经挂在消息上的轮）
     *      · 一条流拉完了不影响另一条（各自 hasMore ✓）⇒ 绝不会"拉不满 50 条消息"✓
     */
    private async fetchPages(more: boolean): Promise<ChatMessage[]> {
        if (this.loading) return this.items();
        const needMsgs = !more || this.msgsHasMore;
        const needTurns = !more || (this.turnsHasMore && this.spareTurns() <= 0);
        if (!needMsgs && !needTurns) return this.items();
        this.loading = true;
        const jobs: Array<Promise<void>> = [];
        if (needMsgs) jobs.push(this.fetchMsgs(more));
        if (needTurns) jobs.push(this.fetchTurns(more));
        try {
            await Promise.all(jobs);
        } finally {
            this.loading = false;
        }
        this.emit();
        return this.items();
    }

    /**
     * 备用轮数 = 已经拿到的轮 − 已经能挂上的轮
     *   > 0 ⇒ 手里还有"更早消息"的轮，上滑时不用再拉过程页 ✓
     *   ≤ 0 ⇒ 不够了，该再拉一页过程 ✓
     */
    private spareTurns(): number {
        let matched = 0;
        for (const m of this.msgs) {
            if (m.role === 'user' && this.turns.has(m.id)) matched++;
        }
        return this.turns.size - matched;
    }

    private async fetchMsgs(more: boolean): Promise<void> {
        const offset = more ? this.msgsOffset : 0;
        try {
            const r: any = await this.api.getMessages(this.jid, undefined, this.limit, offset);
            const list: any[] = (r && r.messages) || [];
            this.msgsOffset = offset + list.length;
            this.msgsHasMore = r && r.hasMore !== undefined ? !!r.hasMore : list.length >= this.limit;
            for (const raw of list) this.absorbMsg(raw);
            this.sortMsgs();
        } catch (e) {
            this.msgsHasMore = false;              // 失败先把"还有更多"关掉，别让主题死循环重试 ✓
        }
    }

    private async fetchTurns(_more: boolean): Promise<void> {
        // ★★2026-10-14：不再单独拉 trace ⇒ 这个方法退休（保留空实现，不动 load/loadMore 的结构）★★
        //   原因：过程/思考现在【随消息一起来】—— 服务端把这一轮的 processing 挂在
        //         那条 user 消息自己身上（trace.db 已退休 ✓）
        //   ⇒ SDK 这边不再需要"拉轮次 + 按 id 拼装对齐"那一整套 ✓
        //   ⇒ 已保存的过程在 buildMessage 里直接解析进 this.turns ✓（见那里的注释）
        this.turnsHasMore = false;
    }

    /** 一轮 → 塞进它锚点那条消息的袋子里（锚点还没到就丢 ✓ 规则③） */
    private absorbTurn(turn: any): void {
        const id = String((turn && turn.id) || '');
        if (!id) return;
        const items: ProcessItem[] = Array.isArray(turn && turn.trace) ? turn.trace : [];
        // ★ 合并而不是覆盖 ★：实时先到的 items 可能与这一轮重合 ⇒ 按内容去重后合并
        const prev = this.turns.get(id) || [];
        this.turns.set(id, mergeItems(items, prev));
    }

    /**
     * 一条服务端消息（历史分页里的）→ 时间线
     *
     * ★与实时推送共用同一个 buildMessage★
     *   两条路必须同一套解析规则，否则同一条消息"实时那条"和"历史那条"会长得不一样
     *   （正文对不齐 ⇒ 去重就失效、媒体名也会错 ✗）
     */
    private absorbMsg(raw: any): void {
        if (!raw) return;
        const id = String(raw.id || '');
        if (id && this.seen['id:' + id]) return;
        const m = this.buildMessage(raw);
        if (!m.id) m.id = 'srv-' + (m.ts || Date.now()) + '-' + this.msgs.length;
        // 兜底去重（★只对 user 侧★）：老路径（容器还没更新 ⇒ 会话 id 是它现编的）
        //   会出现"推送一条 + 历史一条"✗ ⇒ 按（role+正文+60s）挡掉 ✓
        if (m.role === 'user' && this.sameServerExists(m)) {
            if (id) this.seen['id:' + id] = true;
            return;
        }
        if (id) this.seen['id:' + id] = true;
        // 真身回来了 ⇒ 换掉本地那条乐观回显（★先按 id，退化为 正文+时间★）
        if (m.role === 'user') this.dropLocalEcho(m);
        this.msgs.push(m);
    }

    /**
     * 原始消息（历史 / 推送）→ ChatMessage ★唯一一套解析★
     *
     * raw 形状（两种来路都是它）：
     *   { id, role, content, caption?, text?, type?, timestamp, cancelled?, cancelReason?, failed?, failureCode?, failureText? }
     */
    private buildMessage(raw: any): ChatMessage {
        const id = String(raw.id || '');
        const roleRaw = String(raw.role || 'user').toLowerCase();
        const role: 'user' | 'assistant' | 'system' =
            roleRaw === 'assistant' ? 'assistant' : (roleRaw === 'system' ? 'system' : 'user');
        const parts = decodeContent(raw.content);
        // ★type 认两个字段名★：type（现名）+ msgType（老/别处写法 ⇒ 兼容 ✓）
        const type = String(raw.type || raw.msgType || '');
        const projectId = typeof (raw as any).project_id === 'string'
            ? String((raw as any).project_id).trim()
            : '';
        const isMedia = !!MEDIA_TYPES[type];
        // ★媒体：正文取 caption → text★（content 是文件名 ✗）
        // ★媒体消息的正文 = item.text（附带文字）★（2026-10-14 修）
        //   原来媒体取的是 caption ✗ ⇒ 屏幕上是"同一句话两遍"（正文一遍 + 卡片第二行一遍 ✗），
        //   而真正的长文（text）反而没地方显示 ✗
        //   ⇒ 媒体：正文只认 text；caption 只留给文件卡第二行 ✓
        //   非媒体：保持原口径（body → text → caption ✓）
        const text = isMedia
            ? (parts.text || String(raw.text || '') || '')
            : (parts.body || parts.text || parts.caption);
        // Structured items: frame top-level first, then the JSON array stored in content
        // (history rows keep items inside content as a JSON string). Purely additive.
        let itemsArr: any[] | undefined = Array.isArray((raw as any).items) && (raw as any).items.length
            ? (raw as any).items
            : undefined;
        if (!itemsArr) {
            const s0 = String(raw.content == null ? '' : raw.content).trim();
            if (s0.charAt(0) === '[') {
                try {
                    const p0 = JSON.parse(s0);
                    if (Array.isArray(p0) && p0.length) itemsArr = p0;
                } catch (e) { /* not JSON -> plain text */ }
            }
            // ★兜底：裸字符串 content ⇒ 合成一条 item★（老数据 / 扁平帧就是这样 ✓）
            //   主题那边只有 type 属于卡片/媒体时才看 items ⇒ 对纯文本消息【零影响】✓
            if (!itemsArr && s0) {
                itemsArr = [{ content: s0, caption: (raw as any).caption, text: (raw as any).text }];
            }
        }
        // ★过程/思考随消息一起来（2026-10-14）★ 解析进 this.turns ✓
        this.absorbProcessing(id, (raw as any).processing);

        return {
            kind: 'message',
            id,
            role,
            text: tidy(text),
            // ★媒体别丢 caption / text★（2026-10-14）
            //   协议每条 item = content + caption + text；历史行把这些塞在 content 的 JSON 串里 ✓
            //   ⇒ 就地解析第一条取 caption / text（轻量、不依赖别的解析器 ✓）
            media: isMedia ? (() => {
                let it: any = null;
                const raw0 = String(raw.content == null ? '' : raw.content).trim();
                if (raw0.charAt(0) === '[') {
                    try {
                        const arr = JSON.parse(raw0);
                        if (Array.isArray(arr) && arr[0]) it = arr[0];
                    } catch (e) { /* 不是 JSON 就忽略 ✓ */ }
                }
                return {
                    type,
                    name: parts.body || '',
                    caption: (it && it.caption) || raw.caption || undefined,
                    text: (it && it.text) || raw.text || undefined,
                    ...(projectId ? { project_id: projectId } : {}),
                };
            })() : null,
            ...(projectId ? { project_id: projectId } : {}),
            type: type || undefined,
            items: itemsArr,
            ts: Number(raw.timestamp) || 0,
            marks: marksOf(raw),
            process: [],
        };
    }

    /**
     * ★消息自带的 processing → this.turns★（2026-10-14）
     *
     *   服务端把这一轮的【过程 / 思考】挂在【那条 user 消息】自己的 processing 上 ✓
     *   ⇒ id 天生一对（就是这条消息的 id ✓），SDK 不用再拉 trace、也不用再拼装 ✓
     *
     *   · 每条 item：{ content, ts, msgType: 'process' | 'thinking' }
     *       content = 当时【推给前端的那句话】原样（带 [TOOL]/[PARAM] 标签，或思考原文）
     *   · 解析器跟实时推送用的是同一个 parseProcessContent ✓ ⇒ 历史与实时展示完全一致 ✓
     *   · msgType=thinking 直接当思考（★不靠猜标签★ —— 思考原文里万一有 [TOOL] 也不会误判 ✓）
     *   · raw 一定要带上：切语言时 relocalize() 靠它重解析 ✓
     */
    private absorbProcessing(id: string, processing: any): void {
        if (!id || !Array.isArray(processing) || !processing.length) return;
        const parsed: ProcessItem[] = [];
        for (const it of processing) {
            const c = String((it && it.content) || '');
            if (!c) continue;
            const mt = String((it && it.msgType) || '');
            if (mt === 'thinking') {
                parsed.push({ kind: 'thinking', title: this.text.get('process.thinking'), text: c, raw: c } as ProcessItem);
            } else {
                const one: any = parseProcessContent(c, this.text);
                if (one) parsed.push({ ...one, raw: c });
            }
        }
        if (parsed.length) this.turns.set(id, parsed);
    }

    /**
     * 兜底去重：已经有一条【同角色 + 同正文 + 时间相近(≤60s)】的服务端消息了吗
     *
     * ★为什么要它★
     *   正常情况（2026-10-14 之后的 主程序 + 容器镜像）：
     *     推送 id == DB 行 id == 会话文件 id ⇒ 上面按 id 就去掉重了 ✓（主路径，第 ① 步）
     *   但"新主程序 + 老容器"（镜像还没重建）时：
     *     会话文件里的 id 是容器自己现编的 ⇒ 跟推送的 id 对不上 ⇒ 会出两条 ✗
     *     ⇒ 这里按正文再兜一层 ✓
     *   ★代价★：同一分钟内【同角色 + 一模一样】的两条会被并成一条（少见，用户已确认接受）
     *   ★只对 user 侧生效★：agent 回复的 id 三处本来就是统一的（不需要它），
     *     而"agent 一分钟内说了两句一模一样的话"是真会发生的 ⇒ 不该为它冒险 ✗
     *   ★等所有 agent 都换上新镜像后，这个方法可以删掉（留着也无害）★
     */
    private sameServerExists(m: ChatMessage): boolean {
        if (!m.text) return false;
        const ts = m.ts || 0;
        for (const x of this.msgs) {
            if (x.local) continue;
            if (x.role !== m.role) continue;
            if (x.text !== m.text) continue;
            if (ts && x.ts && Math.abs(x.ts - ts) > 60000) continue;
            if (x.id && m.id && x.id === m.id) continue;   // 同 id 的情况第 ① 步已挡掉
            return true;
        }
        return false;
    }

    /**
     * 本地乐观回显 ↔ 服务端真身
     *
     *   ① ★按 id★（主路径）：主程序把客户端的幂等键当成了会话 id（一路带到容器 ✓）
     *      ⇒ 这里能精确对上 ✓
     *   ② 按正文（老数据 / 老容器：会话 id 还是容器现编的，对不上 id）
     *   ③ ★一批合成一条时★：容器把同一批的多条并成一条"多 items"的消息 ⇒
     *      真身正文会把本地那条【包含】在里面 ⇒ 也算对上 ✓（要求本地那条够长，防误伤 ✓）
     */
    private dropLocalEcho(real: ChatMessage): void {
        for (let i = this.msgs.length - 1; i >= 0; i--) {
            const m = this.msgs[i];
            if (!m.local) continue;
            // ① 按 id 精确
            if (m.id && real.id && m.id === real.id) {
                this.msgs.splice(i, 1);
                return;
            }
            // ② / ③ 按正文
            const same = m.text === real.text;
            const inside = m.text.length >= 6 && !!real.text && real.text.indexOf(m.text) >= 0;
            if (!same && !inside) continue;
            if (real.ts && m.ts && Math.abs(real.ts - m.ts) > 60000) continue;
            this.msgs.splice(i, 1);
            return;
        }
    }

    private sortMsgs(): void {
        this.msgs.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    }

    // ========================================================================
    // 实时（规则④）
    // ========================================================================

    private bindWs(): void {
        if (this.bound || !this.ws) return;
        this.bound = true;
        const ws: any = this.ws;
        ws.on('message', (msg: any) => this.onWsMessage(msg));
        ws.on('process', (msg: any) => this.onWsProcess(msg));
        ws.on('thinking', (msg: any) => this.onWsProcess(msg));
        ws.on('todo', (msg: any) => this.onWsTodo(msg));
        ws.on('state', (msg: any) => this.onWsState(msg));
    }

    private fromOther(msg: any): boolean {
        const to = String((msg && (msg.to || msg.chatJid)) || '');
        return !!(to && this.jid && to !== this.jid);
    }

    /** 当前这轮的锚点 = 最后一条 user 消息的 id（推送帧里没有轮次 id，只能用它 ✓） */
    private currentLiveTurnId(): string | null {
        for (let i = this.msgs.length - 1; i >= 0; i--) {
            if (this.msgs[i].role === 'user') return this.msgs[i].id || null;
        }
        return null;
    }

    private onWsProcess(msg: any): void {
        if (!msg || this.fromOther(msg)) return;
        const items: ProcessItem[] = Array.isArray(msg.items) ? msg.items : [];
        if (!items.length) return;
        // ★轮次边界：把上一轮的 live 封进它自己的袋子，再开新的★（否则多轮堆一起 ✗）
        //   ★帧里带 turnId 就用它（精确锚点 ✓），没有才退回"最后一条 user 消息"（兼容老容器）★
        const cur = String((msg && msg.turnId) || '') || this.currentLiveTurnId();
        if (this.liveTurnId && this.liveTurnId !== cur && this.live.length) {
            const prev = this.turnProcess.get(this.liveTurnId) || [];
            this.turnProcess.set(this.liveTurnId, mergeItems(prev, this.live));
            this.live = [];
        }
        this.liveTurnId = cur;
        this.live = this.live.concat(items);
        this.emit();
    }

    /**
     * todo 推送（WS type='todo'）—— 整表快照
     */
    private onWsTodo(msg: any): void {
        if (!msg || this.fromOther(msg) || !msg.snapshot) return;
        this.applyTodoSnapshot(msg.snapshot);
    }

    /**
     * state / state_query 的完整状态里带 todo（.todo.json 的快照）
     *
     * state 推送和 state_query 的答复都是 buildAgentState 的完整对象；
     * 没有 todo 字段（没写过 todo）→ 清成 null。
     * （state_snapshot 是最小集，是另一种事件，不走这里 ✓）
     */
    private onWsState(msg: any): void {
        if (!msg || this.fromOther(msg)) return;
        const st = msg.state || {};
        const todo = st.todo && Array.isArray(st.todo.todos) ? st.todo : null;
        this.applyTodoSnapshot(todo);
    }

    /**
     * 把一份 todo 快照落进时间线状态；变了才 emit('change')
     *
     * @param next - 新快照（null = 没有）
     */
    private applyTodoSnapshot(next: TodoSnapshot | null): void {
        const clean: TodoSnapshot | null = next && Array.isArray(next.todos)
            ? {
                todos: next.todos,
                ...(typeof next.updatedAt === 'number' ? { updatedAt: next.updatedAt } : {}),
            }
            : null;
        const sig = (s: TodoSnapshot | null): string => JSON.stringify([
            s ? s.todos : null,
            s && typeof s.updatedAt === 'number' ? s.updatedAt : null,
        ]);
        if (sig(this.todoSnapshot) === sig(clean)) return;
        this.todoSnapshot = clean;
        this.emit();
    }

    /**
     * 一条 ws 'message' 推送 → 时间线
     *
     * ★后端从 2026-10-14 起会带两个关键字段★
     *   · msg.role === 'user'
     *       = 服务端【以用户身份】投给 agent 的消息（task 提醒 / 内部 agent 消息 / 改名通知）
     *       ⇒ 画在右侧 ✓（与会话文件里的 role=user 一致）
     *       不带 role = agent 说的（默认 assistant ✓ 向后兼容老后端）
     *   · msg.id
     *       = 与"会话文件里那条的 id"一致（后端一路带下去：ContainerInput.messageId / ipc/input ✓）
     *       ⇒ 之后拉历史拉到同一条时按 id 去重 ⇒ 不会变成两条 ✓
     */
    private onWsMessage(msg: any): void {
        if (!msg || this.fromOther(msg)) return;
        const type = String(msg.type || 'message');
        if (type === 'message_ack' || type === 'cancel-ack' || type === 'ask' || type === 'state') return;
        const first = (msg.items && msg.items[0]) || {};
        // Push frames are FLAT (websocketHandler: { type, id, to, content, caption, text, timestamp, from }).
        // Reading only items[0] means content/caption/text are empty -> the old code returned early and
        // DROPPED every live-pushed message (user report 2026-10-14: live pushes not rendered).
        // Read the frame top level first, then fall back to items[0] (history rows use both shapes).
        const frameContent = (msg as any).content !== undefined ? (msg as any).content : first.content;
        const frameCaption = (msg as any).caption !== undefined ? (msg as any).caption : first.caption;
        const frameText = (msg as any).text !== undefined ? (msg as any).text : first.text;
        if (!frameContent && !frameCaption && !frameText) return;
        // ★role：帧上优先，其次 items 里；都没有 = agent（老行为 ✓）★
        //   role 可能出现在：帧顶层（正常 ✓）→ msg.raw（万一中间层又漏了 ✓）→ items 里（兜底 ✓）
        const frameRole = String(
            (msg as any).role || (msg as any).raw?.role || (first as any).role || '',
        ).toLowerCase();
        const m = this.buildMessage({
            id: String(msg.id || ''),
            role: frameRole === 'user' ? 'user' : (frameRole === 'system' ? 'system' : 'assistant'),
            content: frameContent,
            caption: frameCaption,
            text: frameText,
            // 帧 type（如 'cancelled'/'failed'）不是消息类型 ⇒ 只有 items 里明确给了才当媒体类型 ✓
            // frame-level type IS the media type (image/file/video/voice/link/location/payment/order);
            // previously only items[0].type was read, so live images/orders degraded to plain text.
            type: String(first.type || (msg as any).type || 'message'),
            // ★帧顶层 items 原样透出★（一帧多条：3 条链接不能被截成第一条 ✗）
            items: Array.isArray((msg as any).items) && (msg as any).items.length ? (msg as any).items : undefined,
            timestamp: msg.timestamp,
            cancelled: type === 'cancelled' || !!(first as any).cancelled,
            cancelReason: (first as any).cancelReason || (msg as any).cancelReason,
            failed: type === 'failed' || !!(first as any).failed,
            failureCode: (first as any).failureCode || (msg as any).failureCode,
            failureText: (first as any).failureText || (msg as any).failureText,
            project_id: (msg as any).project_id || (msg as any).raw?.project_id || (first as any).project_id,
        });
        if (!m.id) m.id = 'ws-' + (m.ts || Date.now());
        // ① 按 id 去重（同一个 id 只出一条 ✓）
        if (this.seen['id:' + m.id]) return;
        // ② 兜底：老路径 id 对不上 ⇒ 按（role+正文+60s）；只对 user 侧 ✓（见 sameServerExists）
        if (m.role === 'user' && this.sameServerExists(m)) {
            this.seen['id:' + m.id] = true;
            return;
        }
        this.seen['id:' + m.id] = true;
        // 服务端以用户身份推来的（task/内部/改名）也可能与本地回显重合 ⇒ 顺手对一次 ✓
        if (m.role === 'user') this.dropLocalEcho(m);
        this.msgs.push(m);
        this.sortMsgs();
        this.emit();
    }

    private emit(): void {
        for (const fn of this.listeners.slice()) {
            try { fn(this); } catch (e) { /* 订阅者自己的错不该影响时间线 */ }
        }
    }
}

// ============================================================================
// 小工具
// ============================================================================

/** content（可能是双重编码的 JSON 串）→ { body, caption, text } */
function decodeContent(raw: any): ContentParts {
    const out: ContentParts = { body: '', caption: '', text: '' };
    let s = String(raw == null ? '' : raw).trim();
    for (let pass = 0; pass < 4; pass++) {
        const c = s.charAt(0);
        if (c !== '[' && c !== '{') { out.body = s; break; }
        let parsed: any = null;
        try { parsed = JSON.parse(s); } catch (e) { out.body = s; break; }
        if (typeof parsed === 'string') {
            const nxt = String(parsed).trim();
            if (!nxt || nxt === s) { out.body = s; break; }
            s = nxt;
            continue;
        }
        if (Array.isArray(parsed)) {
            let one: any = null;
            for (const it of parsed) {
                const p = it || {};
                if (String(p.content || p.text || p.caption || '').trim()) { one = p; break; }
            }
            if (!one) { out.body = ''; break; }
            out.body = String(one.content || '').trim();
            out.caption = String(one.caption || '').trim();
            out.text = String(one.text || '').trim();
            break;
        }
        if (parsed && typeof parsed === 'object') {
            out.body = String(parsed.content || '').trim();
            out.caption = String(parsed.caption || '').trim();
            out.text = String(parsed.text || '').trim();
            break;
        }
        out.body = s;
        break;
    }
    out.body = tidy(out.body);
    out.caption = tidy(out.caption);
    out.text = tidy(out.text);
    return out;
}

/**
 * 正文的空白整理（★保留换行★）
 *
 * ★为什么必须保留换行★（用户 2026-10-14 报的"表格没渲染"就是这个引起的 ✗）
 *   markdown 的表格/列表/代码块全靠换行认结构；把 \n 压成空格 ⇒ 整段变成一行纯文本
 *   ⇒ marked 认不出表格，界面上就只剩一排竖线 ✗
 *   （老主题只做了 .trim() ⇒ 那时是好的；搬进 SDK 时被写成 replace(/\s+/g,' ') ✗）
 *
 * 只做三件事：统一换行 → 行内空白收一收（★不动 \n★）→ 连续空行最多留一行 + 首尾裁掉 ✓
 */
function tidy(s: any): string {
    return String(s == null ? '' : s)
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** 消息上的取消 / 失败标记（★只给码★） */
function marksOf(raw: any): ChatMark | null {
    const out: ChatMark = {};
    if (raw && (raw.cancelled === true || raw.cancelled === 1)) {
        out.cancelled = String(raw.cancelReason || 'USER_STOPPED');
    }
    if (raw && (raw.failed === true || raw.failed === 1)) {
        out.failed = String(raw.failureCode || 'AGENT_ERROR');
        out.raw = String(raw.failureText || '');
    }
    return (out.cancelled || out.failed) ? out : null;
}

/** 两组过程条目按内容去重后合并（同一轮：接口那份 + 实时那份会重合 ✓） */
function mergeItems(a: ProcessItem[], b: ProcessItem[]): ProcessItem[] {
    const seen: Record<string, true> = {};
    const out: ProcessItem[] = [];
    for (const it of (a || []).concat(b || [])) {
        if (!it) continue;
        const k = itemKey(it);
        if (seen[k]) continue;
        seen[k] = true;
        out.push(it);
    }
    return out;
}

function itemKey(it: ProcessItem): string {
    return [String(it.kind || ''), String(it.tool || ''), String(it.args || '').slice(0, 80), String(it.text || '').slice(0, 80)].join('|');
}
