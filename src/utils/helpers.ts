/**
 * helpers.ts - 纯前端工具函数
 * 
 * 所有函数都是纯计算，不涉及任何网络请求
 * 文件加载请使用 ResourceLoader，它会通过 API 通道请求
 */

/**
 * 转义 HTML 特殊字符，防止 XSS 攻击
 * 
 * @param str - 需要转义的字符串，可以是 null 或 undefined
 * @returns 转义后的安全字符串，空值返回空字符串
 * 
 * @example
 * escapeHtml('<script>alert("xss")</script>')
 * // 返回 '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
 * 
 * @example
 * escapeHtml('Hello & World')
 * // 返回 'Hello &amp; World'
 * 
 * @example
 * escapeHtml(null)
 * // 返回 ''
 */
export function escapeHtml(str: string | null | undefined): string {
    if (str === null || str === undefined) {
        return '';
    }
    const text = String(str);
    return text
        .replace(/&/g, '&amp;')   // & 必须第一个替换
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * 格式化时间戳为本地时间字符串
 * 
 * @param timestamp - 毫秒时间戳，支持 number 或 string
 * @returns 格式化后的时间，如 "2024/1/15 14:30:00"，无效时返回空字符串
 * 
 * @example
 * formatDate(1705305600000)
 * // 返回 '2024/1/15 14:30:00'
 * 
 * @example
 * formatDate('1705305600000')
 * // 返回 '2024/1/15 14:30:00'
 * 
 * @example
 * formatDate(null)
 * // 返回 ''
 */
export function formatDate(timestamp: number | string | null | undefined): string {
    if (timestamp === null || timestamp === undefined) {
        return '';
    }
    
    let ts: number;
    if (typeof timestamp === 'string') {
        ts = parseInt(timestamp, 10);
    } else {
        ts = timestamp;
    }
    
    if (isNaN(ts) || ts <= 0) {
        return '';
    }
    
    const date = new Date(ts);
    if (isNaN(date.getTime())) {
        return '';
    }
    
    return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
}

/**
 * 格式化时间为短时间（时:分）
 * 
 * @param timestamp - 毫秒时间戳
 * @returns 格式化的时间，如 "14:30"
 * 
 * @example
 * formatTime(1705305600000)
 * // 返回 '14:30'
 */
export function formatTime(timestamp: number | string | null | undefined): string {
    if (!timestamp) return '';
    
    let ts: number;
    if (typeof timestamp === 'string') {
        ts = parseInt(timestamp, 10);
    } else {
        ts = timestamp;
    }
    
    if (isNaN(ts)) return '';
    
    const date = new Date(ts);
    if (isNaN(date.getTime())) return '';
    
    return date.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
}

/**
 * 获取相对时间描述
 * 
 * @param timestamp - 毫秒时间戳
 * @returns 相对时间，如 "刚刚"、"5分钟前"、"昨天"
 * 
 * @example
 * getRelativeTime(Date.now() - 60000)
 * // 返回 '1分钟前'
 * 
 * @example
 * getRelativeTime(Date.now() - 3600000)
 * // 返回 '1小时前'
 */
export function getRelativeTime(timestamp: number | string | null | undefined): string {
    if (!timestamp) return '';
    
    let ts: number;
    if (typeof timestamp === 'string') {
        ts = parseInt(timestamp, 10);
    } else {
        ts = timestamp;
    }
    
    if (isNaN(ts)) return '';
    
    const now = Date.now();
    const diff = now - ts;
    
    if (diff < 60 * 1000) {
        return '刚刚';
    }
    if (diff < 60 * 60 * 1000) {
        const minutes = Math.floor(diff / (60 * 1000));
        return `${minutes}分钟前`;
    }
    if (diff < 24 * 60 * 60 * 1000) {
        const hours = Math.floor(diff / (60 * 60 * 1000));
        return `${hours}小时前`;
    }
    if (diff < 7 * 24 * 60 * 60 * 1000) {
        const days = Math.floor(diff / (24 * 60 * 60 * 1000));
        return `${days}天前`;
    }
    
    const date = new Date(ts);
    return `${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * 防抖函数
 * 
 * 延迟执行函数，如果在延迟时间内再次调用，则重新计时
 * 适用于：搜索输入、窗口 resize
 * 
 * @param fn - 需要防抖的函数
 * @param delay - 延迟时间（毫秒）
 * @returns 防抖后的函数
 * 
 * @example
 * const handleSearch = debounce((keyword) => {
 *   console.log('搜索:', keyword);
 * }, 300);
 * 
 * input.addEventListener('input', (e) => {
 *   handleSearch(e.target.value);
 * });
 */
export function debounce<T extends (...args: any[]) => any>(
    fn: T,
    delay: number
): (...args: Parameters<T>) => void {
    let timer: ReturnType<typeof setTimeout> | null = null;
    
    return function(this: any, ...args: Parameters<T>): void {
        if (timer) {
            clearTimeout(timer);
        }
        timer = setTimeout(() => {
            fn.apply(this, args);
            timer = null;
        }, delay);
    };
}

/**
 * 节流函数
 * 
 * 限制函数在指定时间间隔内最多执行一次
 * 适用于：滚动事件、鼠标移动
 * 
 * @param fn - 需要节流的函数
 * @param interval - 间隔时间（毫秒）
 * @returns 节流后的函数
 * 
 * @example
 * const handleScroll = throttle(() => {
 *   console.log('滚动位置:', window.scrollY);
 * }, 100);
 * 
 * window.addEventListener('scroll', handleScroll);
 */
export function throttle<T extends (...args: any[]) => any>(
    fn: T,
    interval: number
): (...args: Parameters<T>) => void {
    let lastTime = 0;
    
    return function(this: any, ...args: Parameters<T>): void {
        const now = Date.now();
        if (now - lastTime >= interval) {
            lastTime = now;
            fn.apply(this, args);
        }
    };
}

/**
 * 生成随机 ID
 * 
 * @param prefix - 可选前缀
 * @returns 随机字符串
 * 
 * @example
 * generateId()
 * // 返回 'a1b2c3d4'
 * 
 * @example
 * generateId('msg')
 * // 返回 'msg_a1b2c3d4'
 */
export function generateId(prefix: string = ''): string {
    const random = Math.random().toString(36).substring(2, 10);
    return prefix ? `${prefix}_${random}` : random;
}

/**
 * 安全解析 JSON
 * 
 * @param str - JSON 字符串
 * @param defaultValue - 解析失败时的默认值
 * @returns 解析后的对象或默认值
 * 
 * @example
 * safeJsonParse('{"a":1}', {})
 * // 返回 { a: 1 }
 * 
 * @example
 * safeJsonParse('invalid', {})
 * // 返回 {}
 */
export function safeJsonParse<T>(str: string, defaultValue: T): T {
    if (!str || typeof str !== 'string') {
        return defaultValue;
    }
    try {
        return JSON.parse(str);
    } catch {
        return defaultValue;
    }
}


/**
 * 保存数据到 localStorage
 * 
 * @param key - 存储键名
 * @param value - 存储值（自动序列化）
 * @returns 是否成功
 * 
 * @example
 * setStorage('user', { name: '张三' });
 */
export function setStorage(key: string, value: any): boolean {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

/**
 * 从 localStorage 读取数据
 * 
 * @param key - 存储键名
 * @param defaultValue - 不存在时的默认值
 * @returns 存储的值或默认值
 * 
 * @example
 * const user = getStorage('user', { name: '默认' });
 */
export function getStorage<T>(key: string, defaultValue: T): T {
    try {
        const value = localStorage.getItem(key);
        if (value === null) return defaultValue;
        return JSON.parse(value);
    } catch {
        return defaultValue;
    }
}

/**
 * 删除 localStorage 数据
 * 
 * @param key - 存储键名
 * @returns 是否成功
 */
export function removeStorage(key: string): boolean {
    try {
        localStorage.removeItem(key);
        return true;
    } catch {
        return false;
    }
}

/**
 * 复制文本到剪贴板
 * 
 * @param text - 要复制的文本
 * @returns 是否成功
 * 
 * @example
 * await copyToClipboard('Hello World');
 */
export async function copyToClipboard(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}

/**
 * 延迟等待
 * 
 * @param ms - 等待毫秒数
 * @returns Promise
 * 
 * @example
 * await sleep(1000);
 * console.log('1秒后执行');
 */
export function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}