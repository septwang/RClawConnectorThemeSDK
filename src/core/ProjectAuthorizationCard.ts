/**
 * ProjectAuthorizationCard.ts - Project 账号主人授权卡片（SDK 版）
 *
 * 账号主人的 pending 邀请 / 所有权转移请求只在这里展示。卡片本身只做授权确认：
 * 接受 / 拒绝是系统授权动作，不属于 Project 工作区。
 *
 * 数据源：
 *   GET /api/projects/authorizations/pending
 *   WS  type 'project_authorizations_changed' -> 重新拉权威列表
 *
 * 卡片由 SDK 注入页面右上角，不依赖主题自己的 DOM 结构。
 */

import type { ApiClient } from './ApiClient.js';
import type { SystemText } from './SystemText.js';
import type { WebSocketClient } from './WebSocketClient.js';
import type {
    PendingProjectAuthorizations,
    PendingProjectInvitation,
    PendingProjectTransfer,
} from '../types/index.js';
import { escapeHtml } from '../utils/helpers.js';

const DOCK_ID = 'rclawProjectAuthDock';
const STYLE_ID = 'rclawProjectAuthStyle';

const STYLE = `
#${DOCK_ID} {
  position: fixed;
  top: calc(var(--safe-top, 0px) + 66px);
  right: calc(var(--safe-right, 0px) + 18px);
  z-index: 9800;
  width: min(390px, calc(100vw - 28px));
  display: flex;
  flex-direction: column;
  gap: 10px;
  pointer-events: none;
  color: var(--text, #EDEFF4);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
}
#${DOCK_ID}[hidden] { display: none !important; }
.rclaw-pauth-head {
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 4px;
  color: var(--text-3, #787F93);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.rclaw-pauth-head-title { display: inline-flex; align-items: center; gap: 8px; }
.rclaw-pauth-head-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--c1, #9B87FF);
  box-shadow: 0 0 0 4px var(--soft, rgba(124, 92, 255, 0.20));
}
.rclaw-pauth-count {
  padding: 3px 9px;
  border: 1px solid var(--line, rgba(255, 255, 255, 0.08));
  border-radius: 999px;
  background: var(--glass-2, rgba(32, 37, 51, 0.5));
  color: var(--text-2, #A7AEC1);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
}
.rclaw-pauth-list { display: flex; flex-direction: column; gap: 10px; }
.rclaw-pauth-card {
  pointer-events: auto;
  position: relative;
  overflow: hidden;
  padding: 15px 16px 14px 19px;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  border-radius: 18px;
  background: var(--glass, rgba(27, 31, 43, 0.86));
  box-shadow: var(--sh-pop, 0 22px 60px rgba(0, 0, 0, 0.5));
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
  animation: rclawPaIn 0.28s cubic-bezier(0.22, 0.8, 0.25, 1) both;
}
.rclaw-pauth-card::before {
  content: '';
  position: absolute;
  top: 14px;
  bottom: 14px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--c1, #9B87FF);
}
.rclaw-pauth-card[data-kind="transfer"]::before { background: var(--c2, #5B95FF); }
.rclaw-pauth-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 5px;
}
.rclaw-pauth-kind {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--c1, #9B87FF);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.rclaw-pauth-card[data-kind="transfer"] .rclaw-pauth-kind { color: var(--c2, #5B95FF); }
.rclaw-pauth-expiry { color: var(--text-3, #787F93); font-size: 11px; white-space: nowrap; }
.rclaw-pauth-title {
  margin: 0 0 4px;
  color: var(--text, #EDEFF4);
  font-size: 17px;
  font-weight: 680;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}
.rclaw-pauth-body {
  margin: 0 0 12px;
  color: var(--text-2, #A7AEC1);
  font-size: 12.5px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.rclaw-pauth-actions { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
.rclaw-pauth-btn {
  height: 31px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  background: transparent;
  color: var(--text-2, #A7AEC1);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: transform var(--dur, 0.2s), background var(--dur, 0.2s), color var(--dur, 0.2s), border-color var(--dur, 0.2s);
}
.rclaw-pauth-btn:hover:not(:disabled) {
  color: var(--text, #EDEFF4);
  border-color: var(--text-3, #787F93);
  background: var(--glass-2, rgba(255, 255, 255, 0.06));
}
.rclaw-pauth-btn:active:not(:disabled) { transform: scale(0.97); }
.rclaw-pauth-btn:disabled { opacity: 0.5; cursor: default; }
.rclaw-pauth-btn-accept {
  border-color: transparent;
  background: var(--c2, #5B95FF);
  color: #fff;
  box-shadow: 0 6px 16px rgba(91, 149, 255, 0.22);
}
.rclaw-pauth-btn-accept:hover:not(:disabled) { background: var(--c2, #5B95FF); color: #fff; filter: brightness(1.08); }
.rclaw-pauth-busy, .rclaw-pauth-error {
  padding-top: 2px;
  font-size: 12px;
  text-align: right;
}
.rclaw-pauth-busy { color: var(--text-3, #787F93); }
.rclaw-pauth-error { color: var(--err, #FF7268); }
@keyframes rclawPaIn {
  from { opacity: 0; transform: translateY(-6px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (max-width: 640px) {
  #${DOCK_ID} {
    top: calc(var(--safe-top, 0px) + 52px);
    left: calc(var(--safe-left, 0px) + 10px);
    right: calc(var(--safe-right, 0px) + 10px);
    width: auto;
  }
  .rclaw-pauth-card { border-radius: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .rclaw-pauth-card { animation: none; }
}
`;

type ChangeListener = (state: PendingProjectAuthorizations) => void;

function emptyState(): PendingProjectAuthorizations {
    return { invitations: [], transfers: [] };
}

export class ProjectAuthorizationCard {
    private api: ApiClient;
    private ws: WebSocketClient;
    private text: SystemText;
    private host: HTMLElement | null = null;
    private dock: HTMLElement | null = null;
    private state: PendingProjectAuthorizations = emptyState();
    private loadSeq = 0;
    private busy = new Set<string>();
    private errors = new Set<string>();
    private listeners: ChangeListener[] = [];
    private subscribed = false;

    constructor(api: ApiClient, ws: WebSocketClient, text: SystemText) {
        this.api = api;
        this.ws = ws;
        this.text = text;
        this.subscribe();
    }

    private subscribe(): void {
        if (this.subscribed) return;
        this.subscribed = true;
        this.ws.on('project_authorizations_changed', () => { void this.load(); });
        // state_snapshot 是连接/重连后的全量同步点，顺手对一次 pending 授权。
        this.ws.on('state_snapshot', () => { void this.load(); });
        this.text.onLocaleChange(() => this.render());
    }

    /** 拉取当前账号主人的权威 pending 列表。 */
    async load(): Promise<void> {
        const seq = ++this.loadSeq;
        try {
            const data = await this.api.getPendingProjectAuthorizations();
            if (seq !== this.loadSeq) return;
            this.state = {
                invitations: Array.isArray(data?.invitations) ? data.invitations : [],
                transfers: Array.isArray(data?.transfers) ? data.transfers : [],
            };
            this.errors.clear();
            this.emitChange();
            this.render();
        } catch (err) {
            // 授权卡片是辅助 UI，不能因为它把主题的启动流程打断。
            if (seq === this.loadSeq) {
                console.warn('[RClawSDK] failed to load Project authorizations:', err);
            }
        } finally { /* sequence-token guards above keep stale responses out */ }
    }

    /** 把卡片挂到宿主（默认 body 顶部）；SDK init 会自动调用。 */
    mount(host: HTMLElement = document.body): this {
        if (!host) return this;
        this.host = host;
        if (typeof document !== 'undefined') {
            if (!document.getElementById(STYLE_ID)) {
                const style = document.createElement('style');
                style.id = STYLE_ID;
                style.textContent = STYLE;
                document.head.appendChild(style);
            }
        }
        let dock = document.getElementById(DOCK_ID);
        if (!dock) {
            dock = document.createElement('section');
            dock.id = DOCK_ID;
            dock.setAttribute('aria-live', 'polite');
            dock.setAttribute('aria-label', this.text.get('projectAuth.title'));
            dock.hidden = true;
            dock.addEventListener('click', (event) => this.onClick(event));
        }
        if (dock.parentElement !== host) host.appendChild(dock);
        this.dock = dock;
        this.render();
        void this.load();
        return this;
    }

    unmount(): void {
        if (this.dock) this.dock.remove();
        this.dock = null;
    }

    /** 订阅待确认列表变化；返回取消订阅函数。 */
    on(event: 'change', listener: ChangeListener): () => void {
        if (event !== 'change') return () => {};
        this.listeners.push(listener);
        return () => {
            const i = this.listeners.indexOf(listener);
            if (i >= 0) this.listeners.splice(i, 1);
        };
    }

    /** 当前 pending 列表快照（主题也可以据此画自己的 badge）。 */
    getPending(): PendingProjectAuthorizations {
        return {
            invitations: [...this.state.invitations],
            transfers: [...this.state.transfers],
        };
    }

    private emitChange(): void {
        for (const listener of this.listeners) {
            try { listener(this.getPending()); } catch (err) {
                console.warn('[RClawSDK] project authorization listener threw:', err);
            }
        }
    }

    private esc(value: unknown): string {
        return escapeHtml(String(value == null ? '' : value));
    }

    private keyOf(kind: 'invitation' | 'transfer', id: string): string {
        return kind + ':' + id;
    }

    private projectNameOf(item: { project_name?: string }): string {
        return String(item.project_name || '').trim() || this.text.get('projectAuth.untitled');
    }

    private agentName(name: unknown, fallback: unknown): string {
        return String(name || '').trim() || String(fallback || '').trim() || this.text.get('projectAuth.unknownAgent');
    }

    private roleOf(role: unknown): string {
        const key = 'projectAuth.role.' + String(role || '');
        return this.text.get(key) || String(role || '');
    }

    private expiryOf(value: unknown): string {
        if (!value) return '';
        const date = new Date(String(value));
        if (Number.isNaN(date.getTime())) return '';
        try {
            const locale = this.text.getLocale() === 'en' ? 'en-US' : 'zh-CN';
            const formatted = new Intl.DateTimeFormat(locale, {
                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
            }).format(date);
            return this.text.fillKey('projectAuth.expires', { time: formatted });
        } catch {
            return date.toLocaleString();
        }
    }

    private invitationBody(item: PendingProjectInvitation): string {
        return this.text.fillKey('projectAuth.invitationBody', {
            inviter: this.agentName(item.invited_by_name, item.invited_by_id),
            agent: this.agentName(item.invitee_name, item.invitee_agent_id),
            role: this.roleOf(item.role),
        });
    }

    private transferBody(item: PendingProjectTransfer): string {
        return this.text.fillKey('projectAuth.transferBody', {
            from: this.agentName(item.from_owner_name, item.from_owner_agent_id),
            to: this.agentName(item.to_agent_name, item.to_agent_id),
        });
    }

    private renderCard(kind: 'invitation' | 'transfer', raw: any): string {
        const id = String(raw?.id || '');
        const key = this.keyOf(kind, id);
        const busy = this.busy.has(key);
        const error = this.errors.has(key);
        const title = this.esc(this.projectNameOf(raw));
        const kindLabel = this.esc(this.text.get(kind === 'invitation' ? 'projectAuth.invitation' : 'projectAuth.transfer'));
        const body = this.esc(kind === 'invitation' ? this.invitationBody(raw) : this.transferBody(raw));
        const expiry = this.esc(this.expiryOf(raw?.expires_at));
        const processing = this.esc(this.text.get('projectAuth.processing'));
        const acceptLabel = this.esc(this.text.get('projectAuth.accept'));
        const declineLabel = this.esc(this.text.get('projectAuth.decline'));
        const errorLabel = this.esc(this.text.get('projectAuth.error'));

        return '<article class="rclaw-pauth-card" data-kind="' + kind + '" data-id="' + this.esc(id) + '">'
            + '<div class="rclaw-pauth-top"><span class="rclaw-pauth-kind">' + kindLabel + '</span>'
            + (expiry ? '<span class="rclaw-pauth-expiry">' + expiry + '</span>' : '')
            + '</div>'
            + '<h3 class="rclaw-pauth-title">' + title + '</h3>'
            + '<p class="rclaw-pauth-body">' + body + '</p>'
            + (busy
                ? '<div class="rclaw-pauth-busy">' + processing + '</div>'
                : error
                    ? '<div class="rclaw-pauth-error">' + errorLabel + '</div>'
                        + '<div class="rclaw-pauth-actions">'
                        + '<button type="button" class="rclaw-pauth-btn" data-pa-action="decline" data-pa-kind="' + kind + '" data-pa-id="' + this.esc(id) + '">' + declineLabel + '</button>'
                        + '<button type="button" class="rclaw-pauth-btn rclaw-pauth-btn-accept" data-pa-action="accept" data-pa-kind="' + kind + '" data-pa-id="' + this.esc(id) + '">' + acceptLabel + '</button>'
                        + '</div>'
                    : '<div class="rclaw-pauth-actions">'
                        + '<button type="button" class="rclaw-pauth-btn" data-pa-action="decline" data-pa-kind="' + kind + '" data-pa-id="' + this.esc(id) + '">' + declineLabel + '</button>'
                        + '<button type="button" class="rclaw-pauth-btn rclaw-pauth-btn-accept" data-pa-action="accept" data-pa-kind="' + kind + '" data-pa-id="' + this.esc(id) + '">' + acceptLabel + '</button>'
                        + '</div>')
            + '</article>';
    }

    private render(): void {
        const dock = this.dock;
        if (!dock) return;
        const invitations = this.state.invitations || [];
        const transfers = this.state.transfers || [];
        const total = invitations.length + transfers.length;
        if (total === 0) {
            dock.hidden = true;
            dock.innerHTML = '';
            return;
        }
        dock.hidden = false;
        const count = this.esc(this.text.fillKey('projectAuth.pendingCount', { count: total }));
        const title = this.esc(this.text.get('projectAuth.title'));
        const cards = [
            ...invitations.map((item) => this.renderCard('invitation', item)),
            ...transfers.map((item) => this.renderCard('transfer', item)),
        ].join('');
        dock.innerHTML = '<div class="rclaw-pauth-head">'
            + '<span class="rclaw-pauth-head-title"><span class="rclaw-pauth-head-dot"></span>' + title + '</span>'
            + '<span class="rclaw-pauth-count">' + count + '</span>'
            + '</div>'
            + '<div class="rclaw-pauth-list">' + cards + '</div>';
    }

    private onClick(event: Event): void {
        const target = event.target as HTMLElement | null;
        if (!target || typeof target.closest !== 'function') return;
        const button = target.closest('[data-pa-action]') as HTMLElement | null;
        if (!button) return;
        const kind = button.getAttribute('data-pa-kind');
        const id = button.getAttribute('data-pa-id') || '';
        const action = button.getAttribute('data-pa-action');
        if ((kind !== 'invitation' && kind !== 'transfer') || !id) return;
        if (action !== 'accept' && action !== 'decline') return;
        void this.respond(kind, id, action);
    }

    private async respond(kind: 'invitation' | 'transfer', id: string, decision: 'accept' | 'decline'): Promise<void> {
        const key = this.keyOf(kind, id);
        if (this.busy.has(key)) return;
        this.busy.add(key);
        this.errors.delete(key);
        this.render();
        try {
            await this.api.respondProjectAuthorization(kind, id, decision);
            if (kind === 'invitation') {
                this.state.invitations = this.state.invitations.filter((item) => item.id !== id);
            } else {
                this.state.transfers = this.state.transfers.filter((item) => item.id !== id);
            }
            this.emitChange();
            void this.load();
        } catch (err) {
            console.warn('[RClawSDK] Project authorization respond failed:', err);
            this.errors.add(key);
        } finally {
            this.busy.delete(key);
            this.render();
        }
    }
}

export default ProjectAuthorizationCard;
