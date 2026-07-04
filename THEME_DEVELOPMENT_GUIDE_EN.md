# RClaw Theme Development Guide

> Based on the `default` theme, covering the full SDK API index, complete Agent registration process analysis, and theme development specifications.
> SDK Version: 1.0.0 | Theme Version: 2.0.0

---

## Table of Contents

1. [Overview](#1-overview)
2. [Theme Directory Structure](#2-theme-directory-structure)
3. [manifest.json Configuration Specification](#3-manifestjson-configuration-specification)
4. [SDK Full API Index](#4-sdk-full-api-index)
5. [Agent Registration Full Process](#5-agent-registration-full-process)
6. [State Management Mechanism](#6-state-management-mechanism)
7. [Core Component Description](#7-core-component-description)
8. [Unused but Available APIs](#8-unused-but-available-apis)
9. [Theme Development Specification](#9-theme-development-specification)

---

## 1. Overview

RClaw's frontend adopts a **Theme** architecture. Each theme is a folder containing HTML templates, CSS styles, JavaScript logic, and a `manifest.json` manifest file. When the application starts, the Connector communicates with the frontend via postMessage, and the frontend accesses backend capabilities (API, WebSocket, file system, etc.) through RClawSDK.

**Theme Loading Flow:**

```
index.html loads SDK (rclaw-sdk.js)
    ↓
SDK initialization complete → window.__rclaw_sdk_ready__ = true
    ↓
Load manifest.json → parse manifest
    ↓
loadAll() loads all CSS / JS / HTML components
    ↓
main.js executes → create App instance → check if Agent exists → enter corresponding view
```

---

## 2. Theme Directory Structure

```
default/
├── manifest.json                  # Resource manifest (required)
├── index.html                    # Entry HTML (required)
│
├── assets/                       # Static resources (CDN/theme icons, etc.)
│   └── icon/
│       └── icon.png
│
├── css/                         # Style files
│   ├── base/
│   │   ├── variables.css       # CSS variables (colors/fonts/spacing, etc.)
│   │   ├── globals.css         # Global reset styles
│   │   ├── animations.css       # Keyframe animations
│   │   └── layout.css          # Layout foundation
│   ├── components/              # Component styles
│   │   ├── Modal.css
│   │   ├── Toast.css
│   │   ├── ChatArea.css
│   │   ├── HasAgentView.css
│   │   ├── CreateAgentWizard.css
│   │   └── ...
│   └── main.css                # Main style entry
│
├── js/                         # JavaScript logic
│   ├── lib/
│   │   ├── state.js            # State manager (required)
│   │   ├── utils.js            # Utility functions
│   │   ├── pinyin.js           # Pinyin conversion
│   │   └── ui.js               # UI utilities (showOverlay/showToast, etc.)
│   ├── wizard/                 # Create Agent wizard module
│   │   ├── wizard-shared.js    # Shared data / config builder / save logic
│   │   ├── wizard-main.js      # Main dispatcher: step switching / button events / registration calls
│   │   ├── step0-skin.js       # Skin selection
│   │   ├── step1-name.js        # Name + JID input
│   │   ├── step2-identity.js    # Identity settings (CLAUDE.md)
│   │   ├── step3-soul.js        # Soul (SOUL.md)
│   │   ├── step4-rules.js       # Rules (RULES.md)
│   │   ├── step5-memory.js      # Long-term memory (MEMORY.md)
│   │   ├── step6-brain.js       # Model config + connection test
│   │   └── step7-awaken.js      # Awakening animation + registration request
│   ├── app/                    # Main application module
│   │   ├── app-core.js         # App lifecycle / view switching / data initialization
│   │   ├── app-agent.js        # Agent switching / dropdown list / avatar loading
│   │   ├── app-chat.js         # Message rendering / WebSocket reception / history loading
│   │   ├── app-sessions.js     # Session list
│   │   ├── app-tasks.js        # Task list
│   │   ├── app-stats.js        # Statistics data
│   │   ├── app-desktop.js      # File browser
│   │   ├── app-calendar.js     # Calendar
│   │   ├── app-process-feed.js  # Process thinking stream display
│   │   ├── app-navigation.js    # Tab navigation
│   │   ├── app-overview.js     # Overview page
│   │   └── app-agent-settings.js # Agent settings
│   └── main.js                 # Application entry
│
├── components/                  # HTML template components
│   ├── HasAgentView.html       # Main interface layout (three columns)
│   ├── NoAgentView.html        # No Agent guide page
│   ├── CreateAgentWizard.html   # Create Agent wizard (with awakening animation layer)
│   ├── SessionList.html        # Session list component
│   ├── TaskList.html           # Task list component
│   ├── Calendar.html           # Calendar component
│   ├── Settings.html           # Settings page
│   ├── TokenStats.html         # Token statistics
│   ├── Modal.html              # General modal
│   └── ConfirmModal.html        # Confirm dialog
│
└── skins/                      # Skin/avatar resources
    ├── default/
    │   ├── skin.json           # { "name": "Default", "description": "...", "preview": "avatar.png" }
    │   └── avatar.png
    ├── man/
    ├── girl/
    ├── women/
    ├── BlackMen/
    ├── BlackWomen/
    ├── WhiteMen/
    ├── WhiteWomen/
    └── teacher/
```

---

## 3. manifest.json Configuration Specification

`manifest.json` is the entry manifest of the theme, defining all resource paths that need to be loaded.

```json
{
  "name": "RClaw Default Theme",
  "version": "2.0.0",
  "author": "RClaw",
  "description": "RClaw Default Smart Office Theme",

  "assets": [
    "/default/assets/icon/icon.png"
  ],

  "skins": [
    "/default/skins/default/skin.json",
    "/default/skins/default/avatar.png",
    "/default/skins/man/skin.json",
    "/default/skins/man/avatar.png"
  ],

  "css": [
    "/default/css/base/variables.css",
    "/default/css/base/globals.css",
    "/default/css/main.css",
    ...
  ],

  "js": [
    "/default/js/lib/state.js",
    "/default/js/lib/utils.js",
    ...
    "/default/js/main.js"
  ],

  "components": {
    "NoAgentView":       "/default/components/NoAgentView.html",
    "HasAgentView":      "/default/components/HasAgentView.html",
    "CreateAgentWizard": "/default/components/CreateAgentWizard.html",
    ...
  }
}
```

| Field | Required | Description |
|------|------|------|
| `name` | Yes | Theme name |
| `version` | Yes | Version number |
| `assets` | No | Preloaded static resources (icon, etc.), cached in `window.__rclaw_asset_cache__` |
| `skins` | No | `skin.json` and `avatar.png` paths under the skins directory, preloaded into `window.__rclaw_skin_cache__` |
| `css` | Yes | CSS file paths, loaded in order |
| `js` | Yes | JS file paths, loaded in order (state.js should be first) |
| `components` | Yes | HTML component name → path mapping for `loader.getComponentHTML(name)` calls |

### Skin Configuration skin.json

```json
{
  "name": "Man",
  "description": "Handsome male avatar",
  "preview": "avatar.png"
}
```

---

## 4. SDK Full API Index

The SDK instance is mounted on `window.RClawSDK` and is available after initialization is complete.

```javascript
const sdk = window.RClawSDK;
```

### 4.1 Utility Functions (sdk.*)

| Method | Description |
|------|------|
| `sdk.escapeHtml(str)` | HTML escaping to prevent XSS |
| `sdk.formatDate(timestamp)` | Format timestamp → `2025/05/07 13:29:00` |
| `sdk.formatTime(timestamp)` | Format time → `13:29` |
| `sdk.getRelativeTime(timestamp)` | Relative time → `Just now` / `5 minutes ago` / `3 hours ago`, etc. |
| `sdk.debounce(fn, delay)` | Debounce |
| `sdk.throttle(fn, interval)` | Throttle |
| `sdk.generateId(prefix?)` | Generate random ID |
| `sdk.safeJsonParse(str, defaultValue)` | Safe JSON parsing |
| `sdk.copyToClipboard(text)` | Copy text |
| `sdk.sleep(ms)` | Delay wait Promise |
| `sdk.setStorage(key, value)` | Save to localStorage |
| `sdk.getStorage(key, defaultValue)` | Read from localStorage |
| `sdk.removeStorage(key)` | Remove localStorage item |
| `sdk.isInitialized()` | Check if SDK is initialized |
| `sdk.getVersion()` | Get SDK version number |

---

### 4.2 ApiClient (sdk.api.*)

#### User Info

| Method | Route | Description |
|------|------|------|
| `api.getMe()` | GET `/api/auth/me` | Get current user info (including `wizardData`) |

```javascript
const user = await sdk.api.getMe();
// user.wizardData.agents = { jid1: { name, initStep, isMain, ... }, ... }
```

#### Agent Core Management

| Method | Route | Description |
|------|------|------|
| `api.getAgents()` | GET `/api/agents/list` | Get all Agent list |
| `api.deleteAgent(jid)` | POST `/api/agents/delete` | Delete Agent |
| `api.renameAgent(jid, name)` | POST `/api/agents/rename` | Rename Agent |
| `api.restartAgent(jid)` | POST `/api/agents/restart` | Restart Agent container |
| `api.registerAgentStep(jid, phase, batch?)` | POST `/api/agents/register-step` | Step-by-step registration (init / memories / tools / skills / finalize) |

#### Agent Initialization Steps

| Method | Route | Description |
|------|------|------|
| `api.getInitStep(jid)` | GET `/api/agents/init-step?jid=...` | Get saved initialization config |
| `api.saveInitStep(jid, config)` | POST `/api/agents/init-step` | Save initialization config (step-by-step save wizard data) |

#### Session Related

| Method | Route | Description |
|------|------|------|
| `api.getSessions(jid)` | GET `/api/agents/sessions?jid=...` | Get Agent's session list |
| `api.getMessages(jid, sessionId)` | GET `/api/agents/session/messages?jid=...&sessionId=...` | Get all messages of a specified session |

#### Tool Related

| Method | Route | Description |
|------|------|------|
| `api.getTools(jid)` | GET `/api/agents/tools/list?jid=...` | Get Agent's installed tool list |
| `api.addTool(jid, toolId)` | POST `/api/agents/tools/add` | Add tool to Agent |
| `api.removeTool(jid, toolId)` | POST `/api/agents/tools/remove` | Remove tool from Agent |

#### Skill Related

| Method | Route | Description |
|------|------|------|
| `api.getSkills(jid)` | GET `/api/agents/skills/list?jid=...` | Get Agent's installed skill list |
| `api.addSkill(jid, skillId)` | POST `/api/agents/skills/add` | Add skill to Agent |
| `api.removeSkill(jid, skillId)` | POST `/api/agents/skills/remove` | Remove skill from Agent |

#### Model Related

| Method | Route | Description |
|------|------|------|
| `api.getAgentModels(jid)` | GET `/api/agents/model/list?jid=...` | Get Agent's installed model list |
| `api.addAgentModel(jid, modelId)` | POST `/api/agents/model/add` | Install model to Agent |
| `api.removeAgentModel(jid, modelId)` | POST `/api/agents/model/remove` | Uninstall model from Agent |
| `api.setAgentModel(jid, modelId)` | POST `/api/agents/model/set` | Switch Agent's current model |
| `api.getAgentModelConfig(jid)` | GET `/api/agents/model/get?jid=...` | Get Agent's current model config |
| `api.testModel(provider, apiKey, model, baseUrl?)` | POST `/api/models/test` | Test model connection |
| `api.getPluginModelConfig(pluginId)` | GET `/api/plugins/model-config?pluginId=...` | Get model plugin config info |

#### Plugin Marketplace

| Method | Route | Description |
|------|------|------|
| `api.getPluginList(type)` | GET `/api/plugins/list?type=...` | Get installed plugins (tool/model/skill) |
| `api.getPluginMarket(type)` | GET `/api/plugins/market?type=...` | Get plugin marketplace list |
| `api.installPlugin(type, id, url, signature?)` | POST `/api/plugins/install` | Install plugin |
| `api.uninstallPlugin(type, pluginId)` | POST `/api/plugins/uninstall` | Uninstall plugin |
| `api.checkPluginUpdate(type, id, version)` | POST `/api/plugins/check-update` | Check plugin update |

#### Scheduled Tasks

| Method | Route | Description |
|------|------|------|
| `api.getTasks(jid)` | GET `/api/tasks/list?jid=...` | Get all Agent tasks (including completed/pending) |
| `api.getCompletedTasks(jid)` | GET `/api/tasks/completed?jid=...` | Get completed tasks |
| `api.getPendingTasks(jid)` | GET `/api/tasks/pending?jid=...` | Get pending tasks |
| `api.getAllTasks()` | GET `/api/tasks/all` | Get task summary for all Agents |

#### Token Usage

| Method | Route | Description |
|------|------|------|
| `api.getTokenUsage(jid)` | GET `/api/token/usage?jid=...` | Get token usage statistics (current session/today/this month) |
| `api.getTokenHistory(jid, range?)` | GET `/api/token/history?jid=...&range=...` | Get token usage history (week/month) |
| `api.getTokenSummary()` | GET `/api/token/summary` | Get token summary for all Agents |

#### File Management

| Method | Route | Description |
|------|------|------|
| `api.getFiles(jid, subpath?)` | GET `/api/agents/files?jid=...&subpath=...` | Get workspace file list |
| `api.readFile(jid, filename)` | GET `/api/agents/files/read?jid=...&filename=...` | Read file content |
| `api.writeFile(jid, filename, content)` | POST `/api/agents/files/write` | Write file to workspace |
| `api.getMedia(jid, filename)` | GET `/api/agents/media?jid=...&filename=...` | Get media file |

#### System Administration

| Method | Route | Description |
|------|------|------|
| `api.systemReset(email, password)` | POST `/api/system/reset` | System reset (factory reset) |

---

### 4.3 WebSocketClient (sdk.ws.*)

```javascript
const ws = sdk.ws;
```

| Method | Description |
|------|------|
| `ws.send(content, agentId?)` | Send message (Promise, resolve indicates sent) |
| `ws.sendFile(filename, base64Data, agentId?)` | Send file |
| `ws.switchAgent(agentId)` | Switch current Agent |
| `ws.on(event, callback)` | Register event listener (`'message'` / `'process'` / `'thinking'`) |
| `ws.off(event, callback)` | Remove event listener |
| `ws.close()` | Close WebSocket connection |
| `ws.getCurrentAgent()` | Get current Agent ID |

**Event Examples:**

```javascript
ws.on('message', function(msg) {
    // msg.content → message text
    // msg.type → 'message' | 'process' | 'thinking'
    // msg.raw → raw message object
});

ws.on('process', function(msg) {
    // Process thinking message, consumed by app-process-feed.js
});

ws.on('thinking', function(msg) {
    // Thinking process message
});
```

---

### 4.4 ResourceLoader (sdk.loader.*)

```javascript
const loader = sdk.loader;
```

| Method | Description |
|------|------|
| `loader.loadManifest(url)` | Load manifest.json, return manifest object |
| `loader.loadAll()` | Load all CSS / JS / HTML components from manifest |
| `loader.loadCSS(url)` | Load CSS file and inject into `<head>` |
| `loader.loadJS(url)` | Load JS file and execute |
| `loader.loadHTML(name, url)` | Load HTML component template and cache |
| `loader.loadMedia(theme, path)` | Load binary media file (e.g., images), returns **base64 string** |
| `loader.readFile(filePath)` | Read text file under theme directory (e.g., `manifest.json`) |
| `loader.readThemeFile(theme, path)` | Read `~/.rclaw/themes/{theme}/{path}`, fallback to built-in theme if not found |
| `loader.writeThemeFile(theme, path, content)` | Write file to theme directory (`~/.rclaw/themes/{theme}/{path}`) |
| `loader.getComponentHTML(name)` | Get cached component HTML string |
| `loader.getResources()` | Get all loaded resources |
| `loader.getManifest()` | Get current manifest object |

**Common Path Examples:**

```javascript
// Load avatar (returns base64)
const b64 = await loader.loadMedia('default', 'skins/man/avatar.png');
img.src = 'data:image/png;base64,' + b64;

// Read Agent's skin config
const content = await loader.readThemeFile('default', 'agents/yanjingge/skin.json');
const skin = JSON.parse(content).skin; // → 'man'

// Write Agent's skin config
await loader.writeThemeFile('default', 'agents/yanjingge/skin.json', JSON.stringify({ skin: 'man' }));
```

**SDK Preload Cache (auto-populated, no manual invocation needed):**

```javascript
// Static resources (manifest.assets)
window.__rclaw_asset_cache__['icon.png'] // base64 string

// Skin resources (manifest.skins)
window.__rclaw_skin_cache__['man']['avatar.png'] // base64 string
window.__rclaw_skin_cache__['man']['skin.json'] // parsed object
```

---

### 4.5 UIManager (sdk.ui.*)

```javascript
const ui = sdk.ui;
```

| Method | Description |
|------|------|
| `ui.showToast(message, type?, duration?)` | Show toast notification (`'success'` / `'error'` / `'info'`) |
| `ui.showModal(title, bodyHtml, footerHtml?)` | Show modal, returns Promise (modal element) |
| `ui.closeModal()` | Close modal |
| `ui.confirm(message, onConfirm, onCancel?)` | Show confirm dialog |
| `ui.showLoading(container, message?)` | Show loading state |
| `ui.hideLoading(container)` | Hide loading state |

---

### 4.6 Router (sdk.router.*)

```javascript
const router = sdk.router;
```

| Method | Description |
|------|------|
| `router.add(path, config)` | Register route, supports params like `/chat/:agentId` |
| `router.navigate(path, replace?)` | Programmatic navigation |
| `router.start()` | Start router (listen to popstate) |
| `router.getCurrentRoute()` | Get current route info |

---

### 4.7 ComponentManager (sdk.components.*)

```javascript
const cm = sdk.components;
```

| Method | Description |
|------|------|
| `cm.register(name, definition)` | Register component |
| `cm.renderComponent(name, container, props?)` | Render component, returns Promise |
| `cm.updateProps(name, newProps)` | Update component props |
| `cm.destroyComponent(name)` | Destroy component |
| `cm.getComponent(name)` | Get component instance |
| `cm.getComponentDefinition(name)` | Get component definition |

---

## 5. Agent Registration Full Process

Agent registration is the core process of RClaw, covering 8 frontend steps (Step 0-7) and backend processing.

### 5.1 Overall Architecture

```
┌─ index.html ──────────────────────────────────────────────────────┐
│                                                                  │
│  main.js → App.init()                                           │
│             ↓                                                   │
│  app-core.js                                                     │
│    ↓ getMe() → user.wizardData.agents                           │
│    ├── Has completed Agent → _enterMainView() → HasAgentView     │
│    ├── Has incomplete Agent → _recoverWizard() → resume wizard    │
│    └── No Agent → _showNoAgentView() → NoAgentView               │
│                                                      ↓            │
│  User clicks "Create Agent" / "New"           → _showCreateAgentWizard(0, null)  │
│                                                      ↓            │
│  wizard-main.js → initWizardLogic()                               │
│    ├── wizard-shared.js → shared data & buildConfig() & saveCurrentStep()  │
│    ├── step0-skin.js ~ step6-brain.js → step UI + validation     │
│    └── step7-awaken.js → animation layer                          │
│                                                      ↓            │
│  User clicks "Awaken Agent" → doRegisterAgent()
│    ↓ sdk.api.registerAgentStep(jid, phase)
│  Backend: init → memories → tools → skills → finalize (initStep=8)
│                                                      ↓            │
│  onSuccess callback → re-getMe() → _enterMainView(completed)     │
└──────────────────────────────────────────────────────────────────┘
```

### 5.2 Step Details

#### Step 0: Give an Image (`step0-skin.js`)

- Extract skin directory list from `manifest.skins`
- Read `skin.json` and `avatar.png` cache from `window.__rclaw_skin_cache__`
- User clicks to select skin, `data.skin = 'man'`, etc.
- **No backend call** (frontend state only)

#### Step 1: Give a Name (`step1-name.js` + `wizard-main.js`)

- User inputs name → auto-generate pinyin JID (`toPinyin(name)`)
- When clicking "Next":
  - Check if JID / name conflicts with existing Agents
  - Write `data.skin` to `agents/{jid}/skin.json` (via `loader.writeThemeFile`)
  - Call `saveCurrentStep(1)` → `POST /api/agents/init-step`, save `{ name, jid, initStep: 1 }`
  - Also write `skin.json`

**Note:** The `skin` field is not passed through `saveInitStep`, but written directly to the `agents/{jid}/skin.json` file.

#### Step 2-5: Identity / Soul / Rules / Memory (`step2-identity.js`, etc.)

- Fill in corresponding text area for each step
- Click "Next" → `saveCurrentStep(step)` → `POST /api/agents/init-step`
- `buildConfig(step)` builds different request bodies based on the step:
  - Step 2: `{ initStep: 2, config: { claude: "..." } }`
  - Step 3: `{ initStep: 3, config: { soul: "..." } }`
  - Step 4: `{ initStep: 4, config: { rules: "..." } }`
  - Step 5: `{ initStep: 5, config: { memory: "..." } }`

#### Step 6: Give a Brain (`step6-brain.js`)

- Get available model list from `GET /api/plugins/list?type=model`
- User selects provider + inputs API Key + model name
- Before clicking "Next", automatically call `POST /api/models/test` to test connection
- Test passes → `saveCurrentStep(6)` → `POST /api/agents/init-step`:
  ```json
  {
    "initStep": 6,
    "config": {
      "model": {
        "provider": "deepseek",
        "apiKey": "sk-xxx",
        "model": "deepseek-chat",
        "baseUrl": "",
        "temperature": 0.7,
        "maxTokens": 4096
      }
    }
  }
  ```

#### Step 7: Awakening (`step7-awaken.js`)

- Show awakening animation layer (avatar + progress ring + logs)
- User clicks "Awaken Agent" → `doRegisterAgent()` → calls in sequence:
  ```
  POST /api/agents/register-step { jid, phase: "init" }
  POST /api/agents/register-step { jid, phase: "memories" }
  POST /api/agents/register-step { jid, phase: "tools" }
  POST /api/agents/register-step { jid, phase: "skills" }
  POST /api/agents/register-step { jid, phase: "finalize" }  ← backend sets initStep=8
  ```
- After `finalize` completes: backend returns `done: true` → close modal → callback → reload

#### Backend Registration Phases Description

| Phase | What the Backend Does |
|-------|-----------|
| `init` | Create Agent working directory, write CLAUDE.md/SOUL.md/RULES.md/MEMORY.md |
| `memories` | Vectorize the 4 config files and write to memories table |
| `tools` | Copy built-in tools to Agent directory, vectorize and write to tools table |
| `skills` | Copy built-in Skills, vectorize and write to skills table |
| `finalize` | Initialize LanceDB tables (7 tables), write to registered_groups table, set `initStep=8` |

### 5.3 Wizard Recovery Logic

When the user re-enters after interrupting the wizard:

```
app-core.js init()
  ↓
getMe() → user.wizardData.agents
  ↓
Filter Agents with initStep < 8 → incompleteAgents
  ↓
_recoverWizard(incomplete[0])
  ↓
Read skin.json → agent.skin
  ↓
Calculate resumeStep: initStep > 0 && initStep < 7 → initStep + 1
  ↓
initWizardLogic(resumeStep, config)
```

---

## 6. State Management Mechanism

The theme uses `window.stateManager` (`state.js`) for unified global state management.

### 6.1 Built-in State Keys

| Key | Type | Description |
|----|------|------|
| `isLoggedIn` | boolean | Whether logged in |
| `isWebViewActive` | boolean | Whether WebView is active |
| `isLoading` | boolean | Loading state |
| `connectionType` | string | Connection type (`local`) |
| `serverUrl` | string/null | Server address |
| `userInfo` | object/null | User info |
| `agents` | array | All completed Agent list |
| `currentAgent` | object/null | Currently selected Agent |
| `currentTheme` | string | Current theme |
| `currentSession` | object/null | Current session |
| `sessions` | array | Current Agent's session list |
| `messages` | array | Message list |
| `tasks` | array | Task list |
| `currentPath` | string | File browser current path |
| `currentView` | string | Current view (`chat`, etc.) |

### 6.2 Usage

```javascript
// Read
const agents = stateManager.get('agents');
const current = stateManager.get('currentAgent');

// Write
stateManager.set('currentAgent', agent);

// Batch write
stateManager.set({ agents: [], currentAgent: null });

// Subscribe to changes
stateManager.subscribe('currentAgent', function(agent) {
    // Auto-called when agent changes
    _updateDisplay(agent);
});
```

---

## 7. Core Component Description

### 7.1 app-core.js (`App` Class)

**Responsibilities:**
- Application lifecycle management (init → determine entry point)
- View switching (`_enterMainView` / `_showNoAgentView` / `_showErrorView`)
- Initialize all sub-modules
- Tab navigation
- Initial data loading (`_loadInitialData`)

**Key Methods:**

| Method | Description |
|------|------|
| `init()` | Application startup entry |
| `_enterMainView(agents)` | Enter main interface (HasAgentView) |
| `_showNoAgentView()` | Render no-Agent guide page |
| `_showCreateAgentWizard(startStep, config)` | Open create Agent wizard (startStep is the starting step, config is recovery config) |
| `_recoverWizard(agent)` | Resume interrupted wizard (read incomplete Agent from wizardData) |
| `_loadInitialData()` | Load initial session |
| `_loadTopbarStats()` | Load top bar Token statistics |

### 7.2 app-agent.js (Agent Switch Management)

**Key Methods:**

| Method | Description |
|------|------|
| `_selectAgent(jid)` | Select Agent → set currentAgent → loadSessions |
| `_loadSessionsForAgent(agent)` | Load Agent session list |
| `_loadAvatar(agent, callback, jid?)` | Async load Agent avatar (read `agent.config.skin`) |

**Avatar Loading Logic:**
```
_loadAvatar(agent)
  ↓
Read agent.skin → 'man' (from wizardData.agents[jid].skin)
  ↓
loadMedia('default', 'skins/man/avatar.png')
  ↓ success
callback(img) → cache to _avatarCache[jid]
  ↓ failure
loadMedia('default', 'skins/default/avatar.png') → fallback
```

> **Important:** The Agent's `skin` field is stored in `wizardData.agents[jid].skin`, not `agent.config.skin`. After Agent data loading is complete, ensure the skin value is correctly extracted from wizardData, otherwise the avatar will fallback to `default`.

### 7.3 app-chat.js (Chat Module)

**Core State:**
- `_streamEl` / `_streamMsgId` / `_streamRaw` → streaming rendering state
- `_renderedMsgIds` → deduplication rendering
- `_currentSessionId` → prevent history messages from crossing sessions

**Message Loading Flow:**

```
currentSession changes (triggered by state subscription or explicit call)
  ↓
_loadHistory(sessionId)
  ↓
Clear area → show loading
  ↓
getMessages(jid, sessionId)
  ↓
messages.length === 0 → show welcome page
  ↓ otherwise render one by one + async load avatar
```

**WebSocket Message Flow:**

```
ws.on('message', msg)
  ↓
Has _streamEl → append to current bubble
  ↓ No
Create new bubble _createAgentBubble() → async load avatar
  ↓
Update .hv-msg-bubble content
```

### 7.4 Message Content Parsing (`_renderMedia`)

All text messages returned by the Agent are processed through `_parseContent()` before rendering, with the following flow:

```
Raw text
  ↓
Extract [TOUSER] block (take content between first and second)
  ↓
Markdown rendering (code blocks/bold/italic/lists, etc.)
  ↓
Media tag parsing (IMAGE / VIDEO / VOICE / FILE / LINK, etc.)
```

#### 7.4.1 Markdown Tags

| Format | Effect |
|------|------|
| `` `code` `` | Inline code |
| `` ```lang\ncode\n``` `` | Code block (lang optional) |
| `**text**` | Bold |
| `*text*` | Italic |
| `~~text~~` | Strikethrough |
| `- item` | Unordered list item |
| `\n` | Line break `<br>` |

#### 7.4.2 Media Tags

Media tags are converted by the Connector layer, and the frontend `_renderMedia()` receives standard tag format and renders them as HTML. Below are all supported tag formats (Connector has already converted the Agent's JSON objects to these formats):

**Image**

```javascript
// Single image (optional caption)
[IMAGE]https://example.com/photo.jpg
[IMAGE]https://example.com/photo.jpg|Scenic photo

// Multiple images (comma or newline separated)
[IMAGES]https://a.jpg,https://b.jpg

// When Connector directly returns Base64 (no HTTP request needed)
[IMAGE]data:image/jpeg;base64,/9j/4AAQSkZJRg...|Scenic photo
```

**Video**

```javascript
// Format 1: Curly braces (URL + description)
[VIDEO]{https://example.com/video.mp4,This is a demo video}

// Format 2: Pipe separated
[VIDEO]https://example.com/video.mp4|Demo video
```

**Audio**

```javascript
// Format 1: Curly braces
[VOICE]{https://example.com/audio.mp3,Voice message}

// Format 2: Pipe separated
[VOICE]https://example.com/audio.mp3|Voice message
```

**File**

```javascript
// Format: URL|filename|file size (bytes, optional)
[FILE]https://example.com/doc.pdf|Document.pdf|204800
[FILE]https://example.com/report.docx|Report.docx
```

Rendering effect: file icon + filename + size, link clickable for download.

**Link**

```javascript
// Format 1: Curly braces
[LINK]{https://example.com,Visit example website}

// Format 2: Pipe separated
[LINK]https://example.com|Visit example website
```

**Location**

```javascript
// Format: Name|Latitude|Longitude
[LOCATION]{Company Address,31.2304,121.4737}
```

Rendering effect: place name + coordinates + Google Maps link.

**Payment**

```javascript
// Format: Payment URL|Amount|Order ID
[PAYMENT]{https://pay.example.com/t/123,99.00,ORDER_12345}
```

Rendering effect: amount due + order ID + "Pay Now" button.

**Order**

```javascript
// Format: Order ID|Amount|Status
[ORDER]{ORD_001,199.00,paid}
[ORDER]{ORD_002,299.00,pending}
```

Rendering effect: order ID + amount + status text (paid/completed in green, others in orange-yellow).

#### 7.4.3 TOUSER Block Parsing

If the message contains `[TOUSER]`, `_parseContent()` extracts the content between the first and second `[TOUSER]` as the actual display text, used for separating the Agent's internal monologue from the external reply.

```javascript
// Raw message
"Alright, I'll help you handle this.\n[TOUSER]Here's the result.\n[TOUSER](I'm thinking about the next step)"

// Parsed display content
"Here's the result."
```

#### 7.4.4 Adding Custom Tags

Add a new `replace` before `return text` at the end of `_renderMedia()`:

```javascript
function _renderMedia(text) {
    // ... existing tag parsing ...

    // Add custom tag, for example:
    text = text.replace(/\[MARKDOWN\]([\s\S]*?)\[\/MARKDOWN\]/g, function(_, content) {
        return '<div class="custom-block">' + _renderMarkdown(content) + '</div>';
    });

    return text;
}
```

### 7.5 Sending Files (Base64 Sending)

The `default` theme has not yet integrated file sending functionality, but the SDK already supports it. Below is the complete integration approach:

#### 7.5.1 Principle

The Agent can handle attachments such as images and files. The frontend converts files to Base64 via `ws.sendFile()` and sends them, and the Agent parses and replies after receiving.

#### 7.5.2 Frontend File Selection

```html
<!-- Hidden file input -->
<input type="file" id="fileInput" accept="image/*,.pdf,.docx" style="display:none">

<!-- Attachment button next to send button -->
<button id="attachBtn">📎</button>
```

```javascript
var fileInput = document.getElementById('fileInput');
var attachBtn = document.getElementById('attachBtn');

if (attachBtn) {
    attachBtn.addEventListener('click', function() {
        fileInput.click();
    });
}

if (fileInput) {
    fileInput.addEventListener('change', function(e) {
        var file = e.target.files[0];
        if (!file) return;
        _sendFile(file);
        fileInput.value = ''; // Clear to allow re-selecting the same file
    });
}
```

#### 7.5.3 Read as Base64 (FileReader)

```javascript
function _readFileAsBase64(file) {
    return new Promise(function(resolve, reject) {
        var reader = new FileReader();
        reader.onload = function(e) {
            // e.target.result = "data:image/png;base64,iVBORw0KG..."
            // Remove the data:...;base64, prefix
            var b64 = e.target.result.split(',')[1];
            resolve(b64);
        };
        reader.onerror = function() {
            reject(new Error('Failed to read file'));
        };
        reader.readAsDataURL(file);
    });
}
```

#### 7.5.4 Sending Files

```javascript
function _sendFile(file) {
    _readFileAsBase64(file).then(function(b64) {
        // Append user bubble (show local preview)
        _appendUserBubble('📎 Attachment sent: ' + file.name);

        // Send via WebSocket
        return sdk.ws.sendFile(file.name, b64, jid);
    }).catch(function(err) {
        console.error('[Chat] File send failed:', err);
        window.showToast('File send failed: ' + err.message, 'error');
    });
}
```

#### 7.5.5 Sending Text + File Combination

If you need to send both text and attachment simultaneously, first use `ws.send()` to send text, then `ws.sendFile()` to send the file:

```javascript
// 1. Send text first (Agent knows attachment is coming)
await sdk.ws.send('Please analyze this image', jid);

// 2. Then send file (Agent processes after receiving)
await sdk.ws.sendFile('photo.jpg', b64, jid);
```

#### 7.5.6 Large File Notes

- Base64 encoding increases file size by about 33%
- Frontend compression or size limits are recommended for large files (e.g., videos)
- `ws.sendFile()` has a 30-second timeout, files should not be too large
- For resumable uploads or large file support, the SDK needs to be extended

### 7.6 End-to-End Message Format Chain

Messages go through two stages of conversion from the Agent container to frontend rendering:

```
Agent Container (JSON object)
  ↓  Connector formatting (formatMessage)
Connector forwarding (WebSocket)
  ↓  Frontend rendering (_renderMedia)
Final HTML
```

#### 7.6.1 Connector Layer Conversion (Rust)

Messages sent by the Agent are JSON objects. The Connector converts them to frontend-recognizable tag format via `formatMessage`:

**Image / File / Video / Voice (Connector reads file and converts to Base64)**

The Agent sends relative file paths, and the Connector directly reads the corresponding files, converts them to `data:mime;base64,...` format, which the frontend `<img src>` / `<video src>` / `<audio src>` can render directly without additional requests.

```javascript
// Agent sends (JSON object)
{
  IMAGE: "uploads/photo.jpg",
  caption: "Scenic photo"
}

// After Connector conversion (Base64 data URL)
[IMAGE]data:image/jpeg;base64,/9j/4AAQSkZJRg...|Scenic photo
```

Full Connector layer implementation:

```javascript
converted = converted.replace(
    /\[(IMAGE|FILE|VIDEO|VOICE)\]([^\|\]]+)(?:\|([^\]]+))?/g,
    (_, type, filePath, caption) => {
        const filename = filePath.split('/').pop();
        if (!filename) return _;

        const GROUPS_DIR = process.env.GROUPS_DIR || path.join(process.cwd(), 'groups');
        const fileFullPath = path.join(GROUPS_DIR, jid, 'media', filename);

        try {
            if (fs.existsSync(fileFullPath)) {
                const buffer = fs.readFileSync(fileFullPath);
                const base64 = buffer.toString('base64');
                const ext = path.extname(filename).toLowerCase();

                const mimeTypes = {
                    '.jpg': 'image/jpeg',  '.jpeg': 'image/jpeg',
                    '.png': 'image/png',   '.gif': 'image/gif',
                    '.webp': 'image/webp', '.bmp': 'image/bmp',
                    '.mp4': 'video/mp4',  '.webm': 'video/webm',
                    '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
                    '.pdf': 'application/pdf',
                };

                const mime = mimeTypes[ext] || 'application/octet-stream';
                return `[${type}]data:${mime};base64,${base64}|${caption || ''}`;
            }
        } catch (err) {
            logger.warn(`[formatMessage] Failed to read file: ${fileFullPath}`);
        }

        // Fallback when file doesn't exist: only send filename, frontend won't perceive content
        return `[${type}]${filename}|${caption || ''}`;
    }
);
```

> **Frontend Rendering Note:** After conversion, the tag format becomes `[IMAGE]data:image/jpeg;base64,...|caption`, and the regex `[^\|\]]+` in frontend `_renderMedia()` can directly match the Base64 string without modifying rendering code. If needed, add the `i` flag at the end of the regex for case-insensitive MIME matching.

**Link (JSON object)**

```javascript
// Agent sends
{ LINK: { url: "https://example.com", text: "Visit website" } }

// After Connector conversion
[LINK]https://example.com|Visit website
```

```javascript
converted = converted.replace(/\[LINK\](\{[^}]+\})/g, (_, data) => {
    const link = JSON.parse(data);
    return `[LINK]${link.url}|${link.text || 'Click link'}`;
});
```

**Location**

```javascript
// Agent sends
{ LOCATION: { name: "Company Address", lat: 31.2304, lng: 121.4737 } }

// After Connector conversion
[LOCATION]Company Address|31.2304,121.4737
```

```javascript
converted = converted.replace(/\[LOCATION\](\{[^}]+\})/g, (_, data) => {
    const loc = JSON.parse(data);
    return `[LOCATION]${encodeURIComponent(loc.name)}|${loc.lat},${loc.lng}`;
});
```

**Payment**

```javascript
// Agent sends
{ PAYMENT: { url: "https://pay.example.com/t/123", amount: "99.00", orderId: "ORDER_001" } }

// After Connector conversion
[PAYMENT]https://pay.example.com/t/123|99.00|ORDER_001
```

```javascript
converted = converted.replace(/\[PAYMENT\](\{[^}]+\})/g, (_, data) => {
    const payment = JSON.parse(data);
    return `[PAYMENT]${payment.url}|${payment.amount}|${payment.orderId}`;
});
```

**Order**

```javascript
// Agent sends
{ ORDER: { id: "ORD_001", amount: "199.00", status: "paid" } }

// After Connector conversion
[ORDER]ORD_001|199.00|paid
```

```javascript
converted = converted.replace(/\[ORDER\](\{[^}]+\})/g, (_, data) => {
    const order = JSON.parse(data);
    return `[ORDER]${order.id}|${order.amount}|${order.status}`;
});
```

#### 7.6.2 Frontend Reception Chain

```
WebSocket message
  ↓
app-chat.js _bindWS()
  ↓
ws.on('message', msg) → msg.content
  ↓
_parseContent(msg.content)
  ↓
TOUSER extraction → Markdown rendering → Media tag parsing
  ↓
Final HTML → .hv-msg-bubble.innerHTML
```

> **Note:** If the Connector layer has completed format conversion, the frontend's `_renderMedia()` can render directly. If the Agent sends tags like `[IMAGE]...` directly (without JSON wrapping), the Connector layer's `formatMessage` can pass through directly, and the frontend parsing logic remains unchanged.

---

## 8. Unused but Available APIs

The following APIs are not called in the `default` theme but can be used to extend functionality.

### 8.1 File Management

```javascript
// Read Agent workspace file
const content = await sdk.api.readFile(jid, 'CLAUDE.md');

// Write Agent workspace file
await sdk.api.writeFile(jid, 'notes.txt', 'Hello World');

// List Agent workspace files
const files = await sdk.api.getFiles(jid, 'media');
```

### 8.2 Plugin Management

```javascript
// View installed tools/skills
const tools = await sdk.api.getTools(jid);
const skills = await sdk.api.getSkills(jid);

// Add tools/skills to Agent
await sdk.api.addTool(jid, 'web_search');
await sdk.api.addSkill(jid, 'deep-research');

// Remove from Agent
await sdk.api.removeTool(jid, 'web_search');
await sdk.api.removeSkill(jid, 'deep-research');
```

### 8.3 Model Management

```javascript
// View installed models
const models = await sdk.api.getAgentModels(jid);

// Install / uninstall / switch models
await sdk.api.addAgentModel(jid, 'deepseek');
await sdk.api.removeAgentModel(jid, 'deepseek');
await sdk.api.setAgentModel(jid, 'deepseek');

// Get current model config
const cfg = await sdk.api.getAgentModelConfig(jid);
```

### 8.4 Plugin Marketplace

```javascript
// Get plugin marketplace list
const market = await sdk.api.getPluginMarket('tool');
const market = await sdk.api.getPluginMarket('skill');

// Install plugin
await sdk.api.installPlugin('tool', 'web_search', 'https://cdn.rclaw.me/tools/web_search.tar.gz');

// Check update
const update = await sdk.api.checkPluginUpdate('tool', 'web_search', '1.0.0');
if (update.hasUpdate) {
    // New version available
}
```

### 8.5 Token History

```javascript
// Get Token usage trend
const history = await sdk.api.getTokenHistory(jid, 'week');
// history.data = [{ date: '2025-05-01', total: 12345 }, ...]

// Global Token summary
const summary = await sdk.api.getTokenSummary();
// summary.totalToday, summary.totalThisMonth
```

### 8.6 Task Management

```javascript
// Get completed tasks
const completed = await sdk.api.getCompletedTasks(jid);

// Get pending tasks
const pending = await sdk.api.getPendingTasks(jid);

// All Agent task summary
const allTasks = await sdk.api.getAllTasks();
```

### 8.7 Agent Management

```javascript
// Restart Agent (needed after config changes)
await sdk.api.restartAgent(jid);

// Rename Agent
await sdk.api.renameAgent(jid, 'New Name');

// Delete Agent
await sdk.api.deleteAgent(jid);
```

### 8.8 System Reset

```javascript
// Factory reset (dangerous operation)
await sdk.api.systemReset('admin@example.com', 'password');
```

---

## 9. Theme Development Specification

### 9.1 File Loading Order

The `js` array in `manifest.json` is executed in order, and the following order must be observed:

1. `state.js` — State manager (all other modules depend on it)
2. `utils.js` — Utility functions
3. `pinyin.js` — Pinyin conversion (if needed)
4. `ui.js` — UI utilities
5. `wizard/*.js` — Wizard modules (in step0 → step7 order)
6. `wizard/wizard-main.js` — Wizard main dispatcher
7. `app/*.js` — Application modules
8. `main.js` — Entry file

### 9.2 CSS Variables

The theme defines the design system through CSS variables, which must be included in `variables.css`:

```css
:root {
  /* Theme Colors */
  --hv-primary: #8b5cf6;
  --hv-primary-hover: #7c3aed;
  --hv-primary-gradient: linear-gradient(135deg, #8b5cf6, #6366f1);

  /* Text Colors */
  --hv-text-primary: #e2e8f0;
  --hv-text-secondary: #94a3b8;
  --hv-text-muted: #64748b;

  /* Backgrounds */
  --hv-bg-primary: #07080c;
  --hv-bg-card: #0f1117;
  --hv-bg-card-hover: #161923;

  /* Borders */
  --hv-border: rgba(139, 92, 246, 0.15);
  --hv-border-light: rgba(255, 255, 255, 0.06);

  /* Spacing */
  --hv-gap-sm: 8px;
  --hv-gap-md: 16px;
  --hv-gap-lg: 24px;
  --hv-gap-xl: 32px;

  /* Border Radius */
  --hv-radius-sm: 6px;
  --hv-radius-md: 10px;
  --hv-radius-lg: 16px;

  /* Shadows */
  --hv-shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.3);
  --hv-shadow-md: 0 4px 16px rgba(0, 0, 0, 0.4);
  --hv-shadow-glow: 0 0 20px rgba(139, 92, 246, 0.3);
}
```

### 9.3 Global State vs Module State

| What Goes in stateManager | What Goes Inside Modules |
|---------------------|----------------|
| Current Agent | Streaming message DOM references |
| Current Session | Deduplication rendering set |
| Agent List | Loading state |
| Tab View | Form temporary values |

### 9.4 Avatar Loading Best Practices

```
1. When Agent data loads → read skin.json → agent.config.skin
2. app-agent.js _loadAvatar() → load avatar
3. Avatar cache _avatarCache → avoid duplicate loading
```

**Typical bug scenario:** After creating an Agent, `agent.skin` is not correctly extracted from `wizardData.agents[jid].skin`, causing `_loadAvatar` to fallback to `default`. **Solution:** Immediately read the skin value from `user.wizardData.agents[jid].skin` after Agent data loading is complete and inject it into the `agent` object.

### 9.5 WebSocket Message Types

| Type | Content Characteristic | Consuming Module |
|------|---------|---------|
| `message` | Normal reply text | app-chat.js |
| `process` | `[PROCESS]` marker | app-process-feed.js |
| `thinking` | `[THINKING]` marker | app-process-feed.js |

### 9.6 SDK Initialization Check

```javascript
// Before all code that uses the SDK
if (!window.__rclaw_sdk_ready__ || !window.RClawSDK) {
    console.error('[Module] SDK not ready');
    return;
}
```

### 9.7 Notes for Building New Themes

1. **`manifest.json`** must include `js` (with `state.js`), `css`, `components`
2. **`index.html`** only needs one `#app` container, everything else is dynamically rendered by JS
3. **Entry file** (e.g., `main.js`) must wait for `window.__rclaw_sdk_ready__`
4. **Component HTML** placed in `manifest.components`, retrieved via `loader.getComponentHTML(name)`
5. **Skin resources** placed in `manifest.skins`, auto-preloaded to `window.__rclaw_skin_cache__`

---

*Document Version: 1.0.0 | Last Updated: 2026-05-07*
