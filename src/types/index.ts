/**
 * RClaw SDK 类型定义
 * 
 * @module types
 * @description 定义 SDK 中使用的所有 TypeScript 类型和接口
 */

/**
 * SDK 配置选项
 */
export interface SDKConfig {
  /** 是否开启调试模式，开启后控制台会打印详细日志 */
  debug?: boolean;
  /** 资源清单 URL 或对象 */
  manifest?: string | Manifest;
}

/**
 * 资源清单结构
 * 定义主题需要加载的所有资源
 */
export interface Manifest {
  /** 主题名称 */
  name: string;
  /** 主题版本 */
  version: string;
  /** SDK 版本要求，如 ">=1.0.0" */
  sdkVersion: string;
  /** 静态资源文件列表，如 "/default/assets/icon/icon.png" */
  assets?: string[];
  /** CSS 文件列表 */
  css: string[];
  /** JavaScript 文件列表 */
  js: string[];
  /** HTML 组件映射表，key 是组件名，value 是组件 HTML 文件路径 */
  components: Record<string, string>;
  /** 皮肤文件列表，格式如 "/default/skins/{dir}/{file}" */
  skins?: string[];
}

/**
 * 加载的资源集合
 */
export interface LoadedResources {
  /** CSS 内容列表（已注入页面） */
  css: string[];
  /** JavaScript 模块列表 */
  js: any[];
  /** HTML 组件内容映射 */
  html: Record<string, string>;
}

/**
 * 组件定义
 * 开发者通过此结构定义可复用的 UI 组件
 */
export interface Component {
  /** 组件名称，唯一标识 */
  name: string;
  /** 组件 HTML 模板路径 */
  template: string;
  /** 组件加载时调用 */
  onLoad?: () => void | Promise<void>;
  /** 组件挂载到 DOM 时调用 */
  onMount?: (container: HTMLElement, props?: Record<string, any>) => void;
  /** 组件属性更新时调用 */
  onUpdate?: (props: Record<string, any>) => void;
  /** 组件销毁时调用，用于清理定时器、解绑事件等 */
  onDestroy?: () => void;
}

/**
 * 路由配置
 * 定义页面路径对应的组件
 */
export interface RouteConfig {
  /** 路由路径，如 "/chat/:agentId" */
  path: string;
  /** 对应的组件名称 */
  component: string;
  /** 进入路由时调用 */
  onEnter?: (params: Record<string, string>, query: Record<string, string>) => void | Promise<void>;
  /** 离开路由时调用 */
  onLeave?: () => void;
}

/**
 * Agent 信息
 */
export interface Agent {
  /** Agent 唯一标识 */
  id: string;
  /** Agent 显示名称 */
  name: string;
  /** 是否为主 Agent */
  isMain?: boolean;
  /** 初始化步骤进度 (0-4) */
  initStep?: number;
}

/**
 * 会话信息
 */
export interface Session {
  /** 会话唯一标识 */
  id: string;
  /** 会话文件名 */
  filename: string;
  /** 创建时间戳 */
  created_at: number;
  /** 会话预览内容 */
  preview: string;
}

/**
 * 消息结构
 */
export interface Message {
  /** 消息唯一标识 */
  id?: string;
  /** 发送者/接收者角色 */
  role: 'user' | 'assistant' | 'system';
  /** 消息内容 */
  content: string;
  /** 时间戳 */
  timestamp: number;
}

/**
 * WebSocket 消息
 */
export interface WSMessage {
    type: string;
    id?: string;
    to?: string;
    items?: Array<{
        content: string;
        caption?: string;
        text?: string;
    }>;
    timestamp?: number;
    raw?: any;
}

/**
 * 定时任务
 */
export interface Task {
  /** 任务 ID */
  id: string;
  /** 任务提示词 */
  prompt: string;
  /** 调度类型 */
  schedule_type: 'cron' | 'interval' | 'once';
  /** 调度值 */
  schedule_value: string;
  /** 任务状态 */
  status: 'active' | 'paused' | 'completed';
  /** 下次执行时间 */
  next_run: string | null;
  /** 上次执行时间 */
  last_run: string | null;
}

/**
 * Token 用量统计
 */
export interface TokenUsage {
  /** 当前会话用量 */
  currentSession: { totalTokens: number };
  /** 今日用量 */
  today: { totalTokens: number };
  /** 本月用量 */
  thisMonth: { totalTokens: number };
}

/**
 * 工具信息
 */
export interface Tool {
  /** 工具 ID */
  id: string;
  /** 工具名称 */
  name: string;
  /** 工具描述 */
  description: string;
}

/**
 * 插件信息
 */
export interface Plugin {
  /** 插件 ID */
  id: string;
  /** 插件名称 */
  name: string;
  /** 插件版本 */
  version: string;
  /** 插件作者 */
  author: string;
  /** 插件描述 */
  description: string;
  /** 是否内置插件 */
  builtin?: boolean;
}

/**
 * API 响应基础结构
 */
export interface ApiResponse<T = any> {
  /** 请求是否成功 */
  ok: boolean;
  /** 响应数据 */
  data?: T;
  /** 错误信息 */
  error?: string;
}