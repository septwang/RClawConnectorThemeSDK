/**
 * ComponentManager - 组件管理器
 * 
 * @module ComponentManager
 * @description 管理组件的注册、渲染、生命周期
 * 
 * 开发者只需要：
 * - componentManager.register('ChatArea', ChatComponent)
 * - componentManager.renderComponent('ChatArea', '#container', props)
 * 
 * SDK 自动处理：
 * - 组件模板加载
 * - 生命周期调用（onLoad, onMount, onUpdate, onDestroy）
 * - 组件缓存和复用
 */

import type { Component } from '../types/index.js';
import { ResourceLoader } from './ResourceLoader.js';

/**
 * 组件实例
 */
interface ComponentInstance {
  /** 组件定义 */
  definition: Component;
  /** 容器元素 */
  container: HTMLElement;
  /** 当前属性 */
  props: Record<string, any>;
  /** 组件内部状态 */
  state: Record<string, any>;
}

/**
 * 组件管理器类
 * 
 * @example
 * const componentManager = new ComponentManager(loader);
 * componentManager.register('ChatArea', {
 *   name: 'ChatArea',
 *   template: '/components/ChatArea.html',
 *   onMount: (container, props) => { ... }
 * });
 * await componentManager.renderComponent('ChatArea', '#app', { agentId: '001' });
 */
export class ComponentManager {
  private debug: boolean;
  private loader: ResourceLoader;
  private components: Map<string, Component> = new Map();
  private instances: Map<string, ComponentInstance> = new Map();

  /**
   * 构造函数
   * @param loader - 资源加载器
   * @param debug - 是否开启调试模式
   */
  constructor(loader: ResourceLoader, debug: boolean = false) {
    this.loader = loader;
    this.debug = debug;
  }

  /**
   * 注册组件
   * 
   * @param name - 组件名称
   * @param component - 组件定义
   * 
   * @example
   * componentManager.register('ChatArea', {
   *   name: 'ChatArea',
   *   template: '/components/ChatArea.html',
   *   onMount: (container, props) => {
   *     console.log('组件已挂载', props);
   *   }
   * });
   */
  register(name: string, component: Component): void {
    this.components.set(name, component);
    
    if (this.debug) {
      console.log('[ComponentManager] 注册组件:', name);
    }
  }

  /**
   * 渲染组件
   * 
   * @param name - 组件名称
   * @param container - 容器元素或选择器
   * @param props - 组件属性
   * 
   * @returns Promise<ComponentInstance>
   * 
   * @example
   * const instance = await componentManager.renderComponent('ChatArea', '#app', {
   *   agentId: '001'
   * });
   */
  async renderComponent(
    name: string, 
    container: string | HTMLElement, 
    props: Record<string, any> = {}
  ): Promise<ComponentInstance> {
    const component = this.components.get(name);
    
    if (!component) {
      throw new Error(`组件未注册: ${name}`);
    }
    
    // 获取容器元素
    const containerEl = typeof container === 'string'
      ? document.querySelector(container) as HTMLElement
      : container;
    
    if (!containerEl) {
      throw new Error(`容器不存在: ${container}`);
    }
    
    // 调用 onLoad
    if (component.onLoad) {
      await component.onLoad();
    }
    
    // 加载组件模板
    const templateHtml = this.loader.getComponentHTML(component.template);
    if (!templateHtml) {
      throw new Error(`组件模板未加载: ${component.template}`);
    }
    
    // 渲染到容器
    containerEl.innerHTML = templateHtml;
    
    // 创建组件实例
    const instance: ComponentInstance = {
      definition: component,
      container: containerEl,
      props,
      state: {}
    };
    
    // 存储实例
    this.instances.set(name, instance);
    
    // 调用 onMount
    if (component.onMount) {
      component.onMount(containerEl, props);
    }
    
    if (this.debug) {
      console.log('[ComponentManager] 渲染组件:', name, props);
    }
    
    return instance;
  }

  /**
   * 更新组件属性
   * 
   * @param name - 组件名称
   * @param newProps - 新属性
   * 
   * @example
   * componentManager.updateProps('ChatArea', { agentId: '002' });
   */
  updateProps(name: string, newProps: Record<string, any>): void {
    const instance = this.instances.get(name);
    
    if (instance) {
      const oldProps = instance.props;
      instance.props = { ...instance.props, ...newProps };
      
      if (instance.definition.onUpdate) {
        instance.definition.onUpdate(instance.props);
      }
      
      if (this.debug) {
        console.log('[ComponentManager] 更新组件属性:', name, newProps);
      }
    }
  }

  /**
   * 销毁组件
   * 
   * @param name - 组件名称
   * 
   * @example
   * componentManager.destroyComponent('ChatArea');
   */
  destroyComponent(name: string): void {
    const instance = this.instances.get(name);
    
    if (instance) {
      if (instance.definition.onDestroy) {
        instance.definition.onDestroy();
      }
      
      this.instances.delete(name);
      
      if (this.debug) {
        console.log('[ComponentManager] 销毁组件:', name);
      }
    }
  }

  /**
   * 获取组件实例
   * 
   * @param name - 组件名称
   * @returns ComponentInstance | undefined
   */
  getComponent(name: string): ComponentInstance | undefined {
    return this.instances.get(name);
  }

  /**
   * 获取组件定义
   * 
   * @param name - 组件名称
   * @returns Component | undefined
   */
  getComponentDefinition(name: string): Component | undefined {
    return this.components.get(name);
  }
}
