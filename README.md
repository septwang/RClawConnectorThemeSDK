<p align="center">
  <img src="docs/assets/logo.png" alt="RClaw" width="88">
</p>

<h1 align="center">RClaw Theme SDK</h1>

<p align="center">
  <strong>Build custom, native-feeling themes for RClaw Connector.</strong><br>
  TypeScript SDK · ESM bundle · full Chinese &amp; English developer guides
</p>

<p align="center">
  <img alt="version 2.1.0" src="https://img.shields.io/badge/version-2.1.0-6f7cff?style=flat-square">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="ESM" src="https://img.shields.io/badge/ESM-ready-22c55e?style=flat-square">
  <a href="LICENSE"><img alt="License: AGPLv3 + commercial exemption" src="https://img.shields.io/badge/license-AGPLv3%20%2B%20commercial%20exemption-22c55e?style=flat-square"></a>
</p>

<p align="center">
  <img src="docs/assets/screenshot-main.png" alt="RClaw Connector — 使用 RClaw Theme SDK 构建的界面" width="820">
</p>

<p align="center"><sub>RClaw Connector · 由 Theme SDK 驱动的主题界面</sub></p>

**RClaw Theme SDK** 是 RClaw Connector 的主题开发工具包。主题运行在 Connector 的沙箱 iframe 中，SDK 把与宿主通信、调用后端 API、接收 WebSocket、加载资源和管理 UI 的能力统一挂载到 `window.RClawSDK`。

> The TypeScript toolkit for building sandboxed themes for [RClaw Connector](https://github.com/septwang/RClawConnector).

<p align="center">
  <a href="#快速开始">快速开始</a> · <a href="#sdk-能力">SDK 能力</a> · <a href="#开发文档">开发文档</a> · <a href="#相关项目">相关项目</a>
</p>

## ✨ SDK 能力

- **`sdk.api`** — Agent、会话、项目、任务、文件、模型、插件等 API 客户端。
- **`sdk.ws`** — 接收实时消息、思考过程、Agent 状态和流式回复。
- **`sdk.loader` / `sdk.ui` / `sdk.router` / `sdk.components`** — 资源加载、弹窗提示、页面路由与组件管理。
- **`sdk.chat.timeline()`** — 聊天时间线和工具过程合并展示，支持分页与实时追加。
- **`sdk.md`** — 内置 Markdown 渲染（marked + Shiki），并支持 Mermaid。
- **`sdk.ask` / `sdk.plan` / `sdk.projectWorkspace`** — 提问卡片、计划面板和项目工作区等完整组件。
- **TypeScript 类型声明** — SDK 构建时生成 `.d.ts`，主题开发有自动补全。

## 🚀 快速开始

```bash
git clone https://github.com/septwang/RClawConnectorThemeSDK.git
cd RClawConnectorThemeSDK
npm install
npm run build
```

构建产物：
- `dist/rclaw-sdk.js` — ESM bundle（同时挂载全局 `window.RClawSDK`）
- `dist/index.d.ts` — TypeScript 类型声明
- `dist/rclaw-sdk.js.map` — source map

把 `dist/rclaw-sdk.js` 复制到主题目录（示例中为 `./rclaw-sdk.js`），在 `index.html` 中加载，等待 `window.__rclaw_sdk_ready__` 后即可使用：

```html
<script type="module" src="./rclaw-sdk.js"></script>
<script type="module">
  const waitForSDK = async () => {
    while (!window.__rclaw_sdk_ready__) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const agents = await window.RClawSDK.api.getAgents();
    console.log(agents);
  };
  waitForSDK();
</script>
```

一个主题目录通常包含：

```text
my-theme/
├── manifest.json      # 资源清单
├── index.html         # 入口 HTML
├── css/
├── js/
├── components/
└── assets/
```

## 📚 开发文档

- [RClaw 主题开发指南（中文）](THEME_DEVELOPMENT_GUIDE.md)
- [RClaw Theme Development Guide (English)](THEME_DEVELOPMENT_GUIDE_EN.md)
- [版本规则](VERSIONING.md)

文档涵盖主题目录结构、`manifest.json` 规范、SDK 全 API 索引、Agent 注册流程、状态管理与主题开发规范。

## 📸 更多界面

<p align="center">
  <img src="docs/assets/screenshot-workspace.png" width="820" alt="RClaw Connector — 主题渲染的工作区：项目进度、里程碑与成员">
</p>

<p align="center"><sub>由 RClaw Theme SDK 驱动的 Agent 工作区</sub></p>

<p align="center">
  <img src="docs/assets/screenshot-new-agent.png" width="820" alt="RClaw Connector — 新建 Agent">
</p>

<p align="center"><sub>新建 Agent：模板创建与自由创建</sub></p>

## 相关项目

| 项目 | 说明 |
| --- | --- |
| [RClawConnector](https://github.com/septwang/RClawConnector) | RClaw 跨平台客户端 |
| [RClawServer](https://github.com/septwang/RClawServer) | RClaw Server 后端源码（Linux / macOS） |
| [www.rclaw.me](https://www.rclaw.me) | 官网与产品介绍 |

## License

[AGPLv3 + commercial exemption](LICENSE)
