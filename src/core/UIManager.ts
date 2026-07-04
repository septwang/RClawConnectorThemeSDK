/**
 * UIManager - UI 管理器
 * 
 * @module UIManager
 * @description 管理弹窗、提示、组件渲染等 UI 相关功能
 * 
 * 开发者只需要：
 * - sdk.ui.showToast('操作成功', 'success')
 * - sdk.ui.showModal('标题', '<p>内容</p>')
 * - sdk.ui.confirm('确定吗？', () => { ... })
 * 
 * SDK 自动处理：
 * - 弹窗的显示/隐藏
 * - Toast 的动画和自动消失
 * - 确认框的回调
 */

/**
 * UI 管理器类
 * 
 * @example
 * const ui = new UIManager();
 * ui.showToast('保存成功', 'success');
 * ui.showModal('提示', '操作已完成');
 */
export class UIManager {
  private debug: boolean;
  private modalContainer: HTMLElement | null = null;
  private toastContainer: HTMLElement | null = null;

  /**
   * 构造函数
   * @param debug - 是否开启调试模式
   */
  constructor(debug: boolean = false) {
    this.debug = debug;
    this.initContainers();
  }

  /**
   * 初始化容器
   */
  private initContainers(): void {
    // 确保弹窗容器存在
    this.modalContainer = document.getElementById('modalContainer');
    if (!this.modalContainer) {
      this.modalContainer = document.createElement('div');
      this.modalContainer.id = 'modalContainer';
      document.body.appendChild(this.modalContainer);
    }
    
    // 确保 Toast 容器存在
    this.toastContainer = document.getElementById('toastContainer');
    if (!this.toastContainer) {
      this.toastContainer = document.createElement('div');
      this.toastContainer.id = 'toastContainer';
      this.toastContainer.className = 'toast-container';
      document.body.appendChild(this.toastContainer);
    }
  }

  /**
   * 显示 Toast 提示
   * 
   * @param message - 提示消息
   * @param type - 提示类型 ('success' | 'error' | 'info')
   * @param duration - 显示时长（毫秒），默认 3000
   * 
   * @example
   * ui.showToast('操作成功', 'success');
   * ui.showToast('出错了', 'error');
   * ui.showToast('请稍后', 'info', 2000);
   */
  showToast(message: string, type: 'success' | 'error' | 'info' = 'info', duration: number = 3000): void {
    if (!this.toastContainer) return;
    
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    
    this.toastContainer.appendChild(toast);
    
    setTimeout(() => {
      toast.remove();
    }, duration);
    
    if (this.debug) {
      console.log('[UIManager] Toast:', { message, type });
    }
  }

  /**
   * 显示弹窗
   * 
   * @param title - 弹窗标题
   * @param bodyHtml - 弹窗内容 HTML
   * @param footerHtml - 底部按钮 HTML（可选）
   * @returns Promise<HTMLElement> 弹窗元素
   * 
   * @example
   * const modal = await ui.showModal('设置', '<input id="name">');
   * const input = modal.querySelector('#name');
   */
  async showModal(title: string, bodyHtml: string, footerHtml?: string): Promise<HTMLElement> {
    // 关闭已有弹窗
    this.closeModal();
    
    // 创建弹窗
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    
    const content = document.createElement('div');
    content.className = 'modal-content';
    
    const header = document.createElement('div');
    header.className = 'modal-header';
    header.innerHTML = `<div class="modal-logo"><span>${this.escapeHtml(title)}</span></div><button class="modal-close">&times;</button>`;
    
    const body = document.createElement('div');
    body.className = 'modal-body';
    body.innerHTML = bodyHtml;
    
    content.appendChild(header);
    content.appendChild(body);
    
    if (footerHtml) {
      const footer = document.createElement('div');
      footer.className = 'modal-footer';
      footer.innerHTML = footerHtml;
      content.appendChild(footer);
    }
    
    overlay.appendChild(content);
    
    // 关闭按钮事件
    const closeBtn = header.querySelector('.modal-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.closeModal());
    }
    
    // 点击遮罩关闭
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeModal();
    });
    
    this.modalContainer?.appendChild(overlay);
    
    if (this.debug) {
      console.log('[UIManager] 显示弹窗:', title);
    }
    
    return overlay;
  }

  /**
   * 关闭弹窗
   */
  closeModal(): void {
    if (this.modalContainer) {
      const overlay = this.modalContainer.querySelector('.modal-overlay');
      if (overlay) overlay.remove();
    }
  }

  /**
   * 显示确认对话框
   * 
   * @param message - 确认消息
   * @param onConfirm - 确认回调
   * @param onCancel - 取消回调（可选）
   * 
   * @example
   * ui.confirm('确定删除吗？', () => {
   *   console.log('用户确认');
   * });
   */
  confirm(message: string, onConfirm: () => void, onCancel?: () => void): void {
    const bodyHtml = `
      <div class="confirm-modal" style="text-align:center">
        <div class="confirm-icon">⚠️</div>
        <div class="confirm-title">确认操作</div>
        <div class="confirm-desc">${this.escapeHtml(message)}</div>
        <div class="form-buttons" style="justify-content:center;margin-top:1rem">
          <button id="confirmCancelBtn" class="btn-switch">取消</button>
          <button id="confirmOkBtn" class="btn-submit">确认</button>
        </div>
      </div>
    `;
    
    this.showModal('确认', bodyHtml).then(modal => {
      const cancelBtn = modal.querySelector('#confirmCancelBtn');
      const okBtn = modal.querySelector('#confirmOkBtn');
      
      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
          this.closeModal();
          onCancel?.();
        });
      }
      
      if (okBtn) {
        okBtn.addEventListener('click', () => {
          this.closeModal();
          onConfirm();
        });
      }
    });
  }

  /**
   * 转义 HTML
   */
  private escapeHtml(str: string): string {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 显示加载状态
   * 
   * @param container - 容器元素或选择器
   * @param message - 加载提示文字
   * 
   * @example
   * ui.showLoading('#app', '加载中...');
   */
  showLoading(container: HTMLElement | string, message: string = '加载中...'): void {
    const el = typeof container === 'string' 
      ? document.querySelector(container) as HTMLElement
      : container;
    
    if (el) {
      const originalContent = el.innerHTML;
      el.dataset.originalContent = originalContent;
      el.innerHTML = `<div class="loading-container" style="display:flex;align-items:center;justify-content:center;padding:2rem">
        <div class="loading-spinner" style="width:2rem;height:2rem;border:2px solid var(--border);border-top-color:var(--primary);border-radius:50%;animation:spin 0.8s linear infinite"></div>
        <span style="margin-left:0.5rem">${this.escapeHtml(message)}</span>
      </div>`;
    }
  }

  /**
   * 隐藏加载状态
   * 
   * @param container - 容器元素或选择器
   */
  hideLoading(container: HTMLElement | string): void {
    const el = typeof container === 'string'
      ? document.querySelector(container) as HTMLElement
      : container;
    
    if (el && el.dataset.originalContent) {
      el.innerHTML = el.dataset.originalContent;
      delete el.dataset.originalContent;
    }
  }
}
