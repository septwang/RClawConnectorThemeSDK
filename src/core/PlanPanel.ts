/**
 * ============================================================
 * PlanPanel.ts - todo 计划面板（SDK 版）
 * ============================================================
 *
 * 和 AskCard.ts 的分工一模一样：
 *   SDK  ：状态 + 纯逻辑 + 造 DOM + 交互 + 中英文文案（SystemText）
 *   主题 ：挂在哪（mount(hostEl)）+ CSS 样式（淡紫玻璃 / 三态点 / 折叠动画）
 *
 * 数据来源（同形状）：
 *   · ChatTimeline.todo()  —— WS 'todo' 推送 / state.todo 恢复后的最新快照
 *   · 主题用法：tl.on('change', () => sdk.plan.render(tl.todo()))
 *
 * DOM 形制照 DSH 的 TodoPanel：
 *   section.rclaw-todo-panel[data-collapsed]
 *     div.rclaw-todo-body
 *       button.rclaw-todo-header[data-todo-toggle]  aria-expanded
 *         span.rclaw-todo-lead      （清单 SVG）
 *         span.rclaw-todo-title     「任务」/「To-dos」
 *         span.rclaw-todo-progress  「1 已完成 · 2 进行中 · 3 待处理」
 *         span.rclaw-todo-chevron   （折叠时向上 / 展开时向下）
 *       ul.rclaw-todo-list          （仅展开时）
 *         li.rclaw-todo-item[data-status]
 *           span.rclaw-todo-glyph[data-state=done|ongoing|idle]
 *             · done/idle → span.rclaw-todo-dot
 *             · ongoing   → span.rclaw-todo-spinner > track / rotor > clip > arc
 *           span.rclaw-todo-content
 *
 * 行为：
 *   · 默认折叠（collapsed = true）；点折叠头展开/收起（纯前端态）
 *   · 空清单 → 隐藏（dock 删掉）
 *   · 同一份快照（todos + updatedAt 相同）不重画
 * ============================================================
 */

import type { SystemText } from './SystemText.js';
import type { TodoSnapshot, TodoItem } from '../types/index.js';
import { escapeHtml } from '../utils/helpers.js';

/** 停靠容器 id（和 ask 卡的 rclawAskDock 同一命名风格） */
const DOCK_ID = 'rclawTodoDock';

/** DSH StateDot 的三态：done = 实心点 / ongoing = 旋转环 / idle = 灰点 */
type TodoDotState = 'done' | 'ongoing' | 'idle';

/** todo.status → StateDot state */
function dotState(status: TodoItem['status']): TodoDotState {
    if (status === 'completed') return 'done';
    if (status === 'in_progress') return 'ongoing';
    return 'idle';
}

/** todo.status → SystemText 的 label key */
function statusTextKey(status: TodoItem['status']): string {
    if (status === 'completed') return 'todo.status.completed';
    if (status === 'in_progress') return 'todo.status.inProgress';
    return 'todo.status.pending';
}

/** DSH 的 checklist-outline 图标（regular = 1px stroke） */
function checklistSvg(): string {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke-width="1" stroke="currentColor" aria-hidden="true">'
        + '<path vector-effect="non-scaling-stroke" d="M3.75 6.25C4.7165 6.25 5.5 5.4665 5.5 4.5C5.5 3.5335 4.7165 2.75 3.75 2.75C2.7835 2.75 2 3.5335 2 4.5C2 5.4665 2.7835 6.25 3.75 6.25Z"></path>'
        + '<path vector-effect="non-scaling-stroke" d="M7.5 4.5H13.5"></path>'
        + '<path vector-effect="non-scaling-stroke" d="M3.75 13.25C4.7165 13.25 5.5 12.4665 5.5 11.5C5.5 10.5335 4.7165 9.75 3.75 9.75C2.7835 9.75 2 10.5335 2 11.5C2 12.4665 2.7835 13.25 3.75 13.25Z"></path>'
        + '<path vector-effect="non-scaling-stroke" d="M7.5 11.5H13.5"></path>'
        + '</svg>';
}

/**
 * DSH 的 chevron-outline 图标
 * @param collapsed - 折叠时朝上（和 DSH 一样：折叠显示 up，展开显示 down）
 */
function chevronSvg(collapsed: boolean): string {
    const d = collapsed
        ? 'M12 10L8.70711 6.70711C8.31658 6.31658 7.68342 6.31658 7.29289 6.70711L4 10'
        : 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 1 14 14" width="14" height="14" fill="none" stroke-width="1" stroke="currentColor" aria-hidden="true">'
        + '<path vector-effect="non-scaling-stroke" d="' + d + '"></path>'
        + '</svg>';
}

export class PlanPanel {
    /** 系统文案（中英文一律走它） */
    private text: SystemText;

    /** 是否打印调试日志 */
    private debug: boolean;

    /** 停靠容器的宿主（由 mount(hostEl) 给出；"挂哪"是主题的决策） */
    private host: HTMLElement | null = null;

    /** 当前快照（null = 没有 todo） */
    private snapshot: TodoSnapshot | null = null;

    /** 是否折叠（默认折叠，和 DSH 一样）；纯前端态 */
    private collapsed = true;

    /** 上一次渲染的快照签名（没变就不重画） */
    private signature = '';

    /** change 订阅者：快照变了（渲染后）通知一下 */
    private listeners: Array<(snapshot: TodoSnapshot | null) => void> = [];

    /**
     * @param text - 系统文案（sdk.text）
     * @param debug - 是否打印调试日志
     */
    constructor(text: SystemText, debug: boolean = false) {
        this.text = text;
        this.debug = debug;
    }

    // ========================================================================
    // 公开 API
    // ========================================================================

    /**
     * 把停靠容器（#rclawTodoDock）挂到宿主里
     *
     * @param hostEl - 宿主元素（主题选：比如输入框上方）
     */
    mount(hostEl: HTMLElement): this {
        if (!hostEl) return this;
        this.host = hostEl;
        if (this.snapshot && this.snapshot.todos.length) this.paint();
        return this;
    }

    /**
     * 数据进：主题在 tl.on('change') 里调 `sdk.plan.render(tl.todo())`
     *
     * @param snapshot - ChatTimeline.todo() 给的快照；null/空清单 → 隐藏
     * @returns this
     */
    render(snapshot: TodoSnapshot | null | undefined): this {
        const todos = snapshot && Array.isArray(snapshot.todos) ? snapshot.todos : [];
        const next: TodoSnapshot | null = todos.length
            ? {
                todos,
                ...(typeof snapshot!.updatedAt === 'number' ? { updatedAt: snapshot!.updatedAt } : {}),
            }
            : null;
        const sig = next ? JSON.stringify([next.todos, next.updatedAt ?? null]) : '';
        if (sig === this.signature) return this;
        this.signature = sig;
        this.snapshot = next;
        this.paint();
        this.emit();
        return this;
    }

    /**
     * 订阅快照变化（渲染后）
     * @param event - 只有 'change'
     * @param fn - 回调（拿到当前快照，null = 没有 todo）
     * @returns 取消订阅函数
     */
    on(event: 'change', fn: (snapshot: TodoSnapshot | null) => void): () => void {
        if (event !== 'change') return () => { /* 只有 change 一种事件 */ };
        this.listeners.push(fn);
        return () => {
            const i = this.listeners.indexOf(fn);
            if (i >= 0) this.listeners.splice(i, 1);
        };
    }

    /** 当前快照（没有就 null） */
    getSnapshot(): TodoSnapshot | null {
        return this.snapshot;
    }

    /** 摘掉 DOM + 清空状态（切换主题 / 卸载时用） */
    umount(): void {
        this.snapshot = null;
        this.signature = '';
        this.removeDock();
        this.emit();
    }

    // ========================================================================
    // DOM
    // ========================================================================

    /** 已经挂着的停靠容器（#rclawTodoDock） */
    private dockEl(): HTMLElement | null {
        return document.getElementById(DOCK_ID);
    }

    /** 确保停靠容器存在并挂在宿主里（宿主找不到就等 mount 再建） */
    private ensureDock(): HTMLElement | null {
        let dock = this.dockEl();
        if (dock) {
            if (this.host && dock.parentElement !== this.host) this.host.appendChild(dock);
        } else {
            if (!this.host) return null;
            dock = document.createElement('div');
            dock.id = DOCK_ID;
            dock.className = 'rclaw-todo-dock';
            this.host.appendChild(dock);
        }
        if (!dock.hasAttribute('data-todo-bound')) {
            dock.setAttribute('data-todo-bound', '1');
            dock.addEventListener('click', (ev) => this.onClick(ev));
        }
        return dock;
    }

    /** 撤掉 dock DOM */
    private removeDock(): void {
        const dock = this.dockEl();
        if (dock && dock.parentElement) dock.parentElement.removeChild(dock);
    }

    /** 点击折叠头 → 切换折叠 / 展开 */
    private onClick(ev: Event): void {
        const target = ev.target as HTMLElement | null;
        const toggle = target && typeof target.closest === 'function' ? target.closest('[data-todo-toggle]') : null;
        if (!toggle) return;
        this.collapsed = !this.collapsed;
        this.paint();
    }

    /** 按当前 snapshot + collapsed 重画 dock 里的 DOM */
    private paint(): void {
        const snap = this.snapshot;
        if (!snap || snap.todos.length === 0) {
            this.removeDock();
            return;
        }
        const dock = this.ensureDock();
        if (!dock) return;

        const todos = snap.todos;
        let completed = 0;
        let inProgress = 0;
        for (const item of todos) {
            if (item.status === 'completed') completed++;
            else if (item.status === 'in_progress') inProgress++;
        }
        const pending = todos.length - completed - inProgress;

        const parts: string[] = [];
        if (completed > 0) parts.push(this.text.fillKey('todo.progress.done', { done: completed }));
        if (inProgress > 0) parts.push(this.text.fillKey('todo.progress.active', { active: inProgress }));
        if (pending > 0) parts.push(this.text.fillKey('todo.progress.pending', { pending: pending }));
        const progress = parts.join(' \u2002\u00b7\u2002 ');

        const title = this.text.get('todo.title');
        const collapsed = this.collapsed;

        let html = '<section class="rclaw-todo-panel" data-collapsed="' + (collapsed ? '1' : '0')
            + '" aria-label="' + escapeHtml(title) + '">'
            + '<div class="rclaw-todo-body">'
            + '<button type="button" class="rclaw-todo-header" data-todo-toggle="1"'
            + ' aria-expanded="' + (collapsed ? 'false' : 'true') + '"'
            + ' title="' + escapeHtml(this.text.get(collapsed ? 'todo.expand' : 'todo.collapse')) + '">'
            + '<span class="rclaw-todo-lead" aria-hidden="true">' + checklistSvg() + '</span>'
            + '<span class="rclaw-todo-title">' + escapeHtml(title) + '</span>'
            + '<span class="rclaw-todo-progress">' + escapeHtml(progress) + '</span>'
            + '<span class="rclaw-todo-chevron" aria-hidden="true">' + chevronSvg(collapsed) + '</span>'
            + '</button>';

        if (!collapsed) {
            html += '<ul class="rclaw-todo-list">';
            for (const item of todos) {
                const ds = dotState(item.status);
                const label = this.text.get(statusTextKey(item.status));
                let glyph: string;
                if (ds === 'ongoing') {
                    glyph = '<span class="rclaw-todo-glyph" data-state="ongoing" role="img" aria-label="' + escapeHtml(label) + '">'
                        + '<span class="rclaw-todo-spinner" aria-hidden="true"'
                        + ' style="width:14px;height:14px;--rclaw-todo-spinner-stroke:1.167px;--rclaw-todo-spinner-inset:0.875px">'
                        + '<span class="rclaw-todo-spinner-track"></span>'
                        + '<span class="rclaw-todo-spinner-rotor">'
                        + '<span class="rclaw-todo-spinner-clip" data-side="left"><span class="rclaw-todo-spinner-arc"></span></span>'
                        + '<span class="rclaw-todo-spinner-clip" data-side="right"><span class="rclaw-todo-spinner-arc"></span></span>'
                        + '</span></span></span>';
                } else {
                    glyph = '<span class="rclaw-todo-glyph" data-state="' + ds + '" role="img" aria-label="' + escapeHtml(label) + '">'
                        + '<span class="rclaw-todo-dot" aria-hidden="true"></span>'
                        + '</span>';
                }
                html += '<li class="rclaw-todo-item" data-status="' + escapeHtml(String(item.status || '')) + '">'
                    + glyph
                    + '<span class="rclaw-todo-content">' + escapeHtml(String(item.content || '')) + '</span>'
                    + '</li>';
            }
            html += '</ul>';
        }

        html += '</div></section>';
        dock.innerHTML = html;
    }

    /** 通知所有 change 订阅者 */
    private emit(): void {
        for (const fn of this.listeners.slice()) {
            try { fn(this.snapshot); } catch (e) { /* 订阅者自己的错不影响面板 */ }
        }
    }
}
