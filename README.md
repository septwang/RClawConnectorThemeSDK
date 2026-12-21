RClaw 主题开发指南

目录

概述



主题文件结构



SDK 核心模块



主题入口



资源加载系统



API 调用指南



WebSocket 实时通信



路由系统



组件系统



UI 管理器



工具函数



皮肤系统



调试模式



完整示例



1\. 概述

什么是 RClaw 主题？

RClaw 主题是一套完整的前端应用框架，包含 HTML、CSS、JavaScript 和资源文件。主题运行在 Connector 提供的 iframe 沙箱环境中，通过 SDK 与 Connector 和后端服务器进行安全通信。



主题运行原理

text

┌─────────────────────────────────────────────────────────┐

│  Connector（桌面客户端）                                  │

│                                                         │

│  ┌───────────────────────────────────────────────────┐  │

│  │  iframe sandbox（沙箱环境）                        │  │

│  │                                                   │  │

│  │  主题 HTML/CSS/JS                                  │  │

│  │       │                                           │  │

│  │       ▼                                           │  │

│  │  SDK（RClawSDK）                                  │  │

│  │       │                                           │  │

│  │       ▼ postMessage                               │  │

│  └───────┬───────────────────────────────────────────┘  │

│          │                                              │

│          ▼                                              │

│  Connector 主进程                                       │

│       │                                                 │

│       ▼                                                 │

│  Rust 加密通信 → 后端服务器                              │

└─────────────────────────────────────────────────────────┘

核心特性

安全沙箱：主题运行在 allow-scripts 沙箱中，无法直接访问网络



加密通信：所有 API 请求通过 Connector 的 RSA+AES 混合加密转发



本地资源：主题文件存储在本地，由 Connector 通过 Rust 命令读取



官方 SDK：SDK 由 Connector 注入，不可被主题篡改，确保 API 调用安全



2\. 主题文件结构

text

default/                          # 主题根目录

├── index.html                    # 入口页面（唯一必需的 HTML）

├── theme.json                    # 主题配置

├── manifest.json                 # 资源清单

├── assets/                       # 静态资源

│   └── icon/

│       └── icon.png

├── skins/                        # 皮肤目录

│   ├── default/

│   │   ├── skin.json

│   │   └── avatar.png

│   ├── girl/

│   │   ├── skin.json

│   │   └── avatar.png

│   └── man/

│       ├── skin.json

│       └── avatar.png

├── css/                          # 样式文件

│   ├── variables.css

│   ├── main.css

│   └── components/

│       ├── ChatArea.css

│       └── ...

├── js/                           # JavaScript 文件

│   ├── main.js                   # 应用入口

│   ├── app.js                    # 全局状态

│   └── modules/

│       ├── chat.js

│       ├── agents.js

│       ├── sessions.js

│       ├── tasks.js

│       ├── files.js

│       ├── settings.js

│       ├── utils.js

│       └── ui.js

└── components/                   # HTML 组件

&#x20;   ├── ChatArea.html

&#x20;   ├── SessionList.html

&#x20;   ├── TaskList.html

&#x20;   ├── Calendar.html

&#x20;   ├── FileManager.html

&#x20;   ├── Settings.html

&#x20;   ├── NoAgentView.html

&#x20;   ├── HasAgentView.html

&#x20;   ├── CreateAgentWizard.html

&#x20;   └── ConfirmModal.html

theme.json

主题配置文件，定义主题的基本信息：



json

{

&#x20;   "name": "RClaw Default",

&#x20;   "version": "1.0.0",

&#x20;   "author": "RClaw",

&#x20;   "description": "RClaw 默认办公主题"

}

manifest.json

资源清单文件，声明主题需要的所有 CSS、JS 和 HTML 组件：



json

{

&#x20;   "name": "RClaw Default Theme",

&#x20;   "version": "1.0.0",

&#x20;   "author": "RClaw",

&#x20;   "description": "RClaw 默认智能办公主题",

&#x20;   "css": \[

&#x20;       "/default/css/variables.css",

&#x20;       "/default/css/main.css",

&#x20;       "/default/css/components/ChatArea.css"

&#x20;   ],

&#x20;   "js": \[

&#x20;       "/default/js/app.js",

&#x20;       "/default/js/modules/utils.js",

&#x20;       "/default/js/modules/ui.js",

&#x20;       "/default/js/modules/agents.js",

&#x20;       "/default/js/modules/chat.js",

&#x20;       "/default/js/main.js"

&#x20;   ],

&#x20;   "components": {

&#x20;       "NoAgentView": "/default/components/NoAgentView.html",

&#x20;       "HasAgentView": "/default/components/HasAgentView.html",

&#x20;       "ChatArea": "/default/components/ChatArea.html",

&#x20;       "SessionList": "/default/components/SessionList.html"

&#x20;   }

}

字段说明：



字段	类型	说明

css	string\[]	CSS 文件路径列表，按顺序加载并注入到 <head>

js	string\[]	JavaScript 文件路径列表，按顺序加载并执行

components	Record<string, string>	HTML 组件映射，key 为组件名称，value 为文件路径

3\. SDK 核心模块

3.1 获取 SDK 实例

SDK 由 Connector 自动注入到主题 HTML 的 <head> 中，并自动初始化。完成后设置 window.\_\_rclaw\_sdk\_ready\_\_ = true。



通过轮询检查此标记来获取 SDK：



javascript

function waitForSDK() {

&#x20;   if (window.\_\_rclaw\_sdk\_ready\_\_) {

&#x20;       const sdk = window.RClawSDK;

&#x20;       // 开始使用 SDK

&#x20;       startMyApp(sdk);

&#x20;   } else {

&#x20;       setTimeout(waitForSDK, 50);

&#x20;   }

}

waitForSDK();

3.2 SDK 模块一览

模块	访问方式	说明

API 客户端	sdk.api	调用后端 API（Agent、消息、工具等）

WebSocket	sdk.ws	实时消息推送

资源加载器	sdk.loader	加载 CSS、JS、HTML 组件、图片

UI 管理器	sdk.ui	弹窗、Toast、确认框

路由器	sdk.router	单页应用路由管理

组件管理器	sdk.components	组件的注册、渲染、生命周期

4\. 主题入口

4.1 index.html

主题入口文件，定义 HTML 结构和启动脚本：



html

<!DOCTYPE html>

<html lang="zh-CN">

<head>

&#x20;   <meta charset="UTF-8">

&#x20;   <meta name="viewport" content="width=device-width, initial-scale=1.0">

&#x20;   <title>我的主题</title>

</head>

<body>

&#x20;   <!-- 主应用容器 -->

&#x20;   <div id="app"></div>



&#x20;   <!-- 全局模态框容器 -->

&#x20;   <div id="modalContainer"></div>



&#x20;   <!-- Toast 提示容器 -->

&#x20;   <div id="toastContainer" class="toast-container"></div>



&#x20;   <script>

&#x20;       // 全局状态

&#x20;       window.sdk = null;

&#x20;       window.appState = {

&#x20;           agents: \[],

&#x20;           currentAgent: null,

&#x20;           currentView: 'chat'

&#x20;       };



&#x20;       // 轮询等待 SDK 就绪

&#x20;       function waitForSDK() {

&#x20;           if (window.\_\_rclaw\_sdk\_ready\_\_) {

&#x20;               const sdk = window.RClawSDK;

&#x20;               sdk.loader.loadManifest('/我的主题/manifest.json')

&#x20;                   .then(() => sdk.loader.loadAll())

&#x20;                   .then(() => sdk.loader.loadJS('/我的主题/js/main.js'))

&#x20;                   .then(() => startApp(sdk))

&#x20;                   .catch(function(err) {

&#x20;                       console.error('启动失败:', err);

&#x20;                   });

&#x20;           } else {

&#x20;               setTimeout(waitForSDK, 50);

&#x20;           }

&#x20;       }

&#x20;       waitForSDK();

&#x20;   </script>

</body>

</html>

4.2 main.js 基本结构

javascript

// 启动应用

window.startApp = async function(sdk) {

&#x20;   // 加载资源清单

&#x20;   await sdk.loader.loadManifest('/我的主题/manifest.json');

&#x20;   await sdk.loader.loadAll();



&#x20;   // 获取 Agent 列表

&#x20;   const agents = await sdk.api.getAgents();



&#x20;   if (agents.length === 0) {

&#x20;       // 没有 Agent：显示欢迎页

&#x20;       const html = sdk.loader.getComponentHTML('NoAgentView');

&#x20;       document.getElementById('app').innerHTML = html;

&#x20;       initWelcomeView();

&#x20;   } else {

&#x20;       // 有 Agent：显示主界面

&#x20;       const html = sdk.loader.getComponentHTML('HasAgentView');

&#x20;       document.getElementById('app').innerHTML = html;

&#x20;       initMainView(agents);

&#x20;   }

};



function initWelcomeView() {

&#x20;   // 初始化欢迎页逻辑

}



function initMainView(agents) {

&#x20;   // 初始化主界面逻辑

}

5\. 资源加载系统

5.1 加载资源清单

javascript

// 加载 manifest.json

await sdk.loader.loadManifest('/default/manifest.json');



// 加载清单中声明的所有资源（CSS、JS、HTML 组件）

await sdk.loader.loadAll();

5.2 单独加载 CSS

javascript

const cssContent = await sdk.loader.loadCSS('/default/css/main.css');

// CSS 会自动注入到 <head> 中

5.3 单独加载 JS

javascript

const module = await sdk.loader.loadJS('/default/js/main.js');

// JS 代码会通过 new Function() 执行

// 模块的 exports 对象作为返回值

5.4 加载 HTML 组件

javascript

const html = await sdk.loader.loadHTML('ChatArea', '/default/components/ChatArea.html');

// HTML 内容被缓存，可通过 getComponentHTML 获取

5.5 获取已加载的组件

javascript

const componentHtml = sdk.loader.getComponentHTML('ChatArea');

document.getElementById('container').innerHTML = componentHtml;

5.6 加载图片/二进制文件

javascript

// 加载皮肤头像

const base64 = await sdk.loader.loadMedia('default', 'skins/girl/avatar.png');

document.getElementById('avatar').src = 'data:image/png;base64,' + base64;

5.7 加载文本文件

javascript

// loadJS 和 loadCSS 内部通过 readFile 加载

// 也可以直接使用底层方法（不推荐，建议用 loadJS/loadCSS/loadHTML/loadMedia）

6\. API 调用指南

6.1 获取 Agent 列表

javascript

const agents = await sdk.api.getAgents();

console.log(agents);

// \[

//   { id: 'agent\_001', name: '我的助手', isMain: true, initStep: 4 },

//   { id: 'agent\_002', name: '客服机器人', isMain: false, initStep: 4 }

// ]

6.2 获取会话列表

javascript

const sessions = await sdk.api.getSessions('agent\_001');

console.log(sessions);

// \[

//   { id: 'session\_001', filename: '20240115\_1', created\_at: 1705305600, preview: '你好...' }

// ]

6.3 获取消息列表

javascript

const messages = await sdk.api.getMessages('agent\_001', 'session\_001');

console.log(messages);

// \[

//   { role: 'user', content: '你好', timestamp: 1705305600 },

//   { role: 'assistant', content: '你好！有什么可以帮助你的？', timestamp: 1705305660 }

// ]

6.4 发送消息

javascript

// 通过 WebSocket 发送（推荐）

sdk.ws.send('你好，请帮我写一段代码', 'agent\_001');

注意：发送消息使用 WebSocket 客户端，不是 API 客户端。



6.5 创建 Agent

javascript

await sdk.api.fetch('/api/agents/register', 'POST', {

&#x20;   jid: 'my\_agent',

&#x20;   name: '我的助手',

&#x20;   skin: 'default',

&#x20;   config: {

&#x20;       claude: '你是一个友好的助手',

&#x20;       model: {

&#x20;           provider: 'deepseek',

&#x20;           apiKey: 'sk-xxx',

&#x20;           model: 'deepseek-chat'

&#x20;       }

&#x20;   }

});

6.6 设置 Agent 配置

javascript

await sdk.api.fetch('/api/agents/init-step', 'POST', {

&#x20;   jid: 'agent\_001',

&#x20;   config: {

&#x20;       name: '新名称',

&#x20;       initStep: 4,

&#x20;       config: { ... }

&#x20;   }

});

6.7 删除 Agent

javascript

await sdk.api.deleteAgent('agent\_001');

6.8 重命名 Agent

javascript

await sdk.api.renameAgent('agent\_001', '新名称');

6.9 获取 Token 用量

javascript

const usage = await sdk.api.getTokenUsage('agent\_001');

console.log(usage.today.totalTokens);    // 今日总 Token

console.log(usage.thisMonth.totalTokens); // 本月总 Token

console.log(usage.currentSession.totalTokens); // 当前会话 Token

6.10 获取工具列表

javascript

const tools = await sdk.api.getTools('agent\_001');

// \[{ id: 'web\_search', name: '网页搜索', description: '搜索互联网信息' }]

6.11 添加/移除工具

javascript

await sdk.api.addTool('agent\_001', 'web\_search');

await sdk.api.removeTool('agent\_001', 'web\_search');

6.12 获取文件列表

javascript

const files = await sdk.api.fetch('/api/agents/files?path=/\&jid=agent\_001');

// \[{ name: 'readme.md', type: 'file', size: 1024 }, { name: 'src', type: 'directory' }]

6.13 通用 API 请求

javascript

// 对于 SDK 没有封装的 API，使用通用 fetch 方法

const result = await sdk.api.fetch('/api/custom/endpoint', 'POST', {

&#x20;   key: 'value'

});

6.14 错误处理

javascript

try {

&#x20;   const agents = await sdk.api.getAgents();

} catch (err) {

&#x20;   console.error('获取 Agent 列表失败:', err.message);

&#x20;   // 处理错误：显示错误提示、重试等

}

7\. WebSocket 实时通信

7.1 发送消息

javascript

// 发送文本消息

sdk.ws.send('你好，请帮我写一段代码', 'agent\_001');



// 切换到指定 Agent（后续 send 可省略 agentId）

sdk.ws.switchAgent('agent\_001');

sdk.ws.send('你好');

7.2 接收消息

javascript

// 监听所有消息类型

sdk.ws.on('message', function(msg) {

&#x20;   console.log('收到消息:', msg);

&#x20;   // msg.type: 'message' | 'process' | 'thinking'

&#x20;   // msg.content: 消息内容

&#x20;   // msg.to: 目标 Agent ID

});



// 只监听过程消息（Agent 思考过程）

sdk.ws.on('process', function(msg) {

&#x20;   console.log('思考过程:', msg.content);

});



// 只监听推理消息

sdk.ws.on('thinking', function(msg) {

&#x20;   console.log('推理:', msg.content);

});

7.3 获取当前 Agent

javascript

const agentId = sdk.ws.getCurrentAgent();

7.4 关闭 WebSocket

javascript

sdk.ws.close();

8\. 路由系统

8.1 注册路由

javascript

// 路由路径支持参数（如 :agentId）

sdk.router.add('/', {

&#x20;   component: 'Home',

&#x20;   onEnter: function(params, query) {

&#x20;       console.log('进入首页');

&#x20;   }

});



sdk.router.add('/chat/:agentId', {

&#x20;   component: 'Chat',

&#x20;   onEnter: function(params, query) {

&#x20;       console.log('进入聊天, Agent:', params.agentId);

&#x20;   },

&#x20;   onLeave: function() {

&#x20;       console.log('离开聊天');

&#x20;   }

});

8.2 导航

javascript

// 新增历史记录

sdk.router.navigate('/chat/agent\_001');



// 替换当前历史记录

sdk.router.navigate('/settings', true);

8.3 启动路由

javascript

sdk.router.start();

8.4 完整路由示例

javascript

// 注册路由

sdk.router.add('/', { component: 'Home' });

sdk.router.add('/chat/:agentId', { component: 'Chat' });

sdk.router.add('/sessions', { component: 'Sessions' });

sdk.router.add('/files', { component: 'FileManager' });

sdk.router.add('/calendar', { component: 'Calendar' });

sdk.router.add('/tasks', { component: 'TaskList' });

sdk.router.add('/settings', { component: 'Settings' });



// 启动路由

sdk.router.start();

注意：路由系统需要配合组件管理器使用。路由匹配后会自动调用 componentManager.renderComponent() 渲染对应组件。



9\. 组件系统

9.1 注册组件

javascript

sdk.components.register('ChatArea', {

&#x20;   name: 'ChatArea',

&#x20;   template: '/default/components/ChatArea.html',

&#x20;   onLoad: async function() {

&#x20;       console.log('组件模板加载中...');

&#x20;   },

&#x20;   onMount: function(container, props) {

&#x20;       console.log('组件已挂载', props);

&#x20;       // container: DOM 容器元素

&#x20;       // props: 传入的属性

&#x20;   },

&#x20;   onUpdate: function(props) {

&#x20;       console.log('组件属性更新', props);

&#x20;   },

&#x20;   onDestroy: function() {

&#x20;       console.log('组件即将销毁，清理定时器、解绑事件');

&#x20;   }

});

9.2 渲染组件

javascript

const instance = await sdk.components.renderComponent('ChatArea', '#app', {

&#x20;   agentId: 'agent\_001',

&#x20;   sessionId: 'session\_001'

});



// instance.definition: 组件定义

// instance.container: 容器元素

// instance.props: 当前属性

// instance.state: 组件状态

9.3 更新组件属性

javascript

sdk.components.updateProps('ChatArea', { agentId: 'agent\_002' });

9.4 销毁组件

javascript

sdk.components.destroyComponent('ChatArea');

9.5 组件生命周期

text

onLoad（可选） → onMount → onUpdate（可选，多次） → onDestroy（可选）

10\. UI 管理器

10.1 Toast 提示

javascript

// 成功提示

sdk.ui.showToast('操作成功', 'success');



// 错误提示

sdk.ui.showToast('操作失败', 'error');



// 信息提示

sdk.ui.showToast('请稍后', 'info', 2000);



// 警告提示

sdk.ui.showWarning('请注意');

10.2 弹窗

javascript

const modal = await sdk.ui.showModal('提示', '<p>这是一段内容</p>', '<button class="btn-ok">确定</button>');



// 获取弹窗中的元素

const btn = modal.querySelector('.btn-ok');

btn.addEventListener('click', () => {

&#x20;   sdk.ui.closeModal();

});

10.3 确认框

javascript

sdk.ui.confirm('确定要删除吗？', function() {

&#x20;   console.log('用户确认');

}, function() {

&#x20;   console.log('用户取消');

});

10.4 加载状态

javascript

sdk.ui.showLoading('#app', '加载中...');

// ... 异步操作 ...

sdk.ui.hideLoading('#app');

11\. 工具函数

SDK 实例上挂载了常用的工具函数，可直接通过 sdk 调用：



11.1 HTML 安全处理

javascript

// 转义 HTML 特殊字符，防止 XSS 攻击

const safe = sdk.escapeHtml('<script>alert("xss")</script>');

// 结果: "\&lt;script\&gt;alert(\&quot;xss\&quot;)\&lt;/script\&gt;"

11.2 日期格式化

javascript

// 格式化时间戳为完整日期

const date = sdk.formatDate(1705305600);

// 结果: "2024/1/15 14:30:00"



// 格式化时间为短时间

const time = sdk.formatTime(1705305600);

// 结果: "14:30"



// 获取相对时间

const relative = sdk.getRelativeTime(Date.now() - 60000);

// 结果: "1分钟前"

11.3 防抖和节流

javascript

// 防抖：延迟执行，适用于搜索输入

const search = sdk.debounce(function(keyword) {

&#x20;   console.log('搜索:', keyword);

}, 300);



// 节流：限制频率，适用于滚动事件

const scroll = sdk.throttle(function() {

&#x20;   console.log('滚动位置:', window.scrollY);

}, 100);

11.4 数据存储

javascript

// 保存到 localStorage（自动 JSON 序列化）

sdk.setStorage('user', { name: '张三' });



// 从 localStorage 读取（自动 JSON 解析）

const user = sdk.getStorage('user', {});



// 删除

sdk.removeStorage('user');

11.5 其他工具

javascript

// 生成随机 ID

const id = sdk.generateId('msg');

// 结果: "msg\_a1b2c3d4"



// 安全 JSON 解析

const obj = sdk.safeJsonParse('{"a":1}', {});



// 复制到剪贴板

const success = await sdk.copyToClipboard('Hello World');



// 延迟等待

await sdk.sleep(1000);

12\. 皮肤系统

12.1 皮肤目录结构

text

skins/

├── default/

│   ├── skin.json

│   └── avatar.png

├── girl/

│   ├── skin.json

│   └── avatar.png

└── man/

&#x20;   ├── skin.json

&#x20;   └── avatar.png

12.2 skin.json

json

{

&#x20;   "name": "默认皮肤",

&#x20;   "description": "默认皮肤",

&#x20;   "preview": null

}

12.3 加载皮肤图片

javascript

// 通过 loadMedia 加载皮肤头像

const base64 = await sdk.loader.loadMedia('default', 'skins/girl/avatar.png');

document.getElementById('avatar').src = 'data:image/png;base64,' + base64;

12.4 皮肤切换示例

javascript

function changeSkin(skinId) {

&#x20;   // 更新 Agent 皮肤

&#x20;   sdk.api.fetch('/api/theme/agent', 'POST', {

&#x20;       jid: appState.currentAgent.id,

&#x20;       userId: appState.currentUser.userId,

&#x20;       skin: skinId

&#x20;   });



&#x20;   // 更新所有头像显示

&#x20;   document.querySelectorAll('.agent-avatar-img').forEach(function(img) {

&#x20;       sdk.loader.loadMedia('default', 'skins/' + skinId + '/avatar.png')

&#x20;           .then(function(base64) {

&#x20;               img.src = 'data:image/png;base64,' + base64;

&#x20;           });

&#x20;   });

}

13\. 调试模式

13.1 开启调试

在 index.html 启动脚本中，加载 manifest 之前设置 debug: true：



javascript

sdk.loader.debug = true;

13.2 调试输出

开启调试后，控制台会输出详细的日志：



text

\[ApiClient] 发送请求: { endpoint: '/api/agents/list', method: 'GET' }

\[ApiClient] 收到响应: xxx { ok: true, data: { agents: \[...] } }

\[ResourceLoader] 加载清单: /default/manifest.json

\[ResourceLoader] 加载 CSS: /default/css/main.css

\[ResourceLoader] 所有资源加载完成

13.3 手动测试 API

在控制台直接调用：



javascript

// 获取 Agents

window.RClawSDK.api.getAgents().then(a => console.log(a));



// 获取 Sessions

window.RClawSDK.api.getSessions('agent\_001').then(s => console.log(s));



// 发送消息

window.RClawSDK.ws.send('你好', 'agent\_001');

14\. 完整示例

14.1 最简单的主题

目录结构：



text

my-theme/

├── index.html

├── theme.json

├── manifest.json

├── style.css

├── app.js

index.html：



html

<!DOCTYPE html>

<html lang="zh-CN">

<head>

&#x20;   <meta charset="UTF-8">

&#x20;   <meta name="viewport" content="width=device-width, initial-scale=1.0">

&#x20;   <title>我的主题</title>

</head>

<body>

&#x20;   <div id="app"></div>

&#x20;   <div id="toastContainer" class="toast-container"></div>



&#x20;   <script>

&#x20;       window.sdk = null;

&#x20;       window.appState = { agents: \[], currentAgent: null };



&#x20;       function waitForSDK() {

&#x20;           if (window.\_\_rclaw\_sdk\_ready\_\_) {

&#x20;               const sdk = window.RClawSDK;

&#x20;               sdk.loader.loadManifest('/my-theme/manifest.json')

&#x20;                   .then(() => sdk.loader.loadAll())

&#x20;                   .then(() => sdk.loader.loadJS('/my-theme/app.js'))

&#x20;                   .then(() => startApp(sdk))

&#x20;                   .catch(err => console.error('启动失败:', err));

&#x20;           } else {

&#x20;               setTimeout(waitForSDK, 50);

&#x20;           }

&#x20;       }

&#x20;       waitForSDK();

&#x20;   </script>

</body>

</html>

theme.json：



json

{

&#x20;   "name": "我的主题",

&#x20;   "version": "1.0.0",

&#x20;   "author": "Me",

&#x20;   "description": "一个简单的主题"

}

manifest.json：



json

{

&#x20;   "name": "我的主题",

&#x20;   "version": "1.0.0",

&#x20;   "css": \["/my-theme/style.css"],

&#x20;   "js": \["/my-theme/app.js"],

&#x20;   "components": {}

}

app.js：



javascript

window.startApp = async function(sdk) {

&#x20;   try {

&#x20;       const agents = await sdk.api.getAgents();



&#x20;       if (agents.length === 0) {

&#x20;           document.getElementById('app').innerHTML = `

&#x20;               <div style="text-align:center;padding-top:100px">

&#x20;                   <h1>欢迎使用 RClaw</h1>

&#x20;                   <p>请创建你的第一个 Agent</p>

&#x20;               </div>

&#x20;           `;

&#x20;       } else {

&#x20;           const agent = agents\[0];

&#x20;           document.getElementById('app').innerHTML = `

&#x20;               <div style="text-align:center;padding-top:100px">

&#x20;                   <h1>当前 Agent: ${sdk.escapeHtml(agent.name)}</h1>

&#x20;                   <button id="sendBtn">发送测试消息</button>

&#x20;               </div>

&#x20;           `;



&#x20;           document.getElementById('sendBtn').onclick = function() {

&#x20;               sdk.ws.send('你好', agent.id);

&#x20;               sdk.ui.showToast('消息已发送', 'success');

&#x20;           };



&#x20;           sdk.ws.on('message', function(msg) {

&#x20;               sdk.ui.showToast('收到回复: ' + msg.content, 'info');

&#x20;           });

&#x20;       }

&#x20;   } catch (err) {

&#x20;       document.getElementById('app').innerHTML = '<p>加载失败: ' + err.message + '</p>';

&#x20;   }

};

附录：常见问题

Q1: 如何在主题中显示本地图片？

使用 sdk.loader.loadMedia(theme, path) 获取 base64 编码：



javascript

const base64 = await sdk.loader.loadMedia('default', 'assets/logo.png');

img.src = 'data:image/png;base64,' + base64;

Q2: 如何调用后端 API？

所有后端 API 通过 sdk.api 调用，SDK 已封装常用方法。未封装的 API 使用 sdk.api.fetch() 通用方法。



Q3: WebSocket 如何接收消息？

通过 sdk.ws.on('message', callback) 监听，支持 message/process/thinking 三种消息类型。



Q4: 如何处理错误？

所有 API 调用都应使用 try-catch 包裹，捕获异常后显示友好的错误提示。



Q5: SDK 初始化需要多久？

SDK 在页面加载后约 50ms 内完成初始化，主题通过轮询 \_\_rclaw\_sdk\_ready\_\_ 标记检测。

