# RClaw 主题开发指南

> 基于 `default` 主题，涵盖 SDK 全 API 索引、Agent 注册全流程解析，以及主题开发规范。
> SDK 版本：1.0.0 | 主题版本：2.0.0

---

## 目录

1. [概述](#1-概述)
2. [主题目录结构](#2-主题目录结构)
3. [manifest.json 配置规范](#3-manifestjson-配置规范)
4. [SDK 全 API 索引](#4-sdk-全-api-索引)
5. [Agent 注册全流程](#5-agent-注册全流程)
6. [状态管理机制](#6-状态管理机制)
7. [核心组件说明](#7-核心组件说明)
8. [未使用但可接入的 API](#8-未使用但可接入的-api)
9. [主题开发规范](#9-主题开发规范)

---

## 1. 概述

RClaw 的前端采用**主题（Theme）架构**。每个主题是一个文件夹，包含 HTML 模板、CSS 样式、JavaScript 逻辑，以及 `manifest.json` 清单文件。应用启动时，Connector 通过 postMessage 与前端通信，前端通过 RClawSDK 访问后端能力（API、WebSocket、文件系统等）。

**主题加载流程：**

```
index.html 加载 SDK (rclaw-sdk.js)
    ↓
SDK 初始化完成 → window.__rclaw_sdk_ready__ = true
    ↓
加载 manifest.json → 解析清单
    ↓
loadAll() 加载所有 CSS / JS / HTML 组件
    ↓
main.js 执行 → 创建 App 实例 → 判断是否有 Agent → 进入对应视图
```

---

## 2. 主题目录结构

```
default/
├── manifest.json                  # 资源清单（必须）
├── index.html                    # 入口 HTML（必须）
│
├── assets/                       # 静态资源（CDN/主题图标等）
│   └── icon/
│       └── icon.png
│
├── css/                         # 样式文件
│   ├── base/
│   │   ├── variables.css       # CSS 变量（颜色/字体/间距等）
│   │   ├── globals.css         # 全局重置样式
│   │   ├── animations.css       # 关键帧动画
│   │   └── layout.css          # 布局基础
│   ├── components/              # 组件样式
│   │   ├── Modal.css
│   │   ├── Toast.css
│   │   ├── ChatArea.css
│   │   ├── HasAgentView.css
│   │   ├── CreateAgentWizard.css
│   │   └── ...
│   └── main.css                # 主样式入口
│
├── js/                         # JavaScript 逻辑
│   ├── lib/
│   │   ├── state.js            # 状态管理器（必须）
│   │   ├── utils.js            # 工具函数
│   │   ├── pinyin.js           # 拼音转换
│   │   └── ui.js               # UI 工具（showOverlay/showToast 等）
│   ├── wizard/                 # 创建 Agent 向导模块
│   │   ├── wizard-shared.js    # 共享数据/配置构建/保存逻辑
│   │   ├── wizard-main.js      # 主调度：步骤切换/按钮事件/注册调用
│   │   ├── step0-skin.js       # 皮肤选择
│   │   ├── step1-name.js        # 名字 + JID 输入
│   │   ├── step2-identity.js    # 身份设定（CLAUDE.md）
│   │   ├── step3-soul.js        # 灵魂（SOUL.md）
│   │   ├── step4-rules.js       # 规则（RULES.md）
│   │   ├── step5-memory.js      # 长期记忆（MEMORY.md）
│   │   ├── step6-brain.js       # 模型配置 + 连接测试
│   │   └── step7-awaken.js      # 唤醒动效 + 注册请求
│   ├── app/                    # 主应用模块
│   │   ├── app-core.js         # App 生命周期/视图切换/数据初始化
│   │   ├── app-agent.js        # Agent 切换/下拉列表/头像加载
│   │   ├── app-chat.js         # 消息渲染/WebSocket 接收/历史加载
│   │   ├── app-sessions.js     # 会话列表
│   │   ├── app-tasks.js        # 任务列表
│   │   ├── app-stats.js        # 统计数据
│   │   ├── app-desktop.js      # 文件浏览器
│   │   ├── app-calendar.js     # 日历
│   │   ├── app-process-feed.js  # 过程思考流展示
│   │   ├── app-navigation.js    # Tab 导航
│   │   ├── app-overview.js     # 总览页
│   │   └── app-agent-settings.js # Agent 设置
│   └── main.js                 # 应用入口
│
├── components/                  # HTML 模板组件
│   ├── HasAgentView.html       # 主界面布局（三栏）
│   ├── NoAgentView.html        # 无 Agent 引导页
│   ├── CreateAgentWizard.html   # 创建 Agent 向导（含唤醒动效层）
│   ├── SessionList.html        # 会话列表组件
│   ├── TaskList.html           # 任务列表组件
│   ├── Calendar.html           # 日历组件
│   ├── Settings.html           # 设置页
│   ├── TokenStats.html         # Token 统计
│   ├── Modal.html              # 通用弹窗
│   └── ConfirmModal.html        # 确认对话框
│
└── skins/                      # 皮肤/头像资源
    ├── default/
    │   ├── skin.json           # { "name": "默认", "description": "...", "preview": "avatar.png" }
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

## 3. manifest.json 配置规范

`manifest.json` 是主题的入口清单，定义所有需要加载的资源路径。

```json
{
  "name": "RClaw Default Theme",
  "version": "2.0.0",
  "author": "RClaw",
  "description": "RClaw 默认智能办公主题",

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

| 字段 | 必须 | 说明 |
|------|------|------|
| `name` | 是 | 主题名称 |
| `version` | 是 | 版本号 |
| `assets` | 否 | 预加载的静态资源（icon 等），会被缓存到 `window.__rclaw_asset_cache__` |
| `skins` | 否 | 皮肤目录下的 `skin.json` 和 `avatar.png` 路径，会被预加载到 `window.__rclaw_skin_cache__` |
| `css` | 是 | CSS 文件路径，按顺序加载 |
| `js` | 是 | JS 文件路径，按顺序加载（state.js 建议排第一） |
| `components` | 是 | HTML 组件名 → 路径映射，供 `loader.getComponentHTML(name)` 调用 |

### 皮肤配置 skin.json

```json
{
  "name": "男士",
  "description": "帅气男士头像",
  "preview": "avatar.png"
}
```

---

## 4. SDK 全 API 索引

SDK 实例挂载在 `window.RClawSDK`，初始化完成后可用。

```javascript
const sdk = window.RClawSDK;
```

### 4.1 工具函数（sdk.*）

| 方法 | 说明 |
|------|------|
| `sdk.escapeHtml(str)` | HTML 转义，防止 XSS |
| `sdk.formatDate(timestamp)` | 格式化时间戳 → `2025/05/07 13:29:00` |
| `sdk.formatTime(timestamp)` | 格式化时间 → `13:29` |
| `sdk.getRelativeTime(timestamp)` | 相对时间 → `刚刚` / `5分钟前` / `3小时前` 等 |
| `sdk.debounce(fn, delay)` | 防抖 |
| `sdk.throttle(fn, interval)` | 节流 |
| `sdk.generateId(prefix?)` | 生成随机 ID |
| `sdk.safeJsonParse(str, defaultValue)` | 安全 JSON 解析 |
| `sdk.copyToClipboard(text)` | 复制文本 |
| `sdk.sleep(ms)` | 延迟等待 Promise |
| `sdk.setStorage(key, value)` | 保存到 localStorage |
| `sdk.getStorage(key, defaultValue)` | 读取 localStorage |
| `sdk.removeStorage(key)` | 删除 localStorage 项 |
| `sdk.isInitialized()` | SDK 是否已初始化 |
| `sdk.getVersion()` | 获取 SDK 版本号 |

---

### 4.2 ApiClient（sdk.api.*）

#### 用户信息

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getMe()` | GET `/api/auth/me` | 获取当前用户信息（含 `wizardData`） |

```javascript
const user = await sdk.api.getMe();
// user.wizardData.agents = { jid1: { name, initStep, isMain, ... }, ... }
```

#### Agent 核心管理

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getAgents()` | GET `/api/agents/list` | 获取所有 Agent 列表 |
| `api.deleteAgent(jid)` | POST `/api/agents/delete` | 删除 Agent |
| `api.renameAgent(jid, name)` | POST `/api/agents/rename` | 重命名 Agent |
| `api.restartAgent(jid)` | POST `/api/agents/restart` | 重启 Agent 容器 |
| `api.registerAgentStep(jid, phase, batch?)` | POST `/api/agents/register-step` | 分步注册（init / memories / tools / skills / finalize） |

#### Agent 初始化步骤

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getInitStep(jid)` | GET `/api/agents/init-step?jid=...` | 获取已保存的初始化配置 |
| `api.saveInitStep(jid, config)` | POST `/api/agents/init-step` | 保存初始化配置（分步保存向导数据） |

#### 会话相关

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getSessions(jid)` | GET `/api/agents/sessions?jid=...` | 获取 Agent 的会话列表 |
| `api.getMessages(jid, sessionId)` | GET `/api/agents/session/messages?jid=...&sessionId=...` | 获取指定会话的所有消息 |

#### 工具相关

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getTools(jid)` | GET `/api/agents/tools/list?jid=...` | 获取 Agent 已安装的工具列表 |
| `api.addTool(jid, toolId)` | POST `/api/agents/tools/add` | 添加工具到 Agent |
| `api.removeTool(jid, toolId)` | POST `/api/agents/tools/remove` | 从 Agent 移除工具 |

#### 技能相关

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getSkills(jid)` | GET `/api/agents/skills/list?jid=...` | 获取 Agent 已安装的技能列表 |
| `api.addSkill(jid, skillId)` | POST `/api/agents/skills/add` | 添加技能到 Agent |
| `api.removeSkill(jid, skillId)` | POST `/api/agents/skills/remove` | 从 Agent 移除技能 |

#### 模型相关

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getAgentModels(jid)` | GET `/api/agents/model/list?jid=...` | 获取 Agent 已安装的模型列表 |
| `api.addAgentModel(jid, modelId)` | POST `/api/agents/model/add` | 安装模型到 Agent |
| `api.removeAgentModel(jid, modelId)` | POST `/api/agents/model/remove` | 从 Agent 卸载模型 |
| `api.setAgentModel(jid, modelId)` | POST `/api/agents/model/set` | 切换 Agent 当前使用的模型 |
| `api.getAgentModelConfig(jid)` | GET `/api/agents/model/get?jid=...` | 获取 Agent 当前模型配置 |
| `api.testModel(provider, apiKey, model, baseUrl?)` | POST `/api/models/test` | 测试模型连接 |
| `api.getPluginModelConfig(pluginId)` | GET `/api/plugins/model-config?pluginId=...` | 获取模型插件的配置信息 |

#### 插件市场

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getPluginList(type)` | GET `/api/plugins/list?type=...` | 获取已安装的插件（tool/model/skill） |
| `api.getPluginMarket(type)` | GET `/api/plugins/market?type=...` | 获取插件市场列表 |
| `api.installPlugin(type, id, url, signature?)` | POST `/api/plugins/install` | 安装插件 |
| `api.uninstallPlugin(type, pluginId)` | POST `/api/plugins/uninstall` | 卸载插件 |
| `api.checkPluginUpdate(type, id, version)` | POST `/api/plugins/check-update` | 检查插件更新 |

#### 定时任务

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getTasks(jid)` | GET `/api/tasks/list?jid=...` | 获取 Agent 所有任务（含已完成/待执行） |
| `api.getCompletedTasks(jid)` | GET `/api/tasks/completed?jid=...` | 获取已完成任务 |
| `api.getPendingTasks(jid)` | GET `/api/tasks/pending?jid=...` | 获取待执行任务 |
| `api.getAllTasks()` | GET `/api/tasks/all` | 获取所有 Agent 的任务汇总 |

#### Token 用量

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getTokenUsage(jid)` | GET `/api/token/usage?jid=...` | 获取 Token 使用统计（当前会话/今日/当月） |
| `api.getTokenHistory(jid, range?)` | GET `/api/token/history?jid=...&range=...` | 获取 Token 使用历史（week/month） |
| `api.getTokenSummary()` | GET `/api/token/summary` | 获取所有 Agent 的 Token 汇总 |

#### 文件管理

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.getFiles(jid, subpath?)` | GET `/api/agents/files?jid=...&subpath=...` | 获取工作区文件列表 |
| `api.readFile(jid, filename)` | GET `/api/agents/files/read?jid=...&filename=...` | 读取文件内容 |
| `api.writeFile(jid, filename, content)` | POST `/api/agents/files/write` | 写入文件到工作区 |
| `api.getMedia(jid, filename)` | GET `/api/agents/media?jid=...&filename=...` | 获取媒体文件 |

#### 系统管理

| 方法 | 路由 | 说明 |
|------|------|------|
| `api.systemReset(email, password)` | POST `/api/system/reset` | 系统重置（恢复出厂） |

---

### 4.3 WebSocketClient（sdk.ws.*）

```javascript
const ws = sdk.ws;
```

| 方法 | 说明 |
|------|------|
| `ws.send(content, agentId?)` | 发送消息（Promise，返回后表示已发出） |
| `ws.sendFile(filename, base64Data, agentId?)` | 发送文件 |
| `ws.switchAgent(agentId)` | 切换当前 Agent |
| `ws.on(event, callback)` | 注册事件监听（`'message'` / `'process'` / `'thinking'`） |
| `ws.off(event, callback)` | 移除事件监听 |
| `ws.close()` | 关闭 WebSocket 连接 |
| `ws.getCurrentAgent()` | 获取当前 Agent ID |

**事件示例：**

```javascript
ws.on('message', function(msg) {
    // msg.content → 消息文本
    // msg.type → 'message' | 'process' | 'thinking'
    // msg.raw → 原始消息对象
});

ws.on('process', function(msg) {
    // 过程思考消息，app-process-feed.js 消费
});

ws.on('thinking', function(msg) {
    // 思考过程消息
});
```

---

### 4.4 ResourceLoader（sdk.loader.*）

```javascript
const loader = sdk.loader;
```

| 方法 | 说明 |
|------|------|
| `loader.loadManifest(url)` | 加载 manifest.json，返回清单对象 |
| `loader.loadAll()` | 加载清单中所有 CSS / JS / HTML 组件 |
| `loader.loadCSS(url)` | 加载 CSS 文件并注入 `<head>` |
| `loader.loadJS(url)` | 加载 JS 文件并执行 |
| `loader.loadHTML(name, url)` | 加载 HTML 组件模板并缓存 |
| `loader.loadMedia(theme, path)` | 加载二进制媒体文件（如图片），返回 **base64 字符串** |
| `loader.readFile(filePath)` | 读取主题目录下的文本文件（如 `manifest.json`） |
| `loader.readThemeFile(theme, path)` | 读取 `~/.rclaw/themes/{theme}/{path}`，不存在则回退到内置主题 |
| `loader.writeThemeFile(theme, path, content)` | 写入文件到主题目录（`~/.rclaw/themes/{theme}/{path}`） |
| `loader.getComponentHTML(name)` | 获取已缓存的组件 HTML 字符串 |
| `loader.getResources()` | 获取所有已加载资源 |
| `loader.getManifest()` | 获取当前清单对象 |

**常用路径示例：**

```javascript
// 加载头像（返回 base64）
const b64 = await loader.loadMedia('default', 'skins/man/avatar.png');
img.src = 'data:image/png;base64,' + b64;

// 读取 Agent 的皮肤配置
const content = await loader.readThemeFile('default', 'agents/yanjingge/skin.json');
const skin = JSON.parse(content).skin; // → 'man'

// 写入 Agent 的皮肤配置
await loader.writeThemeFile('default', 'agents/yanjingge/skin.json', JSON.stringify({ skin: 'man' }));
```

**SDK 预加载缓存（自动填充，无需手动调用）：**

```javascript
// 静态资源（manifest.assets）
window.__rclaw_asset_cache__['icon.png'] // base64 string

// 皮肤资源（manifest.skins）
window.__rclaw_skin_cache__['man']['avatar.png'] // base64 string
window.__rclaw_skin_cache__['man']['skin.json'] // parsed object
```

---

### 4.5 UIManager（sdk.ui.*）

```javascript
const ui = sdk.ui;
```

| 方法 | 说明 |
|------|------|
| `ui.showToast(message, type?, duration?)` | 显示轻提示（`'success'` / `'error'` / `'info'`） |
| `ui.showModal(title, bodyHtml, footerHtml?)` | 显示弹窗，返回 Promise（弹窗元素） |
| `ui.closeModal()` | 关闭弹窗 |
| `ui.confirm(message, onConfirm, onCancel?)` | 显示确认对话框 |
| `ui.showLoading(container, message?)` | 显示加载状态 |
| `ui.hideLoading(container)` | 隐藏加载状态 |

---

### 4.6 Router（sdk.router.*）

```javascript
const router = sdk.router;
```

| 方法 | 说明 |
|------|------|
| `router.add(path, config)` | 注册路由，支持参数如 `/chat/:agentId` |
| `router.navigate(path, replace?)` | 编程式导航 |
| `router.start()` | 启动路由（监听 popstate） |
| `router.getCurrentRoute()` | 获取当前路由信息 |

---

### 4.7 ComponentManager（sdk.components.*）

```javascript
const cm = sdk.components;
```

| 方法 | 说明 |
|------|------|
| `cm.register(name, definition)` | 注册组件 |
| `cm.renderComponent(name, container, props?)` | 渲染组件，返回 Promise |
| `cm.updateProps(name, newProps)` | 更新组件属性 |
| `cm.destroyComponent(name)` | 销毁组件 |
| `cm.getComponent(name)` | 获取组件实例 |
| `cm.getComponentDefinition(name)` | 获取组件定义 |

---

## 5. Agent 注册全流程

Agent 注册是 RClaw 的核心流程，涵盖 8 个前端步骤（Step 0-7）和后端处理。

### 5.1 整体架构

```
┌─ index.html ──────────────────────────────────────────────────────┐
│                                                                  │
│  main.js → App.init()                                           │
│             ↓                                                   │
│  app-core.js                                                     │
│    ↓ getMe() → user.wizardData.agents                           │
│    ├── 有已完成 Agent → _enterMainView() → HasAgentView          │
│    ├── 有未完成 Agent → _recoverWizard() → 断点恢复向导           │
│    └── 无 Agent → _showNoAgentView() → NoAgentView               │
│                                                      ↓            │
│  用户点击"创建 Agent" / "新建"               → _showCreateAgentWizard(0, null)  │
│                                                      ↓            │
│  wizard-main.js → initWizardLogic()                               │
│    ├── wizard-shared.js → 共享数据 & buildConfig() & saveCurrentStep()  │
│    ├── step0-skin.js ~ step6-brain.js → 各步骤 UI + 验证          │
│    └── step7-awaken.js → 动效层                                   │
│                                                      ↓            │
│  用户点击"唤醒 Agent" → doRegisterAgent()
│    ↓ sdk.api.registerAgentStep(jid, phase)
│  后端: init → memories → tools → skills → finalize (initStep=8)
│                                                      ↓            │
│  onSuccess 回调 → 重新 getMe() → _enterMainView(completed)     │
└──────────────────────────────────────────────────────────────────┘
```

### 5.2 步骤详解

#### Step 0：赋予形象（`step0-skin.js`）

- 从 `manifest.skins` 提取皮肤目录列表
- 从 `window.__rclaw_skin_cache__` 读取 `skin.json` 和 `avatar.png` 缓存
- 用户点击选择皮肤，`data.skin = 'man'` 等
- **不调后端**（仅前端状态）

#### Step 1：赋予名字（`step1-name.js` + `wizard-main.js`）

- 用户输入名称 → 自动生成拼音 JID（`toPinyin(name)`）
- 点击"下一步"时：
  - 检查 JID / 名字是否与已有 Agent 重名
  - 将 `data.skin` 写入 `agents/{jid}/skin.json`（通过 `loader.writeThemeFile`）
  - 调用 `saveCurrentStep(1)` → `POST /api/agents/init-step`，保存 `{ name, jid, initStep: 1 }`
  - 同时写入 `skin.json`

**注意：** `skin` 字段不通过 `saveInitStep` 传递，而是直接写入 `agents/{jid}/skin.json` 文件。

#### Step 2-5：身份/灵魂/规则/记忆（`step2-identity.js` 等）

- 每步填写对应文本区域
- 点击"下一步" → `saveCurrentStep(step)` → `POST /api/agents/init-step`
- `buildConfig(step)` 根据步骤构建不同请求体：
  - Step 2: `{ initStep: 2, config: { claude: "..." } }`
  - Step 3: `{ initStep: 3, config: { soul: "..." } }`
  - Step 4: `{ initStep: 4, config: { rules: "..." } }`
  - Step 5: `{ initStep: 5, config: { memory: "..." } }`

#### Step 6：赋予大脑（`step6-brain.js`）

- 从 `GET /api/plugins/list?type=model` 获取可用模型列表
- 用户选择提供商 + 输入 API Key + 模型名称
- 点击"下一步"前自动调用 `POST /api/models/test` 测试连接
- 测试通过 → `saveCurrentStep(6)` → `POST /api/agents/init-step`：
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

#### Step 7：正在唤醒（`step7-awaken.js`）

- 显示唤醒动效层（头像 + 进度环 + 日志）
- 用户点击"唤醒 Agent" → `doRegisterAgent()` → 依次调用：
  ```
  POST /api/agents/register-step { jid, phase: "init" }
  POST /api/agents/register-step { jid, phase: "memories" }
  POST /api/agents/register-step { jid, phase: "tools" }
  POST /api/agents/register-step { jid, phase: "skills" }
  POST /api/agents/register-step { jid, phase: "finalize" }  ← 后端设 initStep=8
  ```
- `finalize` 完成后：后端返回 `done: true` → 关闭弹窗 → 回调 → 重新加载

#### 后端注册阶段说明

| phase | 后端做的事 |
|-------|-----------|
| `init` | 创建 Agent 工作目录、写入 CLAUDE.md/SOUL.md/RULES.md/MEMORY.md |
| `memories` | 向量化 4 个配置文件写入 memories 表 |
| `tools` | 复制内置工具到 Agent 目录，向量化写入 tools 表 |
| `skills` | 复制内置 Skills，向量化写入 skills 表 |
| `finalize` | 初始化 LanceDB 表（7张）、写入 registered_groups 表、设 `initStep=8` |

### 5.3 向导恢复逻辑

当用户中断向导后再次进入：

```
app-core.js init()
  ↓
getMe() → user.wizardData.agents
  ↓
过滤 initStep < 8 的 Agent → incompleteAgents
  ↓
_recoverWizard(incomplete[0])
  ↓
读取 skin.json → agent.skin
  ↓
计算 resumeStep: initStep > 0 && initStep < 7 → initStep + 1
  ↓
initWizardLogic(resumeStep, config)
```

---

## 6. 状态管理机制

主题使用 `window.stateManager`（`state.js`）统一管理全局状态。

### 6.1 内置状态键

| 键 | 类型 | 说明 |
|----|------|------|
| `isLoggedIn` | boolean | 是否登录 |
| `isWebViewActive` | boolean | WebView 是否活跃 |
| `isLoading` | boolean | 加载状态 |
| `connectionType` | string | 连接类型（`local`） |
| `serverUrl` | string/null | 服务器地址 |
| `userInfo` | object/null | 用户信息 |
| `agents` | array | 所有已完成的 Agent 列表 |
| `currentAgent` | object/null | 当前选中的 Agent |
| `currentTheme` | string | 当前主题 |
| `currentSession` | object/null | 当前会话 |
| `sessions` | array | 当前 Agent 的会话列表 |
| `messages` | array | 消息列表 |
| `tasks` | array | 任务列表 |
| `currentPath` | string | 文件浏览器当前路径 |
| `currentView` | string | 当前视图（`chat` 等） |

### 6.2 用法

```javascript
// 读取
const agents = stateManager.get('agents');
const current = stateManager.get('currentAgent');

// 写入
stateManager.set('currentAgent', agent);

// 批量写入
stateManager.set({ agents: [], currentAgent: null });

// 订阅变化
stateManager.subscribe('currentAgent', function(agent) {
    // agent 变化时自动调用
    _updateDisplay(agent);
});
```

---

## 7. 核心组件说明

### 7.1 app-core.js（`App` 类）

**职责：**
- 应用生命周期管理（init → 判断入口）
- 视图切换（`_enterMainView` / `_showNoAgentView` / `_showErrorView`）
- 初始化所有子模块
- Tab 导航
- 初始数据加载（`_loadInitialData`）

**关键方法：**

| 方法 | 说明 |
|------|------|
| `init()` | 应用启动入口 |
| `_enterMainView(agents)` | 进入主界面（HasAgentView） |
| `_showNoAgentView()` | 渲染无 Agent 引导页 |
| `_showCreateAgentWizard(startStep, config)` | 打开创建 Agent 向导（step 为起始步骤，config 为恢复配置） |
| `_recoverWizard(agent)` | 恢复中断的向导（从 wizardData 读取未完成 Agent） |
| `_loadInitialData()` | 加载初始 session |
| `_loadTopbarStats()` | 加载顶部 Token 统计 |

### 7.2 app-agent.js（Agent 切换管理）

**关键方法：**

| 方法 | 说明 |
|------|------|
| `_selectAgent(jid)` | 选中 Agent → set currentAgent → loadSessions |
| `_loadSessionsForAgent(agent)` | 加载 Agent 会话列表 |
| `_loadAvatar(agent, callback, jid?)` | 异步加载 Agent 头像（读 `agent.config.skin`） |

**头像加载逻辑：**
```
_loadAvatar(agent)
  ↓
读取 agent.skin → 'man'（来自 wizardData.agents[jid].skin）
  ↓
loadMedia('default', 'skins/man/avatar.png')
  ↓ 成功
callback(img) → 缓存到 _avatarCache[jid]
  ↓ 失败
loadMedia('default', 'skins/default/avatar.png') → 兜底
```

> **重要：** Agent 的 skin 字段存储在 `wizardData.agents[jid].skin`，不是 `agent.config.skin`。在 Agent 数据加载完成后，需确保从 wizardData 中正确提取 skin 值，否则头像会 fallback 到 `default`。

### 7.3 app-chat.js（聊天模块）

**核心状态：**
- `_streamEl` / `_streamMsgId` / `_streamRaw` → 流式渲染状态
- `_renderedMsgIds` → 防重渲染
- `_currentSessionId` → 防止历史消息跨 session 覆盖

**消息加载流程：**

```
currentSession 变化（state 订阅触发 或 显式调用）
  ↓
_loadHistory(sessionId)
  ↓
清空区域 → 显示 loading
  ↓
getMessages(jid, sessionId)
  ↓
messages.length === 0 → 显示欢迎页
  ↓ 否则逐条渲染 + 异步加载头像
```

**WebSocket 消息流：**

```
ws.on('message', msg)
  ↓
有 _streamEl → 追加到当前气泡
  ↓ 无
创建新气泡 _createAgentBubble() → 异步加载头像
  ↓
更新 .hv-msg-bubble 内容
```

### 7.4 消息内容解析（`_renderMedia`）

所有 Agent 返回的文本消息在渲染前会经过 `_parseContent()` 处理，流程为：

```
原始文本
  ↓
提取 [TOUSER] 块（取第一个到第二个之间的内容）
  ↓
Markdown 渲染（代码块/加粗/斜体/列表等）
  ↓
媒体标签解析（IMAGE / VIDEO / VOICE / FILE / LINK 等）
```

#### 7.4.1 Markdown 标签

| 格式 | 效果 |
|------|------|
| `` `code` `` | 行内代码 |
| `` ```lang\ncode\n``` `` | 代码块（lang 可选） |
| `**text**` | 加粗 |
| `*text*` | 斜体 |
| `~~text~~` | 删除线 |
| `- item` | 无序列表项 |
| `\n` | 换行 `<br>` |

#### 7.4.2 媒体标签

媒体标签由 Connector 层转换后，前端 `_renderMedia()` 接收标准标签格式并渲染为 HTML。以下是所有支持的标签格式（Connector 已将 Agent 的 JSON 对象转换为这些格式）：

**图片**

```javascript
// 单张图片（可选说明文字）
[IMAGE]https://example.com/photo.jpg
[IMAGE]https://example.com/photo.jpg|风景照

// 多张图片（逗号或换行分隔）
[IMAGES]https://a.jpg,https://b.jpg

// Connector 直接返回 Base64 时（无需 HTTP 请求）
[IMAGE]data:image/jpeg;base64,/9j/4AAQSkZJRg...|风景照
```

**视频**

```javascript
// 格式1：花括号（URL + 说明）
[VIDEO]{https://example.com/video.mp4,这是一段演示视频}

// 格式2：竖线分隔
[VIDEO]https://example.com/video.mp4|演示视频
```

**音频**

```javascript
// 格式1：花括号
[VOICE]{https://example.com/audio.mp3,语音消息}

// 格式2：竖线分隔
[VOICE]https://example.com/audio.mp3|语音消息
```

**文件**

```javascript
// 格式：URL|文件名|文件大小（字节，可选）
[FILE]https://example.com/doc.pdf|文档.pdf|204800
[FILE]https://example.com/report.docx|报告.docx
```

渲染效果：文件图标 + 文件名 + 大小，链接可点击下载。

**链接**

```javascript
// 格式1：花括号
[LINK]{https://example.com,访问示例网站}

// 格式2：竖线分隔
[LINK]https://example.com|访问示例网站
```

**位置**

```javascript
// 格式：名称|纬度|经度
[LOCATION]{公司地址,31.2304,121.4737}
```

渲染效果：地点名称 + 坐标 + 跳转 Google Maps 链接。

**支付**

```javascript
// 格式：支付链接|金额|订单号
[PAYMENT]{https://pay.example.com/t/123,99.00,ORDER_12345}
```

渲染效果：待支付金额 + 订单号 + "去支付"按钮。

**订单**

```javascript
// 格式：订单号|金额|状态
[ORDER]{ORD_001,199.00,paid}
[ORDER]{ORD_002,299.00,pending}
```

渲染效果：订单号 + 金额 + 状态文字（paid/已完成 绿色，其余橙黄色）。

#### 7.4.3 TOUSER 块解析

如果消息中包含 `[TOUSER]`，`_parseContent()` 会提取第一个和第二个 `[TOUSER]` 之间的内容作为实际展示文本，用于 Agent 内心独白与对外回复的分离。

```javascript
// 原始消息
"好的，我来帮你处理这个问题。\n[TOUSER]好的，这是处理结果。\n[TOUSER]（我在思考下一步）"

// 解析后显示的内容
"好的，这是处理结果。"
```

#### 7.4.4 接入自定义标签

`_renderMedia()` 末尾 `return text` 之前追加新的 `replace` 即可：

```javascript
function _renderMedia(text) {
    // ... 现有标签解析 ...

    // 添加自定义标签，例如：
    text = text.replace(/\[MARKDOWN\]([\s\S]*?)\[\/MARKDOWN\]/g, function(_, content) {
        return '<div class="custom-block">' + _renderMarkdown(content) + '</div>';
    });

    return text;
}
```

### 7.5 发送文件（Base64 发送）

`default` 主题暂未接入文件发送功能，但 SDK 已支持。以下是完整的接入方式：

#### 7.5.1 原理

Agent 可以处理图片、文件等附件，前端通过 `ws.sendFile()` 将文件转为 Base64 发送，Agent 收到后进行解析并回复。

#### 7.5.2 前端选文件

```html
<!-- 隐藏的文件 input -->
<input type="file" id="fileInput" accept="image/*,.pdf,.docx" style="display:none">

<!-- 发送按钮旁边的附件按钮 -->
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
        fileInput.value = ''; // 清空以便重复选择同一文件
    });
}
```

#### 7.5.3 读取为 Base64（FileReader）

```javascript
function _readFileAsBase64(file) {
    return new Promise(function(resolve, reject) {
        var reader = new FileReader();
        reader.onload = function(e) {
            // e.target.result = "data:image/png;base64,iVBORw0KG..."
            // 去掉 data:...;base64, 前缀
            var b64 = e.target.result.split(',')[1];
            resolve(b64);
        };
        reader.onerror = function() {
            reject(new Error('文件读取失败'));
        };
        reader.readAsDataURL(file);
    });
}
```

#### 7.5.4 发送文件

```javascript
function _sendFile(file) {
    _readFileAsBase64(file).then(function(b64) {
        // 追加用户气泡（显示本地预览）
        _appendUserBubble('📎 已发送附件: ' + file.name);

        // 通过 WebSocket 发送
        return sdk.ws.sendFile(file.name, b64, jid);
    }).catch(function(err) {
        console.error('[Chat] 文件发送失败:', err);
        window.showToast('文件发送失败: ' + err.message, 'error');
    });
}
```

#### 7.5.5 发送文本 + 文件组合

如果需要同时发送文本和附件，先 `ws.send()` 发送文本，再 `ws.sendFile()` 发送文件：

```javascript
// 1. 先发文本（Agent 知道即将收到附件）
await sdk.ws.send('请分析这张图片', jid);

// 2. 再发文件（Agent 收到后处理）
await sdk.ws.sendFile('photo.jpg', b64, jid);
```

#### 7.5.6 大文件注意事项

- Base64 编码会使文件体积增大约 33%
- 建议对大文件（如视频）做前端压缩或大小限制
- `ws.sendFile()` 有 30 秒超时，文件不宜过大
- 如果需要断点续传或大文件支持，需要扩展 SDK

### 7.6 端到端消息格式链路

消息从 Agent 容器发出到前端渲染，经历两段转换：

```
Agent 容器（JSON 对象）
  ↓  Connector 格式化（formatMessage）
Connector 转发（WebSocket）
  ↓  前端渲染（_renderMedia）
最终 HTML
```

#### 7.6.1 Connector 层转换（Rust）

Agent 发出的消息是 JSON 对象，Connector 通过 `formatMessage` 将其转换为前端可识别的标签格式：

**图片 / 文件 / 视频 / 语音（Connector 读取文件转 Base64）**

Agent 发来的是文件相对路径，Connector 直接读取对应文件，转换为 `data:mime;base64,...` 格式，前端 `<img src>` / `<video src>` / `<audio src>` 可直接渲染，无需额外请求。

```javascript
// Agent 发来（JSON 对象）
{
  IMAGE: "uploads/photo.jpg",
  caption: "风景照"
}

// Connector 转换后（Base64 data URL）
[IMAGE]data:image/jpeg;base64,/9j/4AAQSkZJRg...|风景照
```

Connector 层完整实现：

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
            logger.warn(`[formatMessage] 读取文件失败: ${fileFullPath}`);
        }

        // 文件不存在时 fallback：只传文件名，前端感知不到内容
        return `[${type}]${filename}|${caption || ''}`;
    }
);
```

> **前端渲染注意：** 转换后标签格式变为 `[IMAGE]data:image/jpeg;base64,...|说明`，前端 `_renderMedia()` 中的正则 `[^\|\]]+` 可以直接匹配 Base64 字符串，无需修改渲染代码。如果需要，可在正则末尾加 `i` 标志兼容大小写 MIME。

**链接（JSON 对象）**

```javascript
// Agent 发来
{ LINK: { url: "https://example.com", text: "访问网站" } }

// Connector 转换后
[LINK]https://example.com|访问网站
```

```javascript
converted = converted.replace(/\[LINK\](\{[^}]+\})/g, (_, data) => {
    const link = JSON.parse(data);
    return `[LINK]${link.url}|${link.text || '点击链接'}`;
});
```

**位置**

```javascript
// Agent 发来
{ LOCATION: { name: "公司地址", lat: 31.2304, lng: 121.4737 } }

// Connector 转换后
[LOCATION]公司地址|31.2304,121.4737
```

```javascript
converted = converted.replace(/\[LOCATION\](\{[^}]+\})/g, (_, data) => {
    const loc = JSON.parse(data);
    return `[LOCATION]${encodeURIComponent(loc.name)}|${loc.lat},${loc.lng}`;
});
```

**支付**

```javascript
// Agent 发来
{ PAYMENT: { url: "https://pay.example.com/t/123", amount: "99.00", orderId: "ORDER_001" } }

// Connector 转换后
[PAYMENT]https://pay.example.com/t/123|99.00|ORDER_001
```

```javascript
converted = converted.replace(/\[PAYMENT\](\{[^}]+\})/g, (_, data) => {
    const payment = JSON.parse(data);
    return `[PAYMENT]${payment.url}|${payment.amount}|${payment.orderId}`;
});
```

**订单**

```javascript
// Agent 发来
{ ORDER: { id: "ORD_001", amount: "199.00", status: "paid" } }

// Connector 转换后
[ORDER]ORD_001|199.00|paid
```

```javascript
converted = converted.replace(/\[ORDER\](\{[^}]+\})/g, (_, data) => {
    const order = JSON.parse(data);
    return `[ORDER]${order.id}|${order.amount}|${order.status}`;
});
```

#### 7.6.2 前端接收链路

```
WebSocket 消息
  ↓
app-chat.js _bindWS()
  ↓
ws.on('message', msg) → msg.content
  ↓
_parseContent(msg.content)
  ↓
TOUSER 提取 → Markdown 渲染 → 媒体标签解析
  ↓
最终 HTML → .hv-msg-bubble.innerHTML
```

> **注意：** 如果 Connector 层已经完成了格式转换，前端的 `_renderMedia()` 就能直接渲染。如果 Agent 直接发送 `[IMAGE]...` 等标签（不需要 JSON 包装），Connector 层的 `formatMessage` 可以直接透传，前端解析逻辑保持不变。

---

## 8. 未使用但可接入的 API

以下 API 在 `default` 主题中未被调用，但可用于扩展功能。

### 8.1 文件管理

```javascript
// 读取 Agent 工作区文件
const content = await sdk.api.readFile(jid, 'CLAUDE.md');

// 写入 Agent 工作区文件
await sdk.api.writeFile(jid, 'notes.txt', 'Hello World');

// 列出 Agent 工作区文件
const files = await sdk.api.getFiles(jid, 'media');
```

### 8.2 插件管理

```javascript
// 查看已安装的工具/技能
const tools = await sdk.api.getTools(jid);
const skills = await sdk.api.getSkills(jid);

// 添加工具/技能到 Agent
await sdk.api.addTool(jid, 'web_search');
await sdk.api.addSkill(jid, 'deep-research');

// 从 Agent 移除
await sdk.api.removeTool(jid, 'web_search');
await sdk.api.removeSkill(jid, 'deep-research');
```

### 8.3 模型管理

```javascript
// 查看已安装模型
const models = await sdk.api.getAgentModels(jid);

// 安装/卸载/切换模型
await sdk.api.addAgentModel(jid, 'deepseek');
await sdk.api.removeAgentModel(jid, 'deepseek');
await sdk.api.setAgentModel(jid, 'deepseek');

// 获取当前模型配置
const cfg = await sdk.api.getAgentModelConfig(jid);
```

### 8.4 插件市场

```javascript
// 获取插件市场列表
const market = await sdk.api.getPluginMarket('tool');
const market = await sdk.api.getPluginMarket('skill');

// 安装插件
await sdk.api.installPlugin('tool', 'web_search', 'https://cdn.rclaw.me/tools/web_search.tar.gz');

// 检查更新
const update = await sdk.api.checkPluginUpdate('tool', 'web_search', '1.0.0');
if (update.hasUpdate) {
    // 有新版本
}
```

### 8.5 Token 历史

```javascript
// 获取 Token 使用趋势
const history = await sdk.api.getTokenHistory(jid, 'week');
// history.data = [{ date: '2025-05-01', total: 12345 }, ...]

// 全局 Token 汇总
const summary = await sdk.api.getTokenSummary();
// summary.totalToday, summary.totalThisMonth
```

### 8.6 任务管理

```javascript
// 获取已完成任务
const completed = await sdk.api.getCompletedTasks(jid);

// 获取待执行任务
const pending = await sdk.api.getPendingTasks(jid);

// 所有 Agent 任务汇总
const allTasks = await sdk.api.getAllTasks();
```

### 8.7 Agent 管理

```javascript
// 重启 Agent（配置变更后需要）
await sdk.api.restartAgent(jid);

// 重命名 Agent
await sdk.api.renameAgent(jid, '新名字');

// 删除 Agent
await sdk.api.deleteAgent(jid);
```

### 8.8 系统重置

```javascript
// 恢复出厂设置（危险操作）
await sdk.api.systemReset('admin@example.com', 'password');
```

---

## 9. 主题开发规范

### 9.1 文件加载顺序

`manifest.json` 中的 `js` 数组按顺序执行，以下顺序必须遵守：

1. `state.js` — 状态管理器（其他所有模块依赖它）
2. `utils.js` — 工具函数
3. `pinyin.js` — 拼音转换（如需要）
4. `ui.js` — UI 工具
5. `wizard/*.js` — 向导模块（按 step0 → step7 顺序）
6. `wizard/wizard-main.js` — 向导主调度
7. `app/*.js` — 应用模块
8. `main.js` — 入口文件

### 9.2 CSS 变量

主题通过 CSS 变量定义设计系统，必须包含在 `variables.css` 中：

```css
:root {
  /* 主题色 */
  --hv-primary: #8b5cf6;
  --hv-primary-hover: #7c3aed;
  --hv-primary-gradient: linear-gradient(135deg, #8b5cf6, #6366f1);

  /* 文字颜色 */
  --hv-text-primary: #e2e8f0;
  --hv-text-secondary: #94a3b8;
  --hv-text-muted: #64748b;

  /* 背景 */
  --hv-bg-primary: #07080c;
  --hv-bg-card: #0f1117;
  --hv-bg-card-hover: #161923;

  /* 边框 */
  --hv-border: rgba(139, 92, 246, 0.15);
  --hv-border-light: rgba(255, 255, 255, 0.06);

  /* 间距 */
  --hv-gap-sm: 8px;
  --hv-gap-md: 16px;
  --hv-gap-lg: 24px;
  --hv-gap-xl: 32px;

  /* 圆角 */
  --hv-radius-sm: 6px;
  --hv-radius-md: 10px;
  --hv-radius-lg: 16px;

  /* 阴影 */
  --hv-shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.3);
  --hv-shadow-md: 0 4px 16px rgba(0, 0, 0, 0.4);
  --hv-shadow-glow: 0 0 20px rgba(139, 92, 246, 0.3);
}
```

### 9.3 全局状态 vs 模块状态

| 什么放 stateManager | 什么放模块内部 |
|---------------------|----------------|
| 当前 Agent | 流式消息 DOM 引用 |
| 当前 Session | 防重渲染集合 |
| Agent 列表 | 加载状态 |
| Tab 视图 | 表单临时值 |

### 9.4 头像加载最佳实践

```
1. Agent 数据加载时 → 读 skin.json → agent.config.skin
2. app-agent.js _loadAvatar() → 加载头像
3. 头像缓存 _avatarCache → 避免重复加载
```

**典型 bug 场景：** 创建 Agent 后，`agent.skin` 未从 `wizardData.agents[jid].skin` 正确提取，导致 `_loadAvatar` fallback 到 `default`。**解决方案：** Agent 数据加载完成后立即从 `user.wizardData.agents[jid].skin` 读取皮肤值并注入 `agent` 对象。

### 9.5 WebSocket 消息类型

| 类型 | 内容特征 | 消费模块 |
|------|---------|---------|
| `message` | 普通回复文本 | app-chat.js |
| `process` | `[PROCESS]` 标记 | app-process-feed.js |
| `thinking` | `[THINKING]` 标记 | app-process-feed.js |

### 9.6 SDK 初始化检查

```javascript
// 在所有使用 SDK 的代码前
if (!window.__rclaw_sdk_ready__ || !window.RClawSDK) {
    console.error('[Module] SDK 未就绪');
    return;
}
```

### 9.7 构建新主题注意事项

1. **`manifest.json`** 必须包含 `js`（含 `state.js`）、`css`、`components`
2. **`index.html`** 只需一个 `#app` 容器，其余由 JS 动态渲染
3. **入口文件**（如 `main.js`）需等待 `window.__rclaw_sdk_ready__`
4. **组件 HTML** 放在 `manifest.components` 中，用 `loader.getComponentHTML(name)` 获取
5. **皮肤资源** 放在 `manifest.skins` 中，会自动预加载到 `window.__rclaw_skin_cache__`

---

*文档版本：1.0.0 | 最后更新：2026-05-07*
