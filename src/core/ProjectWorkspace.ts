/**
 * ProjectWorkspace.ts - SDK 的 Project 工作区
 *
 * 工作区以只读展示、查看为主，不提供编辑 / 创建 / 转交按钮；
 * 唯一写操作：项目 owner Agent 的账号主人可以在项目详情里确认后删除项目。
 * 项目列表来自 GET /api/projects/list，详情来自 GET /api/projects/detail。
 *
 * 入口：聊天页顶栏最右侧的「工作区」按钮（`#hvChatTopbar`，与用户红框一致）；
 *      找不到聊天顶栏时才回退为页面右侧的悬浮标签。
 * 也提供 sdk.projectWorkspace.open(projectId?) 供主题自行调用。
 */

import type { ApiClient } from './ApiClient.js';
import type { SystemText } from './SystemText.js';
import { escapeHtml } from '../utils/helpers.js';
import { dshFileIcon, dshFolderIcon } from './DshFileIcon.js';
import { md as sdkMd } from './Markdown.js';

const OVERLAY_ID = 'rclawProjectWorkspace';
const LAUNCHER_ID = 'rclawProjectWorkspaceLauncher';
const STYLE_ID = 'rclawProjectWorkspaceStyle';
const DELETE_MODAL_ID = 'rclawProjectWorkspaceDeleteModal';
const DOCK_MIN_WIDTH = 1100;
const AGENT_STATE_PREFIX = 'rclaw.pw.agent.v1:';

const ICON_PROJECT = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4.1l1.8 2h7.1a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.7 10.2h16.6"/></svg>';
const ICON_REFRESH = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.7-4.2L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.7 4.2L20 16"/><path d="M20 20v-4h-4"/></svg>';
const ICON_CLOSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const ICON_BACK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const ICON_SEARCH = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
const ICON_FOLDER = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4.1l1.8 2h7.1a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>';
const ICON_FILE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/></svg>';
const ICON_UP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
const ICON_FORWARD = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const ICON_FULL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4"/></svg>';
const ICON_PANEL_RIGHT = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="1"/><path d="M10.5 1.5v13"/></svg>';
const ICON_PANEL_LEFT = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="1.5" width="13" height="13" rx="1"/><path d="M5.5 1.5v13"/></svg>';
const ICON_GLOBE = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6.09"/><path d="M2.35 8h11.3M8 1.91c1.24 0 2.18 2.73 2.18 6.09s-.94 6.09-2.18 6.09c-1.24 0-2.18-2.73-2.18-6.09S6.76 1.91 8 1.91Z"/></svg>';
const ICON_DSH_FULL = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.33203 10.4054V13.1681C2.33229 13.444 2.55605 13.6681 2.83203 13.6681H5.49512V14.6681H2.83203C2.00376 14.6681 1.33229 13.9963 1.33203 13.1681V10.4054H2.33203ZM14.6689 13.1681C14.6687 13.996 13.9968 14.6676 13.1689 14.6681H10.4951V13.6681H13.1689C13.4445 13.6676 13.6687 13.4437 13.6689 13.1681V10.4054H14.6689V13.1681ZM13.1689 1.33118C13.9969 1.33163 14.6688 2.00315 14.6689 2.83118V5.4054H13.6689V2.83118C13.6688 2.55544 13.4446 2.33162 13.1689 2.33118H10.4951V1.33118H13.1689ZM5.49512 2.33118H2.83203C2.55598 2.33118 2.33218 2.55516 2.33203 2.83118V5.4054H1.33203V2.83118C1.33218 2.00288 2.00369 1.33118 2.83203 1.33118H5.49512V2.33118Z" fill="currentColor"/></svg>';
const ICON_DSH_EXIT_FULL = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" aria-hidden="true"><path d="M9 2.5V6C9 6.26522 9.10536 6.51957 9.29289 6.70711C9.48043 6.89464 9.73478 7 10 7H13.5"/><path d="M7 13.5V10C7 9.73478 6.89464 9.48043 6.70711 9.29289C6.51957 9.10536 6.26522 9 6 9H2.5"/></svg>';
const ICON_SUBMIT_URL = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12 12 4M5.5 4H12v6.5"/></svg>';
const ICON_PLUS = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><path d="M8 2.2v11.6M2.2 8h11.6"/></svg>';
const ICON_COMPASS = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><circle cx="12" cy="12" r="9.4" opacity=".55"/><path d="m15.8 8.2-2.4 5.2-5.2 2.4 2.4-5.2z" fill="currentColor" fill-opacity=".24" stroke="currentColor" stroke-linejoin="round" opacity=".8"/></svg>';
const ICON_SCHEDULE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17"/><path d="M12 12.2v3.1l2 1.2"/></svg>';
const ICON_AGENT_FILES = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="8" r="3.2"/><path d="M3.8 20c.5-3.7 2.9-6 6.2-6 1.3 0 2.4.3 3.4.9"/><path d="m18.2 3.8.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" stroke="none"/></svg>';
const ICON_GO = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const ICON_EXTERNAL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 4.5h6v6"/><path d="M19.5 4.5 11 13"/><path d="M10.5 6.5h-4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-4"/></svg>';
const ICON_SAVE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 3.8h9.3l4.3 4.3v11.5a1.6 1.6 0 0 1-1.6 1.6H5.2a1.6 1.6 0 0 1-1.6-1.6V5.4a1.6 1.6 0 0 1 1.6-1.6Z"/><path d="M8.2 3.8v5.4h6.2V3.8"/><path d="M7.4 20.2v-4.8h9.2v4.8"/></svg>';

const STYLE = `
#${LAUNCHER_ID} {
  position: fixed;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 9700;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  width: 38px;
  padding: 12px 5px;
  border: 1px solid var(--hairline, rgba(255,255,255,.16));
  border-right: 0;
  border-radius: 14px 0 0 14px;
  color: var(--text-2, #A7AEC1);
  background: var(--glass, rgba(27,31,43,.86));
  box-shadow: var(--sh-card, 0 10px 30px rgba(0,0,0,.4));
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  transition: color var(--dur, .2s), background var(--dur, .2s), width var(--dur, .2s);
}
#${LAUNCHER_ID}:hover { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(32,37,51,.78)); width: 44px; }
#${LAUNCHER_ID}[hidden] { display: none !important; }
#${LAUNCHER_ID} span { writing-mode: vertical-rl; letter-spacing: .08em; }
/* 复用聊天记录文件预览（app-viewer）时，模态层要盖过工作区侧栏。 */
.hv-viewer { z-index: 9800 !important; }
#${LAUNCHER_ID}.is-topbar {
  position: absolute;
  top: 50%;
  right: var(--pad, 16px);
  bottom: auto;
  transform: translateY(-50%);
  flex-direction: row;
  justify-content: center;
  gap: 0;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  color: var(--text-2, #A7AEC1);
  background: transparent;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  font-size: 11.5px;
  white-space: nowrap;
  z-index: 1;
}
#${LAUNCHER_ID}.is-topbar:hover { width: 30px; color: var(--text, #EDEFF4); background: var(--glass-2, rgba(32,37,51,.78)); }
#${LAUNCHER_ID}.is-topbar[aria-expanded="true"] { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(32,37,51,.78)); }
#${OVERLAY_ID} {
  position: fixed;
  inset: 0;
  z-index: 9600;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(var(--titlebar-h,0px) + var(--safe-top,0px) + 20px) calc(var(--safe-right,0px) + 20px) calc(var(--safe-bottom,0px) + 20px) calc(var(--safe-left,0px) + 20px);
  background: color-mix(in srgb, var(--canvas-a, #0A0C11) 76%, transparent);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  color: var(--text, #EDEFF4);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
  animation: rclawPwFade .2s ease both;
}
#${OVERLAY_ID}[hidden] { display: none !important; }
.rclaw-pw-sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1180px, 100%);
  height: min(850px, 100%);
  max-height: 100%;
  overflow: hidden;
  border: 1px solid var(--hairline, rgba(255,255,255,.16));
  border-radius: 26px;
  background: var(--glass, rgba(27,31,43,.92));
  box-shadow: var(--sh-pop, 0 22px 60px rgba(0,0,0,.55));
}
.rclaw-pw-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 9px 7px 12px;
  border-bottom: 1px solid var(--line, rgba(255,255,255,.08));
}
.rclaw-pw-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.rclaw-pw-brand-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  color: var(--c1, #9B87FF);
  background: var(--soft, rgba(124,92,255,.2));
}
.rclaw-pw-title { margin: 0; font-size: 18px; font-weight: 680; letter-spacing: -.01em; }
.rclaw-pw-subtitle { color: var(--text-3, #787F93); font-size: 11px; margin-top: 1px; }
.rclaw-pw-head-actions { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
.rclaw-pw-head-actions .rclaw-pw-icon-btn { width: 30px; padding: 0; justify-content: center; }
.rclaw-pw-pill {
  padding: 4px 10px;
  border: 1px solid var(--line, rgba(255,255,255,.08));
  border-radius: 999px;
  color: var(--text-3, #787F93);
  font-size: 11px;
  white-space: nowrap;
}
.rclaw-pw-icon-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 30px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--text-2, #A7AEC1);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background var(--dur,.2s), color var(--dur,.2s);
}
.rclaw-pw-icon-btn:hover { color: var(--text, #EDEFF4); background: var(--soft, rgba(124,92,255,.2)); }
.rclaw-pw-main { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.rclaw-pw-body { position: relative; flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: var(--rclaw-pw-list-width, 260px) minmax(0, 1fr); }
.rclaw-pw-sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--line, rgba(255,255,255,.08));
  background: var(--glass-2, rgba(32,37,51,.5));
}
.rclaw-pw-search {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 14px 8px;
  padding: 0 11px;
  border: 1px solid var(--line, rgba(255,255,255,.08));
  border-radius: 11px;
  color: var(--text-3, #787F93);
  background: var(--glass, rgba(27,31,43,.72));
}
.rclaw-pw-search input {
  flex: 1 1 auto;
  min-width: 0;
  height: 36px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text, #EDEFF4);
  font: inherit;
  font-size: 13px;
}
.rclaw-pw-search input::placeholder { color: var(--text-3, #787F93); }
.rclaw-pw-list { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 4px 8px 14px; }
.rclaw-pw-list-empty { padding: 26px 14px; color: var(--text-3, #787F93); font-size: 12px; text-align: center; }
.rclaw-pw-project {
  display: block;
  width: 100%;
  margin: 0 0 4px;
  padding: 12px 11px;
  border: 1px solid transparent;
  border-radius: 13px;
  background: transparent;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: background var(--dur,.2s), border-color var(--dur,.2s);
}
.rclaw-pw-project:hover { background: var(--glass-2, rgba(255,255,255,.05)); }
.rclaw-pw-project.is-selected { background: var(--soft, rgba(124,92,255,.2)); border-color: var(--hairline, rgba(255,255,255,.16)); }
.rclaw-pw-project-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.rclaw-pw-project-name { color: var(--text, #EDEFF4); font-size: 13.5px; font-weight: 650; overflow-wrap: anywhere; }
.rclaw-pw-project-role { flex: 0 0 auto; color: var(--text-3, #787F93); font-size: 10.5px; }
.rclaw-pw-project-desc {
  display: -webkit-box;
  margin-top: 3px;
  overflow: hidden;
  color: var(--text-3, #787F93);
  font-size: 11.5px;
  line-height: 1.45;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.rclaw-pw-project-foot { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
.rclaw-pw-bar { flex: 1 1 auto; height: 4px; overflow: hidden; border-radius: 999px; background: var(--line, rgba(255,255,255,.08)); }
.rclaw-pw-bar > span { display: block; height: 100%; border-radius: inherit; background: var(--c1, #9B87FF); }
.rclaw-pw-percent { flex: 0 0 auto; color: var(--text-3, #787F93); font-size: 10.5px; }
.rclaw-pw-detail { min-height: 0; overflow: auto; padding: 24px 28px 32px; }
.rclaw-pw-state { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 260px; height: 100%; color: var(--text-3, #787F93); text-align: center; }
.rclaw-pw-state-title { margin-bottom: 5px; color: var(--text-2, #A7AEC1); font-size: 15px; font-weight: 600; }
.rclaw-pw-state-hint { max-width: 360px; font-size: 12px; line-height: 1.7; }
.rclaw-pw-retry {
  margin-top: 14px; padding: 7px 15px; border: 1px solid var(--hairline, rgba(255,255,255,.16));
  border-radius: 999px; background: transparent; color: var(--text, #EDEFF4); font: inherit; font-size: 12px; cursor: pointer;
}
.rclaw-pw-hero { margin-bottom: 20px; }
.rclaw-pw-hero-top { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; flex-wrap: wrap; }
.rclaw-pw-tag {
  display: inline-flex; align-items: center; min-height: 22px; padding: 0 9px;
  border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 999px;
  color: var(--text-2, #A7AEC1); font-size: 11px; font-weight: 600;
}
.rclaw-pw-tag.is-active { color: var(--ok, #3FD68F); border-color: var(--ok-soft, rgba(63,214,143,.14)); background: var(--ok-soft, rgba(63,214,143,.14)); }
.rclaw-pw-tag.is-paused { color: var(--warn, #E8B44A); background: var(--warn-soft, rgba(232,180,74,.14)); }
.rclaw-pw-tag.is-archived { color: var(--text-3, #787F93); }
.rclaw-pw-hero h1 { margin: 0 0 7px; font-size: 27px; font-weight: 720; letter-spacing: -.025em; line-height: 1.25; overflow-wrap: anywhere; }
.rclaw-pw-desc { margin: 0; color: var(--text-2, #A7AEC1); font-size: 13px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; }
.rclaw-pw-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 11px; color: var(--text-3, #787F93); font-size: 11.5px; }
.rclaw-pw-meta b { color: var(--text-2, #A7AEC1); font-weight: 550; }
.rclaw-pw-overview { display: grid; grid-template-columns: minmax(0,1.3fr) minmax(0,1fr); gap: 12px; margin-bottom: 21px; }
.rclaw-pw-panel { padding: 15px 16px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 16px; background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-panel-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 10px; color: var(--text-2, #A7AEC1); font-size: 12px; font-weight: 650; }
.rclaw-pw-panel-count { color: var(--text-3, #787F93); font-size: 11px; font-weight: 500; }
.rclaw-pw-progress-main { display: flex; align-items: center; gap: 14px; }
.rclaw-pw-ring {
  --p: 0; --ring: var(--c1, #9B87FF);
  display: grid; place-items: center; flex: 0 0 auto;
  width: 68px; height: 68px; border-radius: 50%;
  background: conic-gradient(var(--ring) calc(var(--p) * 1%), var(--line, rgba(255,255,255,.08)) 0);
}
.rclaw-pw-ring::before { content: ''; grid-area: 1 / 1; width: 53px; height: 53px; border-radius: 50%; background: var(--glass, rgba(27,31,43,.9)); }
.rclaw-pw-ring strong { grid-area: 1 / 1; z-index: 1; font-size: 18px; font-weight: 680; }
.rclaw-pw-ring strong small { font-size: 10px; font-weight: 500; color: var(--text-3, #787F93); }
.rclaw-pw-progress-facts { display: flex; flex-wrap: wrap; gap: 5px 13px; color: var(--text-3, #787F93); font-size: 11.5px; }
.rclaw-pw-progress-facts b { color: var(--text-2, #A7AEC1); font-weight: 600; }
.rclaw-pw-members { display: flex; flex-wrap: wrap; gap: 8px; }
.rclaw-pw-member { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px 4px 5px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 999px; color: var(--text-2, #A7AEC1); font-size: 11px; }
.rclaw-pw-avatar { display: grid; place-items: center; width: 21px; height: 21px; border-radius: 50%; color: var(--accent-ink, #0A0E18); background: var(--c1, #9B87FF); font-size: 9px; font-weight: 800; }
.rclaw-pw-assignee-avatar { display: inline-grid; place-items: center; width: 17px; height: 17px; border-radius: 50%; color: var(--accent-ink, #0A0E18); background: var(--c2, #5B95FF); font-size: 8px; font-weight: 800; }
.rclaw-pw-member-role { color: var(--text-3, #787F93); font-size: 10px; }
.rclaw-pw-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 0 10px; }
.rclaw-pw-section-head h2 { margin: 0; font-size: 15px; font-weight: 670; }
.rclaw-pw-section-head span { color: var(--text-3, #787F93); font-size: 11px; }
.rclaw-pw-milestones { display: flex; flex-direction: column; gap: 12px; }
.rclaw-pw-milestone { position: relative; padding: 14px 15px 15px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 16px; background: var(--glass, rgba(27,31,43,.72)); }
.rclaw-pw-milestone-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.rclaw-pw-milestone-index { display: inline-flex; align-items: center; justify-content: center; min-width: 25px; height: 25px; margin-right: 8px; border-radius: 8px; color: var(--c1, #9B87FF); background: var(--soft, rgba(124,92,255,.2)); font-size: 11px; font-weight: 750; }
.rclaw-pw-milestone-title { display: inline; margin: 0; font-size: 14px; font-weight: 650; }
.rclaw-pw-milestone-title-row { display: flex; align-items: center; min-width: 0; }
.rclaw-pw-milestone-desc { margin: 6px 0 0 33px; color: var(--text-3, #787F93); font-size: 12px; line-height: 1.6; white-space: pre-wrap; }
.rclaw-pw-milestone-progress { display: flex; align-items: center; gap: 9px; margin: 10px 0 0 33px; color: var(--text-3, #787F93); font-size: 11px; }
.rclaw-pw-milestone-progress .rclaw-pw-bar { max-width: 220px; }
.rclaw-pw-assignments { display: flex; flex-direction: column; gap: 6px; margin: 11px 0 0 33px; }
.rclaw-pw-assignment { padding: 8px 10px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 10px; background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-assignment-sub { margin-left: 17px; }
.rclaw-pw-assignment-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.rclaw-pw-assignment-name { font-size: 12.5px; font-weight: 600; }
.rclaw-pw-assignment-desc { margin-top: 3px; color: var(--text-3, #787F93); font-size: 11.5px; white-space: pre-wrap; }
.rclaw-pw-assignment-meta { display: flex; align-items: center; gap: 6px; margin-top: 5px; color: var(--text-3, #787F93); font-size: 10.5px; }
.rclaw-pw-status-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--text-3, #787F93); }
.rclaw-pw-status-dot.is-completed { background: var(--ok, #3FD68F); }
.rclaw-pw-status-dot.is-in_progress { background: var(--c2, #5B95FF); }
.rclaw-pw-status-dot.is-blocked { background: var(--err, #FF7268); }
.rclaw-pw-status-dot.is-cancelled { background: var(--text-3, #787F93); }
.rclaw-pw-empty-block { padding: 18px; border: 1px dashed var(--line, rgba(255,255,255,.08)); border-radius: 14px; color: var(--text-3, #787F93); text-align: center; font-size: 12px; }
.rclaw-pw-backlog { margin-top: 17px; }
.rclaw-pw-loading { display: inline-flex; align-items: center; gap: 8px; color: var(--text-3, #787F93); font-size: 12px; }
.rclaw-pw-loading::before { content: ''; width: 13px; height: 13px; border: 2px solid var(--line, rgba(255,255,255,.08)); border-top-color: var(--c1, #9B87FF); border-radius: 50%; animation: rclawPwSpin .7s linear infinite; }
.rclaw-pw-mobile-back { display: none; }
.rclaw-pw-tabs {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.rclaw-pw-tabs::-webkit-scrollbar { display: none; }
.rclaw-pw-tab {
  position: relative;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-3, #787F93);
  font: inherit;
  font-size: 12.5px;
  font-weight: 560;
  white-space: nowrap;
  cursor: pointer;
}
.rclaw-pw-tab:hover { color: var(--text-2, #A7AEC1); background: var(--glass-2, rgba(255,255,255,.05)); }
.rclaw-pw-tab.is-active { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(255,255,255,.05)); }
.rclaw-pw-tab-ico { display: inline-grid; place-items: center; flex: 0 0 auto; width: 16px; height: 16px; overflow: hidden; }
.rclaw-pw-tab-ico svg { display: block; width: 16px; height: 16px; }
.rclaw-pw-tab-label { display: inline-block; }
.rclaw-pw-tab-close { display: inline-grid; place-items: center; flex: 0 0 auto; width: 17px; height: 17px; margin-left: 1px; border-radius: 5px; color: var(--text-3, #787F93); }
.rclaw-pw-tab-close:hover { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(255,255,255,.08)); }
.rclaw-pw-tab-close svg { width: 12px; height: 12px; }
.rclaw-pw-new-tab { flex: 0 0 auto; display: inline-grid; place-items: center; width: 28px; height: 30px; border: 0; border-radius: 7px; background: transparent; color: var(--text-3, #787F93); cursor: pointer; }
.rclaw-pw-new-tab:hover { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(255,255,255,.05)); }
.rclaw-pw-files { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.rclaw-pw-files-top { display: flex; align-items: center; gap: 8px; margin-bottom: 11px; flex-wrap: wrap; }
.rclaw-pw-files-status { margin-left: auto; display: inline-flex; align-items: center; color: var(--text-3, #787F93); font-size: 11px; }
.rclaw-pw-files-status.is-error { color: var(--err, #FF7268); }
.rclaw-pw-source-bar { display: flex; align-items: center; gap: 5px; margin-bottom: 10px; flex-wrap: wrap; }
.rclaw-pw-source-btn {
  padding: 4px 10px; border: 1px solid transparent; border-radius: 999px; background: transparent;
  color: var(--text-3, #787F93); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
}
.rclaw-pw-source-btn:hover { color: var(--text-2, #A7AEC1); }
.rclaw-pw-source-btn.is-active { color: var(--c1, #9B87FF); border-color: var(--hairline, rgba(255,255,255,.16)); background: var(--soft, rgba(124,92,255,.2)); }
.rclaw-pw-source-select {
  margin-left: auto; max-width: 190px; height: 28px; padding: 0 9px; border-radius: 8px;
  border: 1px solid var(--line, rgba(255,255,255,.08)); background: var(--glass, rgba(27,31,43,.72));
  color: var(--text-2, #A7AEC1); font: inherit; font-size: 11.5px; outline: 0;
}
.rclaw-pw-crumbs { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; min-width: 0; flex: 1 1 auto; }
.rclaw-pw-crumb {
  padding: 4px 7px; border: 0; border-radius: 7px; background: transparent;
  color: var(--text-3, #787F93); font: inherit; font-size: 11.5px; cursor: pointer;
}
.rclaw-pw-crumb:hover { color: var(--text-2, #A7AEC1); background: var(--glass-2, rgba(255,255,255,.05)); }
.rclaw-pw-crumb.is-current { color: var(--text, #EDEFF4); }
.rclaw-pw-crumb-sep { color: var(--text-3, #787F93); font-size: 10px; }
.rclaw-pw-files-grid { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.rclaw-pw-file-side { display: flex; flex-direction: column; min-height: 0; overflow: hidden; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 15px; background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-file-side-head { display: flex; align-items: center; gap: 8px; padding: 12px 13px 9px; border-bottom: 1px solid var(--line, rgba(255,255,255,.08)); color: var(--text-2, #A7AEC1); font-size: 12px; font-weight: 650; }
.rclaw-pw-file-side-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rclaw-pw-file-list { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 6px; }
.rclaw-pw-file-row {
  display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; margin: 0;
  padding: 5px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--text-2, #A7AEC1);
  font: inherit; font-size: 12px; text-align: left; cursor: pointer;
}
.rclaw-pw-file-row:hover { background: var(--soft, rgba(124,92,255,.2)); color: var(--text, #EDEFF4); }
.rclaw-pw-file-row.is-selected { background: var(--glass-2, rgba(32,37,51,.5)); color: var(--text, #EDEFF4); }
.rclaw-pw-file-ico { display: inline-grid; place-items: center; flex: 0 0 auto; width: 17px; height: 17px; color: var(--text-3, #787F93); }
.rclaw-pw-file-row:hover .rclaw-pw-file-ico { color: var(--c1, #9B87FF); }
.rclaw-pw-file-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rclaw-pw-file-size { flex: 0 0 auto; color: var(--text-3, #787F93); font-size: 10px; }
.rclaw-pw-preview { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: auto; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 15px; background: var(--glass-2, rgba(32,37,51,.5)); padding: 14px 15px; }
.rclaw-pw-preview-head { flex: 0 0 auto; display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.rclaw-pw-preview-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text, #EDEFF4); font-size: 13px; font-weight: 650; }
.rclaw-pw-preview-meta { flex: 0 0 auto; color: var(--text-3, #787F93); font-size: 11px; }
.rclaw-pw-preview-body { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: auto; }
.rclaw-pw-preview-body img, .rclaw-pw-preview-body video { max-width: 100%; max-height: 100%; border-radius: 9px; }
.rclaw-pw-preview-body audio { width: 100%; }
.rclaw-pw-preview-body iframe { width: 100%; height: 100%; min-height: 440px; border: 0; border-radius: 9px; background: #fff; }
.rclaw-pw-code {
  align-self: stretch; width: 100%; margin: 0; padding: 13px 14px; overflow: auto;
  border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 10px;
  background: var(--glass, rgba(27,31,43,.72)); color: var(--text-2, #A7AEC1);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.55;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.rclaw-pw-file-empty { padding: 24px 12px; color: var(--text-3, #787F93); text-align: center; font-size: 12px; }
.rclaw-pw-browser { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--canvas-a, #0A0C11); }
.rclaw-pw-browser-bar { flex: 0 0 auto; display: flex; align-items: center; gap: 4px; height: 38px; padding: 5px 6px; margin: 0; border-bottom: 0.5px solid var(--line, rgba(255,255,255,.08)); }
.rclaw-pw-browser-address {
  flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 4px;
  height: 28px; padding: 0 3px 0 9px;
  border: 0.5px solid var(--line, rgba(255,255,255,.08)); border-radius: 6px;
  background: var(--glass, rgba(27,31,43,.72));
}
.rclaw-pw-browser-address:focus-within { border-color: var(--hairline, rgba(255,255,255,.16)); outline: 1px solid var(--c1, #9B87FF); outline-offset: -1px; }
.rclaw-pw-browser-url {
  flex: 1 1 auto; min-width: 0; height: 26px; padding: 0;
  border: 0; border-radius: 0; background: transparent; color: var(--text, #EDEFF4);
  font: inherit; font-size: 12px; outline: 0;
}
.rclaw-pw-browser-url::placeholder { color: var(--text-3, #787F93); }
.rclaw-pw-browser-btn, .rclaw-pw-browser-go {
  display: inline-flex; align-items: center; justify-content: center;
  flex: 0 0 auto; width: 28px; height: 28px; padding: 0; border: 0;
  border-radius: 5px; background: transparent; color: var(--text-2, #A7AEC1);
  font: inherit; font-size: 11.5px; cursor: pointer;
}
.rclaw-pw-browser-btn:hover:not(:disabled), .rclaw-pw-browser-go:hover { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(255,255,255,.05)); }
.rclaw-pw-browser-btn:disabled { opacity: .4; cursor: default; }
.rclaw-pw-browser-go { color: var(--text-3, #787F93); }
.rclaw-pw-browser-stage {
  position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden;
  border: 0; border-radius: 0;
  background: var(--canvas-a, #0A0C11);
}
.rclaw-pw-browser-host { position: absolute; inset: 0; }
.rclaw-pw-browser-host iframe { width: 100%; height: 100%; border: 0; background: #fff; }
.rclaw-pw-browser-state { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px; color: var(--text-3, #787F93); text-align: center; font-size: 12px; }
.rclaw-pw-browser-state-ico { display: grid; place-items: center; margin-bottom: 12px; color: var(--text-3, #787F93); opacity: .7; }
.rclaw-pw-browser-state-title { margin-bottom: 5px; color: var(--text-2, #A7AEC1); font-size: 14px; font-weight: 600; }
.rclaw-pw-browser-state-hint { max-width: 360px; line-height: 1.7; }
#${OVERLAY_ID}.is-fullscreen { padding: 0; }
#${OVERLAY_ID}.is-fullscreen .rclaw-pw-sheet { width: 100%; height: 100%; max-height: 100%; border: 0; border-radius: 0; }
@keyframes rclawPwFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes rclawPwSpin { to { transform: rotate(360deg); } }
@media (max-width: 760px) {
  #${OVERLAY_ID} { padding: 0; background: var(--canvas-a, #0A0C11); }
  .rclaw-pw-sheet { width: 100%; height: 100%; max-height: none; border: 0; border-radius: 0; }
  .rclaw-pw-head { padding: calc(var(--safe-top,0px) + 14px) calc(var(--safe-right,0px) + 14px) 13px calc(var(--safe-left,0px) + 14px); }
  .rclaw-pw-body { grid-template-columns: 1fr; }
  .rclaw-pw-list-resizer { display: none; }
  .rclaw-pw-sidebar { border-right: 0; }
  .rclaw-pw-detail { padding: 20px calc(16px + var(--safe-right,0px)) calc(30px + var(--safe-bottom,0px)) calc(16px + var(--safe-left,0px)); }
  #${OVERLAY_ID}.is-phone-detail .rclaw-pw-sidebar { display: none; }
  #${OVERLAY_ID}.is-phone-detail .rclaw-pw-detail { display: block; }
  #${OVERLAY_ID}:not(.is-phone-detail) .rclaw-pw-detail { display: none; }
  .rclaw-pw-mobile-back { display: inline-flex; }
  .rclaw-pw-overview { grid-template-columns: 1fr; }
  .rclaw-pw-hero h1 { font-size: 23px; }
  .rclaw-pw-list { padding-bottom: calc(14px + var(--safe-bottom,0px)); }
  .rclaw-pw-files { height: auto; min-height: 100%; }
  .rclaw-pw-files-grid { display: flex; flex-direction: column; flex: 1 1 auto; }
  .rclaw-pw-file-side { flex: 0 0 auto; max-height: 34vh; }
  .rclaw-pw-preview { flex: 1 1 auto; min-height: 300px; }
  #${LAUNCHER_ID} { top: auto; bottom: calc(var(--safe-bottom,0px) + 92px); right: var(--safe-right,0px); transform: none; }
}
@media (orientation: landscape) and (max-height: 560px) and (max-width: 1000px) {
  #${OVERLAY_ID} {
    padding: calc(var(--titlebar-h,0px) + var(--safe-top,0px)) calc(var(--safe-right,0px)) calc(var(--safe-bottom,0px)) calc(var(--safe-left,0px));
    background: var(--canvas-a, #0A0C11);
  }
  .rclaw-pw-sheet { width: 100%; height: 100%; max-height: none; border: 0; border-radius: 0; }
  .rclaw-pw-head { padding: 8px calc(var(--safe-right,0px) + 12px) 8px calc(var(--safe-left,0px) + 12px); }
  .rclaw-pw-body { grid-template-columns: var(--rclaw-pw-list-width, 260px) minmax(0, 1fr); }
  .rclaw-pw-sidebar { border-right: 1px solid var(--line, rgba(255,255,255,.08)); }
  #${OVERLAY_ID}.is-phone-detail .rclaw-pw-sidebar { display: flex; }
  #${OVERLAY_ID}.is-phone-detail .rclaw-pw-detail,
  #${OVERLAY_ID}:not(.is-phone-detail) .rclaw-pw-detail { display: block; }
  .rclaw-pw-detail { padding: 16px 16px calc(22px + var(--safe-bottom,0px)); }
  .rclaw-pw-search { margin: 8px 8px 5px; }
  .rclaw-pw-list { padding: 4px 5px calc(8px + var(--safe-bottom,0px)); }
  .rclaw-pw-file-side { max-height: none; }
  .rclaw-pw-preview { min-height: 0; }
  .rclaw-pw-preview-body iframe { min-height: 220px; }
  .rclaw-pw-browser-stage { min-height: 160px; }
  .rclaw-pw-overview { grid-template-columns: minmax(0,1fr) minmax(0,1fr); }
  .rclaw-pw-hero h1 { font-size: 21px; }
  .rclaw-pw-mobile-back { display: none; }
  #${LAUNCHER_ID} { top: 50%; bottom: auto; transform: translateY(-50%); right: calc(var(--safe-right,0px)); }
}
@media (min-width: 1100px) {
  html.rclaw-pw-docked { --rclaw-pw-dock-width: clamp(520px, 44vw, 660px); }
  html.rclaw-pw-docked #app { padding-right: calc(var(--safe-right,0px) + var(--rclaw-pw-dock-width)); }
  #${OVERLAY_ID}:not(.is-fullscreen) {
    align-items: stretch;
    justify-content: flex-end;
    padding: calc(var(--titlebar-h,0px) + var(--safe-top,0px)) var(--safe-right,0px) var(--safe-bottom,0px) 0;
    background: transparent;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    pointer-events: none;
  }
  #${OVERLAY_ID}:not(.is-fullscreen) .rclaw-pw-dock-resizer { display: block; }
  #${OVERLAY_ID}:not(.is-fullscreen) .rclaw-pw-sheet {
    pointer-events: auto;
    width: var(--rclaw-pw-dock-width);
    height: 100%;
    max-height: none;
    border-right: 0;
    border-radius: 20px 0 0 20px;
  }
}
#${OVERLAY_ID}.is-content-tab .rclaw-pw-sidebar { display: none; }
#${OVERLAY_ID}.is-content-tab .rclaw-pw-body { grid-template-columns: minmax(0, 1fr); }
#${OVERLAY_ID}.is-content-tab .rclaw-pw-detail { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
.rclaw-pw-list-resizer { position: absolute; top: 0; bottom: 0; left: var(--rclaw-pw-list-width, 260px); width: 11px; transform: translateX(-50%); z-index: 8; cursor: col-resize; touch-action: none; }
.rclaw-pw-list-resizer::after { content: ''; position: absolute; top: 0; bottom: 0; left: 5px; width: 1px; background: var(--line, rgba(255,255,255,.08)); transition: background var(--dur,.2s), width var(--dur,.2s); }
.rclaw-pw-list-resizer:hover::after, html.rclaw-pw-resizing .rclaw-pw-list-resizer::after { width: 2px; background: var(--c1, #9B87FF); }
.rclaw-pw-dock-resizer { display: none; position: absolute; left: 0; top: 0; bottom: 0; width: 10px; z-index: 8; cursor: col-resize; touch-action: none; }
.rclaw-pw-dock-resizer::after { content: ''; position: absolute; top: 0; bottom: 0; left: 0; width: 1px; background: var(--line, rgba(255,255,255,.08)); }
.rclaw-pw-dock-resizer:hover::after, html.rclaw-pw-resizing .rclaw-pw-dock-resizer::after { width: 2px; background: var(--c1, #9B87FF); }
html.rclaw-pw-resizing, html.rclaw-pw-resizing * { cursor: col-resize !important; user-select: none !important; }
#${OVERLAY_ID}.is-list-collapsed .rclaw-pw-sidebar { display: none; }
#${OVERLAY_ID}.is-list-collapsed .rclaw-pw-body { grid-template-columns: minmax(0, 1fr); }
.rclaw-pw-doc { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.rclaw-pw-doc-head { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.rclaw-pw-doc-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text, #EDEFF4); font-size: 13px; font-weight: 600; }
.rclaw-pw-doc-actions { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.rclaw-pw-doc-mode { height: 26px; padding: 0 10px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 999px; background: var(--glass-2, rgba(32,37,51,.5)); color: var(--text-2, #A7AEC1); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
.rclaw-pw-doc-mode:hover { color: var(--text, #EDEFF4); border-color: var(--hairline, rgba(255,255,255,.16)); }
.rclaw-pw-doc-body { flex: 1 1 auto; min-height: 0; overflow: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 15px; background: var(--canvas-a, #0A0C11); }
.rclaw-pw-doc-host { min-height: 100%; }
.rclaw-pw-doc-html { min-height: 100%; }
@media (prefers-reduced-motion: reduce) {
  #${OVERLAY_ID} { animation: none; }
  #${LAUNCHER_ID} { transition: none; }
}

/* ---------------------- DSH-style page tabs / Start guide ---------------------- */
#${OVERLAY_ID} .rclaw-pw-body { display: flex; flex-direction: column; }
#${OVERLAY_ID} .rclaw-pw-detail { flex: 1 1 auto; display: flex; flex-direction: column; min-width: 0; }
.rclaw-pw-tabs { flex: 1 1 auto; min-width: 0; overflow-x: auto; }
.rclaw-pw-tab { flex: 0 1 auto; min-width: 80px; max-width: 170px; }
.rclaw-pw-tab-label { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.rclaw-pw-page { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; min-width: 0; }
.rclaw-pw-page-head { flex: 0 0 auto; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.rclaw-pw-page-head h1 { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text, #EDEFF4); font-size: 21px; line-height: 1.25; font-weight: 650; letter-spacing: -.02em; }
.rclaw-pw-page-count { flex: 0 0 auto; color: var(--text-3, #787F93); font-size: 11px; }
.rclaw-pw-projects-page .rclaw-pw-search { margin: 0 0 8px; }
.rclaw-pw-projects-page .rclaw-pw-list { padding: 0 0 10px; }
.rclaw-pw-projects-page .rclaw-pw-project { margin-bottom: 8px; padding: 14px 16px; border-color: var(--line, rgba(255,255,255,.08)); background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-guide { flex: 1 1 auto; display: flex; align-items: center; justify-content: center; width: 100%; min-width: 0; padding: 20px 0 30px; }
.rclaw-pw-guide-inner { display: flex; flex-direction: column; align-items: center; width: min(380px, 100%); }
.rclaw-pw-guide-mark { display: grid; place-items: center; width: 72px; height: 72px; margin: 0 0 34px; color: var(--text-3, #787F93); opacity: .9; }
.rclaw-pw-guide-mark svg { width: 60px; height: 60px; }
.rclaw-pw-guide-list { display: flex; flex-direction: column; gap: 12px; width: 100%; }
.rclaw-pw-guide-entry { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 68px; padding: 12px 16px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 16px; background: var(--glass-2, rgba(32,37,51,.5)); color: var(--text, #EDEFF4); text-align: left; font: inherit; cursor: pointer; transition: background var(--dur,.2s), border-color var(--dur,.2s); }
.rclaw-pw-guide-entry:hover { background: var(--glass, rgba(27,31,43,.72)); border-color: var(--hairline, rgba(255,255,255,.16)); }
.rclaw-pw-guide-ico { flex: 0 0 auto; display: grid; place-items: center; width: 30px; height: 30px; color: var(--c1, #9B87FF); }
.rclaw-pw-guide-ico svg { width: 24px; height: 24px; }
.rclaw-pw-guide-entry[data-pw-entry="projects"] .rclaw-pw-guide-ico,
.rclaw-pw-guide-entry[data-pw-entry="files"] .rclaw-pw-guide-ico { color: var(--gold, #F5D76E); }
.rclaw-pw-guide-entry[data-pw-entry="browser"] .rclaw-pw-guide-ico { color: var(--c2, #5B95FF); }
.rclaw-pw-guide-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rclaw-pw-guide-title { overflow: hidden; color: var(--text, #EDEFF4); font-size: 14px; font-weight: 600; line-height: 1.4; white-space: nowrap; text-overflow: ellipsis; }
.rclaw-pw-guide-desc { overflow: hidden; color: var(--text-3, #787F93); font-size: 11.5px; line-height: 1.4; white-space: nowrap; text-overflow: ellipsis; }
.rclaw-pw-schedule-page { min-height: 100%; }
.rclaw-pw-task-list { display: flex; flex: 1 1 auto; flex-direction: column; gap: 10px; min-height: 0; overflow: auto; padding-bottom: 6px; }
.rclaw-pw-task { flex: 0 0 auto; padding: 14px 16px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 15px; background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-task-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.rclaw-pw-task-prompt { min-width: 0; overflow-wrap: anywhere; color: var(--text, #EDEFF4); font-size: 13.5px; font-weight: 600; line-height: 1.5; }
.rclaw-pw-task-status { flex: 0 0 auto; display: inline-flex; align-items: center; min-height: 22px; padding: 0 8px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 999px; color: var(--text-2, #A7AEC1); background: var(--glass, rgba(27,31,43,.72)); font-size: 10.5px; font-weight: 600; white-space: nowrap; }
.rclaw-pw-task-status.is-active { color: var(--ok, #3FD68F); border-color: color-mix(in srgb, var(--ok, #3FD68F) 40%, transparent); background: var(--ok-soft, rgba(63,214,143,.14)); }
.rclaw-pw-task-status.is-paused { color: var(--warn, #E8B44A); border-color: color-mix(in srgb, var(--warn, #E8B44A) 40%, transparent); background: var(--warn-soft, rgba(232,180,74,.14)); }
.rclaw-pw-task-schedule { display: flex; align-items: baseline; flex-wrap: wrap; gap: 7px; margin-top: 8px; color: var(--text-3, #787F93); font-size: 11.5px; }
.rclaw-pw-task-type { color: var(--c1, #9B87FF); font-weight: 600; }
.rclaw-pw-task-schedule code { min-width: 0; overflow-wrap: anywhere; color: var(--text-2, #A7AEC1); font: inherit; }
.rclaw-pw-task-times { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 6px; color: var(--text-3, #787F93); font-size: 10.5px; }
@media (max-width: 760px) {
  .rclaw-pw-page-head h1 { font-size: 19px; }
  .rclaw-pw-guide { padding: 6px 0 14px; }
  .rclaw-pw-guide-mark { width: 56px; height: 56px; margin-bottom: 22px; }
  .rclaw-pw-guide-mark svg { width: 48px; height: 48px; }
  .rclaw-pw-guide-entry { min-height: 62px; padding: 10px 13px; }
}


/* --------------------- Task filters / consistent refresh / project picker --------------------- */
.rclaw-pw-refresh-btn { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 11px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 999px; background: var(--glass, rgba(27,31,43,.72)); color: var(--text-2, #A7AEC1); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
.rclaw-pw-refresh-btn:hover:not(:disabled) { color: var(--text, #EDEFF4); border-color: var(--hairline, rgba(255,255,255,.16)); background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-refresh-btn:disabled { opacity: .55; cursor: default; }
.rclaw-pw-refresh-btn svg { flex: 0 0 auto; width: 14px; height: 14px; }
.rclaw-pw-refresh-btn:disabled svg { animation: rclawPwSpin .7s linear infinite; }
.rclaw-pw-page-head-actions { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.rclaw-pw-hero-top .rclaw-pw-refresh-btn { margin-left: auto; }
.rclaw-pw-source-bar .rclaw-pw-refresh-btn { margin-left: auto; }
.rclaw-pw-source-btn { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px 5px 9px; }
.rclaw-pw-source-ico { display: inline-grid; place-items: center; width: 16px; height: 16px; }
.rclaw-pw-source-ico svg { width: 16px; height: 16px; }
.rclaw-pw-schedule-head { flex: 0 0 auto; }
.rclaw-pw-schedule-head > .rclaw-pw-page-head { margin-bottom: 10px; }
.rclaw-pw-schedule-tools { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.rclaw-pw-task-filters { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; flex: 1 1 auto; min-width: 0; }
.rclaw-pw-task-filter { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 999px; background: transparent; color: var(--text-3, #787F93); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
.rclaw-pw-task-filter:hover { color: var(--text-2, #A7AEC1); border-color: var(--hairline, rgba(255,255,255,.16)); }
.rclaw-pw-task-filter.is-active { color: var(--c1, #9B87FF); border-color: var(--hairline, rgba(255,255,255,.16)); background: var(--soft, rgba(124,92,255,.2)); }
.rclaw-pw-task-filter-count { display: inline-grid; place-items: center; min-width: 17px; height: 17px; padding: 0 5px; border-radius: 999px; background: var(--glass, rgba(27,31,43,.72)); color: var(--text-3, #787F93); font-size: 10px; line-height: 1; }
.rclaw-pw-task-filter.is-active .rclaw-pw-task-filter-count { color: var(--c1, #9B87FF); }
.rclaw-pw-schedule-sort { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 10px; border: 1px solid transparent; border-radius: 999px; background: transparent; color: var(--text-2, #A7AEC1); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
.rclaw-pw-schedule-sort:hover { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-schedule-sort-arrow { display: inline-grid; place-items: center; width: 16px; height: 16px; color: var(--c1, #9B87FF); font-size: 14px; }
.rclaw-pw-file-picker { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.rclaw-pw-file-picker-head { margin: 6px 2px 14px; }
.rclaw-pw-file-picker-title { color: var(--text, #EDEFF4); font-size: 15px; font-weight: 650; }
.rclaw-pw-file-picker-hint { margin-top: 4px; color: var(--text-3, #787F93); font-size: 11.5px; }
.rclaw-pw-file-project-list { display: flex; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 0; overflow: auto; padding: 0 0 8px; }
.rclaw-pw-file-project { display: flex; align-items: center; gap: 12px; width: 100%; margin: 0; padding: 12px 13px; text-align: left; }
.rclaw-pw-file-project-ico { flex: 0 0 auto; display: inline-grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; background: var(--soft, rgba(124,92,255,.2)); color: var(--c1, #9B87FF); }
.rclaw-pw-file-project-body { display: block; flex: 1 1 auto; min-width: 0; }
.rclaw-pw-file-project-arrow { flex: 0 0 auto; display: inline-grid; place-items: center; color: var(--text-3, #787F93); }
.rclaw-pw-file-project-back { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px 0 5px; border: 0; border-radius: 8px; background: transparent; color: var(--text-3, #787F93); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
.rclaw-pw-file-project-back:hover { color: var(--text, #EDEFF4); background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-file-project-back svg { flex: 0 0 auto; }
@media (max-width: 760px) {
  .rclaw-pw-schedule-tools { gap: 6px; }
  .rclaw-pw-task-filter { height: 29px; padding: 0 9px; }
  .rclaw-pw-refresh-btn { height: 29px; padding: 0 9px; }
}


/* --------------------- Workbench document preview redesign --------------------- */
.rclaw-pw-doc { display: flex; flex-direction: column; gap: 12px; height: 100%; min-height: 0; }
.rclaw-pw-doc-head { flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 11px; margin: 0; padding: 11px 13px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 16px; background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-doc-ico { flex: 0 0 auto; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; width: 42px; min-height: 42px; border-radius: 12px; background: var(--soft, rgba(124,92,255,.2)); color: var(--c1, #9B87FF); }
.rclaw-pw-doc-ico svg { width: 22px; height: 22px; }
.rclaw-pw-doc-ext { max-width: 100%; overflow: hidden; text-overflow: ellipsis; color: var(--text-3, #787F93); font-size: 8px; font-weight: 700; letter-spacing: .04em; line-height: 1; white-space: nowrap; }
.rclaw-pw-doc-heading { flex: 1 1 180px; min-width: 0; }
.rclaw-pw-doc-name { display: block; max-width: 100%; margin: 0; overflow: hidden; color: var(--text, #EDEFF4); font-size: 14px; font-weight: 650; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
.rclaw-pw-doc-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; margin-top: 5px; color: var(--text-3, #787F93); font-size: 10.5px; }
.rclaw-pw-doc-source { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; background: var(--soft, rgba(124,92,255,.2)); color: var(--c1, #9B87FF); font-size: 10px; font-weight: 600; }
.rclaw-pw-doc-path { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rclaw-pw-doc-size { flex: 0 0 auto; }
.rclaw-pw-doc-actions { flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-left: auto; }
.rclaw-pw-doc-save { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 11px; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 999px; background: var(--glass, rgba(27,31,43,.72)); color: var(--text-2, #A7AEC1); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
.rclaw-pw-doc-save:hover:not(:disabled) { color: var(--text, #EDEFF4); border-color: var(--hairline, rgba(255,255,255,.16)); background: var(--glass-2, rgba(32,37,51,.5)); }
.rclaw-pw-doc-save:disabled { opacity: .45; cursor: default; }
.rclaw-pw-doc-save svg { flex: 0 0 auto; width: 14px; height: 14px; }
.rclaw-pw-doc-mode { height: 30px; padding: 0 11px; border-radius: 999px; font-size: 11.5px; }
.rclaw-pw-doc-body { flex: 1 1 auto; min-height: 0; padding: 0; overflow: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; border: 1px solid var(--line, rgba(255,255,255,.08)); border-radius: 16px; background: var(--canvas-a, #0A0C11); }
.rclaw-pw-doc-body .rclaw-pw-doc-html { min-height: 100%; padding: 22px 26px; }
.rclaw-pw-doc-body .rclaw-pw-doc-host { min-height: 100%; padding: 20px 24px; }
.rclaw-pw-doc-body .rclaw-pw-code { margin: 20px 24px; width: calc(100% - 48px); }
.rclaw-pw-doc-body.is-image { display: flex; align-items: center; justify-content: center; padding: 24px; overflow: auto; }
.rclaw-pw-doc-body.is-image .rclaw-pw-doc-host { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 0; padding: 0; }
.rclaw-pw-doc-body.is-image .hv-viewer-img { max-width: 100%; max-height: 100%; height: auto; object-fit: contain; border-radius: 12px; box-shadow: 0 10px 36px rgba(0,0,0,.22); }
@media (max-width: 760px) {
  .rclaw-pw-doc-head { padding: 10px; gap: 9px; }
  .rclaw-pw-doc-heading { flex-basis: 120px; }
  .rclaw-pw-doc-actions { margin-left: 0; }
  .rclaw-pw-doc-body .rclaw-pw-doc-html { padding: 16px; }
  .rclaw-pw-doc-body .rclaw-pw-doc-host { padding: 14px; }
  .rclaw-pw-doc-body .rclaw-pw-code { margin: 14px; width: calc(100% - 28px); }
}

.rclaw-pw-browser-go { color: var(--c1, #9B87FF); }
.rclaw-pw-browser-external { margin-left: 2px; }

.rclaw-pw-file-picker-search { margin: 0 0 12px; }
.rclaw-pw-files-search { margin: 0 0 10px; }


/* Whole-card scheduled-task status tints: active green, paused red, completed purple. */
.rclaw-pw-task.is-active { border-color: color-mix(in srgb, var(--ok, #3FD68F) 34%, var(--line, rgba(255,255,255,.08))); background: color-mix(in srgb, var(--ok-soft, rgba(63,214,143,.14)) 78%, var(--glass-2, rgba(32,37,51,.5))); box-shadow: inset 3px 0 0 var(--ok, #3FD68F); }
.rclaw-pw-task.is-paused { border-color: color-mix(in srgb, var(--err, #FF7268) 34%, var(--line, rgba(255,255,255,.08))); background: color-mix(in srgb, var(--err-soft, rgba(255,114,104,.13)) 78%, var(--glass-2, rgba(32,37,51,.5))); box-shadow: inset 3px 0 0 var(--err, #FF7268); }
.rclaw-pw-task.is-completed { border-color: color-mix(in srgb, var(--c1, #9B87FF) 34%, var(--line, rgba(255,255,255,.08))); background: color-mix(in srgb, var(--soft, rgba(124,92,255,.2)) 62%, var(--glass-2, rgba(32,37,51,.5))); box-shadow: inset 3px 0 0 var(--c1, #9B87FF); }
.rclaw-pw-task-status.is-paused { color: var(--err, #FF7268); border-color: color-mix(in srgb, var(--err, #FF7268) 40%, transparent); background: var(--err-soft, rgba(255,114,104,.13)); }
.rclaw-pw-task-status.is-completed { color: var(--c1, #9B87FF); border-color: color-mix(in srgb, var(--c1, #9B87FF) 40%, transparent); background: color-mix(in srgb, var(--c1, #9B87FF) 16%, transparent); }
/* Execution type text: bold and three distinct theme-adaptive colours. */
.rclaw-pw-task-type { font-weight: 700; letter-spacing: .01em; }
.rclaw-pw-task-type.is-once { color: color-mix(in srgb, var(--c1, #9B87FF) 72%, var(--text, #EDEFF4)); }
.rclaw-pw-task-type.is-interval { color: color-mix(in srgb, var(--c2, #5B95FF) 76%, var(--text, #EDEFF4)); }
.rclaw-pw-task-type.is-cron { color: color-mix(in srgb, var(--warn, #E8B44A) 78%, var(--text, #EDEFF4)); }

/* --------------------- Project delete (owner only) --------------------- */
.rclaw-pw-delete-btn { flex: 0 0 auto; display: inline-flex; align-items: center; height: 30px; padding: 0 11px; border: 1px solid rgba(255,114,104,.35); border-radius: 999px; background: transparent; color: var(--err, #FF7268); font: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer; }
.rclaw-pw-delete-btn:hover { background: var(--err-soft, rgba(255,114,104,.13)); }
#${DELETE_MODAL_ID} {
  position: fixed;
  inset: 0;
  z-index: 10020;
  display: none;
  align-items: center;
  justify-content: center;
  padding: calc(env(safe-area-inset-top, 0px) + 22px) calc(env(safe-area-inset-right, 0px) + 16px) calc(env(safe-area-inset-bottom, 0px) + 22px) calc(env(safe-area-inset-left, 0px) + 16px);
  overflow-y: auto;
  background: rgba(3,6,12,.52);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  box-sizing: border-box;
  pointer-events: auto;
}
#${DELETE_MODAL_ID}.is-open { display: flex; }
.rclaw-pw-confirm-card { width: min(430px, 100%); box-sizing: border-box; padding: 24px; border: 1px solid var(--hairline, rgba(255,255,255,.16)); border-radius: 22px; background: var(--glass, rgba(24,28,40,.97)); box-shadow: var(--sh-pop, 0 32px 100px rgba(0,0,0,.6)); color: var(--text, #EDEFF4); font-family: inherit; }
.rclaw-pw-confirm-icon { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; margin-bottom: 12px; border-radius: 50%; background: var(--err-soft, rgba(255,114,104,.13)); color: var(--err, #FF7268); font-weight: 800; }
.rclaw-pw-confirm-card h2 { margin: 0 0 8px; font-size: 20px; line-height: 1.3; }
.rclaw-pw-confirm-card p { margin: 0 0 16px; color: var(--text-2, #A7AEC1); font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; }
.rclaw-pw-confirm-error { margin: -6px 0 12px; color: var(--err, #FF7268); font-size: 12px; }
.rclaw-pw-confirm-actions { display: flex; justify-content: flex-end; gap: 8px; }
.rclaw-pw-confirm-actions button { height: 34px; padding: 0 16px; border-radius: 999px; font: inherit; font-size: 12px; font-weight: 650; cursor: pointer; }
.rclaw-pw-confirm-cancel { border: 1px solid var(--line, rgba(255,255,255,.08)); background: transparent; color: var(--text-2, #A7AEC1); }
.rclaw-pw-confirm-cancel:hover:not(:disabled) { color: var(--text, #EDEFF4); border-color: var(--hairline, rgba(255,255,255,.16)); }
.rclaw-pw-confirm-delete { border: 1px solid rgba(255,114,104,.55); background: var(--err, #FF7268); color: #1c0708; }
.rclaw-pw-confirm-delete:hover:not(:disabled) { filter: brightness(1.08); }
.rclaw-pw-confirm-actions button:disabled { opacity: .55; cursor: default; }
@media (max-width: 760px) {
  .rclaw-pw-delete-btn { height: 29px; padding: 0 9px; }
  .rclaw-pw-confirm-card { padding: 20px; }
}

`;

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

interface WorkspaceBrowserTab {
    id: string;
    title: string;
    input: string;
    url: string;
    mode: 'native' | 'fallback' | null;
    state: LoadState;
    errorKey: string;
    boundsKey: string;
}

interface WorkspaceDocTab {
    id: string;
    source: 'project' | 'agent';
    path: string;
    name: string;
    projectId: string;
    agentId: string;
    data: any | null;
    state: LoadState;
    errorKey: string;
    view: 'rendered' | 'source';
    html?: string;
    text?: string;
    seq?: number;
}

interface WorkspaceBrowserTabState {
    id: string;
    title: string;
    input: string;
    url: string;
}

interface WorkspaceDocTabState {
    id: string;
    source: 'project' | 'agent';
    path: string;
    name: string;
    projectId: string;
    agentId: string;
    view: 'rendered' | 'source';
}

interface WorkspaceProjectTab {
    id: string;
    projectId: string;
    name: string;
}

interface WorkspaceAgentState {
    activeTab: 'start' | 'projects' | 'files' | 'schedule' | 'project' | 'browser' | 'doc';
    selectedId: string;
    query: string;
    fileSource: 'project' | 'agent';
    filePath: string;
    browserTabs: WorkspaceBrowserTabState[];
    activeBrowserTabId: string;
    docTabs: WorkspaceDocTabState[];
    activeDocTabId: string;
    projectTabs: WorkspaceProjectTab[];
    activeProjectTabId: string;
    tabOrder: string[];
    listCollapsed: boolean;
    listWidth: number;
    dockRatio: number;
}

export class ProjectWorkspace {
    private api: ApiClient;
    private text: SystemText;
    private host: HTMLElement | null = null;
    private overlay: HTMLElement | null = null;
    private launcher: HTMLButtonElement | null = null;
    private launcherObserver: MutationObserver | null = null;
    private chatLeaveObserver: MutationObserver | null = null;
    private openState = false;
    private projects: any[] = [];
    private selectedId = '';
    private detail: any = null;
    private query = '';
    private listState: LoadState = 'idle';
    private detailState: LoadState = 'idle';
    private listSeq = 0;
    private detailSeq = 0;
    private activeTab: 'start' | 'projects' | 'files' | 'schedule' | 'project' | 'browser' | 'doc' = 'start';
    private tabOrder: string[] = ['start'];
    private projectTabs: WorkspaceProjectTab[] = [];
    private activeProjectTabId = '';
    private detailProjectId = '';
    private browserTabs: WorkspaceBrowserTab[] = [];
    private activeBrowserTabId = '';
    private docTabs: WorkspaceDocTab[] = [];
    private activeDocTabId = '';
    private tabSeq = 0;
    private activeAgentId = '';
    private deleteTarget: { projectId: string; name: string; agentId: string } | null = null;
    private deleteBusy = false;
    private deleteError = false;
    private deleteModal: HTMLElement | null = null;
    private agentBridgeBound = false;
    private agentWorkspaces: Map<string, WorkspaceAgentState> = new Map();
    private dockRatio = 0.4;
    private listWidth = 260;
    private listCollapsed = false;
    private pointerResize: { kind: 'dock' | 'list'; startX: number; startWidth: number } | null = null;
    private fileSource: 'project' | 'agent' = 'project';
    private filePath = '';
    private fileProjectPickerOpen = false;
    private fileQuery = '';
    private fileEntries: any[] = [];
    private fileState: LoadState = 'idle';
    private filesProjectId = '';
    private filesAgentId = '';
    private fileAgents: any[] = [];
    private fileAgentId = '';
    private fileAgentsLoading = false;
    private browserInput = '';
    private browserUrl = '';
    private browserMode: 'native' | 'fallback' | null = null;
    private browserState: LoadState = 'idle';
    private browserErrorKey = '';
    private browserFullscreen = false;
    private nativeBridgeBound = false;
    private nativeSeq = 0;
    private nativePending: Map<string, { resolve: (value: any) => void; reject: (reason: any) => void; timer: ReturnType<typeof setTimeout> }> = new Map();
    private boundsTimer: ReturnType<typeof setTimeout> | null = null;
    private boundsKey = '';
    private fileSeq = 0;
    private preview: any = null;
    private previewPath = '';
    private previewState: LoadState = 'idle';
    private previewSeq = 0;
    private previewErrorKey = '';
    private scheduleTasks: any[] = [];
    private scheduleState: LoadState = 'idle';
    private scheduleErrorKey = '';
    private scheduleSeq = 0;
    private scheduleFilter: 'all' | 'active' | 'paused' | 'completed' = 'all';
    private scheduleSort: 'asc' | 'desc' = 'asc';
    private lastFocus: HTMLElement | null = null;

    constructor(api: ApiClient, text: SystemText) {
        this.api = api;
        this.text = text;
        text.onLocaleChange(() => {
            this.applyLauncherLocale();
            if (this.openState) this.render();
        });
    }

    mount(host: HTMLElement = document.body): this {
        if (!host) return this;
        this.host = host;
        if (!this.nativeBridgeBound) {
            this.nativeBridgeBound = true;
            window.addEventListener('message', (event) => this.onNativeMessage(event));
            window.addEventListener('resize', () => {
                this.clampSizing();
                this.applySizing();
                this.syncDockReservation();
                this.scheduleBrowserBounds();
            });
            window.addEventListener('rclaw-agent-changed', (event: any) => {
                this.onAgentChanged(String(event?.detail?.jid || ''));
            });
            window.addEventListener('pointermove', (event: PointerEvent) => this.onPointerMove(event));
            window.addEventListener('pointerup', () => this.onPointerUp());
            window.addEventListener('pointercancel', () => this.onPointerUp());
        }
        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement('style');
            style.id = STYLE_ID;
            style.textContent = STYLE;
            document.head.appendChild(style);
        }
        let launcher = document.getElementById(LAUNCHER_ID) as HTMLButtonElement | null;
        if (!launcher) {
            launcher = document.createElement('button');
            launcher.id = LAUNCHER_ID;
            launcher.type = 'button';
            launcher.addEventListener('click', () => {
                if (this.openState) this.close();
                else void this.open();
            });
            host.appendChild(launcher);
        }
        this.launcher = launcher;
        this.applyLauncherLocale();
        this.syncLauncherPlacement();
        this.observeLauncherPlacement();
        this.observeChatScreen();

        let overlay = document.getElementById(OVERLAY_ID);
        if (!overlay) {
            overlay = document.createElement('section');
            overlay.id = OVERLAY_ID;
            overlay.hidden = true;
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.addEventListener('click', (event) => this.onClick(event));
            overlay.addEventListener('pointerdown', (event) => this.onPointerDown(event));
            overlay.addEventListener('input', (event) => this.onInput(event));
            overlay.addEventListener('change', (event) => this.onChange(event));
            overlay.addEventListener('keydown', (event) => {
                const key = (event as KeyboardEvent).key;
                if (key === 'Escape') {
                    event.stopPropagation();
                    if (this.deleteTarget) {
                        if (!this.deleteBusy) {
                            this.deleteTarget = null;
                            this.deleteError = false;
                            this.render();
                        }
                    } else {
                        this.close();
                    }
                } else if (key === 'Enter' && (event.target as HTMLElement)?.id === 'rclawPwBrowserUrl') {
                    event.preventDefault();
                    const input = event.target as HTMLInputElement;
                    this.browserInput = input.value || '';
                    this.submitBrowserUrl(input.value || '');
                }
            });
            host.appendChild(overlay);
        }
        this.overlay = overlay;

        // 删除确认弹窗和通知弹窗一样，直接挂在 body 上，不能放在工作区遮罩层内部：
        // 工作区在宽屏停靠布局下 pointer-events:none / backdrop-filter 会继承并截断层级。
        let deleteModal = document.getElementById(DELETE_MODAL_ID) as HTMLElement | null;
        if (!deleteModal) {
            deleteModal = document.createElement('div');
            deleteModal.id = DELETE_MODAL_ID;
            deleteModal.addEventListener('click', (event) => this.onClick(event));
            deleteModal.addEventListener('keydown', (event) => {
                if ((event as KeyboardEvent).key !== 'Escape') return;
                event.stopPropagation();
                if (this.deleteTarget && !this.deleteBusy) {
                    this.deleteTarget = null;
                    this.deleteError = false;
                    this.renderDeleteDialog();
                }
            });
            document.body.appendChild(deleteModal);
        }
        this.deleteModal = deleteModal;
        return this;
    }

    private applyLauncherLocale(): void {
        if (!this.launcher) return;
        const title = this.text.get('projectWorkspace.launcher') || 'Workspace';
        this.launcher.setAttribute('aria-label', title);
        this.launcher.title = title;
        this.launcher.innerHTML = ICON_PANEL_RIGHT;
    }

    /** 顶栏入口（用户红框位）：有 #hvChatTopbar 就挂进去，否则回退到右侧悬浮。 */
    private syncLauncherPlacement(): void {
        if (!this.launcher) return;
        const topbar = document.getElementById('hvChatTopbar');
        if (topbar) {
            if (this.launcher.parentElement !== topbar) topbar.appendChild(this.launcher);
            this.launcher.classList.add('is-topbar');
        } else if (this.host && this.launcher.parentElement !== this.host) {
            this.host.appendChild(this.launcher);
            this.launcher.classList.remove('is-topbar');
        }
        this.observeChatScreen();
        this.syncLauncherVisibility();
    }

    /** 未选中 Agent（包括宽屏首页右侧的空白聊天）时，入口图标直接隐藏，不留可点区域。 */
    private syncLauncherVisibility(): void {
        if (!this.launcher) return;
        this.launcher.hidden = !this.isChatScreenActive();
    }

    private currentAgentFromTheme(): string {
        try {
            const fn = (window as any).__rclawCurrentAgentId;
            return typeof fn === 'function' ? String(fn() || '') : '';
        } catch { return ''; }
    }

    private currentAgentNameFromTheme(): string {
        try {
            const fn = (window as any).__rclawCurrentAgentName;
            return typeof fn === 'function' ? String(fn() || '') : '';
        } catch { return ''; }
    }

    /** 把当前工作区的全部状态存到当前 Agent 名下（内存 + localStorage）。 */
    private persistAgentWorkspace(jid: string = this.activeAgentId): void {
        if (!jid) return;
        if (this.activeTab === 'browser') this.rememberBrowserTab();
        const snapshot: WorkspaceAgentState = {
            activeTab: this.activeTab,
            selectedId: this.selectedId,
            query: this.query,
            fileSource: this.fileSource,
            filePath: this.filePath,
            browserTabs: this.browserTabs.map((t) => ({ id: t.id, title: t.title, input: t.input, url: t.url })),
            activeBrowserTabId: this.activeBrowserTabId,
            docTabs: this.docTabs.map((t) => ({ id: t.id, source: t.source, path: t.path, name: t.name, projectId: t.projectId, agentId: t.agentId, view: t.view })),
            activeDocTabId: this.activeDocTabId,
            projectTabs: this.projectTabs.map((t) => ({ id: t.id, projectId: t.projectId, name: t.name })),
            activeProjectTabId: this.activeProjectTabId,
            tabOrder: this.tabOrder.slice(),
            listCollapsed: this.listCollapsed,
            listWidth: this.listWidth,
            dockRatio: this.dockRatio,
        };
        this.agentWorkspaces.set(jid, snapshot);
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(AGENT_STATE_PREFIX + jid, JSON.stringify(snapshot));
        } catch { /* storage may be unavailable */ }
    }

    private readAgentWorkspace(jid: string): WorkspaceAgentState | null {
        const cached = this.agentWorkspaces.get(jid);
        if (cached) return cached;
        try {
            if (typeof localStorage === 'undefined') return null;
            const raw = localStorage.getItem(AGENT_STATE_PREFIX + jid);
            if (!raw) return null;
            const data = JSON.parse(raw);
            if (!data || typeof data !== 'object') return null;
            this.agentWorkspaces.set(jid, data as WorkspaceAgentState);
            return data as WorkspaceAgentState;
        } catch { return null; }
    }

    /** 恢复该 Agent 自己的标签、项目选择、文件位置和布局状态；不恢复“展开”状态。 */
    private applyAgentWorkspace(jid: string): void {
        this.resetWorkspaceForAgent();
        this.fileAgentId = jid;
        const snap = this.readAgentWorkspace(jid);
        if (!snap) return;
        for (const t of Array.isArray(snap.browserTabs) ? snap.browserTabs : []) {
            if (!t || !t.id) continue;
            this.browserTabs.push({
                id: String(t.id),
                title: String(t.title || this.browserTabTitle(String(t.url || ''))),
                input: String(t.input || ''),
                url: String(t.url || ''),
                mode: null,
                state: t.url ? 'loading' : 'idle',
                errorKey: '',
                boundsKey: '',
            });
        }
        for (const t of Array.isArray(snap.docTabs) ? snap.docTabs : []) {
            if (!t || !t.id || !t.path) continue;
            this.docTabs.push({
                id: String(t.id),
                source: t.source === 'agent' ? 'agent' : 'project',
                path: String(t.path),
                name: String(t.name || String(t.path).split('/').pop() || t.path),
                projectId: String(t.projectId || ''),
                agentId: String(t.agentId || jid),
                data: null,
                state: 'idle',
                errorKey: '',
                view: t.view === 'source' ? 'source' : 'rendered',
            });
        }
        for (const t of Array.isArray(snap.projectTabs) ? snap.projectTabs : []) {
            if (!t || !t.id || !t.projectId) continue;
            this.projectTabs.push({
                id: String(t.id),
                projectId: String(t.projectId),
                name: String(t.name || t.projectId),
            });
        }
        this.activeBrowserTabId = String(snap.activeBrowserTabId || '');
        this.activeDocTabId = String(snap.activeDocTabId || '');
        this.activeProjectTabId = String(snap.activeProjectTabId || '');
        this.selectedId = String(snap.selectedId || '');
        this.query = String(snap.query || '');
        this.fileSource = snap.fileSource === 'agent' ? 'agent' : 'project';
        this.filePath = String(snap.filePath || '');
        const width = Number(snap.listWidth);
        if (Number.isFinite(width)) this.listWidth = Math.min(2000, Math.max(180, Math.round(width)));
        const ratio = Number(snap.dockRatio);
        if (Number.isFinite(ratio)) this.dockRatio = Math.min(0.55, Math.max(0.30, ratio));
        this.listCollapsed = !!snap.listCollapsed;

        const validKeys = new Set<string>(['start', 'projects', 'files', 'schedule']);
        for (const t of this.projectTabs) validKeys.add('project:' + t.id);
        for (const t of this.docTabs) validKeys.add('doc:' + t.id);
        for (const t of this.browserTabs) validKeys.add('browser:' + t.id);
        let order: string[] = [];
        if (Array.isArray(snap.tabOrder)) {
            for (const key of snap.tabOrder) {
                if (typeof key === 'string' && validKeys.has(key) && !order.includes(key)) order.push(key);
            }
        }
        if (!order.length) {
            // 旧版只存了 activeTab/数组，没有 tabOrder：保留旧 doc/browser tab，其余从开始页开始。
            order = ['start'];
            for (const t of this.projectTabs) order.push('project:' + t.id);
            for (const t of this.docTabs) order.push('doc:' + t.id);
            for (const t of this.browserTabs) order.push('browser:' + t.id);
        }
        this.tabOrder = order;
        if (this.isMobileWorkbench()) {
            // iOS / Android 的 workbench 浏览器不可用：不再恢复旧浏览器 tab。
            this.browserTabs = [];
            this.activeBrowserTabId = '';
            this.tabOrder = this.tabOrder.filter((k) => !k.startsWith('browser:'));
        }

        let activeTab: WorkspaceAgentState['activeTab'] = snap.activeTab || 'start';
        let activeKey: string = activeTab;
        if (activeTab === 'browser') {
            if (!this.activeBrowserTabId || !this.browserTabs.some((t) => t.id === this.activeBrowserTabId)) {
                this.activeBrowserTabId = this.browserTabs.length ? this.browserTabs[0].id : '';
            }
            activeKey = this.activeBrowserTabId ? 'browser:' + this.activeBrowserTabId : '';
        }
        if (activeTab === 'doc') {
            if (!this.activeDocTabId || !this.docTabs.some((t) => t.id === this.activeDocTabId)) {
                this.activeDocTabId = this.docTabs.length ? this.docTabs[0].id : '';
            }
            activeKey = this.activeDocTabId ? 'doc:' + this.activeDocTabId : '';
        }
        if (activeTab === 'project') {
            if (!this.activeProjectTabId || !this.projectTabs.some((t) => t.id === this.activeProjectTabId)) {
                this.activeProjectTabId = this.projectTabs.length ? this.projectTabs[0].id : '';
            }
            activeKey = this.activeProjectTabId ? 'project:' + this.activeProjectTabId : '';
            const projectTab = this.projectTabs.find((t) => t.id === this.activeProjectTabId);
            if (projectTab) this.selectedId = projectTab.projectId;
        }
        if (!this.tabOrder.includes(activeKey)) {
            if (!this.tabOrder.includes('start')) this.tabOrder.unshift('start');
            activeTab = 'start';
            activeKey = 'start';
        }
        this.activeTab = activeTab;
        if (activeTab === 'browser') {
            const t = this.activeBrowserTab();
            if (t) this.loadBrowserTabFields(t);
        } else if (activeTab === 'doc') {
            const t = this.activeDocTab();
            this.previewPath = t ? t.path : '';
        }
        for (const t of [...this.browserTabs, ...this.docTabs, ...this.projectTabs]) {
            const m = /(\d+)$/.exec(t.id);
            if (m) this.tabSeq = Math.max(this.tabSeq, Number(m[1]) || 0);
        }
    }

    /** 切换 Agent：各自标签/项目/文件/浏览器状态互不混用；进入另一个 Agent 默认不展开。 */
    private onAgentChanged(jid?: string): void {
        const next = String(jid || this.currentAgentFromTheme() || '').trim();
        if (!next || next === this.activeAgentId) {
            this.syncLauncherVisibility();
            return;
        }
        if (this.activeAgentId) this.persistAgentWorkspace(this.activeAgentId);
        if (this.openState) this.close();
        this.activeAgentId = next;
        this.fileAgentId = next;
        this.applyAgentWorkspace(next);
        this.syncLauncherVisibility();
        this.syncDockReservation();
    }

    private resetWorkspaceForAgent(): void {
        ++this.listSeq; ++this.detailSeq; ++this.fileSeq; ++this.previewSeq; ++this.scheduleSeq;
        this.deleteTarget = null;
        this.deleteBusy = false;
        this.deleteError = false;
        this.renderDeleteDialog();
        this.browserTabs = [];
        this.activeBrowserTabId = '';
        this.docTabs = [];
        this.activeDocTabId = '';
        this.projectTabs = [];
        this.activeProjectTabId = '';
        this.tabOrder = ['start'];
        this.activeTab = 'start';
        this.detailProjectId = '';
        this.projects = [];
        this.selectedId = '';
        this.detail = null;
        this.query = '';
        this.listState = 'idle';
        this.detailState = 'idle';
        this.fileSource = 'project';
        this.filePath = '';
        this.fileProjectPickerOpen = false;
        this.fileQuery = '';
        this.fileEntries = [];
        this.fileState = 'idle';
        this.filesProjectId = '';
        this.filesAgentId = '';
        this.fileAgents = [];
        this.fileAgentsLoading = false;
        this.browserInput = '';
        this.browserUrl = '';
        this.browserMode = null;
        this.browserState = 'idle';
        this.browserErrorKey = '';
        this.boundsKey = '';
        this.preview = null;
        this.previewPath = '';
        this.previewState = 'idle';
        this.previewErrorKey = '';
        this.scheduleTasks = [];
        this.scheduleState = 'idle';
        this.scheduleErrorKey = '';
        this.scheduleFilter = 'all';
        this.scheduleSort = 'asc';
        this.listCollapsed = false;
        this.listWidth = 260;
        this.dockRatio = 0.4;
        this.browserFullscreen = false;
    }

    /** appShell 可能在 SDK init 之后才画出 #hvChatTopbar；DOM 就绪后自动挪进红框位。 */
    private observeLauncherPlacement(): void {
        if (this.launcherObserver || typeof MutationObserver === 'undefined' || !document.body) return;
        this.launcherObserver = new MutationObserver(() => this.syncLauncherPlacement());
        this.launcherObserver.observe(document.body, { childList: true, subtree: true });
    }

    /** 工作台属于当前 Agent 的聊天；回到 Agent 列表时把它收起（不是全局常驻浮窗）。 */
    private observeChatScreen(): void {
        if (this.chatLeaveObserver) return;
        const app = document.getElementById('app');
        if (!app) return;
        this.chatLeaveObserver = new MutationObserver(() => {
            this.syncLauncherVisibility();
            if (this.openState && !this.isChatScreenActive()) this.close();
        });
        this.chatLeaveObserver.observe(app, { attributes: true, attributeFilter: ['class'] });
    }

    /** 只有当前确实在某个 Agent 的聊天页里，工作区才有资格显示。 */
    private isChatScreenActive(): boolean {
        const app = document.getElementById('app');
        const screen = document.getElementById('screen-chat');
        const selectedName = document.getElementById('hvChatAgentName');
        if (app && !app.classList.contains('is-chat')) return false;
        if (selectedName && !String(selectedName.textContent || '').trim()) return false;
        if (screen) return screen.classList.contains('is-active');
        return !!app;
    }

    /**
     * 宽屏时让聊天区给右侧工作台让出宽度（DSH 的右侧栏）；窄屏 / 全屏时退还原布局。
     * 只加在 <html> 的 class 上，主题自己的 #app 宽高与滚动逻辑不变。
     */
    private syncDockReservation(): void {
        const docked = this.openState && this.isChatScreenActive() && !this.browserFullscreen
            && window.innerWidth >= DOCK_MIN_WIDTH;
        document.documentElement.classList.toggle('rclaw-pw-docked', docked);
        this.overlay?.setAttribute('aria-modal', docked ? 'false' : 'true');
        if (this.launcher) this.launcher.setAttribute('aria-expanded', this.openState ? 'true' : 'false');
    }

    private clampSizing(): void {
        const vw = window.innerWidth || 0;
        if (vw > 0) {
            const minW = Math.max(420, vw * 0.30);
            const maxW = Math.max(minW, vw * 0.55);
            const current = this.dockRatio * vw;
            this.dockRatio = Math.min(maxW, Math.max(minW, current)) / vw;
        }
        const body = this.overlay?.querySelector('.rclaw-pw-body') as HTMLElement | null;
        if (body) {
            const total = body.getBoundingClientRect().width;
            if (total > 0) this.listWidth = Math.min(Math.max(180, total - 180), Math.max(180, this.listWidth));
        }
    }

    private applySizing(): void {
        if (this.overlay) this.overlay.style.setProperty('--rclaw-pw-list-width', Math.round(this.listWidth) + 'px');
        document.documentElement.style.setProperty('--rclaw-pw-dock-width', (this.dockRatio * 100).toFixed(3) + 'vw');
    }

    private onPointerDown(event: PointerEvent): void {
        const target = event.target as HTMLElement | null;
        const handle = target && typeof target.closest === 'function'
            ? target.closest('[data-pw-resize]') as HTMLElement | null
            : null;
        if (!handle) return;
        const kind = handle.getAttribute('data-pw-resize');
        if (kind !== 'dock' && kind !== 'list') return;
        if (kind === 'dock') {
            if (this.browserFullscreen || window.innerWidth < DOCK_MIN_WIDTH) return;
            if (this.activeTab === 'browser' && this.browserMode === 'native') {
                // 拖动外宽时会覆盖原生 WebView，先把事件留在外层，最后更新 bounds。
            }
        } else if (this.listCollapsed || !(this.activeTab === 'projects' || this.activeTab === 'files' || this.activeTab === 'doc')) {
            return;
        }
        const sel = kind === 'dock' ? '.rclaw-pw-sheet' : '.rclaw-pw-sidebar';
        const el = this.overlay?.querySelector(sel) as HTMLElement | null;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        event.preventDefault();
        this.pointerResize = { kind, startX: event.clientX, startWidth: rect.width };
        document.documentElement.classList.add('rclaw-pw-resizing');
    }

    private onPointerMove(event: PointerEvent): void {
        const state = this.pointerResize;
        if (!state) return;
        event.preventDefault();
        if (state.kind === 'dock') {
            const minW = Math.max(420, window.innerWidth * 0.30);
            const maxW = Math.max(minW, window.innerWidth * 0.55);
            const width = Math.min(maxW, Math.max(minW, state.startWidth + state.startX - event.clientX));
            this.dockRatio = width / Math.max(1, window.innerWidth);
        } else {
            const body = this.overlay?.querySelector('.rclaw-pw-body') as HTMLElement | null;
            const total = body ? body.getBoundingClientRect().width : 600;
            const width = Math.min(Math.max(180, total - 180), Math.max(180, state.startWidth + event.clientX - state.startX));
            this.listWidth = Math.round(width);
        }
        this.applySizing();
        if (this.activeTab === 'browser' && this.browserMode === 'native') this.scheduleBrowserBounds();
    }

    private onPointerUp(): void {
        if (!this.pointerResize) return;
        this.pointerResize = null;
        document.documentElement.classList.remove('rclaw-pw-resizing');
        if (this.activeTab === 'browser' && this.browserMode === 'native') this.scheduleBrowserBounds();
        this.persistAgentWorkspace();
    }

    isOpen(): boolean {
        return this.openState;
    }

    async open(projectId?: string): Promise<void> {
        if (!this.overlay) this.mount();
        if (!this.overlay) return;
        // 未选择 Agent / 仍在 Agent 列表或设置页时，不展示工作区。
        if (!this.isChatScreenActive()) return;
        const jid = this.currentAgentFromTheme();
        if (jid && jid !== this.activeAgentId) this.onAgentChanged(jid);
        if (!this.activeAgentId && jid) this.activeAgentId = jid;
        if (this.activeAgentId) this.fileAgentId = this.activeAgentId;
        this.lastFocus = (document.activeElement as HTMLElement) || null;
        this.openState = true;
        this.overlay.hidden = false;
        this.overlay.classList.add('is-open');
        this.overlay.classList.add('is-phone-detail');
        this.overlay.setAttribute('aria-label', this.text.get('projectWorkspace.title'));
        if (projectId) this.selectedId = String(projectId);
        this.render();
        await this.loadProjects();
        if (projectId) this.openProjectTab(String(projectId));
        else if (this.activeTab === 'schedule' && this.scheduleState !== 'loading') void this.loadSchedule();
        else this.ensureActiveTabLoaded();
        if (this.activeTab === 'browser') {
            const tab = this.activeBrowserTab();
            if (tab && tab.url && this.browserMode !== 'fallback') await this.startBrowserView(tab.mode !== 'native');
        }
        const close = this.overlay.querySelector('[data-pw-action="close"]') as HTMLElement | null;
        close?.focus();
    }

    close(): void {
        if (!this.openState) return;
        this.deleteTarget = null;
        this.deleteBusy = false;
        this.deleteError = false;
        this.renderDeleteDialog();
        if (this.activeTab === 'browser') this.rememberBrowserTab();
        this.hideNativeBrowser();
        this.openState = false;
        if (this.overlay) {
            this.overlay.hidden = true;
            this.overlay.classList.remove('is-open', 'is-phone-detail', 'is-fullscreen');
        }
        this.browserFullscreen = false;
        this.syncDockReservation();
        this.syncLauncherVisibility();
        this.persistAgentWorkspace();
        try { this.lastFocus?.focus(); } catch { /* ignore */ }
    }

    private esc(value: unknown): string {
        return escapeHtml(String(value == null ? '' : value));
    }

    private pct(value: unknown): number {
        const n = Number(value || 0);
        if (!Number.isFinite(n)) return 0;
        return Math.max(0, Math.min(100, Math.round(n)));
    }

    private locale(): string {
        return this.text.getLocale() === 'en' ? 'en-US' : 'zh-CN';
    }

    private dateText(value: unknown): string {
        if (!value) return '';
        const d = new Date(String(value));
        if (Number.isNaN(d.getTime())) return '';
        try {
            return new Intl.DateTimeFormat(this.locale(), {
                year: 'numeric', month: 'short', day: 'numeric',
            }).format(d);
        } catch { return String(value); }
    }

    private dateTimeText(value: unknown): string {
        if (!value) return '';
        const d = new Date(String(value));
        if (Number.isNaN(d.getTime())) return '';
        try {
            return new Intl.DateTimeFormat(this.locale(), {
                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
            }).format(d);
        } catch { return String(value); }
    }

    private statusLabel(status: unknown): string {
        return this.text.get('projectWorkspace.status.' + String(status || '')) || String(status || '');
    }

    private milestoneStatus(status: unknown): string {
        return this.text.get('projectWorkspace.milestone.' + String(status || '')) || String(status || '');
    }

    private assignmentStatus(status: unknown): string {
        return this.text.get('projectWorkspace.assignment.' + String(status || '')) || String(status || '');
    }

    private roleLabel(role: unknown): string {
        return this.text.get('projectAuth.role.' + String(role || '')) || String(role || '');
    }

    private memberName(member: any): string {
        return String(member?.name || '').trim() || String(member?.agent_id || '').trim() || '—';
    }

    private initials(name: string): string {
        const trimmed = String(name || '').trim();
        if (!trimmed) return '·';
        return trimmed.slice(0, 2).toUpperCase();
    }

    private progressBar(percent: unknown): string {
        const p = this.pct(percent);
        return '<div class="rclaw-pw-bar"><span style="width:' + p + '%"></span></div>';
    }

    private assignmentsByParent(assignments: any[]): { roots: any[]; children: Map<string, any[]> } {
        const ids = new Set(assignments.map((a) => String(a.id)));
        const children = new Map<string, any[]>();
        for (const a of assignments) {
            if (a.parent_assignment_id && ids.has(String(a.parent_assignment_id))) {
                const key = String(a.parent_assignment_id);
                const list = children.get(key) || [];
                list.push(a);
                children.set(key, list);
            }
        }
        const roots = assignments.filter((a) => !a.parent_assignment_id || !ids.has(String(a.parent_assignment_id)));
        return { roots, children };
    }

    private renderAssignment(a: any, children: Map<string, any[]>, nameById: Map<string, string>, depth = 0): string {
        const id = String(a.id || '');
        const st = String(a.status || 'pending');
        const assignee = a.assignee_agent_id ? (nameById.get(String(a.assignee_agent_id)) || String(a.assignee_agent_id)) : this.text.get('projectWorkspace.unassigned');
        let html = '<div class="rclaw-pw-assignment' + (depth > 0 ? ' rclaw-pw-assignment-sub' : '') + '">'
            + '<div class="rclaw-pw-assignment-row"><span class="rclaw-pw-assignment-name">' + this.esc(a.title || '') + '</span>'
            + '<span class="rclaw-pw-tag"><span class="rclaw-pw-status-dot is-' + this.esc(st) + '"></span>' + this.esc(this.assignmentStatus(st)) + '</span></div>'
            + (a.description ? '<div class="rclaw-pw-assignment-desc">' + this.esc(a.description) + '</div>' : '')
            + '<div class="rclaw-pw-assignment-meta"><span class="rclaw-pw-assignee-avatar">' + this.esc(this.initials(assignee)) + '</span><span>' + this.esc(assignee) + '</span></div>'
            + '</div>';
        for (const child of children.get(id) || []) {
            html += this.renderAssignment(child, children, nameById, depth + 1);
        }
        return html;
    }

    private renderAssignments(assignments: any[], nameById: Map<string, string>): string {
        if (!assignments.length) return '<div class="rclaw-pw-empty-block">' + this.esc(this.text.get('projectWorkspace.noAssignments')) + '</div>';
        const { roots, children } = this.assignmentsByParent(assignments);
        return '<div class="rclaw-pw-assignments">'
            + roots.map((a) => this.renderAssignment(a, children, nameById)).join('')
            + '</div>';
    }

    private renderDetail(): string {
        // 首次进入 / 切换项目还没有旧详情时才整页 loading；
        // 同项目点刷新时保留旧详情，只让刷新按钮 disabled + 转圈。
        if (this.detailState === 'loading' && !this.detail) {
            return '<div class="rclaw-pw-state"><div class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.loading')) + '</div></div>';
        }
        if (this.detailState === 'error') {
            return '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.loadFailed')) + '</div><button type="button" class="rclaw-pw-retry" data-pw-action="retryDetail">' + this.esc(this.text.get('projectWorkspace.retry')) + '</button></div>';
        }
        if (!this.detail) {
            return '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.noSelection')) + '</div></div>';
        }
        const detail = this.detail;
        const project = detail.project || {};
        const role = this.roleLabel(detail.role);
        const canDelete = String(detail.role || '') === 'owner'
            && String(project.owner_agent_id || '') === this.activeAgentId;
        const status = String(project.status || '');
        const statusLabel = this.statusLabel(status);
        const desc = String(project.description || '').trim() || this.text.get('projectWorkspace.noDescription');
        const ownerName = project.owner_name || project.owner_agent_id || '—';
        const updated = this.dateText(project.updated_at);
        const created = this.dateText(project.created_at);
        const p = detail.progress || { total: 0, completed: 0, pending: 0, in_progress: 0, skipped: 0, percent: 0 };
        const members: any[] = Array.isArray(detail.members) ? detail.members : [];
        const nameById = new Map<string, string>();
        for (const m of members) nameById.set(String(m.agent_id), this.memberName(m));
        const milestones: any[] = Array.isArray(detail.milestones) ? detail.milestones : [];
        const backlog: any[] = Array.isArray(detail.backlog_assignments) ? detail.backlog_assignments : [];

        let html = '<div class="rclaw-pw-hero">'
            + '<div class="rclaw-pw-hero-top">'
            + '<span class="rclaw-pw-tag is-' + this.esc(status) + '">' + this.esc(statusLabel) + '</span>'
            + '<span class="rclaw-pw-tag">' + this.esc(this.text.get('projectWorkspace.yourRole')) + ' · ' + this.esc(role) + '</span>'
            + this.refreshButton('refreshDetail', this.detailState === 'loading')
            + (canDelete && project.id
                ? '<button type="button" class="rclaw-pw-delete-btn" data-pw-action="deleteProject" data-project-id="' + this.esc(project.id) + '">'
                    + this.esc(this.text.get('projectWorkspace.delete')) + '</button>'
                : '')
            + '</div>'
            + '<h1>' + this.esc(project.name || this.text.get('projectWorkspace.title')) + '</h1>'
            + '<p class="rclaw-pw-desc">' + this.esc(desc) + '</p>'
            + '<div class="rclaw-pw-meta">'
            + '<span>' + this.esc(this.text.get('projectWorkspace.owner')) + ' · <b>' + this.esc(ownerName) + '</b></span>'
            + (updated ? '<span>' + this.esc(this.text.fillKey('projectWorkspace.updatedAt', { time: updated })) + '</span>' : '')
            + (created ? '<span>' + this.esc(this.text.fillKey('projectWorkspace.createdAt', { time: created })) + '</span>' : '')
            + '</div></div>';

        html += '<div class="rclaw-pw-overview">'
            + '<section class="rclaw-pw-panel"><div class="rclaw-pw-panel-title"><span>' + this.esc(this.text.get('projectWorkspace.progress')) + '</span></div>'
            + '<div class="rclaw-pw-progress-main"><div class="rclaw-pw-ring" style="--p:' + this.pct(p.percent) + '"><strong>' + this.pct(p.percent) + '<small>%</small></strong></div>'
            + '<div class="rclaw-pw-progress-facts">'
            + '<span>' + this.esc(this.text.fillKey('projectWorkspace.progressValue', { done: p.completed, total: p.total })) + '</span>'
            + '<span>' + this.esc(this.text.get('projectWorkspace.milestone.in_progress')) + ' <b>' + this.pct(p.in_progress) + '</b></span>'
            + '<span>' + this.esc(this.text.get('projectWorkspace.milestone.pending')) + ' <b>' + this.pct(p.pending) + '</b></span>'
            + '</div></div></section>'
            + '<section class="rclaw-pw-panel"><div class="rclaw-pw-panel-title"><span>' + this.esc(this.text.get('projectWorkspace.members')) + '</span><span class="rclaw-pw-panel-count">' + members.length + '</span></div>'
            + (members.length
                ? '<div class="rclaw-pw-members">' + members.map((m) => '<span class="rclaw-pw-member"><span class="rclaw-pw-avatar">' + this.esc(this.initials(this.memberName(m))) + '</span>' + this.esc(this.memberName(m)) + '<span class="rclaw-pw-member-role">' + this.esc(this.roleLabel(m.role)) + '</span></span>').join('') + '</div>'
                : '<div class="rclaw-pw-empty-block">' + this.esc(this.text.get('projectWorkspace.noMembers')) + '</div>')
            + '</section></div>';

        html += '<div class="rclaw-pw-section-head"><h2>' + this.esc(this.text.get('projectWorkspace.milestones')) + '</h2><span>' + this.esc(this.text.fillKey('projectWorkspace.milestoneCount', { count: milestones.length })) + '</span></div>';
        if (!milestones.length) {
            html += '<div class="rclaw-pw-empty-block">' + this.esc(this.text.get('projectWorkspace.noMilestones')) + '</div>';
        } else {
            html += '<div class="rclaw-pw-milestones">';
            for (let i = 0; i < milestones.length; i++) {
                const m = milestones[i];
                const ap = m.assignment_progress || { total: 0, completed: 0, percent: 0 };
                html += '<article class="rclaw-pw-milestone"><div class="rclaw-pw-milestone-head">'
                    + '<div class="rclaw-pw-milestone-title-row"><span class="rclaw-pw-milestone-index">' + (i + 1) + '</span><h3 class="rclaw-pw-milestone-title">' + this.esc(m.title || '') + '</h3></div>'
                    + '<span class="rclaw-pw-tag"><span class="rclaw-pw-status-dot is-' + this.esc(String(m.status || '')) + '"></span>' + this.esc(this.milestoneStatus(m.status)) + '</span></div>'
                    + (m.description ? '<div class="rclaw-pw-milestone-desc">' + this.esc(m.description) + '</div>' : '')
                    + '<div class="rclaw-pw-milestone-progress">' + this.progressBar(ap.percent) + '<span>' + this.pct(ap.completed) + '/' + this.pct(ap.total) + ' · ' + this.pct(ap.percent) + '%</span></div>'
                    + this.renderAssignments(Array.isArray(m.assignments) ? m.assignments : [], nameById)
                    + '</article>';
            }
            html += '</div>';
        }
        if (backlog.length) {
            html += '<div class="rclaw-pw-backlog"><div class="rclaw-pw-section-head"><h2>' + this.esc(this.text.get('projectWorkspace.backlog')) + '</h2></div>'
                + this.renderAssignments(backlog, nameById) + '</div>';
        }
        return html;
    }

    private filteredProjects(): any[] {
        const q = this.query.trim().toLowerCase();
        if (!q) return this.projects;
        return this.projects.filter((p) => {
            const text = String(p.name || '') + ' ' + String(p.description || '') + ' ' + String(p.status || '');
            return text.toLowerCase().includes(q);
        });
    }

    private listHtml(): string {
        if (this.listState === 'loading' && !this.projects.length) {
            return '<div class="rclaw-pw-list-empty"><span class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.loading')) + '</span></div>';
        }
        if (this.listState === 'error' && !this.projects.length) {
            return '<div class="rclaw-pw-list-empty">' + this.esc(this.text.get('projectWorkspace.loadFailed')) + '<br><button type="button" class="rclaw-pw-retry" data-pw-action="retryList">' + this.esc(this.text.get('projectWorkspace.retry')) + '</button></div>';
        }
        const items = this.filteredProjects();
        if (!items.length) {
            return '<div class="rclaw-pw-list-empty">' + this.esc(this.text.get(this.projects.length ? 'projectWorkspace.searchNoResult' : 'projectWorkspace.emptyTitle')) + '</div>';
        }
        return items.map((p) => {
            const selected = String(p.id) === this.selectedId;
            const status = String(p.status || '');
            const progress = p.progress || {};
            const role = this.roleLabel(p.role);
            return '<button type="button" class="rclaw-pw-project' + (selected ? ' is-selected' : '') + '" data-pw-action="select" data-project-id="' + this.esc(p.id) + '">'
                + '<div class="rclaw-pw-project-top"><span class="rclaw-pw-project-name">' + this.esc(p.name || '') + '</span><span class="rclaw-pw-project-role">' + this.esc(role) + ' · ' + this.esc(this.statusLabel(status)) + '</span></div>'
                + '<div class="rclaw-pw-project-desc">' + this.esc(p.description || '') + '</div>'
                + '<div class="rclaw-pw-project-foot">' + this.progressBar(progress.percent) + '<span class="rclaw-pw-percent">' + this.pct(progress.percent) + '%</span></div>'
                + '</button>';
        }).join('');
    }

    private formatSize(bytes: unknown): string {
        const n = Number(bytes || 0);
        if (!Number.isFinite(n) || n <= 0) return '';
        if (n < 1024) return Math.round(n) + ' B';
        if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
        return (n / 1024 / 1024).toFixed(1) + ' MB';
    }

    private decodeBase64Utf8(base64: string): string {
        try {
            const binary = atob(String(base64 || ''));
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            return new TextDecoder('utf-8').decode(bytes);
        } catch { return ''; }
    }

    private encodeBase64Utf8(text: string): string {
        const bytes = new TextEncoder().encode(text);
        let binary = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunk)));
        }
        return btoa(binary);
    }

    private contentTypeFromName(name: string): string {
        const raw = String(name || '');
        const dot = raw.lastIndexOf('.');
        const ext = dot >= 0 ? raw.slice(dot).toLowerCase() : '';
        const map: Record<string, string> = {
            '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
            '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm',
            '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.pdf': 'application/pdf', '.txt': 'text/plain',
            '.md': 'text/markdown', '.markdown': 'text/markdown', '.csv': 'text/csv', '.json': 'application/json',
            '.xml': 'application/xml', '.html': 'text/html', '.css': 'text/css', '.js': 'text/plain',
            '.ts': 'text/plain', '.py': 'text/plain', '.yml': 'text/plain', '.yaml': 'text/plain',
        };
        if (ext) return map[ext] || 'application/octet-stream';
        return 'text/plain';
    }

    private isTextContentType(type: string): boolean {
        return type.startsWith('text/') || type.includes('json') || type.includes('xml');
    }

    private joinFilePath(name: string): string {
        return this.filePath ? this.filePath + '/' + name : name;
    }

    private filteredFileEntries(): any[] {
        const q = this.fileQuery.trim().toLowerCase();
        if (!q) return this.fileEntries;
        return this.fileEntries.filter((entry) => String(entry?.name || '').toLowerCase().includes(q));
    }

    private renderFileList(): string {
        if (this.fileState === 'loading' && !this.fileEntries.length) {
            return '<div class="rclaw-pw-file-empty"><span class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.loading')) + '</span></div>';
        }
        if (this.fileState === 'error' && !this.fileEntries.length) {
            return '<div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.loadFailed')) + '<br><button type="button" class="rclaw-pw-retry" data-pw-action="retryFiles">' + this.esc(this.text.get('projectWorkspace.retry')) + '</button></div>';
        }
        if (!this.fileEntries.length) {
            return '<div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.empty')) + '</div>';
        }
        const items = this.filteredFileEntries();
        if (!items.length) {
            return '<div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.searchNoResult')) + '</div>';
        }
        return items.map((entry) => {
            const isDir = entry.type === 'dir';
            const path = this.joinFilePath(String(entry.name || ''));
            const selected = path === this.previewPath;
            return '<button type="button" class="rclaw-pw-file-row' + (selected ? ' is-selected' : '') + '" data-pw-action="' + (isDir ? 'openDir' : 'openFile') + '" data-pw-path="' + this.esc(path) + '">'
                + '<span class="rclaw-pw-file-ico">' + (isDir ? dshFolderIcon(16) : dshFileIcon(String(entry.name || ''), 16)) + '</span>'
                + '<span class="rclaw-pw-file-name">' + this.esc(entry.name || '') + '</span>'
                + (isDir ? '' : '<span class="rclaw-pw-file-size">' + this.esc(this.formatSize(entry.size)) + '</span>')
                + '</button>';
        }).join('');
    }

    private renderPreview(): string {
        if (!this.previewPath) {
            return '<section class="rclaw-pw-preview"><div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.previewEmpty')) + '</div></section>';
        }
        const previewTitle = this.preview?.filename || this.previewPath;
        let head = '<div class="rclaw-pw-preview-head"><span class="rclaw-pw-preview-name">' + this.esc(previewTitle) + '</span>';
        if (this.preview?.size) head += '<span class="rclaw-pw-preview-meta">' + this.esc(this.formatSize(this.preview.size)) + '</span>';
        head += '</div>';
        if (this.previewState === 'loading') {
            return '<section class="rclaw-pw-preview">' + head + '<div class="rclaw-pw-file-empty"><span class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.loading')) + '</span></div></section>';
        }
        if (this.previewState === 'error') {
            const message = this.previewErrorKey ? this.text.get(this.previewErrorKey) : this.text.get('projectWorkspace.files.previewFailed');
            return '<section class="rclaw-pw-preview">' + head + '<div class="rclaw-pw-file-empty">' + this.esc(message) + '</div></section>';
        }
        if (!this.preview) {
            return '<section class="rclaw-pw-preview"><div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.previewEmpty')) + '</div></section>';
        }
        const type = String(this.preview.contentType || '');
        const b64 = String(this.preview.base64 || '');
        const uri = 'data:' + type + ';base64,' + b64;
        let body = '';
        if (type.startsWith('image/')) {
            body = '<img src="' + this.esc(uri) + '" alt="' + this.esc(previewTitle) + '">';
        } else if (type.startsWith('video/')) {
            body = '<video controls src="' + this.esc(uri) + '"></video>';
        } else if (type.startsWith('audio/')) {
            body = '<audio controls src="' + this.esc(uri) + '"></audio>';
        } else if (type === 'application/pdf') {
            body = '<iframe src="' + this.esc(uri) + '" title="' + this.esc(previewTitle) + '"></iframe>';
        } else if (type.startsWith('text/') || type.includes('json') || type.includes('xml')) {
            if (Number(this.preview.size || 0) > 2 * 1024 * 1024) {
                body = '<div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.tooLarge')) + '</div>';
            } else {
                body = '<pre class="rclaw-pw-code">' + this.esc(this.decodeBase64Utf8(b64)) + '</pre>';
            }
        } else {
            body = '<div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.binary')) + '</div>';
        }
        return '<section class="rclaw-pw-preview">' + head + '<div class="rclaw-pw-preview-body">' + body + '</div></section>';
    }

    private renderFileProjectRows(): string {
        const items = this.filteredProjects();
        if (!items.length) {
            return '<div class="rclaw-pw-list-empty">' + this.esc(this.text.get(this.projects.length ? 'projectWorkspace.searchNoResult' : 'projectWorkspace.emptyTitle')) + '</div>';
        }
        return items.map((p) => {
            const id = String(p.id);
            const selected = id === this.selectedId;
            const role = this.roleLabel(p.role);
            const desc = String(p.description || '').trim();
            const status = this.statusLabel(p.status);
            return '<button type="button" class="rclaw-pw-project rclaw-pw-file-project' + (selected ? ' is-selected' : '') +
                '" data-pw-action="pickFileProject" data-project-id="' + this.esc(id) + '">'
                + '<span class="rclaw-pw-file-project-ico">' + ICON_PROJECT + '</span>'
                + '<span class="rclaw-pw-file-project-body"><span class="rclaw-pw-project-top"><span class="rclaw-pw-project-name">' + this.esc(p.name || '') + '</span>'
                + '<span class="rclaw-pw-project-role">' + this.esc(role) + ' · ' + this.esc(status) + '</span></span>'
                + (desc ? '<span class="rclaw-pw-project-desc">' + this.esc(desc) + '</span>' : '') + '</span>'
                + '<span class="rclaw-pw-file-project-arrow">' + ICON_FORWARD + '</span></button>';
        }).join('');
    }

    private renderFileProjectPicker(): string {
        const head = '<div class="rclaw-pw-file-picker-head">'
            + '<div class="rclaw-pw-file-picker-title">' + this.esc(this.text.get('projectWorkspace.files.chooseProjectTitle')) + '</div>'
            + '<div class="rclaw-pw-file-picker-hint">' + this.esc(this.text.get('projectWorkspace.files.chooseProjectHint')) + '</div></div>';
        if (this.listState === 'loading' && !this.projects.length) {
            return '<div class="rclaw-pw-file-picker">' + head + '<div class="rclaw-pw-state"><div class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.loading')) + '</div></div></div>';
        }
        if (this.listState === 'error' && !this.projects.length) {
            return '<div class="rclaw-pw-file-picker">' + head
                + '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.loadFailed')) + '</div>'
                + '<button type="button" class="rclaw-pw-retry" data-pw-action="retryList">' + this.esc(this.text.get('projectWorkspace.retry')) + '</button></div></div>';
        }
        if (!this.projects.length) {
            return '<div class="rclaw-pw-file-picker">' + head
                + '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.emptyTitle')) + '</div></div></div>';
        }
        const search = '<label class="rclaw-pw-search rclaw-pw-file-picker-search">' + ICON_SEARCH +
            '<input id="rclawPwPickerSearch" type="text" autocomplete="off" placeholder="' + this.esc(this.text.get('projectWorkspace.searchPlaceholder')) +
            '" aria-label="' + this.esc(this.text.get('projectWorkspace.searchPlaceholder')) + '" value="' + this.esc(this.query) + '"></label>';
        return '<div class="rclaw-pw-file-picker">' + head + search + '<div class="rclaw-pw-file-project-list" id="rclawPwFileProjectList">' + this.renderFileProjectRows() + '</div></div>';
    }

    private renderFiles(): string {
        const sourceBtn = (source: 'project' | 'agent', label: string, icon: string) =>
            '<button type="button" class="rclaw-pw-source-btn' + (this.fileSource === source ? ' is-active' : '') +
            '" data-pw-action="fileSource" data-source="' + source + '" aria-pressed="' + (this.fileSource === source ? 'true' : 'false') + '">' +
            '<span class="rclaw-pw-source-ico">' + icon + '</span><span>' + this.esc(label) + '</span></button>';
        let sourceBar = '<div class="rclaw-pw-source-bar">'
            + sourceBtn('project', this.text.get('projectWorkspace.files.source.project'), ICON_PROJECT)
            + sourceBtn('agent', this.text.get('projectWorkspace.files.source.agent'), ICON_AGENT_FILES)
            + this.refreshButton('refreshFiles', this.fileSource === 'project' && (this.fileProjectPickerOpen || !this.selectedId)
                ? this.listState === 'loading'
                : this.fileState === 'loading')
            + '</div>';
        if (this.fileSource === 'project' && (this.fileProjectPickerOpen || !this.selectedId)) {
            return '<div class="rclaw-pw-files">' + sourceBar + this.renderFileProjectPicker() + '</div>';
        }
        if (this.fileSource === 'agent' && !this.fileAgentId) {
            const title = this.fileAgentsLoading ? this.text.get('projectWorkspace.loading') : this.text.get('projectWorkspace.files.noAgent');
            return '<div class="rclaw-pw-files">' + sourceBar + '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(title) + '</div></div></div>';
        }
        const project = this.projects.find((p) => String(p.id) === this.selectedId);
        const rootName = this.fileSource === 'agent'
            ? String(this.currentAgentNameFromTheme() || this.fileAgentId || this.text.get('projectWorkspace.files.source.agent'))
            : String(project?.name || this.text.get('projectWorkspace.files.root'));
        const parts = this.filePath.split('/').filter(Boolean);
        let crumbs = '<button type="button" class="rclaw-pw-crumb' + (parts.length ? '' : ' is-current') + '" data-pw-action="openDir" data-pw-path="">' + this.esc(rootName) + '</button>';
        for (let i = 0; i < parts.length; i++) {
            crumbs += '<span class="rclaw-pw-crumb-sep">/</span>'
                + '<button type="button" class="rclaw-pw-crumb' + (i === parts.length - 1 ? ' is-current' : '') + '" data-pw-action="openDir" data-pw-path="' + this.esc(parts.slice(0, i + 1).join('/')) + '">' + this.esc(parts[i]) + '</button>';
        }
        const up = this.filePath
            ? '<button type="button" class="rclaw-pw-icon-btn" data-pw-action="openDir" data-pw-path="' + this.esc(parts.slice(0, -1).join('/')) + '" aria-label="' + this.esc(this.text.get('projectWorkspace.files.up')) + '">' + ICON_UP + '</button>'
            : '';
        const backToProjects = this.fileSource === 'project'
            ? '<button type="button" class="rclaw-pw-file-project-back" data-pw-action="showFileProjects">' + ICON_BACK + '<span>' + this.esc(this.text.get('projectWorkspace.files.backToProjects')) + '</span></button>'
            : '';
        const fileSearch = '<label class="rclaw-pw-search rclaw-pw-files-search">' + ICON_SEARCH +
            '<input id="rclawPwFileSearch" type="text" autocomplete="off" placeholder="' + this.esc(this.text.get('projectWorkspace.files.searchPlaceholder')) +
            '" aria-label="' + this.esc(this.text.get('projectWorkspace.files.searchPlaceholder')) + '" value="' + this.esc(this.fileQuery) + '"></label>';
        const previewStatus = this.previewState === 'loading'
            ? '<span class="rclaw-pw-files-status"><span class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.files.previewLoading')) + '</span></span>'
            : (this.previewState === 'error'
                ? '<span class="rclaw-pw-files-status is-error">' + this.esc(this.text.get(this.previewErrorKey || 'projectWorkspace.files.previewFailed')) + '</span>'
                : '');
        return '<div class="rclaw-pw-files">'
            + sourceBar
            + '<div class="rclaw-pw-files-top">' + backToProjects + up + '<div class="rclaw-pw-crumbs">' + crumbs + '</div>' + previewStatus + '</div>'
            + fileSearch
            + '<div class="rclaw-pw-files-grid">'
            + '<section class="rclaw-pw-file-side"><div class="rclaw-pw-file-list" id="rclawPwFileList">' + this.renderFileList() + '</div></section>'
            + '</div></div>';
    }

    private renderBrowser(): string {
        const input = this.browserInput || this.browserUrl;
        const bar = '<div class="rclaw-pw-browser-bar">'
            + '<button type="button" class="rclaw-pw-browser-btn" data-pw-action="browserBack" aria-label="' + this.esc(this.text.get('projectWorkspace.browser.back')) + '">' + ICON_BACK + '</button>'
            + '<button type="button" class="rclaw-pw-browser-btn" data-pw-action="browserForward" aria-label="' + this.esc(this.text.get('projectWorkspace.browser.forward')) + '">' + ICON_FORWARD + '</button>'
            + '<button type="button" class="rclaw-pw-browser-btn" data-pw-action="browserReload" aria-label="' + this.esc(this.text.get('projectWorkspace.browser.reload')) + '">' + ICON_REFRESH + '</button>'
            + '<div class="rclaw-pw-browser-address">'
            + '<input class="rclaw-pw-browser-url" id="rclawPwBrowserUrl" type="text" autocomplete="off" placeholder="' + this.esc(this.text.get('projectWorkspace.browser.placeholder')) + '" value="' + this.esc(input) + '">'
            + '<button type="button" class="rclaw-pw-browser-go" data-pw-action="browserOpen" aria-label="' + this.esc(this.text.get('projectWorkspace.browser.open')) + '">' + ICON_GO + '</button>'
            + '</div>'
            + '<button type="button" class="rclaw-pw-browser-btn rclaw-pw-browser-external" data-pw-action="browserExternal" aria-label="' + this.esc(this.text.get('projectWorkspace.browser.external')) + '" title="' + this.esc(this.text.get('projectWorkspace.browser.external')) + '"' + (this.browserUrl ? '' : ' disabled') + '>' + ICON_EXTERNAL + '</button>'
            + '</div>';
        let stage = '';
        if (this.browserState === 'error') {
            stage = '<div class="rclaw-pw-browser-state"><div class="rclaw-pw-browser-state-title">' + this.esc(this.text.get('projectWorkspace.browser.failed')) + '</div>'
                + '<div class="rclaw-pw-browser-state-hint">' + this.esc(this.text.get(this.browserErrorKey || 'projectWorkspace.browser.invalidUrl')) + '</div></div>';
        } else if (!this.browserUrl) {
            stage = '<div class="rclaw-pw-browser-state"><span class="rclaw-pw-browser-state-ico">' + ICON_COMPASS + '</span>'
                + '<div class="rclaw-pw-browser-state-title">' + this.esc(this.text.get('projectWorkspace.browser.emptyTitle')) + '</div></div>';
        } else if (this.browserState === 'loading' || !this.browserMode) {
            stage = '<div id="rclawPwBrowserHost" class="rclaw-pw-browser-host"></div>'
                + '<div class="rclaw-pw-browser-state"><span class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.browser.loading')) + '</span></div>';
        } else if (this.browserMode === 'fallback') {
            stage = '<div class="rclaw-pw-browser-host"><iframe id="rclawPwBrowserFrame" src="' + this.esc(this.browserUrl) + '" referrerpolicy="no-referrer"></iframe></div>';
        } else {
            stage = '<div id="rclawPwBrowserHost" class="rclaw-pw-browser-host"></div>';
        }
        const fallbackTip = this.browserErrorKey === 'projectWorkspace.browser.nativeFailed'
            ? '<div class="rclaw-pw-browser-state-hint" style="margin-bottom:8px">' + this.esc(this.text.get(this.browserErrorKey)) + '</div>'
            : '';
        return '<div class="rclaw-pw-browser">' + bar + fallbackTip + '<div class="rclaw-pw-browser-stage">' + stage + '</div></div>';
    }

    private refreshButton(action: string, disabled = false): string {
        const label = this.text.get('projectWorkspace.refresh');
        return '<button type="button" class="rclaw-pw-refresh-btn" data-pw-action="' + action + '"' +
            (disabled ? ' disabled' : '') + ' aria-label="' + this.esc(label) + '" title="' + this.esc(label) + '">' +
            ICON_REFRESH + '<span>' + this.esc(label) + '</span></button>';
    }

    private activeTabKey(): string {
        if (this.activeTab === 'doc') return this.activeDocTabId ? 'doc:' + this.activeDocTabId : '';
        if (this.activeTab === 'browser') return this.activeBrowserTabId ? 'browser:' + this.activeBrowserTabId : '';
        if (this.activeTab === 'project') return this.activeProjectTabId ? 'project:' + this.activeProjectTabId : '';
        return this.activeTab;
    }

    private activeProjectTab(): WorkspaceProjectTab | null {
        return this.projectTabs.find((t) => t.id === this.activeProjectTabId) || null;
    }

    private isMobileWorkbench(): boolean {
        try {
            if (typeof navigator === 'undefined') return false;
            const ua = String(navigator.userAgent || '');
            if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
            return /Macintosh/i.test(ua) && Number((navigator as any).maxTouchPoints || 0) > 1;
        } catch { return false; }
    }

    private renderTabButton(key: string): string {
        let label = '';
        let icon = ICON_PROJECT;
        let closable = true;
        if (key === 'start') {
            label = this.text.get('projectWorkspace.tab.start');
            icon = ICON_COMPASS;
            closable = false;
        } else if (key === 'projects') {
            label = this.text.get('projectWorkspace.projects');
            icon = ICON_PROJECT;
        } else if (key === 'files') {
            label = this.text.get('projectWorkspace.tab.files');
            icon = dshFolderIcon(16);
        } else if (key === 'schedule') {
            label = this.text.get('projectWorkspace.tab.schedule');
            icon = ICON_SCHEDULE;
        } else if (key.startsWith('project:')) {
            const tab = this.projectTabs.find((x) => 'project:' + x.id === key);
            if (!tab) return '';
            label = tab.name;
            icon = ICON_PROJECT;
        } else if (key.startsWith('doc:')) {
            const tab = this.docTabs.find((x) => 'doc:' + x.id === key);
            if (!tab) return '';
            label = tab.name;
            icon = dshFileIcon(tab.name, 16);
        } else if (key.startsWith('browser:')) {
            const tab = this.browserTabs.find((x) => 'browser:' + x.id === key);
            if (!tab) return '';
            label = tab.title || this.text.get('projectWorkspace.tab.browser');
            icon = ICON_GLOBE;
        } else {
            return '';
        }
        const active = this.activeTabKey() === key;
        const close = closable
            ? '<span class="rclaw-pw-tab-close" data-pw-tab-close="' + this.esc(key) + '" title="' + this.esc(this.text.get('projectWorkspace.closeTab')) + '">' + ICON_CLOSE + '</span>'
            : '';
        return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') +
            '" class="rclaw-pw-tab' + (active ? ' is-active' : '') +
            '" data-pw-tab="' + this.esc(key) + '" title="' + this.esc(label) + '">' +
            '<span class="rclaw-pw-tab-ico">' + icon + '</span>' +
            '<span class="rclaw-pw-tab-label">' + this.esc(label) + '</span>' +
            close +
            '</button>';
    }

    private render(): void {
        const overlay = this.overlay;
        if (!overlay) return;
        this.applySizing();
        if (!this.tabOrder.length) this.tabOrder = ['start'];
        const tabs = this.tabOrder.map((key) => this.renderTabButton(key)).filter(Boolean);
        tabs.push('<button type="button" class="rclaw-pw-new-tab" data-pw-action="newTab" aria-label="' + this.esc(this.text.get('projectWorkspace.newTab')) + '" title="' + this.esc(this.text.get('projectWorkspace.newTab')) + '">' + ICON_PLUS + '</button>');
        const dockResizer = this.browserFullscreen ? '' : '<div class="rclaw-pw-dock-resizer" data-pw-resize="dock" role="separator" aria-orientation="vertical"></div>';
        const fullLabel = this.text.get(this.browserFullscreen ? 'projectWorkspace.exitFullscreen' : 'projectWorkspace.fullscreen');
        const html = '<div class="rclaw-pw-sheet" role="document">'
            + dockResizer
            + '<header class="rclaw-pw-head">'
            + '<nav class="rclaw-pw-tabs" role="tablist">' + tabs.join('') + '</nav>'
            + '<div class="rclaw-pw-head-actions">'
            + '<button type="button" class="rclaw-pw-icon-btn" data-pw-action="toggleFullscreen" aria-label="' + this.esc(fullLabel) + '" title="' + this.esc(fullLabel) + '">' + (this.browserFullscreen ? ICON_DSH_EXIT_FULL : ICON_DSH_FULL) + '</button>'
            + '<button type="button" class="rclaw-pw-icon-btn rclaw-pw-close" data-pw-action="close" aria-label="' + this.esc(this.text.get('projectWorkspace.close')) + '" title="' + this.esc(this.text.get('projectWorkspace.close')) + '">' + ICON_CLOSE + '</button>'
            + '</div></header>'
            + '<div class="rclaw-pw-body">'
            + '<main class="rclaw-pw-detail" id="rclawPwDetail">'
            + this.renderMain()
            + '</main>'
            + '</div></div>';
        overlay.classList.toggle('is-fullscreen', this.browserFullscreen);
        overlay.classList.toggle('is-content-tab', this.activeTab === 'doc' || this.activeTab === 'browser');
        overlay.classList.remove('is-list-collapsed');
        overlay.classList.add('is-phone-detail');
        overlay.innerHTML = html;
        this.renderDeleteDialog();
        this.hydrateDocBody();
        if (this.activeTab === 'browser' && this.browserMode === 'native') {
            this.scheduleBrowserBounds();
        }
        this.syncDockReservation();
        this.persistAgentWorkspace();
    }

    private renderDeleteDialog(): void {
        const modal = this.deleteModal;
        if (!modal) return;
        const target = this.deleteTarget;
        if (!target) {
            modal.classList.remove('is-open');
            modal.innerHTML = '';
            return;
        }
        const name = target.name || this.text.get('projectWorkspace.untitled');
        const busy = this.deleteBusy;
        modal.classList.add('is-open');
        modal.innerHTML = '<div class="rclaw-pw-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="rclawPwDeleteTitle">'
            + '<div class="rclaw-pw-confirm-icon" aria-hidden="true">!</div>'
            + '<h2 id="rclawPwDeleteTitle">' + this.esc(this.text.get('projectWorkspace.deleteTitle')) + '</h2>'
            + '<p>' + this.esc(this.text.fillKey('projectWorkspace.deleteBody', { name })) + '</p>'
            + (this.deleteError
                ? '<div class="rclaw-pw-confirm-error">' + this.esc(this.text.get('projectWorkspace.deleteFailed')) + '</div>'
                : '')
            + '<div class="rclaw-pw-confirm-actions">'
            + '<button type="button" class="rclaw-pw-confirm-cancel" data-pw-action="cancelDeleteProject"' + (busy ? ' disabled' : '') + '>'
            + this.esc(this.text.get('projectWorkspace.deleteCancel')) + '</button>'
            + '<button type="button" class="rclaw-pw-confirm-delete" data-pw-action="confirmDeleteProject"' + (busy ? ' disabled' : '') + '>'
            + this.esc(this.text.get(busy ? 'projectWorkspace.deleting' : 'projectWorkspace.deleteConfirm')) + '</button>'
            + '</div></div>';
    }

    private async confirmDeleteProject(): Promise<void> {
        const target = this.deleteTarget;
        if (!target || this.deleteBusy) return;
        this.deleteBusy = true;
        this.deleteError = false;
        this.render();
        try {
            await this.api.deleteProject(target.projectId, target.agentId);
            this.deleteTarget = null;
            this.deleteBusy = false;
            this.render();
            await this.loadProjects();
        } catch (err) {
            console.warn('[RClawSDK] failed to delete project:', err);
            this.deleteBusy = false;
            this.deleteError = true;
            this.render();
        }
    }

    private renderMain(): string {
        if (this.activeTab === 'start') return this.renderStart();
        if (this.activeTab === 'projects') return this.renderProjectsPage();
        if (this.activeTab === 'files') return this.renderFiles();
        if (this.activeTab === 'schedule') return this.renderSchedule();
        if (this.activeTab === 'browser') return this.renderBrowser();
        if (this.activeTab === 'doc') return this.renderDocTab();
        if (this.activeTab === 'project') return this.renderDetail();
        return '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.noSelection')) + '</div></div>';
    }

    private renderStart(): string {
        const entry = (kind: string, labelKey: string, descKey: string, icon: string) =>
            '<button type="button" class="rclaw-pw-guide-entry" data-pw-action="startEntry" data-pw-entry="' + kind + '">'
            + '<span class="rclaw-pw-guide-ico">' + icon + '</span>'
            + '<span class="rclaw-pw-guide-text"><span class="rclaw-pw-guide-title">' + this.esc(this.text.get(labelKey)) + '</span>'
            + '<span class="rclaw-pw-guide-desc">' + this.esc(this.text.get(descKey)) + '</span></span></button>';
        const entries = [
            entry('projects', 'projectWorkspace.guide.projects', 'projectWorkspace.guide.projectsDesc', ICON_PROJECT),
            entry('files', 'projectWorkspace.guide.files', 'projectWorkspace.guide.filesDesc', dshFolderIcon(22)),
            entry('schedule', 'projectWorkspace.guide.schedule', 'projectWorkspace.guide.scheduleDesc', ICON_SCHEDULE),
        ];
        if (!this.isMobileWorkbench()) {
            entries.push(entry('browser', 'projectWorkspace.guide.browser', 'projectWorkspace.guide.browserDesc', ICON_GLOBE));
        }
        return '<div class="rclaw-pw-guide"><div class="rclaw-pw-guide-inner">'
            + '<div class="rclaw-pw-guide-mark">' + ICON_COMPASS + '</div>'
            + '<div class="rclaw-pw-guide-list">' + entries.join('') + '</div></div></div>';
    }

    private renderProjectsPage(): string {
        const count = this.text.fillKey('projectWorkspace.count', { count: this.projects.length });
        return '<div class="rclaw-pw-page rclaw-pw-projects-page">'
            + '<div class="rclaw-pw-page-head"><h1>' + this.esc(this.text.get('projectWorkspace.projects')) + '</h1>'
            + '<div class="rclaw-pw-page-head-actions"><span class="rclaw-pw-page-count">' + this.esc(count) + '</span>' + this.refreshButton('refreshProjects', this.listState === 'loading') + '</div></div>'
            + '<label class="rclaw-pw-search">' + ICON_SEARCH + '<input id="rclawPwSearch" type="text" autocomplete="off" placeholder="' + this.esc(this.text.get('projectWorkspace.searchPlaceholder')) + '" value="' + this.esc(this.query) + '"></label>'
            + '<div class="rclaw-pw-list" id="rclawPwList">' + this.listHtml() + '</div>'
            + '</div>';
    }

    private taskTimestamp(value: unknown): number {
        const text = String(value ?? '').trim();
        if (!text) return Number.NaN;
        if (/^\d+$/.test(text)) {
            const n = Number(text);
            return n < 1e12 ? n * 1000 : n;
        }
        const parsed = Date.parse(text);
        return Number.isFinite(parsed) ? parsed : Number.NaN;
    }

    private visibleScheduleTasks(): any[] {
        const filter = this.scheduleFilter;
        const list = this.scheduleTasks.filter((task) => filter === 'all' || String(task?.status || '') === filter);
        const direction = this.scheduleSort === 'asc' ? 1 : -1;
        return list.slice().sort((a, b) => {
            const av = this.taskTimestamp(a?.next_run);
            const bv = this.taskTimestamp(b?.next_run);
            const aScheduled = Number.isFinite(av);
            const bScheduled = Number.isFinite(bv);
            // 默认“哪个先执行哪个在前”：有 next_run 的按它升降序，没有 next_run 的已完成任务排最后。
            if (aScheduled && bScheduled) return (av - bv) * direction;
            if (aScheduled) return -1;
            if (bScheduled) return 1;
            const al = this.taskTimestamp(a?.last_run ?? a?.created_at);
            const bl = this.taskTimestamp(b?.last_run ?? b?.created_at);
            if (!Number.isFinite(al) || !Number.isFinite(bl)) return 0;
            return (al - bl) * direction;
        });
    }

    private renderSchedule(): string {
        const tasks = this.scheduleTasks;
        const visible = this.visibleScheduleTasks();
        const counts: Record<string, number> = { all: tasks.length, active: 0, paused: 0, completed: 0 };
        for (const task of tasks) {
            const status = String(task?.status || '');
            if (status === 'active' || status === 'paused' || status === 'completed') counts[status]++;
        }
        const filterButton = (filter: string, labelKey: string) => '<button type="button" class="rclaw-pw-task-filter' +
            (this.scheduleFilter === filter ? ' is-active' : '') +
            '" data-pw-action="filterSchedule" data-schedule-filter="' + filter + '" aria-pressed="' + (this.scheduleFilter === filter ? 'true' : 'false') + '">' +
            this.esc(this.text.get(labelKey)) + '<span class="rclaw-pw-task-filter-count">' + counts[filter] + '</span></button>';
        const filters = filterButton('all', 'projectWorkspace.schedule.filter.all') +
            filterButton('active', 'projectWorkspace.schedule.filter.active') +
            filterButton('paused', 'projectWorkspace.schedule.filter.paused') +
            filterButton('completed', 'projectWorkspace.schedule.filter.completed');
        const sortKey = this.scheduleSort === 'asc' ? 'projectWorkspace.schedule.sortAsc' : 'projectWorkspace.schedule.sortDesc';
        const sortArrow = this.scheduleSort === 'asc' ? '↑' : '↓';
        const sortButton = '<button type="button" class="rclaw-pw-schedule-sort" data-pw-action="toggleScheduleSort" title="' + this.esc(this.text.get(sortKey)) + '" aria-label="' + this.esc(this.text.get(sortKey)) + '">' +
            '<span>' + this.esc(this.text.get(sortKey)) + '</span><span class="rclaw-pw-schedule-sort-arrow">' + sortArrow + '</span></button>';
        const refreshing = this.scheduleState === 'loading';
        const refreshButton = this.refreshButton('refreshSchedule', refreshing);
        const count = this.text.fillKey('projectWorkspace.schedule.count', { count: visible.length });
        const head = '<div class="rclaw-pw-schedule-head">'
            + '<div class="rclaw-pw-page-head"><h1>' + this.esc(this.text.get('projectWorkspace.schedule.title') || this.text.get('projectWorkspace.tab.schedule')) + '</h1>'
            + '<span class="rclaw-pw-page-count">' + this.esc(count) + '</span></div>'
            + '<div class="rclaw-pw-schedule-tools"><div class="rclaw-pw-task-filters" role="group" aria-label="' + this.esc(this.text.get('projectWorkspace.schedule.filterLabel')) + '">' + filters + '</div>'
            + sortButton + refreshButton + '</div></div>';

        let body = '';
        if (this.scheduleState === 'loading' && !tasks.length) {
            body = '<div class="rclaw-pw-state"><div class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.loading')) + '</div></div>';
        } else if (this.scheduleState === 'error' && !tasks.length) {
            body = '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get(this.scheduleErrorKey || 'projectWorkspace.schedule.loadFailed')) + '</div>'
                + '<button type="button" class="rclaw-pw-retry" data-pw-action="retrySchedule">' + this.esc(this.text.get('projectWorkspace.retry')) + '</button></div>';
        } else if (!tasks.length) {
            body = '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.schedule.empty')) + '</div>'
                + '<div class="rclaw-pw-state-hint">' + this.esc(this.text.get('projectWorkspace.schedule.emptyHint')) + '</div></div>';
        } else if (!visible.length) {
            body = '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.schedule.filterEmpty')) + '</div></div>';
        } else {
            const rows = visible.map((task) => {
                const status = String(task?.status || '');
                const type = String(task?.schedule_type || '');
                const value = String(task?.schedule_value || '');
                let prompt = String(task?.prompt || '').trim();
                const prefix = /^\[TASK REMINDER[^\]]*\]:?\s*/i;
                while (prefix.test(prompt)) prompt = prompt.replace(prefix, '').trim();
                if (!prompt) prompt = '—';
                const next = this.dateTimeText(task?.next_run);
                const last = this.dateTimeText(task?.last_run);
                const statusLabel = this.text.get('projectWorkspace.schedule.status.' + status) || status;
                const typeLabel = this.text.get('projectWorkspace.schedule.type.' + type) || type;
                const nextText = next ? this.text.fillKey('projectWorkspace.schedule.nextRun', { time: next }) : this.text.get('projectWorkspace.schedule.notScheduled');
                const lastText = last ? this.text.fillKey('projectWorkspace.schedule.lastRun', { time: last }) : this.text.get('projectWorkspace.schedule.neverRun');
                return '<article class="rclaw-pw-task is-' + this.esc(status) + '" data-task-id="' + this.esc(String(task?.id || '')) + '">'
                    + '<div class="rclaw-pw-task-top"><div class="rclaw-pw-task-prompt">' + this.esc(prompt) + '</div>'
                    + '<span class="rclaw-pw-task-status is-' + this.esc(status) + '">' + this.esc(statusLabel) + '</span></div>'
                    + '<div class="rclaw-pw-task-schedule"><span class="rclaw-pw-task-type is-' + this.esc(type) + '">' + this.esc(typeLabel) + '</span><code>' + this.esc(value) + '</code></div>'
                    + '<div class="rclaw-pw-task-times"><span>' + this.esc(nextText) + '</span><span>' + this.esc(lastText) + '</span></div>'
                    + '</article>';
            }).join('');
            body = '<div class="rclaw-pw-task-list">' + rows + '</div>';
        }
        return '<div class="rclaw-pw-page rclaw-pw-schedule-page">' + head + body + '</div>';
    }

    private async loadProjects(): Promise<void> {
        const seq = ++this.listSeq;
        const agentId = this.activeAgentId;
        this.listState = 'loading';
        this.render();
        try {
            if (!agentId) {
                if (seq !== this.listSeq) return;
                this.projects = [];
                this.listState = 'ready';
                this.render();
                return;
            }
            const projects = await this.api.getProjectsForAgent(agentId);
            if (seq !== this.listSeq) return;
            this.projects = Array.isArray(projects) ? projects : [];
            this.listState = 'ready';
            // 该 Agent 看不到的项目，其旧文件标签也一起移出，不能留成“幽灵标签”。
            const allowedProjectIds = new Set(this.projects.map((p) => String(p.id)));
            const beforeDocs = this.docTabs.length;
            this.docTabs = this.docTabs.filter((t) => t.source !== 'project' || allowedProjectIds.has(String(t.projectId)));
            if (this.docTabs.length !== beforeDocs) {
                this.tabOrder = this.tabOrder.filter((k) => !k.startsWith('doc:') || this.docTabs.some((t) => 'doc:' + t.id === k));
                if (this.activeTab === 'doc' && !this.docTabs.some((t) => t.id === this.activeDocTabId)) {
                    this.activeDocTabId = '';
                    this.activeTab = 'start';
                }
            }
            const beforeProjectTabs = this.projectTabs.length;
            this.projectTabs = this.projectTabs.filter((t) => allowedProjectIds.has(String(t.projectId)));
            if (this.projectTabs.length !== beforeProjectTabs) {
                this.tabOrder = this.tabOrder.filter((k) => !k.startsWith('project:') || this.projectTabs.some((t) => 'project:' + t.id === k));
                if (this.activeTab === 'project' && !this.projectTabs.some((t) => t.id === this.activeProjectTabId)) {
                    this.activeProjectTabId = '';
                    this.activeTab = 'start';
                }
            }
            if (!this.projects.some((p) => String(p.id) === this.selectedId)) {
                this.selectedId = '';
                this.detail = null;
                this.detailState = 'idle';
                this.detailProjectId = '';
                if (this.fileSource === 'project') {
                    ++this.fileSeq;
                    this.filesProjectId = '';
                    this.filePath = '';
                    this.fileEntries = [];
                    this.fileState = 'idle';
                    this.preview = null;
                    this.previewPath = '';
                    this.previewState = 'idle';
                    this.previewErrorKey = '';
                }
            }
            if (!this.tabOrder.includes('start') && this.activeTab === 'start') this.tabOrder.push('start');
            this.render();
            this.ensureActiveTabLoaded();
        } catch (err) {
            if (seq !== this.listSeq) return;
            console.warn('[RClawSDK] failed to load Project workspace:', err);
            this.listState = 'error';
            this.render();
        }
    }

    /** 当前 tab 恢复/激活时，按它自己的数据状态补一次加载。 */
    private ensureActiveTabLoaded(): void {
        if (this.activeTab === 'files') {
            this.ensureFilesLoaded();
            return;
        }
        if (this.activeTab === 'schedule') {
            if (this.scheduleState === 'idle' || this.scheduleState === 'error') void this.loadSchedule();
            return;
        }
        if (this.activeTab === 'doc') {
            const tab = this.activeDocTab();
            if (tab && (tab.state === 'idle' || tab.state === 'error')) void this.loadDocTab(tab);
            return;
        }
        if (this.activeTab === 'project') {
            const tab = this.activeProjectTab();
            if (tab && (this.detailProjectId !== tab.projectId || this.detailState === 'idle' || this.detailState === 'error')) {
                void this.loadDetail(tab.projectId);
            }
            return;
        }
        if (this.activeTab === 'browser') {
            const tab = this.activeBrowserTab();
            if (tab) this.resumeBrowserTabView(tab);
            return;
        }
        if (this.activeTab === 'projects' && this.listState === 'idle') void this.loadProjects();
    }

    /** 文件列表 tab：项目来源先选项目；选过项目后按当前来源补载。 */
    private ensureFilesLoaded(force = false): void {
        if (this.fileSource === 'project' && (this.fileProjectPickerOpen || !this.selectedId)) return;
        if (this.fileSource === 'agent') {
            if (!this.fileAgentId) this.fileAgentId = this.currentAgentFromTheme() || this.activeAgentId || '';
            if (this.fileAgentId && (force || this.filesAgentId !== this.fileAgentId || this.fileState === 'idle' || this.fileState === 'error')) {
                void this.loadFiles(this.filePath || 'media');
            }
        } else if (this.selectedId && (force || this.filesProjectId !== this.selectedId || this.fileState === 'idle' || this.fileState === 'error')) {
            void this.loadFiles(this.filePath || '');
        }
    }

    private async loadSchedule(): Promise<void> {
        const seq = ++this.scheduleSeq;
        const agentId = this.activeAgentId;
        this.scheduleState = 'loading';
        this.scheduleErrorKey = '';
        this.render();
        try {
            if (!agentId) {
                if (seq !== this.scheduleSeq) return;
                this.scheduleTasks = [];
                this.scheduleState = 'ready';
                this.render();
                return;
            }
            const tasks = await this.api.getTasks(agentId);
            if (seq !== this.scheduleSeq) return;
            this.scheduleTasks = Array.isArray(tasks) ? tasks : [];
            this.scheduleState = 'ready';
            this.render();
        } catch (err) {
            if (seq !== this.scheduleSeq) return;
            console.warn('[RClawSDK] failed to load scheduled tasks:', err);
            this.scheduleState = 'error';
            this.scheduleErrorKey = 'projectWorkspace.schedule.loadFailed';
            this.render();
        }
    }

    private async loadDetail(projectId: string): Promise<void> {
        const seq = ++this.detailSeq;
        this.detailProjectId = projectId;
        this.detailState = 'loading';
        this.render();
        try {
            const detail = await this.api.getProjectDetail(projectId, this.activeAgentId);
            if (seq !== this.detailSeq) return;
            if (!detail?.role) {
                this.detail = null;
                this.detailState = 'error';
                this.render();
                return;
            }
            this.detail = detail;
            this.detailState = 'ready';
            this.render();
        } catch (err) {
            if (seq !== this.detailSeq) return;
            console.warn('[RClawSDK] failed to load Project detail:', err);
            this.detailState = 'error';
            this.render();
        }
    }

    private async loadFiles(subpath: string): Promise<void> {
        if (this.fileSource === 'agent') {
            await this.loadAgentFiles(subpath);
            return;
        }
        if (!this.selectedId) return;
        const seq = ++this.fileSeq;
        this.filePath = subpath;
        this.fileEntries = [];
        this.fileState = 'loading';
        this.filesProjectId = this.selectedId;
        this.preview = null;
        this.previewPath = '';
        this.previewState = 'idle';
        this.previewErrorKey = '';
        this.render();
        try {
            const files = await this.api.getProjectFiles(this.selectedId, subpath, this.activeAgentId);
            if (seq !== this.fileSeq) return;
            this.fileEntries = Array.isArray(files) ? files : [];
            this.fileState = 'ready';
            this.render();
        } catch (err) {
            if (seq !== this.fileSeq) return;
            console.warn('[RClawSDK] failed to load Project files:', err);
            this.fileState = 'error';
            this.render();
        }
    }

    private async loadAgentFiles(subpath: string): Promise<void> {
        if (!this.fileAgentId) return;
        const seq = ++this.fileSeq;
        this.filePath = subpath;
        this.fileEntries = [];
        this.fileState = 'loading';
        this.filesAgentId = this.fileAgentId;
        this.preview = null;
        this.previewPath = '';
        this.previewState = 'idle';
        this.previewErrorKey = '';
        this.render();
        try {
            const files = await this.api.getFiles(this.fileAgentId, subpath);
            if (seq !== this.fileSeq) return;
            this.fileEntries = Array.isArray(files) ? files : [];
            this.fileState = 'ready';
            this.render();
        } catch (err) {
            if (seq !== this.fileSeq) return;
            console.warn('[RClawSDK] failed to load Agent files:', err);
            this.fileState = 'error';
            this.render();
        }
    }

    private async loadFileAgents(): Promise<void> {
        if (this.fileAgentsLoading) return;
        this.fileAgentsLoading = true;
        this.render();
        try {
            const agents = await this.api.getAgents();
            this.fileAgents = Array.isArray(agents) ? agents : [];
            if (!this.fileAgents.some((a: any) => String(a.id) === this.fileAgentId)) {
                this.fileAgentId = this.fileAgents.length ? String(this.fileAgents[0].id) : '';
            }
        } catch (err) {
            console.warn('[RClawSDK] failed to load agents for workspace files:', err);
            this.fileAgents = [];
        } finally {
            this.fileAgentsLoading = false;
        }
        if (this.fileSource === 'agent') {
            if (this.fileAgentId) await this.loadFiles(this.filePath || 'media');
            else this.render();
        }
    }

    private async previewFile(path: string): Promise<void> {
        if (this.fileSource === 'agent') {
            await this.previewAgentFile(path);
            return;
        }
        if (!this.selectedId || !path) return;
        const seq = ++this.previewSeq;
        this.previewPath = path;
        this.preview = null;
        this.previewState = 'loading';
        this.previewErrorKey = '';
        this.render();
        try {
            const data = await this.api.getProjectFileContent(this.selectedId, path, this.activeAgentId);
            if (seq !== this.previewSeq) return;
            this.preview = data;
            this.previewState = 'ready';
            this.render();
            this.openOriginalFilePreview();
        } catch (err: any) {
            if (seq !== this.previewSeq) return;
            console.warn('[RClawSDK] failed to preview Project file:', err);
            this.previewErrorKey = String(err?.code || '') === 'PROJECT_FILE_TOO_LARGE'
                ? 'projectWorkspace.files.tooLarge'
                : 'projectWorkspace.files.previewFailed';
            this.previewState = 'error';
            this.render();
        }
    }

    private async previewAgentFile(path: string): Promise<void> {
        if (!this.fileAgentId || !path) return;
        const seq = ++this.previewSeq;
        this.previewPath = path;
        this.preview = null;
        this.previewState = 'loading';
        this.previewErrorKey = '';
        this.render();
        const contentType = this.contentTypeFromName(path);
        try {
            if (this.isTextContentType(contentType)) {
                const text = await this.api.readFile(this.fileAgentId, path);
                if (seq !== this.previewSeq) return;
                this.preview = {
                    filename: path,
                    contentType: 'text/plain',
                    size: new TextEncoder().encode(text).length,
                    base64: this.encodeBase64Utf8(text),
                };
            } else {
                const filename = path.split('/').pop() || path;
                const data = await this.api.getMedia(this.fileAgentId, filename);
                if (seq !== this.previewSeq) return;
                this.preview = {
                    filename: path,
                    contentType: data?.contentType || contentType,
                    size: data?.size || 0,
                    base64: data?.base64 || '',
                };
            }
            this.previewState = 'ready';
            this.render();
            this.openOriginalFilePreview();
        } catch (err) {
            if (seq !== this.previewSeq) return;
            console.warn('[RClawSDK] failed to preview Agent file:', err);
            this.previewErrorKey = 'projectWorkspace.files.previewFailed';
            this.previewState = 'error';
            this.render();
        }
    }

    /** 文件 tab 的预览复用聊天记录点文件时的同一套 app-viewer（docx/xlsx/pptx/pdf…）。 */
    private openOriginalFilePreview(): boolean {
        const open = (window as any).__rclawOpenMediaViewer;
        const base64 = String(this.preview?.base64 || '');
        if (typeof open !== 'function' || !base64) return false;
        const name = String(this.preview?.filename || this.previewPath || '');
        const type = String(this.preview?.contentType || 'application/octet-stream');
        try {
            open(name, 'data:' + type + ';base64,' + base64);
            return true;
        } catch (err) {
            console.warn('[RClawSDK] original file viewer failed:', err);
            return false;
        }
    }

    private normalizeBrowserUrl(raw: string): string | null {
        const trimmed = String(raw || '').trim();
        if (!trimmed) return null;
        const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : 'https://' + trimmed;
        try {
            const parsed = new URL(candidate);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
            return parsed.toString();
        } catch { return null; }
    }

    private browserInvoke(command: Record<string, any>): Promise<any> {
        if (typeof window === 'undefined' || !window.parent || window.parent === window) {
            return Promise.reject(new Error('workspace browser bridge is unavailable'));
        }
        const requestId = 'rclaw-pw-browser-' + Date.now() + '-' + (++this.nativeSeq);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.nativePending.delete(requestId);
                reject(new Error('workspace browser bridge timeout'));
            }, 10000);
            this.nativePending.set(requestId, { resolve, reject, timer });
            window.parent.postMessage({
                type: 'workspace-browser-command',
                requestId,
                payload: command,
            }, '*');
        });
    }

    private onNativeMessage(event: MessageEvent): void {
        if (window.parent && event.source !== window.parent) return;
        const data = event.data || {};
        if (data.type === 'workspace-browser-event') {
            this.onBrowserNativeEvent(data.payload || {});
            return;
        }
        if (data.type !== 'workspace-browser-response') return;
        const pending = this.nativePending.get(String(data.requestId || ''));
        if (!pending) return;
        this.nativePending.delete(String(data.requestId || ''));
        clearTimeout(pending.timer);
        const result = data.result || {};
        if (result.ok === false) pending.reject(new Error(String(result.error || 'workspace browser command failed')));
        else pending.resolve(result.data ?? null);
    }

    /** 原生 WebView 的页面标题 / 页面地址 / 加载事件（Rust 发出，壳转发）。 */
    private onBrowserNativeEvent(payload: any): void {
        const kind = String(payload?.kind || '');
        const tabId = String(payload?.tabId || '');
        if (!kind || !tabId) return;
        const tab = this.browserTabs.find((t) => t.id === tabId);
        if (!tab) return;
        const active = this.activeTab === 'browser' && this.activeBrowserTabId === tabId;
        if (kind === 'title') {
            const title = String(payload?.title || '').trim();
            if (!title) return;
            tab.title = title;
            if (active && (document.activeElement as HTMLElement | null)?.id !== 'rclawPwBrowserUrl') this.render();
            return;
        }
        if (kind === 'page-load-started' || kind === 'page-load-finished') {
            const url = String(payload?.url || '');
            if (/^https?:/i.test(url)) {
                tab.url = url;
                if (active) {
                    this.browserUrl = url;
                    if ((document.activeElement as HTMLElement | null)?.id !== 'rclawPwBrowserUrl') this.browserInput = url;
                }
            }
            if (active) {
                this.rememberBrowserTab();
                if ((document.activeElement as HTMLElement | null)?.id !== 'rclawPwBrowserUrl') this.render();
            }
        }
    }

    private browserHostRect(): { x: number; y: number; width: number; height: number; viewportWidth: number; viewportHeight: number } | null {
        const host = this.overlay?.querySelector('#rclawPwBrowserHost') as HTMLElement | null;
        if (!host) return null;
        const r = host.getBoundingClientRect();
        if (r.width < 20 || r.height < 20) return null;
        return {
            x: Math.round(r.left * 100) / 100,
            y: Math.round(r.top * 100) / 100,
            width: Math.round(r.width * 100) / 100,
            height: Math.round(r.height * 100) / 100,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
        };
    }

    private boundsKeyOf(b: { x: number; y: number; width: number; height: number }): string {
        return [b.x, b.y, b.width, b.height].join(',');
    }

    private scheduleBrowserBounds(): void {
        if (this.boundsTimer) clearTimeout(this.boundsTimer);
        this.boundsTimer = setTimeout(() => {
            this.boundsTimer = null;
            void this.syncBrowserBounds();
        }, 60);
    }

    private async syncBrowserBounds(): Promise<void> {
        if (!this.openState || this.activeTab !== 'browser' || this.browserMode !== 'native' || !this.browserUrl) return;
        const tabId = this.activeBrowserTabId;
        if (!tabId) return;
        const b = this.browserHostRect();
        if (!b) return;
        const key = this.boundsKeyOf(b);
        if (key === this.boundsKey) return;
        this.boundsKey = key;
        try {
            await this.browserInvoke({ cmd: 'bounds', tabId, ...b });
        } catch (err) {
            console.warn('[RClawSDK] native browser bounds failed, fallback to iframe:', err);
            this.switchBrowserToFallback();
        }
    }

    private switchBrowserToFallback(): void {
        if (this.browserMode === 'fallback') return;
        this.boundsKey = '';
        this.browserMode = 'fallback';
        this.browserState = 'ready';
        this.browserErrorKey = 'projectWorkspace.browser.nativeFailed';
        this.rememberBrowserTab();
        this.render();
    }

    private submitBrowserUrl(raw: string): void {
        const url = this.normalizeBrowserUrl(raw);
        if (!url) {
            if (this.browserMode === 'native') {
                void this.browserInvoke({ cmd: 'hide' }).catch(() => { /* best effort */ });
            }
            this.browserMode = null;
            this.boundsKey = '';
            this.browserErrorKey = 'projectWorkspace.browser.invalidUrl';
            this.browserState = 'error';
            this.render();
            return;
        }
        const wasFallback = this.browserMode === 'fallback'
            || this.browserErrorKey === 'projectWorkspace.browser.nativeFailed';
        this.browserInput = url;
        this.browserUrl = url;
        this.boundsKey = '';
        this.browserErrorKey = '';
        const curTab = this.activeBrowserTab();
        if (curTab) curTab.title = this.browserTabTitle(url);
        this.rememberBrowserTab();
        if (wasFallback) {
            this.browserMode = 'fallback';
            this.browserState = 'ready';
            this.render();
            return;
        }
        this.browserMode = null;
        this.browserState = 'loading';
        this.render();
        void this.startBrowserView();
    }

    private browserBackgroundColor(): [number, number, number, number] {
        const read = (el: Element | null): [number, number, number, number] | null => {
            if (!el) return null;
            const raw = getComputedStyle(el).backgroundColor || '';
            const m = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/);
            if (!m) return null;
            const a = m[4] === undefined ? 255 : Math.round(Number(m[4]) * 255);
            return [Number(m[1]), Number(m[2]), Number(m[3]), Math.max(0, Math.min(255, a))];
        };
        const bodyColor = read(document.body);
        if (bodyColor && bodyColor[3] > 0) return bodyColor;
        const appColor = read(document.getElementById('app'));
        if (appColor && appColor[3] > 0) return appColor;
        const htmlColor = read(document.documentElement);
        if (htmlColor && htmlColor[3] > 0) return htmlColor;
        return [250, 250, 252, 255];
    }

    private async startBrowserView(navigate: boolean = true): Promise<void> {
        const url = this.browserUrl;
        const tabId = this.activeBrowserTabId;
        if (!url || !tabId) return;
        const b = this.browserHostRect();
        if (!b) {
            this.browserState = 'error';
            this.browserErrorKey = 'projectWorkspace.browser.failed';
            this.render();
            return;
        }
        try {
            const command: Record<string, any> = {
                cmd: 'show', tabId, ...b, backgroundColor: this.browserBackgroundColor(),
            };
            if (navigate) command.url = url;
            await this.browserInvoke(command);
            // 成功只按“还是这个 tab 的当前激活页”判定；不要用 URL 相等，
            // 因为页面 load 事件/重定向可能已经把 browserUrl 改成最终地址。
            if (this.activeTab !== 'browser' || this.activeBrowserTabId !== tabId) {
                void this.browserInvoke({ cmd: 'hide', tabId }).catch(() => { /* best effort */ });
                return;
            }
            this.browserMode = 'native';
            this.browserState = 'ready';
            this.browserErrorKey = '';
            this.boundsKey = this.boundsKeyOf(b);
            this.rememberBrowserTab();
            this.render();
        } catch (err) {
            console.warn('[RClawSDK] native browser unavailable, using iframe fallback:', err);
            if (this.activeTab !== 'browser' || this.activeBrowserTabId !== tabId) return;
            this.switchBrowserToFallback();
        }
    }

    private async browserAction(action: 'back' | 'forward' | 'reload'): Promise<void> {
        if (this.browserMode === 'native') {
            try {
                await this.browserInvoke({ cmd: action, tabId: this.activeBrowserTabId });
                this.rememberBrowserTab();
            } catch (err) {
                console.warn('[RClawSDK] native browser navigation failed:', err);
            }
            return;
        }
        if (this.browserMode === 'fallback' && action === 'reload') {
            const frame = this.overlay?.querySelector('#rclawPwBrowserFrame') as HTMLIFrameElement | null;
            if (frame) frame.src = frame.src;
        }
    }

    private hideNativeBrowser(): void {
        this.boundsKey = '';
        // 每个浏览器 tab 现在是独立的原生 WebView；离开浏览器/关闭工作区时
        // 必须把所有 tab 的 WebView 都隐藏，不能只关当前这一个。
        void this.browserInvoke({ cmd: 'hide' }).catch(() => { /* best effort */ });
    }

    private pickFileProject(projectId: string): void {
        if (!projectId || !this.projects.some((p) => String(p.id) === projectId)) return;
        this.fileProjectPickerOpen = false;
        this.fileQuery = '';
        this.selectedId = projectId;
        ++this.fileSeq;
        ++this.previewSeq;
        this.filePath = '';
        this.fileEntries = [];
        this.fileState = 'idle';
        this.preview = null;
        this.previewPath = '';
        this.previewState = 'idle';
        this.previewErrorKey = '';
        this.render();
        void this.loadFiles('');
    }

    private switchFileSource(source: 'project' | 'agent'): void {
        if (source === this.fileSource) {
            if (source === 'project') {
                this.fileProjectPickerOpen = true;
                void this.loadProjects();
            }
            return;
        }
        this.fileSource = source;
        this.fileProjectPickerOpen = source === 'project';
        this.fileQuery = '';
        this.filePath = source === 'agent' ? 'media' : '';
        ++this.fileSeq;
        ++this.previewSeq;
        this.fileEntries = [];
        this.fileState = 'idle';
        this.preview = null;
        this.previewPath = '';
        this.previewState = 'idle';
        this.previewErrorKey = '';
        this.overlay?.classList.add('is-phone-detail');
        this.render();
        if (source === 'agent') {
            this.fileAgentId = this.currentAgentFromTheme() || this.fileAgentId;
            if (this.fileAgentId) void this.loadFiles('media');
        } else {
            // 进入项目文件来源 = 打开项目选择页：每次进入都重新拉项目列表。
            void this.loadProjects();
        }
    }

    // ============================================================
    // 多标签：浏览器 tab / 文件（文档）tab
    // ============================================================

    private activeBrowserTab(): WorkspaceBrowserTab | null {
        return this.browserTabs.find((t) => t.id === this.activeBrowserTabId) || null;
    }

    private rememberBrowserTab(): void {
        if (this.activeTab !== 'browser') return;
        const t = this.activeBrowserTab();
        if (!t) return;
        t.input = this.browserInput;
        t.url = this.browserUrl;
        t.mode = this.browserMode;
        t.state = this.browserState;
        t.errorKey = this.browserErrorKey;
        t.boundsKey = this.boundsKey;
    }

    private browserTabTitle(url: string): string {
        try {
            const host = new URL(url).hostname;
            if (host) return host;
        } catch { /* ignore */ }
        return this.text.get('projectWorkspace.tab.browser');
    }

    private newBrowserTab(fromStart = false): void {
        if (this.isMobileWorkbench()) return;
        if (this.activeTab === 'browser') {
            this.rememberBrowserTab();
            this.hideNativeBrowser();
        }
        const id = 'browser-' + (++this.tabSeq);
        const tab: WorkspaceBrowserTab = {
            id,
            title: this.text.get('projectWorkspace.tab.browser'),
            input: '', url: '', mode: null, state: 'idle', errorKey: '', boundsKey: '',
        };
        this.browserTabs.push(tab);
        const key = 'browser:' + id;
        if (fromStart) {
            const startIdx = this.tabOrder.indexOf('start');
            if (startIdx >= 0) this.tabOrder.splice(startIdx, 1, key);
            else this.tabOrder.push(key);
        } else if (!this.tabOrder.includes(key)) {
            this.tabOrder.push(key);
        }
        this.activeTab = 'browser';
        this.activeBrowserTabId = id;
        this.browserInput = '';
        this.browserUrl = '';
        this.browserMode = null;
        this.browserState = 'idle';
        this.browserErrorKey = '';
        this.boundsKey = '';
        this.overlay?.classList.add('is-phone-detail');
        this.render();
    }

    private loadBrowserTabFields(t: WorkspaceBrowserTab): void {
        this.browserInput = t.input;
        this.browserUrl = t.url;
        this.browserMode = t.mode;
        this.browserState = t.state;
        this.browserErrorKey = t.errorKey;
        this.boundsKey = t.boundsKey;
    }

    /** 切/恢复标签：已有 native WebView 只 show 不重载；没创建过才 navigate。 */
    private resumeBrowserTabView(t: WorkspaceBrowserTab): void {
        if (!t.url) return;
        if (t.mode === 'native') void this.startBrowserView(false);
        else if (t.mode !== 'fallback') void this.startBrowserView(true);
    }

    private activateBrowserTab(id: string): void {
        if (id === this.activeBrowserTabId && this.activeTab === 'browser') return;
        if (this.activeTab === 'browser') {
            this.rememberBrowserTab();
            this.hideNativeBrowser();
        }
        const t = this.browserTabs.find((x) => x.id === id);
        if (!t) return;
        const key = 'browser:' + id;
        if (!this.tabOrder.includes(key)) this.tabOrder.push(key);
        this.activeTab = 'browser';
        this.activeBrowserTabId = id;
        this.loadBrowserTabFields(t);
        this.overlay?.classList.add('is-phone-detail');
        this.render();
        this.resumeBrowserTabView(t);
    }

    private activeDocTab(): WorkspaceDocTab | null {
        return this.docTabs.find((t) => t.id === this.activeDocTabId) || null;
    }

    private isMarkdownName(name: string): boolean {
        return /\.(md|markdown)$/i.test(String(name || ''));
    }

    private openDocTabForPath(path: string): void {
        if (!path) return;
        if (this.fileSource === 'agent' && !this.fileAgentId) {
            this.fileAgentId = this.currentAgentFromTheme() || this.fileAgentId;
        }
        const source = this.fileSource;
        const projectId = source === 'project' ? this.selectedId : '';
        const agentId = source === 'agent' ? this.fileAgentId : this.activeAgentId;
        if ((source === 'project' && !projectId) || (source === 'agent' && !agentId)) return;
        let tab = this.docTabs.find((t) =>
            t.source === source && t.path === path && t.projectId === projectId && t.agentId === agentId);
        if (!tab) {
            tab = {
                id: 'doc-' + (++this.tabSeq),
                source, path,
                name: path.split('/').pop() || path,
                projectId, agentId,
                data: null, state: 'idle', errorKey: '', view: 'rendered',
            };
            this.docTabs.push(tab);
        }
        this.activateDocTab(tab.id);
    }

    private activateDocTab(id: string): void {
        if (id === this.activeDocTabId && this.activeTab === 'doc') return;
        if (this.activeTab === 'browser') {
            this.rememberBrowserTab();
            this.hideNativeBrowser();
        }
        const tab = this.docTabs.find((x) => x.id === id);
        if (!tab) return;
        const key = 'doc:' + id;
        if (!this.tabOrder.includes(key)) this.tabOrder.push(key);
        this.activeTab = 'doc';
        this.activeDocTabId = id;
        this.previewPath = tab.path;
        this.overlay?.classList.add('is-phone-detail');
        void this.loadDocTab(tab);
    }

    private async loadDocTab(tab: WorkspaceDocTab): Promise<void> {
        const seq = (tab.seq || 0) + 1;
        tab.seq = seq;
        tab.state = 'loading';
        tab.errorKey = '';
        this.render();
        try {
            let data: any;
            if (tab.source === 'project') {
                data = await this.api.getProjectFileContent(tab.projectId, tab.path, tab.agentId || this.activeAgentId);
            } else {
                const contentType = this.contentTypeFromName(tab.path);
                if (this.isTextContentType(contentType)) {
                    const text = await this.api.readFile(tab.agentId, tab.path);
                    if (seq !== tab.seq) return;
                    data = {
                        filename: tab.path,
                        contentType,
                        size: new TextEncoder().encode(text).length,
                        base64: this.encodeBase64Utf8(text),
                    };
                } else {
                    const filename = tab.path.split('/').pop() || tab.path;
                    const media = await this.api.getMedia(tab.agentId, filename);
                    if (seq !== tab.seq) return;
                    data = {
                        filename: tab.path,
                        contentType: media?.contentType || contentType,
                        size: media?.size || 0,
                        base64: media?.base64 || '',
                    };
                }
            }
            if (seq !== tab.seq) return;
            tab.data = data;
            tab.state = 'ready';
            tab.errorKey = '';
            tab.text = undefined;
            tab.html = undefined;
            if (this.isMarkdownName(tab.name)) {
                const text = this.decodeBase64Utf8(String(data?.base64 || ''));
                tab.text = text;
                try { tab.html = await sdkMd.render(text); }
                catch (e) { tab.html = '<pre class="rclaw-pw-code">' + this.esc(text) + '</pre>'; }
                if (seq !== tab.seq) return;
            }
            this.render();
        } catch (err: any) {
            if (seq !== tab.seq) return;
            tab.state = 'error';
            tab.errorKey = String(err?.code || '') === 'PROJECT_FILE_TOO_LARGE'
                ? 'projectWorkspace.files.tooLarge'
                : 'projectWorkspace.files.previewFailed';
            this.render();
        }
    }

    private saveActiveDoc(): void {
        const tab = this.activeDocTab();
        if (!tab || tab.state !== 'ready') return;
        const base64 = String(tab.data?.base64 || '');
        if (!base64) return;
        try {
            window.parent.postMessage({
                type: 'download-file',
                payload: { base64, fileName: tab.name },
            }, '*');
        } catch (err) {
            console.warn('[RClawSDK] failed to request workbench file save:', err);
        }
    }

    private renderDocTab(): string {
        const tab = this.activeDocTab();
        if (!tab) {
            return '<div class="rclaw-pw-state"><div class="rclaw-pw-state-title">' + this.esc(this.text.get('projectWorkspace.files.previewEmpty')) + '</div></div>';
        }
        const md = this.isMarkdownName(tab.name);
        let body = '';
        if (tab.state === 'loading' || tab.state === 'idle') {
            body = '<div class="rclaw-pw-file-empty"><span class="rclaw-pw-loading">' + this.esc(this.text.get('projectWorkspace.files.previewLoading')) + '</span></div>';
        } else if (tab.state === 'error') {
            body = '<div class="rclaw-pw-file-empty">' + this.esc(this.text.get(tab.errorKey || 'projectWorkspace.files.previewFailed')) + '</div>';
        } else if (md && tab.view === 'source') {
            body = '<pre class="rclaw-pw-code">' + this.esc(tab.text || '') + '</pre>';
        } else if (md && tab.view === 'rendered') {
            body = '<div class="rclaw-pw-doc-html hv-viewer-md rclaw-md">' + (tab.html || '') + '</div>';
        } else if (this.isMarkdownName(tab.name)) {
            body = '';
        } else {
            body = '<div id="rclawPwDocHost" class="rclaw-pw-doc-host"></div>';
        }
        const toggle = md
            ? '<button type="button" class="rclaw-pw-doc-mode" data-pw-action="toggleDocSource">' + this.esc(this.text.get(tab.view === 'rendered' ? 'projectWorkspace.files.sourceMode' : 'projectWorkspace.files.renderedMode')) + '</button>'
            : '';
        const ext = (tab.name.split('.').pop() || '').toUpperCase();
        const source = this.text.get(tab.source === 'project' ? 'projectWorkspace.files.source.project' : 'projectWorkspace.files.source.agent');
        const size = Number(tab.data?.size || 0) > 0 ? this.formatSize(tab.data?.size) : '';
        const isImage = /^(jpg|jpeg|png|gif|webp|bmp|svg)$/i.test(tab.name.split('.').pop() || '');
        const canSave = tab.state === 'ready' && !!String(tab.data?.base64 || '');
        const saveLabel = this.text.get('projectWorkspace.files.save');
        const save = '<button type="button" class="rclaw-pw-doc-save" data-pw-action="saveDoc"' + (canSave ? '' : ' disabled') +
            ' aria-label="' + this.esc(saveLabel) + '" title="' + this.esc(saveLabel) + '">' + ICON_SAVE + '<span>' + this.esc(saveLabel) + '</span></button>';
        return '<div class="rclaw-pw-doc">'
            + '<header class="rclaw-pw-doc-head">'
            + '<span class="rclaw-pw-doc-ico" aria-hidden="true">' + dshFileIcon(tab.name, 24) + '<span class="rclaw-pw-doc-ext">' + this.esc(ext || 'FILE') + '</span></span>'
            + '<div class="rclaw-pw-doc-heading"><div class="rclaw-pw-doc-name" title="' + this.esc(tab.path) + '">' + this.esc(tab.name) + '</div>'
            + '<div class="rclaw-pw-doc-meta"><span class="rclaw-pw-doc-source">' + this.esc(source) + '</span>'
            + '<span class="rclaw-pw-doc-path" title="' + this.esc(tab.path) + '">' + this.esc(tab.path) + '</span>'
            + (size ? '<span class="rclaw-pw-doc-size">' + this.esc(size) + '</span>' : '') + '</div></div>'
            + '<div class="rclaw-pw-doc-actions">' + toggle + save + this.refreshButton('refreshDoc', tab.state === 'loading') + '</div>'
            + '</header>'
            + '<div class="rclaw-pw-doc-body' + (md ? ' is-markdown' : '') + (isImage ? ' is-image' : '') + '" id="rclawPwDocBody">' + body + '</div>'
            + '</div>';
    }

    private hydrateDocBody(): void {
        if (this.activeTab !== 'doc') return;
        const tab = this.activeDocTab();
        if (!tab || tab.state !== 'ready' || !tab.data) return;
        if (this.isMarkdownName(tab.name)) return;
        const host = document.getElementById('rclawPwDocHost') as HTMLElement | null;
        if (!host) return;
        const extRaw = (tab.name.split('.').pop() || '').toLowerCase();
        const ext = extRaw === 'markdown' ? 'md' : extRaw;
        const type = String(tab.data.contentType || this.contentTypeFromName(tab.name));
        const b64 = String(tab.data.base64 || '');
        const url = 'data:' + type + ';base64,' + b64;
        const bridge = (window as any).__rclawFileRenderers || {};
        const call = (name: string, ...args: any[]) => {
            const fn = bridge[name];
            if (typeof fn !== 'function') return false;
            try { fn(...args); return true; } catch (e) { console.warn('[RClawSDK] file renderer failed:', name, e); return false; }
        };
        const image = /^(jpg|jpeg|png|gif|webp|bmp|svg)$/.test(ext);
        const video = /^(mp4|webm|mov|m4v|mkv|avi)$/.test(ext);
        const audio = /^(mp3|wav|m4a|aac|ogg|flac)$/.test(ext);
        const code = /^(ts|tsx|js|jsx|mjs|py|go|rs|java|kt|swift|c|h|cpp|sh|sql|html?|css|xml|vue|rb|php|lua|dart|scala|pl|r)$/.test(ext);
        const text = /^(txt|log|json|ya?ml|toml|ini|csv|tsv)$/.test(ext);
        let ok = false;
        if (image) ok = call('renderImageInto', host, url);
        else if (video) ok = call('renderVideoInto', host, url);
        else if (audio) ok = call('renderAudioInto', host, url);
        else if (ext === 'pdf') ok = call('renderPdfInto', host, url);
        else if (ext === 'docx' || ext === 'doc') ok = call('renderDocxInto', host, url);
        else if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') ok = call('renderXlsxInto', host, url);
        else if (ext === 'pptx' || ext === 'ppt') ok = call('renderPptxInto', host, url);
        else if (text || code) ok = call('renderCodeInto', host, url, ext);
        if (!ok) host.innerHTML = '<div class="rclaw-pw-file-empty">' + this.esc(this.text.get('projectWorkspace.files.binary')) + '</div>';
    }

    private closeWorkbenchTab(key: string): void {
        if (!key || key === 'start') return;
        const idx = this.tabOrder.indexOf(key);
        if (idx < 0) return;
        const active = this.activeTabKey() === key;
        if (key.startsWith('browser:')) {
            const id = key.slice(8);
            if (active) this.hideNativeBrowser();
            void this.browserInvoke({ cmd: 'close', tabId: id }).catch(() => { /* best effort */ });
            this.browserTabs = this.browserTabs.filter((t) => t.id !== id);
            if (this.activeBrowserTabId === id) this.activeBrowserTabId = '';
            if (active) {
                this.browserInput = ''; this.browserUrl = ''; this.browserMode = null;
                this.browserState = 'idle'; this.browserErrorKey = ''; this.boundsKey = '';
            }
        } else if (key.startsWith('doc:')) {
            const id = key.slice(4);
            this.docTabs = this.docTabs.filter((t) => t.id !== id);
            if (this.activeDocTabId === id) this.activeDocTabId = '';
        } else if (key.startsWith('project:')) {
            const id = key.slice(8);
            this.projectTabs = this.projectTabs.filter((t) => t.id !== id);
            if (this.activeProjectTabId === id) this.activeProjectTabId = '';
        }
        this.tabOrder.splice(idx, 1);
        if (!this.tabOrder.length) this.tabOrder.push('start');
        if (!active) { this.render(); return; }
        const nextKey = this.tabOrder[Math.min(idx, this.tabOrder.length - 1)] || 'start';
        this.activateTabKey(nextKey);
    }

    private activateTabKey(key: string): void {
        if (!key) return;
        if (key === 'start') { this.activateStartTab(); return; }
        if (key === 'projects' || key === 'files' || key === 'schedule') {
            this.switchTab(key);
            return;
        }
        if (key.startsWith('project:')) { this.activateProjectTab(key.slice(8)); return; }
        if (key.startsWith('doc:')) { this.activateDocTab(key.slice(4)); return; }
        if (key.startsWith('browser:')) { this.activateBrowserTab(key.slice(8)); return; }
    }

    private switchTab(tab: 'projects' | 'files' | 'schedule'): void {
        if (tab === this.activeTab) return;
        if (this.activeTab === 'browser') {
            this.rememberBrowserTab();
            this.hideNativeBrowser();
        }
        this.activeTab = tab;
        this.overlay?.classList.add('is-phone-detail');
        if (tab === 'files') {
            if (this.fileSource === 'project' && (this.fileProjectPickerOpen || !this.selectedId)) {
                if (this.listState !== 'loading') void this.loadProjects();
            } else {
                this.ensureFilesLoaded(true);
            }
        } else if (tab === 'schedule') {
            if (this.scheduleState !== 'loading') void this.loadSchedule();
        } else if (tab === 'projects') {
            if (this.listState !== 'loading') void this.loadProjects();
        }
        this.render();
    }

    private activateStartTab(): void {
        if (this.activeTab === 'browser') {
            this.rememberBrowserTab();
            this.hideNativeBrowser();
        }
        this.activeTab = 'start';
        this.render();
    }

    private newStartTab(): void {
        if (!this.tabOrder.includes('start')) this.tabOrder.push('start');
        this.activateStartTab();
    }

    private openStartEntry(kind: string): void {
        if (this.activeTab !== 'start') return;
        if (kind === 'browser') {
            if (this.isMobileWorkbench()) return;
            this.newBrowserTab(true);
            return;
        }
        if (kind !== 'projects' && kind !== 'files' && kind !== 'schedule') return;
        const existing = this.tabOrder.includes(kind);
        const idx = this.tabOrder.indexOf('start');
        if (existing) {
            if (idx >= 0) this.tabOrder.splice(idx, 1);
            this.switchTab(kind);
            return;
        }
        if (idx >= 0) this.tabOrder.splice(idx, 1, kind);
        else this.tabOrder.push(kind);
        this.switchTab(kind);
    }

    private activateProjectTab(id: string): void {
        const tab = this.projectTabs.find((t) => t.id === id);
        if (!tab) return;
        if (this.activeTab === 'browser') {
            this.rememberBrowserTab();
            this.hideNativeBrowser();
        }
        if (this.selectedId !== tab.projectId && this.fileSource === 'project') {
            ++this.fileSeq;
            this.filesProjectId = '';
            this.filePath = '';
            this.fileEntries = [];
            this.fileState = 'idle';
            this.preview = null;
            this.previewPath = '';
            this.previewState = 'idle';
            this.previewErrorKey = '';
        }
        this.activeTab = 'project';
        this.activeProjectTabId = id;
        this.selectedId = tab.projectId;
        this.fileProjectPickerOpen = false;
        if (this.detailProjectId !== tab.projectId) this.detail = null;
        void this.loadDetail(tab.projectId);
    }

    private openProjectTab(projectId: string): void {
        if (!projectId) return;
        let tab = this.projectTabs.find((t) => t.projectId === projectId);
        if (!tab) {
            const project = this.projects.find((p) => String(p.id) === projectId);
            tab = { id: 'project-' + (++this.tabSeq), projectId, name: String(project?.name || projectId) };
            this.projectTabs.push(tab);
            const key = 'project:' + tab.id;
            if (!this.tabOrder.includes(key)) this.tabOrder.push(key);
        }
        this.activateProjectTab(tab.id);
    }

    private selectProject(projectId: string): void {
        this.openProjectTab(projectId);
    }

    private onInput(event: Event): void {
        const target = event.target as HTMLInputElement | null;
        if (!target) return;
        if (target.id === 'rclawPwBrowserUrl') {
            this.browserInput = target.value || '';
            return;
        }
        if (target.id === 'rclawPwSearch') {
            this.query = target.value || '';
            const list = this.overlay?.querySelector('#rclawPwList');
            if (list) list.innerHTML = this.listHtml();
            return;
        }
        if (target.id === 'rclawPwPickerSearch') {
            this.query = target.value || '';
            const list = this.overlay?.querySelector('#rclawPwFileProjectList');
            if (list) list.innerHTML = this.renderFileProjectRows();
            return;
        }
        if (target.id === 'rclawPwFileSearch') {
            this.fileQuery = target.value || '';
            const list = this.overlay?.querySelector('#rclawPwFileList');
            if (list) list.innerHTML = this.renderFileList();
        }
    }

    private onChange(event: Event): void {
        const target = event.target as HTMLSelectElement | null;
        if (!target || target.id !== 'rclawPwAgentSelect') return;
        const id = target.value || '';
        if (!id || id === this.fileAgentId) return;
        this.fileAgentId = id;
        this.fileQuery = '';
        this.filePath = 'media';
        ++this.fileSeq;
        ++this.previewSeq;
        this.fileEntries = [];
        this.fileState = 'idle';
        this.preview = null;
        this.previewPath = '';
        this.previewState = 'idle';
        this.previewErrorKey = '';
        void this.loadFiles('media');
    }

    private onClick(event: Event): void {
        const target = event.target as HTMLElement | null;
        if (!target || typeof target.closest !== 'function') return;
        if (target === this.deleteModal) {
            if (this.deleteTarget && !this.deleteBusy) {
                this.deleteTarget = null;
                this.deleteError = false;
                this.renderDeleteDialog();
            }
            return;
        }
        if (target === this.overlay) { this.close(); return; }
        const closeTabEl = target.closest('[data-pw-tab-close]') as HTMLElement | null;
        if (closeTabEl) {
            const key = closeTabEl.getAttribute('data-pw-tab-close') || '';
            if (key) this.closeWorkbenchTab(key);
            return;
        }
        const tabEl = target.closest('[data-pw-tab]') as HTMLElement | null;
        if (tabEl) {
            const tab = tabEl.getAttribute('data-pw-tab') || '';
            if (tab === 'start') this.activateStartTab();
            else if (tab === 'projects' || tab === 'files' || tab === 'schedule') this.switchTab(tab);
            else if (tab.startsWith('project:')) this.activateProjectTab(tab.slice(8));
            else if (tab.startsWith('browser:')) this.activateBrowserTab(tab.slice(8));
            else if (tab.startsWith('doc:')) this.activateDocTab(tab.slice(4));
            return;
        }
        const actionEl = target.closest('[data-pw-action]') as HTMLElement | null;
        if (!actionEl) return;
        const action = actionEl.getAttribute('data-pw-action');
        if (action === 'deleteProject') {
            const projectId = actionEl.getAttribute('data-project-id') || this.selectedId;
            const project = this.projects.find((p) => String(p.id) === projectId)
                || (this.detail?.project && String(this.detail.project.id) === projectId ? this.detail.project : null);
            if (!projectId || !project || !this.activeAgentId) return;
            this.deleteTarget = {
                projectId,
                name: String(project.name || ''),
                agentId: this.activeAgentId,
            };
            this.deleteBusy = false;
            this.deleteError = false;
            this.render();
            const cancel = this.deleteModal?.querySelector('[data-pw-action="cancelDeleteProject"]') as HTMLElement | null;
            cancel?.focus();
            return;
        }
        if (action === 'cancelDeleteProject') {
            if (!this.deleteBusy) {
                this.deleteTarget = null;
                this.deleteError = false;
                this.render();
            }
            return;
        }
        if (action === 'confirmDeleteProject') {
            void this.confirmDeleteProject();
            return;
        }
        if (action === 'newTab') { this.newStartTab(); return; }
        if (action === 'startEntry') { this.openStartEntry(actionEl.getAttribute('data-pw-entry') || ''); return; }
        if (action === 'filterSchedule') {
            const filter = actionEl.getAttribute('data-schedule-filter') || '';
            if (filter === 'all' || filter === 'active' || filter === 'paused' || filter === 'completed') this.scheduleFilter = filter;
            // 筛选也要重新拉一次任务，避免显示旧的/别的端改过的数据。
            void this.loadSchedule();
            return;
        }
        if (action === 'toggleScheduleSort') {
            this.scheduleSort = this.scheduleSort === 'asc' ? 'desc' : 'asc';
            this.render();
            return;
        }
        if (action === 'refreshSchedule') { void this.loadSchedule(); return; }
        if (action === 'retrySchedule') { void this.loadSchedule(); return; }
        if (action === 'refreshProjects') { void this.loadProjects(); return; }
        if (action === 'refreshDetail') {
            const tab = this.activeProjectTab();
            if (tab) void this.loadDetail(tab.projectId);
            return;
        }
        if (action === 'refreshFiles') {
            if (this.fileSource === 'project' && (this.fileProjectPickerOpen || !this.selectedId)) void this.loadProjects();
            else void this.loadFiles(this.filePath || (this.fileSource === 'agent' ? 'media' : ''));
            return;
        }
        if (action === 'newBrowserTab') { this.newBrowserTab(); return; }
        if (action === 'toggleList') {
            this.listCollapsed = !this.listCollapsed;
            this.render();
            return;
        }
        if (action === 'toggleDocSource') {
            const tab = this.activeDocTab();
            if (tab && this.isMarkdownName(tab.name)) {
                tab.view = tab.view === 'rendered' ? 'source' : 'rendered';
                this.render();
            }
            return;
        }
        if (action === 'refreshDoc') {
            const tab = this.activeDocTab();
            if (tab) void this.loadDocTab(tab);
            return;
        }
        if (action === 'saveDoc') { this.saveActiveDoc(); return; }
        if (action === 'fileSource') {
            const source = actionEl.getAttribute('data-source');
            if (source === 'project' || source === 'agent') this.switchFileSource(source);
            return;
        }
        if (action === 'close') { this.close(); return; }
        if (action === 'toggleFullscreen') {
            this.browserFullscreen = !this.browserFullscreen;
            this.boundsKey = '';
            this.render();
            return;
        }
        if (action === 'refresh') {
            if (this.activeTab === 'files') void this.loadFiles(this.filePath);
            else if (this.activeTab === 'browser') void this.browserAction('reload');
            else if (this.activeTab === 'doc') { const tab = this.activeDocTab(); if (tab) void this.loadDocTab(tab); }
            else void this.loadProjects();
            return;
        }
        if (action === 'browserBack') { void this.browserAction('back'); return; }
        if (action === 'browserForward') { void this.browserAction('forward'); return; }
        if (action === 'browserReload') { void this.browserAction('reload'); return; }
        if (action === 'browserOpen') {
            const input = this.overlay?.querySelector('#rclawPwBrowserUrl') as HTMLInputElement | null;
            const value = input?.value || this.browserInput;
            this.browserInput = value;
            this.submitBrowserUrl(value);
            return;
        }
        if (action === 'browserExternal') {
            if (this.browserUrl) {
                try { window.parent.postMessage({ type: 'open-url', payload: { url: this.browserUrl } }, '*'); } catch { /* ignore */ }
            }
            return;
        }
        if (action === 'retryList') { void this.loadProjects(); return; }
        if (action === 'retryFiles') { void this.loadFiles(this.filePath); return; }
        if (action === 'retryDetail') {
            const tab = this.activeProjectTab();
            if (tab) void this.loadDetail(tab.projectId);
            return;
        }
        if (action === 'showFileProjects') { this.fileProjectPickerOpen = true; void this.loadProjects(); return; }
        if (action === 'pickFileProject') {
            this.pickFileProject(actionEl.getAttribute('data-project-id') || '');
            return;
        }
        if (action === 'openDir') {
            this.fileQuery = '';
            void this.loadFiles(actionEl.getAttribute('data-pw-path') || '');
            return;
        }
        if (action === 'openFile') {
            this.openDocTabForPath(actionEl.getAttribute('data-pw-path') || '');
            return;
        }
        if (action === 'select') {
            const id = actionEl.getAttribute('data-project-id') || '';
            this.selectProject(id);
        }
    }
}

export default ProjectWorkspace;
