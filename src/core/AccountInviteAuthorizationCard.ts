/**
 * AccountInviteAuthorizationCard.ts - 注册邀请码授权卡片（SDK 版，聊天内）
 *
 * 谁的主 Agent 调了注册邀请码工具，卡片就挂在【那个聊天窗】的输入区上方，
 * 和 ask_user 一样只阻塞这一条聊天。（颜色用紫色，和 ask 的淡黄区分。）
 * 用户可以点停止：停止会由宿主撤掉本聊天 pending 授权，卡片消失 —— 工具不返回值。
 *
 * 数据源：
 *   GET  /api/account-invite-authorizations/pending
 *   POST /api/account-invite-authorizations/:id/respond
 *   WS   account_invite_authorizations_changed / state_snapshot
 */

import type { ApiClient } from './ApiClient.js';
import type { SystemText } from './SystemText.js';
import type { WebSocketClient } from './WebSocketClient.js';
import { escapeHtml } from '../utils/helpers.js';

const DOCK_ID = 'rclawInviteAuthDock';
const STYLE_ID = 'rclawInviteAuthStyle';

const STYLE = `
#${DOCK_ID} {
  position: static;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  display: block;
  color: var(--text, #EDEFF4);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  margin-bottom: 10px;
}
#${DOCK_ID}[hidden] { display: none !important; }
.rclaw-iauth-card {
  --ia-accent: var(--c1, #9B87FF);
  position: relative;
  box-sizing: border-box;
  width: 100%;
  max-height: calc(var(--vvh, 100dvh) - 120px);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 14px 16px 14px 19px;
  border: 1px solid rgba(155, 135, 255, 0.42);
  border-radius: 18px;
  background: rgba(155, 135, 255, 0.10);
  -webkit-backdrop-filter: blur(16px) saturate(1.15);
  backdrop-filter: blur(16px) saturate(1.15);
  box-shadow: 0 10px 28px rgba(24, 30, 60, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.45);
  color: var(--text, #EDEFF4);
  animation: rclawIaIn 0.24s cubic-bezier(0.22, 0.8, 0.25, 1) both;
}
.rclaw-iauth-card[data-kind="revoke"] { --ia-accent: var(--danger, #E27C7C); border-color: rgba(226, 124, 124, 0.42); background: rgba(226, 124, 124, 0.10); }
.rclaw-iauth-card::before {
  content: '';
  position: absolute;
  top: 14px;
  bottom: 14px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--ia-accent);
}
.rclaw-iauth-head { display: flex; align-items: center; gap: 9px; min-width: 0; }
.rclaw-iauth-icon { flex: none; width: 23px; height: 23px; display: flex; align-items: center; justify-content: center; color: var(--ia-accent); }
.rclaw-iauth-icon svg { width: 23px; height: 23px; }
.rclaw-iauth-heading { flex: 1; min-width: 0; }
.rclaw-iauth-title { margin: 0; color: var(--text, #EDEFF4); font-size: 16px; line-height: 1.35; font-weight: 700; letter-spacing: 0.01em; }
.rclaw-iauth-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin-top: 2px; color: var(--text-3, #787F93); font-size: 11.5px; }
.rclaw-iauth-kind { color: var(--ia-accent); font-weight: 700; letter-spacing: 0.04em; }
.rclaw-iauth-time { white-space: nowrap; }
.rclaw-iauth-facts { margin: 9px 0 0; color: var(--text-2, #A7AEC1); font-size: 12.5px; line-height: 1.55; word-break: break-word; }
.rclaw-iauth-facts p { margin: 0; }
.rclaw-iauth-note { margin: 8px 0 0; padding: 8px 11px; border-radius: 10px; background: rgba(155, 135, 255, 0.10); color: var(--text, #EDEFF4); font-size: 13px; line-height: 1.55; word-break: break-word; }
.rclaw-iauth-card[data-kind="revoke"] .rclaw-iauth-note { background: rgba(226, 124, 124, 0.10); }
.rclaw-iauth-target { margin: 7px 0 0; color: var(--text-3, #787F93); font-size: 12px; word-break: break-all; }
.rclaw-iauth-hint { margin: 8px 0 0; padding-top: 8px; border-top: 1px solid var(--hairline, rgba(255, 255, 255, 0.14)); color: var(--text-3, #787F93); font-size: 12px; line-height: 1.5; }
.rclaw-iauth-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
.rclaw-iauth-btn {
  appearance: none;
  min-height: 36px;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  border-radius: 12px;
  padding: 7px 17px;
  background: transparent;
  color: var(--text-2, #A7AEC1);
  cursor: pointer;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
}
.rclaw-iauth-btn:hover { border-color: var(--text-3, #787F93); color: var(--text, #EDEFF4); }
.rclaw-iauth-btn-approve { border-color: var(--ia-accent); background: var(--ia-accent); color: var(--accent-ink, #0A0E18); }
.rclaw-iauth-btn-approve:hover { color: var(--accent-ink, #0A0E18); filter: brightness(1.08); }
.rclaw-iauth-busy { margin-top: 10px; color: var(--text-3, #787F93); font-size: 12.5px; }
.rclaw-iauth-error { margin-top: 10px; color: var(--danger, #E27C7C); font-size: 12.5px; }
@keyframes rclawIaIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .rclaw-iauth-card { animation: none; } }
`;

type InviteAuthorization = {
    id: string;
    kind: 'create' | 'revoke';
    note?: string;
    target_invite_id?: string | null;
    target_invite_note?: string;
    requester_agent_name?: string;
    requester_account_name?: string;
    created_at?: number;
    chatJid?: string;
    actor_agent_id?: string;
    [key: string]: any;
};

type ChangeListener = (authorizations: InviteAuthorization[]) => void;

export class AccountInviteAuthorizationCard {
    private api: ApiClient;
    private ws: WebSocketClient;
    private text: SystemText;
    private host: HTMLElement | null = null;
    private dock: HTMLElement | null = null;
    private state: InviteAuthorization[] = [];
    private loadSeq = 0;
    private busy = new Set<string>();
    private errors = new Set<string>();
    private listeners: ChangeListener[] = [];
    private subscribed = false;
    private currentJid = '';

    constructor(api: ApiClient, ws: WebSocketClient, text: SystemText) {
        this.api = api;
        this.ws = ws;
        this.text = text;
        this.subscribe();
    }

    private subscribe(): void {
        if (this.subscribed) return;
        this.subscribed = true;
        this.ws.on('account_invite_authorizations_changed', () => { void this.load(); });
        this.ws.on('state_snapshot', () => { void this.load(); });
        this.text.onLocaleChange(() => this.render());
    }

    async load(): Promise<void> {
        const seq = ++this.loadSeq;
        try {
            const data = await this.api.getPendingAccountInviteAuthorizations();
            if (seq !== this.loadSeq) return;
            this.state = Array.isArray(data?.authorizations) ? data.authorizations : [];
            this.errors.clear();
            this.emitChange();
            this.render();
        } catch (err) {
            if (seq === this.loadSeq) console.warn('[RClawSDK] failed to load registration invite authorizations:', err);
        }
    }

    /** 切聊天 / 切 Agent：只显示这个 chatJid 的 pending 邀请码授权。 */
    reset(jid: string): void {
        this.currentJid = String(jid || '');
        this.render();
        void this.load();
    }

    /** 挂到聊天输入区（主题调用；位置跟 ask_user 的 dock 一样在 .hv-input-wrap 前）。 */
    mount(host: HTMLElement): this {
        if (!host) return this;
        this.host = host;
        if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
            const style = document.createElement('style');
            style.id = STYLE_ID;
            style.textContent = STYLE;
            document.head.appendChild(style);
        }
        let dock = document.getElementById(DOCK_ID);
        if (!dock) {
            dock = document.createElement('section');
            dock.id = DOCK_ID;
            dock.setAttribute('aria-live', 'polite');
            dock.setAttribute('role', 'group');
            dock.setAttribute('aria-label', this.text.get('inviteAuth.title'));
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

    on(event: 'change', listener: ChangeListener): () => void {
        if (event !== 'change') return () => {};
        this.listeners.push(listener);
        return () => {
            const i = this.listeners.indexOf(listener);
            if (i >= 0) this.listeners.splice(i, 1);
        };
    }

    getPending(): InviteAuthorization[] {
        return this.currentJid
            ? this.state.filter((a) => String(a.chatJid || a.actor_agent_id || '') === this.currentJid)
            : [...this.state];
    }

    private emitChange(): void {
        for (const listener of this.listeners) {
            try { listener(this.getPending()); } catch (err) {
                console.warn('[RClawSDK] invite authorization listener threw:', err);
            }
        }
    }

    private esc(value: unknown): string {
        return escapeHtml(String(value == null ? '' : value));
    }

    private formatTime(value: unknown): string {
        const n = Number(value);
        if (!Number.isFinite(n) || n <= 0) return '';
        try {
            const locale = this.text.getLocale() === 'en' ? 'en-US' : 'zh-CN';
            return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(n));
        } catch {
            return new Date(n).toLocaleString();
        }
    }

    private renderCard(raw: InviteAuthorization): string {
        const id = String(raw?.id || '');
        const kind = raw?.kind === 'revoke' ? 'revoke' : 'create';
        const busy = this.busy.has(id);
        const error = this.errors.has(id);
        const account = String(raw.requester_account_name || '').trim() || this.text.get('inviteAuth.unknownAccount');
        const agent = String(raw.requester_agent_name || '').trim() || this.text.get('inviteAuth.unknownAgent');
        const note = String(raw.note || raw.target_invite_note || '').trim() || this.text.get('inviteAuth.noNote');
        const time = this.formatTime(raw.created_at);
        const timeText = time ? this.text.fillKey('inviteAuth.requestedAt', { time }) : '';
        const accountLine = this.text.fillKey('inviteAuth.fromAccount', { account });
        const agentLine = this.text.fillKey('inviteAuth.fromAgent', { agent });
        const noteLine = this.text.fillKey('inviteAuth.note', { note });
        const target = kind === 'revoke' && raw.target_invite_id
            ? '<p class="rclaw-iauth-target">' + this.esc(this.text.fillKey('inviteAuth.revokeTarget', { id: raw.target_invite_id })) + '</p>'
            : '';
        const hint = this.esc(this.text.get(kind === 'create' ? 'inviteAuth.createHint' : 'inviteAuth.revokeHint'));
        const processing = this.esc(this.text.get('inviteAuth.processing'));
        const errorLabel = this.esc(this.text.get('inviteAuth.error'));
        const approveLabel = this.esc(this.text.get('inviteAuth.accept'));
        const declineLabel = this.esc(this.text.get('inviteAuth.decline'));
        const kindLabel = this.esc(this.text.get(kind === 'create' ? 'inviteAuth.kind.create' : 'inviteAuth.kind.revoke'));
        const title = this.esc(this.text.get('inviteAuth.title'));
        const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            + '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v1a2.5 2.5 0 0 0 0 5v1a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 15.5v-1a2.5 2.5 0 0 0 0-5z"/>'
            + '<path d="M9.5 9.5v5M14 9.5v5"/></svg>';
        return '<article class="rclaw-iauth-card" data-kind="' + kind + '" data-id="' + this.esc(id) + '">'
            + '<div class="rclaw-iauth-head">'
            + '<span class="rclaw-iauth-icon" aria-hidden="true">' + icon + '</span>'
            + '<div class="rclaw-iauth-heading">'
            + '<h2 class="rclaw-iauth-title">' + title + '</h2>'
            + '<div class="rclaw-iauth-meta"><span class="rclaw-iauth-kind">' + kindLabel + '</span>'
            + (timeText ? '<span class="rclaw-iauth-time">' + this.esc(timeText) + '</span>' : '') + '</div>'
            + '</div></div>'
            + '<div class="rclaw-iauth-facts"><p>' + this.esc(accountLine) + '</p><p>' + this.esc(agentLine) + '</p></div>'
            + '<div class="rclaw-iauth-note">' + this.esc(noteLine) + '</div>'
            + target
            + '<p class="rclaw-iauth-hint">' + hint + '</p>'
            + (busy
                ? '<div class="rclaw-iauth-busy">' + processing + '</div>'
                : (error ? '<div class="rclaw-iauth-error">' + errorLabel + '</div>' : '')
                  + '<div class="rclaw-iauth-actions">'
                  + '<button type="button" class="rclaw-iauth-btn" data-ia-action="decline" data-ia-id="' + this.esc(id) + '">' + declineLabel + '</button>'
                  + '<button type="button" class="rclaw-iauth-btn rclaw-iauth-btn-approve" data-ia-action="accept" data-ia-id="' + this.esc(id) + '">' + approveLabel + '</button>'
                  + '</div>')
            + '</article>';
    }

    private render(): void {
        const dock = this.dock;
        if (!dock) return;
        const list = this.currentJid
            ? this.state.filter((item) => String(item.chatJid || item.actor_agent_id || '') === this.currentJid)
            : [];
        if (list.length === 0) {
            dock.hidden = true;
            dock.innerHTML = '';
            return;
        }
        dock.hidden = false;
        dock.setAttribute('aria-label', this.text.get('inviteAuth.title'));
        dock.innerHTML = list.map((item) => this.renderCard(item)).join('');
    }

    private onClick(event: Event): void {
        const target = event.target as HTMLElement | null;
        if (!target || typeof target.closest !== 'function') return;
        const button = target.closest('[data-ia-action]') as HTMLElement | null;
        if (!button) return;
        const id = button.getAttribute('data-ia-id') || '';
        const action = button.getAttribute('data-ia-action');
        if (!id || (action !== 'accept' && action !== 'decline')) return;
        void this.respond(id, action);
    }

    private async respond(id: string, decision: 'accept' | 'decline'): Promise<void> {
        if (this.busy.has(id)) return;
        this.busy.add(id);
        this.errors.delete(id);
        this.render();
        try {
            await this.api.respondAccountInviteAuthorization(id, decision);
            this.state = this.state.filter((item) => item.id !== id);
            this.emitChange();
            void this.load();
        } catch (err) {
            console.warn('[RClawSDK] registration invite authorization respond failed:', err);
            this.errors.add(id);
        } finally {
            this.busy.delete(id);
            this.render();
        }
    }
}

export default AccountInviteAuthorizationCard;
