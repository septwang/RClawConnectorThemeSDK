/**
 * ProjectAuthorizationCard.ts - Project 授权审批本（SDK 版）
 *
 * 项目邀请 / 所有权转移是全局事件：不再主动弹窗抢屏。
 * 入口是 Agent 列表标题行（共 N 个 Agent 右侧）的蓝色记事本图标：
 *   · 有 pending → 红点
 *   · 点开 → 居中审批本：没有 pending 显示「暂无通知」；多个逐条分页 / 左右滑动
 *   · 接受 / 拒绝后条目消失；入口仍在，随时可点开
 *
 * 数据源：
 *   GET  /api/projects/authorizations/pending
 *   WS   project_authorizations_changed / state_snapshot → 重新拉权威列表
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

const MODAL_ID = 'rclawProjectAuthModal';
const STYLE_ID = 'rclawProjectAuthStyle';

const BULB_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M12 6.2a4.5 4.5 0 0 0-2.6 8.2v1.5h5.2v-1.5A4.5 4.5 0 0 0 12 6.2Z"/>'
    + '<path d="M9.6 18h4.8M10.6 20.5h2.8"/>'
    + '<path d="M12 2v1.6M5 5l1.1 1.1M19 5l-1.1 1.1M2.6 12H4.2M19.8 12h1.6"/></svg>';


const BELL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M5.3 18.2c1.7-1.4 2.3-4.1 2.3-6.8a4.4 4.4 0 0 1 8.8 0c0 2.7.6 5.4 2.3 6.8Z"/>'
    + '<path d="M9.4 18.2a2.6 2.6 0 0 0 5.2 0"/>'
    + '<path d="M12 4.6v2.4"/></svg>';
const STYLE = `
#${MODAL_ID} {
  position: fixed;
  inset: 0;
  z-index: 10020;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(env(safe-area-inset-top, 0px) + 22px) calc(env(safe-area-inset-right, 0px) + 16px) calc(env(safe-area-inset-bottom, 0px) + 22px) calc(env(safe-area-inset-left, 0px) + 16px);
  overflow-y: auto;
  background: rgba(3, 6, 12, 0.52);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  color: var(--text, #EDEFF4);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  box-sizing: border-box;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity var(--dur, .22s) ease, visibility 0s linear var(--dur, .22s);
}
#${MODAL_ID}.is-open { opacity: 1; visibility: visible; pointer-events: auto; transition: opacity var(--dur, .22s) ease; }
.rclaw-pa-dialog {
  width: min(560px, 100%);
  max-height: 100%;
  box-sizing: border-box;
  overflow-y: auto;
  padding: 26px 28px 24px;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  border-radius: 26px;
  background: var(--glass, rgba(24, 28, 40, 0.97));
  box-shadow: var(--sh-pop, 0 32px 100px rgba(0, 0, 0, 0.6));
  opacity: 0;
  transform: translateY(18px) scale(.98);
  transition: transform var(--dur, .22s) cubic-bezier(0.22, 0.8, 0.25, 1), opacity var(--dur, .22s) ease;
}
#${MODAL_ID}.is-open .rclaw-pa-dialog { opacity: 1; transform: translateY(0) scale(1); }
.rclaw-pa-head { display: flex; align-items: center; gap: 13px; }
.rclaw-pa-book {
  flex: none;
  width: 46px;
  height: 46px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(232, 180, 74, 0.30);
  border-radius: 14px;
  background: rgba(232, 180, 74, 0.12);
  color: var(--warn, #E8B44A);
}
.rclaw-pa-book svg { width: 23px; height: 23px; }
.rclaw-pa-heading { flex: 1; min-width: 0; }
.rclaw-pa-title { margin: 0; font-size: 21px; line-height: 1.25; font-weight: 700; letter-spacing: -0.01em; }
.rclaw-pa-count { display: block; margin-top: 3px; color: var(--text-3, #787F93); font-size: 12px; }
.rclaw-pa-close {
  flex: none;
  align-self: flex-start;
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  border-radius: 50%;
  background: transparent;
  color: var(--text-2, #A7AEC1);
  cursor: pointer;
}
.rclaw-pa-close:hover { color: var(--text, #EDEFF4); border-color: var(--text-3, #787F93); }
.rclaw-pa-close svg { width: 16px; height: 16px; }

.rclaw-pa-track {
  display: flex;
  gap: 12px;
  margin-top: 22px;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}
.rclaw-pa-track::-webkit-scrollbar { display: none; }
.rclaw-pa-slide { flex: 0 0 100%; min-width: 0; scroll-snap-align: center; scroll-snap-stop: always; }
.rclaw-pa-card {
  position: relative;
  overflow: hidden;
  padding: 20px 20px 18px 23px;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  border-radius: 18px;
  background: var(--glass-2, rgba(32, 37, 51, 0.5));
  touch-action: pan-x pan-y;
}
.rclaw-pa-card::before {
  content: '';
  position: absolute;
  top: 18px;
  bottom: 18px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--warn, #E8B44A);
}
.rclaw-pa-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.rclaw-pa-kind { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--warn, #E8B44A); font-size: 12px; font-weight: 700; letter-spacing: 0.06em; }
.rclaw-pa-expiry { flex: 0 0 auto; color: var(--text-3, #787F93); font-size: 11px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.rclaw-pa-card-title { margin: 0 0 7px; color: var(--text, #EDEFF4); font-size: 18px; line-height: 1.35; font-weight: 680; overflow-wrap: anywhere; }
.rclaw-pa-card-body { margin: 0; color: var(--text-2, #A7AEC1); font-size: 13.5px; line-height: 1.65; overflow-wrap: anywhere; }
.rclaw-pa-actions { display: flex; justify-content: flex-end; align-items: center; gap: 9px; margin-top: 18px; }
.rclaw-pa-btn {
  min-height: 40px;
  padding: 8px 18px;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  border-radius: 12px;
  background: transparent;
  color: var(--text-2, #A7AEC1);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.rclaw-pa-btn:hover:not(:disabled) { color: var(--text, #EDEFF4); border-color: var(--text-3, #787F93); }
.rclaw-pa-btn:disabled { opacity: 0.45; cursor: default; }
.rclaw-pa-btn-accept { border-color: transparent; background: var(--warn, #E8B44A); color: var(--accent-ink, #0A0E18); }
.rclaw-pa-btn-accept:hover:not(:disabled) { color: var(--accent-ink, #0A0E18); filter: brightness(1.08); }
.rclaw-pa-busy, .rclaw-pa-error { margin-top: 14px; font-size: 12.5px; }
.rclaw-pa-busy { color: var(--text-3, #787F93); }
.rclaw-pa-error { color: var(--err, #FF7268); }

.rclaw-pa-empty { display: flex; flex-direction: column; align-items: center; padding: 52px 0 38px; color: var(--text-3, #787F93); }
.rclaw-pa-empty-ico { width: 58px; height: 58px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16)); border-radius: 18px; color: var(--warn, #E8B44A); }
.rclaw-pa-empty-ico svg { width: 28px; height: 28px; }
.rclaw-pa-empty-title { margin-top: 15px; color: var(--text-2, #A7AEC1); font-size: 14px; }
.rclaw-pa-empty-hint { margin-top: 4px; font-size: 12px; color: var(--text-3, #787F93); }

.rclaw-pa-pager { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 14px; }
.rclaw-pa-nav {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--hairline, rgba(255, 255, 255, 0.16));
  border-radius: 50%;
  background: transparent;
  color: var(--text-2, #A7AEC1);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.rclaw-pa-nav:hover:not(:disabled) { color: var(--text, #EDEFF4); border-color: var(--text-3, #787F93); }
.rclaw-pa-nav:disabled { opacity: 0.32; cursor: default; }
.rclaw-pa-dots { display: flex; align-items: center; gap: 6px; }
.rclaw-pa-dot { width: 6px; height: 6px; padding: 0; border: 0; border-radius: 50%; background: var(--hairline, rgba(255, 255, 255, 0.24)); cursor: pointer; }
.rclaw-pa-dot.is-on { width: 18px; border-radius: 999px; background: var(--warn, #E8B44A); }
.rclaw-pa-pos { color: var(--text-3, #787F93); font-size: 11px; white-space: nowrap; }
.rclaw-pa-swipe { margin-top: 9px; text-align: center; color: var(--text-3, #787F93); font-size: 11px; }

/* 列表头的记事本入口：紧挨“共 N 个 Agent”右侧（margin-right:auto 把铃铛推到最右） */
.rclaw-pa-entry {
  position: relative;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.35em;
  height: 2.35em;
  margin: -10px auto -6px 0;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--c2, #5B95FF);
  cursor: pointer;
  opacity: 0.92;
  transition: opacity var(--dur, .2s), transform var(--dur, .2s), background var(--dur, .2s);
}
.rclaw-pa-entry:hover { opacity: 1; background: var(--soft, rgba(91, 149, 255, 0.12)); }
.rclaw-pa-entry:active { transform: scale(.92); }
.rclaw-pa-entry svg { width: 2.05em; height: 2.05em; display: block; }
.rclaw-pa-entry.is-notice::after {
  content: '';
  position: absolute;
  top: 4px;
  right: 3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ff4d4f;
  box-shadow: 0 0 0 2px var(--glass, #1b1f2b), 0 0 9px rgba(255, 77, 79, .72);
  z-index: 2;
}

.hv-dot-help.is-notice { position: relative; }
.hv-dot-help.is-notice::after {
  content: '';
  position: absolute;
  top: 5px;
  right: 2px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #ff4d4f;
  box-shadow: 0 0 0 2px var(--glass, #1b1f2b), 0 0 9px rgba(255, 77, 79, .72);
  z-index: 2;
}
@media (max-width: 520px) {
  .rclaw-pa-dialog { padding: 22px 18px 18px; border-radius: 22px; }
  .rclaw-pa-title { font-size: 19px; }
}
@media (prefers-reduced-motion: reduce) {
  #${MODAL_ID}, .rclaw-pa-dialog { transition: none; }
}
`;

type ChangeListener = (state: PendingProjectAuthorizations) => void;
type AuthKind = 'invitation' | 'transfer';
interface FlatAuth { kind: AuthKind; id: string; raw: any; }

function emptyState(): PendingProjectAuthorizations {
    return { invitations: [], transfers: [] };
}

export class ProjectAuthorizationCard {
    private api: ApiClient;
    private ws: WebSocketClient;
    private text: SystemText;
    private host: HTMLElement | null = null;
    private modal: HTMLElement | null = null;
    private entry: HTMLButtonElement | null = null;
    private noticeButton: HTMLButtonElement | null = null;
    private state: PendingProjectAuthorizations = emptyState();
    private loadSeq = 0;
    private busy = new Set<string>();
    private errors = new Set<string>();
    private listeners: ChangeListener[] = [];
    private subscribed = false;
    private isOpen = false;
    private activeIndex = 0;
    private entryObserver: MutationObserver | null = null;
    private entrySyncTimer: ReturnType<typeof setTimeout> | null = null;
    private lastDialogHtml = '';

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
        this.ws.on('state_snapshot', () => { void this.load(); });
        this.text.onLocaleChange(() => { this.syncEntry(); this.render(); });
    }

    /** 拉取当前账号主人的权威 pending 列表。不自动打开任何弹窗。 */
    async load(): Promise<void> {
        const seq = ++this.loadSeq;
        try {
            const data = await this.api.getPendingProjectAuthorizations();
            if (seq !== this.loadSeq) return;
            const next = {
                invitations: Array.isArray(data?.invitations) ? data.invitations : [],
                transfers: Array.isArray(data?.transfers) ? data.transfers : [],
            };
            // 事件只说明“变了”，重复快照/重拉结果完全一样时不要重绘（否则会重放进场动画）。
            const changed = JSON.stringify(next) !== JSON.stringify(this.state);
            this.state = next;
            this.errors.clear();
            this.clampIndex();
            if (changed) { this.emitChange(); this.render(); }
        } catch (err) {
            if (seq === this.loadSeq) {
                console.warn('[RClawSDK] failed to load Project authorizations:', err);
            }
        }
    }

    /** 装好 UI（安装 / 获取列表头条目 + 弹窗 + 观察主题重建）。SDK init 会自动调用。 */
    mount(host: HTMLElement = document.body): this {
        if (!host) return this;
        this.host = host;
        if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
            const style = document.createElement('style');
            style.id = STYLE_ID;
            style.textContent = STYLE;
            document.head.appendChild(style);
        }
        this.ensureModal();
        this.syncEntry();
        this.installEntryObserver();
        document.addEventListener('keydown', this.onKeyDown);
        this.render();
        void this.load();
        return this;
    }

    unmount(): void {
        if (this.entryObserver) { this.entryObserver.disconnect(); this.entryObserver = null; }
        if (this.entrySyncTimer !== null) { clearTimeout(this.entrySyncTimer); this.entrySyncTimer = null; }
        document.removeEventListener('keydown', this.onKeyDown);
        if (this.modal) this.modal.remove();
        this.modal = null;
        if (this.entry) this.entry.remove();
        this.entry = null;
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

    /** 打开审批本（没有 pending 也会打开，显示「暂无通知」）。 */
    openInbox(): void {
        this.isOpen = true;
        this.clampIndex();
        this.render();
    }

    closeInbox(): void {
        this.isOpen = false;
        this.render();
    }

    private ensureModal(): void {
        if (typeof document === 'undefined') return;
        let modal = document.getElementById(MODAL_ID) as HTMLElement | null;
        if (!modal) {
            modal = document.createElement('div');
            modal.id = MODAL_ID;
            modal.addEventListener('click', (event) => this.onClick(event));
            modal.addEventListener('scroll', (event) => this.onTrackScroll(event), true);
        }
        if (!modal.querySelector('.rclaw-pa-dialog')) {
            modal.innerHTML = '<div class="rclaw-pa-dialog" role="dialog" aria-modal="true"></div>';
        }
        if (modal.parentElement !== document.body) document.body.appendChild(modal);
        this.modal = modal;
    }

    /** 列表标题行：紧跟在“共 N 个 Agent”右边，插入蓝色记事本按钮。 */
    private syncEntry(): void {
        if (typeof document === 'undefined') return;
        const meta = document.querySelector('.hv-list-meta') as HTMLElement | null;
        const count = meta ? (meta.querySelector('.hv-list-count') as HTMLElement | null) : null;
        if (!meta || !count) { this.entry = null; this.noticeButton = null; return; }

        let btn = meta.querySelector('[data-rclaw-pa-entry]') as HTMLButtonElement | null;
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-rclaw-pa-entry', '1');
            // ★ 交换功能：记事本 = 原来的“圆点含义”。由主题的 data-dots 点击委托打开图例 ★
            btn.setAttribute('data-dots', '1');
            btn.className = 'rclaw-pa-entry';
            btn.innerHTML = BULB_ICON;
            count.insertAdjacentElement('afterend', btn);
        }
        this.entry = btn;
        // ★ 右边原有的墙纸铃铛 = 通知入口（位置不变，只换点击行为 + 红点）★
        this.noticeButton = meta.querySelector('.hv-dot-help') as HTMLButtonElement | null;
        this.syncEntryState();
    }

    private installEntryObserver(): void {
        if (this.entryObserver || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
        this.entryObserver = new MutationObserver(() => {
            if (this.entrySyncTimer !== null) return;
            this.entrySyncTimer = setTimeout(() => {
                this.entrySyncTimer = null;
                if (!this.entry || !this.entry.isConnected || !this.noticeButton || !this.noticeButton.isConnected) this.syncEntry();
                else this.syncEntryState();
            }, 40);
        });
        this.entryObserver.observe(document.body, { childList: true, subtree: true });
    }

    private syncEntryState(): void {
        const total = this.total();
        const legendLabel = this.text.get('projectAuth.dotLegendTitle');
        const btn = this.entry;
        if (btn) {
            btn.classList.remove('is-notice');
            btn.setAttribute('aria-label', legendLabel);
            btn.setAttribute('title', legendLabel);
            btn.setAttribute('aria-haspopup', 'dialog');
        }
        const bell = this.noticeButton;
        if (bell) {
            bell.classList.toggle('is-notice', total > 0);
            const label = this.text.get('projectAuth.inboxTitle');
            bell.setAttribute('aria-label', label + (total > 0 ? ' (' + total + ')' : ''));
            bell.setAttribute('title', label);
            bell.setAttribute('aria-haspopup', 'dialog');
        }
    }

    private total(): number {
        return (this.state.invitations?.length || 0) + (this.state.transfers?.length || 0);
    }

    private flat(): FlatAuth[] {
        const out: FlatAuth[] = [];
        for (const item of this.state.invitations || []) out.push({ kind: 'invitation', id: String(item.id || ''), raw: item });
        for (const item of this.state.transfers || []) out.push({ kind: 'transfer', id: String(item.id || ''), raw: item });
        return out;
    }

    private clampIndex(): void {
        const total = this.total();
        if (total <= 0) this.activeIndex = 0;
        else this.activeIndex = Math.max(0, Math.min(this.activeIndex, total - 1));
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

    private keyOf(kind: AuthKind, id: string): string { return kind + ':' + id; }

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
            const formatted = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
            return this.text.fillKey('projectAuth.expires', { time: formatted });
        } catch { return date.toLocaleString(); }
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

    private renderCard(kind: AuthKind, raw: any): string {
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
        const actions = busy
            ? '<div class="rclaw-pa-busy">' + processing + '</div>'
            : (error ? '<div class="rclaw-pa-error">' + errorLabel + '</div>' : '')
              + '<div class="rclaw-pa-actions">'
              + '<button type="button" class="rclaw-pa-btn" data-pa-action="decline" data-pa-kind="' + kind + '" data-pa-id="' + this.esc(id) + '">' + declineLabel + '</button>'
              + '<button type="button" class="rclaw-pa-btn rclaw-pa-btn-accept" data-pa-action="accept" data-pa-kind="' + kind + '" data-pa-id="' + this.esc(id) + '">' + acceptLabel + '</button>'
              + '</div>';
        return '<article class="rclaw-pa-card" data-kind="' + kind + '" data-id="' + this.esc(id) + '">'
            + '<div class="rclaw-pa-top"><span class="rclaw-pa-kind">' + kindLabel + '</span>'
            + (expiry ? '<span class="rclaw-pa-expiry">' + expiry + '</span>' : '') + '</div>'
            + '<h3 class="rclaw-pa-card-title">' + title + '</h3>'
            + '<p class="rclaw-pa-card-body">' + body + '</p>'
            + actions
            + '</article>';
    }

    private render(): void {
        this.clampIndex();
        this.syncEntryState();
        const modal = this.modal;
        if (!modal) return;
        modal.classList.toggle('is-open', this.isOpen);
        const dialog = modal.querySelector('.rclaw-pa-dialog') as HTMLElement | null;
        if (!dialog) return;
        if (!this.isOpen) {
            modal.setAttribute('aria-hidden', 'true');
            return;
        }
        modal.removeAttribute('aria-hidden');

        const total = this.total();
        const title = this.esc(this.text.get('projectAuth.inboxTitle'));
        const close = this.esc(this.text.get('projectAuth.close'));
        const count = this.esc(this.text.fillKey('projectAuth.pendingCount', { count: total }));
        const head = '<div class="rclaw-pa-head">'
            + '<span class="rclaw-pa-book" aria-hidden="true">' + BELL_ICON + '</span>'
            + '<div class="rclaw-pa-heading"><h2 class="rclaw-pa-title">' + title + '</h2>'
            + (total > 0 ? '<span class="rclaw-pa-count">' + count + '</span>' : '') + '</div>'
            + '<button type="button" class="rclaw-pa-close" data-pa-close aria-label="' + close + '">'
            + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'
            + '</div>';

        let content: string;
        if (total === 0) {
            content = head + '<div class="rclaw-pa-empty">'
                + '<div class="rclaw-pa-empty-ico" aria-hidden="true">' + BELL_ICON + '</div>'
                + '<div class="rclaw-pa-empty-title">' + this.esc(this.text.get('projectAuth.empty')) + '</div>'
                + '</div>';
            dialog.setAttribute('aria-label', title);
        } else {
            const list = this.flat();
            const idx = Math.max(0, Math.min(this.activeIndex, list.length - 1));
            const prevLabel = this.esc(this.text.get('projectAuth.prev'));
            const nextLabel = this.esc(this.text.get('projectAuth.next'));
            let slides = '';
            for (const entry of list) slides += '<div class="rclaw-pa-slide">' + this.renderCard(entry.kind, entry.raw) + '</div>';
            let pager = '';
            if (list.length > 1) {
                let dots = '';
                for (let i = 0; i < list.length; i++) {
                    dots += '<button type="button" class="rclaw-pa-dot' + (i === idx ? ' is-on' : '') + '" data-pa-index="' + i
                        + '" aria-label="' + (i + 1) + ' / ' + list.length + '"></button>';
                }
                pager = '<div class="rclaw-pa-pager">'
                    + '<button type="button" class="rclaw-pa-nav" data-pa-nav="-1"' + (idx === 0 ? ' disabled' : '') + ' aria-label="' + prevLabel + '">‹</button>'
                    + '<div class="rclaw-pa-dots">' + dots + '</div>'
                    + '<button type="button" class="rclaw-pa-nav" data-pa-nav="1"' + (idx === list.length - 1 ? ' disabled' : '') + ' aria-label="' + nextLabel + '">›</button>'
                    + '</div>'
                    + '<div class="rclaw-pa-swipe">' + this.esc(this.text.get('projectAuth.swipeHint')) + '</div>';
            }
            content = head + '<div class="rclaw-pa-track" data-pa-track>' + slides + '</div>' + pager;
            dialog.setAttribute('aria-label', title);
        }
        // 用我们保存的字符串比较，绝不回读 innerHTML（SVG 的 <path/> 会被序列化成 <path></path>）。
        if (this.lastDialogHtml !== content) {
            dialog.innerHTML = content;
            this.lastDialogHtml = content;
            this.restoreTrackScroll();
        }
    }

    private onClick(event: MouseEvent): void {
        const target = event.target as HTMLElement | null;
        if (!target || typeof target.closest !== 'function') return;
        if (target === this.modal) { this.closeInbox(); return; }
        if (target.closest('[data-pa-close]')) { this.closeInbox(); return; }
        const nav = target.closest('[data-pa-nav]') as HTMLElement | null;
        if (nav) { this.step(Number(nav.getAttribute('data-pa-nav') || 0)); return; }
        const dot = target.closest('[data-pa-index]') as HTMLElement | null;
        if (dot) { this.scrollToIndex(Number(dot.getAttribute('data-pa-index') || 0), 'smooth'); return; }
        const button = target.closest('[data-pa-action]') as HTMLElement | null;
        if (!button) return;
        const kind = button.getAttribute('data-pa-kind');
        const id = button.getAttribute('data-pa-id') || '';
        const action = button.getAttribute('data-pa-action');
        if ((kind !== 'invitation' && kind !== 'transfer') || !id) return;
        if (action !== 'accept' && action !== 'decline') return;
        void this.respond(kind, id, action);
    }

    private step(delta: number): void {
        const total = this.total();
        if (total <= 1) return;
        const next = Math.max(0, Math.min(total - 1, this.activeIndex + delta));
        if (next !== this.activeIndex) this.scrollToIndex(next, 'smooth');
    }

    private track(): HTMLElement | null {
        return this.modal ? (this.modal.querySelector('[data-pa-track]') as HTMLElement | null) : null;
    }

    /** 把横向轨道滚到第 index 张（smooth = 用户点箭头/圆点；auto = 重绘后保持原位置） */
    private scrollToIndex(index: number, behavior: ScrollBehavior): void {
        const track = this.track();
        if (!track) return;
        const slides = Array.from(track.querySelectorAll('.rclaw-pa-slide')) as HTMLElement[];
        if (!slides.length) return;
        const n = Math.max(0, Math.min(index, slides.length - 1));
        this.activeIndex = n;
        const tr = track.getBoundingClientRect();
        const sr = slides[n].getBoundingClientRect();
        const left = track.scrollLeft + (sr.left - tr.left);
        try { track.scrollTo({ left, behavior }); } catch { track.scrollLeft = left; }
        this.syncPager();
    }

    private restoreTrackScroll(): void {
        const track = this.track();
        if (!track) return;
        const slides = Array.from(track.querySelectorAll('.rclaw-pa-slide')) as HTMLElement[];
        if (this.activeIndex > 0 && slides[this.activeIndex]) this.scrollToIndex(this.activeIndex, 'auto');
    }

    private onTrackScroll(event: Event): void {
        const track = event.target as HTMLElement | null;
        if (!track || typeof track.querySelectorAll !== 'function') return;
        if (!track.matches || !track.matches('[data-pa-track]')) return;
        const slides = Array.from(track.querySelectorAll('.rclaw-pa-slide')) as HTMLElement[];
        if (slides.length < 2) return;
        const tr = track.getBoundingClientRect();
        const center = tr.left + tr.width / 2;
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < slides.length; i++) {
            const r = slides[i].getBoundingClientRect();
            const d = Math.abs((r.left + r.right) / 2 - center);
            if (d < bestDist) { bestDist = d; best = i; }
        }
        if (best !== this.activeIndex) {
            this.activeIndex = best;
            this.syncPager();
        }
    }

    private syncPager(): void {
        const modal = this.modal;
        if (!modal) return;
        const dots = Array.from(modal.querySelectorAll('[data-pa-index]')) as HTMLElement[];
        for (const dot of dots) dot.classList.toggle('is-on', Number(dot.getAttribute('data-pa-index') || 0) === this.activeIndex);
        const navs = Array.from(modal.querySelectorAll('[data-pa-nav]')) as HTMLButtonElement[];
        for (const btn of navs) {
            const d = Number(btn.getAttribute('data-pa-nav') || 0);
            btn.disabled = d < 0 ? this.activeIndex <= 0 : this.activeIndex >= this.total() - 1;
        }
    }

    private onKeyDown = (event: KeyboardEvent): void => {
        if (!this.isOpen) return;
        if (event.key === 'Escape') { this.closeInbox(); }
        else if (event.key === 'ArrowLeft') { this.step(-1); }
        else if (event.key === 'ArrowRight') { this.step(1); }
    };

    private async respond(kind: AuthKind, id: string, decision: 'accept' | 'decline'): Promise<void> {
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
            this.clampIndex();
            this.emitChange();
            this.syncEntryState();
            this.render();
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
