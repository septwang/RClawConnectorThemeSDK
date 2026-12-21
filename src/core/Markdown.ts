/**
 * Markdown 渲染 —— 与 DSH 同一套：marked 解析 + shiki 高亮
 *   （DSH asar 里：marked 251 次 · shiki 129 次 · prose 81 次 ⇒ 这三件套 ✓
 *     这里做前两件 ✓，第三件"排版"由主题的 .rclaw-md 样式表负责 ✓）
 *
 * 主题侧用法：
 *   sdk.md.warm();                              // 进 WebView 的等待动画里调一次 ⇒ 预热 ✓
 *   const html = await sdk.md.render(mdText);   // 拿到可插入的 HTML ✓
 */
import { marked } from 'marked';
import { createHighlighter, type Highlighter } from 'shiki';
import mermaid from 'mermaid';

const LANGS = ['javascript','typescript','tsx','jsx','json','bash','shell','python','html','css','markdown','yaml','go','rust','java','sql','diff','ini','toml','xml'];
const THEMES = ['github-dark', 'github-light'];
const THEME_DARK = 'github-dark';
const THEME_LIGHT = 'github-light';
let hlPromise: Promise<Highlighter> | null = null;

function highlighter(): Promise<Highlighter> {
    if (!hlPromise) hlPromise = createHighlighter({ themes: THEMES, langs: LANGS });   // 两套都加载 ⇒ 切主题不用重建 ✓
    return hlPromise;
}

/**
 * 当前该用哪套代码配色 —— 跟随主题 ✓
 *   html[data-theme='light'|'dark'] 优先 ✓；没设就跟系统 ✓；取不到就深色兜底 ✓
 */
function currentTheme(): string {
    try {
        var t = document.documentElement.getAttribute('data-theme');
        if (t === 'light') return THEME_LIGHT;
        if (t === 'dark') return THEME_DARK;
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) return THEME_LIGHT;
    } catch (e) { /* 兜底 */ }
    return THEME_DARK;
}

function esc(s: string): string {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ============================================================================
// 数学公式（LaTeX）—— ★ 完全离线：KaTeX 由主题从本地 vendor 目录引进 ★
// ----------------------------------------------------------------------------
// 分工：
//   · 主题（RClawConnector-mobile/src-tauri/default）把 KaTeX 当普通本地依赖引：
//       <link rel="stylesheet" href="./vendor/katex/katex.min.css">
//       <script src="./vendor/katex/katex.min.js"></script>      ⇒ window.katex ✓
//     （字体也在同目录 vendor/katex/fonts/，css 里是相对路径 ⇒ 不联网 ✓）
//   · SDK 这边只做"认公式 + 调 katex"——取不到 window.katex 就当没这回事，
//     按原文输出 ⇒ 别的地方引 SDK 不会因为缺 KaTeX 而坏 ✓
//
// 支持的写法（都在 marked 扩展层拦，走在 codespan/emphasis 之前）：
//   块级：$$ … $$   ·   \[ … \]
//   行内：$ … $     ·   \( … \)
//   还有一条宽松规则：( a = \dfrac{F}{m} ) —— AI 常把行内公式写成圆括号包 LaTeX，
//     只有当括号里同时有 `\命令` 和数学符号（= ^ _ { }）时才当公式 ✓ 见 PAREN_MATH
//
// 代码块 / 行内代码里的 $ 不会被碰：marked 的 code / codespan 在自己的位置整段吃掉，
// 而我们的 tokenizer 只在"当前位置"匹配 ⇒ 进不去 ✓
// ============================================================================

/** 圆括号包 LaTeX 的宽松规则（`(a = \dfrac{F}{m})` 这种；不想要就改 false ✓） */
const PAREN_MATH = true;

/** 取主题引进来的 KaTeX（vendor/katex/katex.min.js ⇒ window.katex ✓） */
function katexLib(): any {
    const g: any = typeof globalThis !== 'undefined' ? globalThis : null;
    const k = g && g.katex;
    return k && typeof k.renderToString === 'function' ? k : null;
}

/**
 * ★ KaTeX 兜底加载（用户下载的主题：文件在，但 index.html 里没引那两行）★
 *
 * 内置主题在 index.html 里已经同步引了 `./vendor/katex/*` ⇒ 这里【一个请求都不发】✓
 * 缺失时 SDK 自己按【当前文档的相对路径】注入一次（同源、仓库内的本地文件；
 * 不是 CDN、不是外网下载 ✓）。App 侧对任意主题都用内置那份兜底伺服
 * `/@theme/<主题>/vendor/katex/…`（见 commands/theme.rs 的 builtin_katex_fallback ✓）。
 * 失败 / 没 vendor ⇒ 记成 false，后面照旧走"原样文本"降级（不重试、不刷请求 ✓）
 */
let katexEnsure: Promise<boolean> | null = null;

function fireKatexReady(): void {
    try { window.dispatchEvent(new Event('rclaw-katex-ready')); } catch (e) { /* 忽略 */ }
}

function ensureKatex(): Promise<boolean> {
    if (katexLib()) return Promise.resolve(true);
    if (katexEnsure) return katexEnsure;
    katexEnsure = new Promise<boolean>((resolve) => {
        try {
            if (typeof document === 'undefined' || !document.head) { resolve(false); return; }
            const base = document.baseURI || document.location.href;
            const cssUrl = new URL('./vendor/katex/katex.min.css', base).href;
            const jsUrl = new URL('./vendor/katex/katex.min.js', base).href;
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = cssUrl;
            document.head.appendChild(link);          // css 异步生效即可（不影响 renderToString ✓）
            const sc = document.createElement('script');
            sc.src = jsUrl;
            sc.async = true;
            sc.onload = () => {
                const okk = !!katexLib();
                if (okk) fireKatexReady();            // 通知主题：清 md 缓存重画 ✓
                resolve(okk);
            };
            sc.onerror = () => resolve(false);
            document.head.appendChild(sc);
        } catch (e) { resolve(false); }
    });
    return katexEnsure;
}

// 模块加载就先把兜底准备好（没缺 katex 时什么都不做 ✓）
if (typeof document !== 'undefined' && document.head) { ensureKatex(); }

/** 本次渲染用的主题（errorColor 要跟主题走；只在同步段内读写，无竞态 ✓） */
let activeTheme = THEME_DARK;

/**
 * LaTeX → HTML
 *   · 有 KaTeX：renderToString（throwOnError:false ⇒ 语法错也是 KaTeX 自己标红，
 *     不会抛异常、不会把整条消息吞掉 ✓）
 *   · 没 KaTeX / 抛异常：原样文本（esc 过的 raw ⇒ $$ 原封不动显示出来 ✓）
 *
 * ★ errorColor 跟主题走 ★：KaTeX 默认 #cc0000，深色气泡上根本看不清 ⇒ 深色换亮红 ✓
 */
function renderMath(tex: string, display: boolean, raw: string): string {
    const k = katexLib();
    if (k) {
        try {
            return k.renderToString(tex, {
                displayMode: display,
                throwOnError: false,     // 语法错 ⇒ 由 KaTeX 标红，不吞消息 ✓
                errorColor: activeTheme === THEME_LIGHT ? '#cc0000' : '#ff7b72',
                strict: 'ignore',
                trust: false,
            });
        } catch (e) { /* 落到原样文本 */ }
    }
    const body = esc(String(raw).replace(/\s+/g, ' ').trim());
    return display
        ? '<p class="rclaw-math-raw">' + body + '</p>'
        : '<span class="rclaw-math-raw">' + body + '</span>';
}

/**
 * 块级公式的起点（marked 的 startBlock 语义：给的是 e.slice(1) 里的下标）
 *
 * ★ 只认"行首"的 $$ / \[ ★ —— 这一点是踩出来的：
 *   marked 拿到 startBlock 的下标后，会先把段落切两半，之后再复拼
 *   （复拼时若无换行会补一个 \n）⇒ 要是在行中间切开，行内代码里的 $ 会被
 *   塞进换行、breaks:true 下还会多出一个 <br>（"代码里的 $ 不能被碰"就破了）。
 *   切在真正的行首 ⇒ 切点前面本来就是 \n ⇒ 复拼后一个字符都不差 ✓
 */
function blockMathStart(src: string): number | undefined {
    const m = /\n[ \t]*(?=\$\$|\\\[)/.exec(src);
    // 返回"行首第一个字符"的下标（含缩进）⇒ marked 的切点正好落在前一个 \n 之后 ✓
    //   （不能返回 $$ 自己的下标 —— 那会把行首缩进留在段落尾巴上，breaks:true 下多一个 <br> ✗）
    return m ? m.index + 1 : undefined;
}

/** 块级：$$ … $$ / \[ … \]（允许行首缩进；收尾必须落行尾，免得把后面的代码块一起吞了 ✓） */
const blockMath = {
    name: 'rclawBlockMath',
    level: 'block' as const,
    start: blockMathStart,
    tokenizer(src: string) {
        const m = /^[ \t]*(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])[ \t]*(?:\n+|$)/.exec(src);
        if (!m) return undefined;
        const body = String(m[1] !== undefined ? m[1] : m[2]).trim();
        if (!body) return undefined;
        return { type: 'rclawBlockMath', raw: m[0], text: body };
    },
    renderer(token: any) {
        return renderMath(token.text, true, token.raw);
    },
};

/** 行内：$$…$$（单行）、$…$、\(…\)、（可选）圆括号包 LaTeX */
const inlineMath = {
    name: 'rclawInlineMath',
    level: 'inline' as const,
    start(src: string) {
        const m = /\$\$|\$|\\\(/.exec(src);
        return m ? m.index : undefined;
    },
    tokenizer(src: string) {
        let m: RegExpExecArray | null;
        // \( … \)
        m = /^\\\(([\s\S]+?)\\\)/.exec(src);
        if (m && m[1].trim()) return { type: 'rclawInlineMath', raw: m[0], text: m[1].trim() };
        // $$ … $$（单行写法；多行的走块级那条 ✓）
        m = /^\$\$([\s\S]+?)\$\$/.exec(src);
        if (m && m[1].trim()) return { type: 'rclawInlineMath', raw: m[0], text: m[1].trim() };
        // $ … $（开头不接空白、结尾不接空白与数字 ⇒ "价格 $5 到 $10" 不会被误认 ✓）
        m = /^\$(?!\s)((?:\\.|[^\\$])+?)(?<!\s)\$(?!\d)/.exec(src);
        if (m) return { type: 'rclawInlineMath', raw: m[0], text: m[1].trim() };
        // ( a = \dfrac{F}{m} ) —— 括号里既有 \命令 又有数学符号才认 ✓
        if (PAREN_MATH) {
            m = /^\(([^()\n]*\\[a-zA-Z]{2,}[^()\n]*)\)/.exec(src);
            if (m && /[=^_{}]/.test(m[1])) {
                return { type: 'rclawInlineMath', raw: m[0], text: m[1].trim(), paren: true };
            }
        }
        return undefined;
    },
    renderer(token: any) {
        // 圆括号是"外壳"，留在公式外面 ⇒ ( + 公式 + ) ✓
        if (token.paren) {
            return '(' + renderMath(token.text, false, token.text) + ')';
        }
        return renderMath(token.text, false, token.raw);
    },
};

/**
 * 行内：`^上标^` 与 `~下标~`（用户 2026-10-15 报"上下角标没渲染" ✗）
 *   · marked 默认只有 GFM 的 `~~删除线~~` ✗ 没有上下标 ✓ ⇒ 这里补两条行内扩展 ✓
 *   · ★`~~…~~` 必须让给 marked 自己★（那是删除线 ✓）⇒ 见到 `~~` 开头直接不认 ✓
 *   · 内容按行内规则再解析（`x^**2**^` 里的粗体也生效 ✓）
 */
const supSub: any = {   // ★用 any：tokenizer/renderer 里的 this.lexer / this.parser 是 marked 注入的 ✓
    name: 'rclawSupSub',
    level: 'inline' as const,
    start(src: string) {
        const m = /\^|~/.exec(src);
        return m ? m.index : undefined;
    },
    tokenizer(src: string) {
        if (/^~~/.test(src)) return undefined;                     // 删除线留给 marked ✓
        let m: RegExpExecArray | null = /^\^([^\^\n]+?)\^/.exec(src);
        if (m) {
            const token: any = { type: 'rclawSupSub', raw: m[0], text: m[1], tag: 'sup' };
            token.tokens = this.lexer.inlineTokens(m[1]);
            return token;
        }
        m = /^~([^~\n]+?)~/.exec(src);
        if (m) {
            const token: any = { type: 'rclawSupSub', raw: m[0], text: m[1], tag: 'sub' };
            token.tokens = this.lexer.inlineTokens(m[1]);
            return token;
        }
        return undefined;
    },
    renderer(token: any) {
        const inner = token.tokens ? this.parser.parseInline(token.tokens) : String(token.text || '');
        return '<' + token.tag + '>' + inner + '</' + token.tag + '>';
    },
};

marked.use({ extensions: [blockMath, inlineMath, supSub] as any });

// ============================================================================
// 脚注（零依赖预处理）—— ★ 修的是"内容会丢 + 假链接"★
// ----------------------------------------------------------------------------
// 修之前：marked 不支持脚注 ⇒ `[^1]: 正文` 被当成 link reference definition
//   （renderer.def 输出空串 ⇒ 定义整段消失 ✗），引用点 `[^1]` 还会变成一个
//   指向"百分号编码的脚注正文"的假链接（用户点开是个乱码目标 ✗）
// 修之后（三条硬保证）：
//   ① 不吞内容：定义正文一定出现在渲染结果里（文末编号列表 ✓）
//   ② 不产生假链接：引用点换成 <sup class="rclaw-md-fnref">N</sup>，正文里不再有 [^…]
//      留给 marked ⇒ 不会再有 href="%E8%BF%99…" 这种假目标 ✓
//   ③ 代码围栏 / 行内代码里的 [^1] 原样不动 ✓
// 规则：
//   · 定义：行首（可带 `>` 引用前缀、允许 ≤3 空格缩进）写 `[^id]: 说明`，
//     紧跟的"缩进 ≥2 空格"的续行并进同一条 ✓
//   · 编号：按【定义出现顺序】编号；引用点写同一个号 ⇒ 上标与列表号对得上 ✓
//   · 没被引用的定义也照样列出来（宁可可读，也不许吞内容 ✓）
//   · 引用点没对应定义 ⇒ 原样留着（不猜、不乱编号 ✓）
//   · 文末追加 `---` + 有序列表（编号列表由 marked 正常渲染成 <ol> ✓）
// 已知边界：多行定义只吃"缩进续行"；围栏里的定义不认（那本来就是代码 ✓）。
// ============================================================================

/** 每行是否在代码围栏内（``` / ~~~，成对翻转 ✓） */
function fenceFlags(lines: string[]): boolean[] {
    const flags: boolean[] = [];
    let fence: string | null = null;
    for (const line of lines) {
        const fm = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
        if (fm) {
            if (!fence) fence = fm[1].charAt(0);
            else if (fm[1].charAt(0) === fence) fence = null;
            flags.push(true);                 // 围栏行本身按"代码里"处理 ✓
            continue;
        }
        flags.push(!!fence);
    }
    return flags;
}

/** 把一行里"行内代码之外"的 [^id] 换成 <sup class="rclaw-md-fnref">N</sup> ✓ */
function replaceFootRefs(line: string, no: Map<string, number>): string {
    if (line.indexOf('[^') < 0) return line;
    // 按反引号切段：分隔符段（奇数下标）翻转"是否在行内代码里"⇒ 代码段原样不动 ✓
    const parts = line.split(/(`+)/);
    let inCode = false;
    for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 1) { inCode = !inCode; continue; }
        if (inCode) continue;
        parts[i] = parts[i].replace(/\[\^([^\]\s]+)\]/g, (all, id) => {
            const n = no.get(id);
            return n ? '<sup class="rclaw-md-fnref">' + n + '</sup>' : all;
        });
    }
    return parts.join('');
}

/** 脚注预处理：摘定义 → 编号 → 引用点上标 → 文末列出（详见上面那段说明 ✓） */
function preprocessFootnotes(src: string): string {
    if (src.indexOf('[^') < 0) return src;                      // 绝大多数消息没脚注 ⇒ 直接过 ✓
    const lines = src.split('\n');
    const inFence = fenceFlags(lines);
    const defs: { id: string; text: string }[] = [];
    const drop = new Set<number>();

    for (let i = 0; i < lines.length; i++) {
        if (inFence[i]) continue;
        const m = /^[ \t]{0,3}(?:>[ \t]?)*\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(lines[i]);
        if (!m) continue;
        const start = i;
        let body = m[2];
        // 缩进续行 ⇒ 并进同一条 ✓（下一行在围栏里就不吃）
        while (i + 1 < lines.length && !inFence[i + 1] && /^[ \t]{2,}\S/.test(lines[i + 1])) {
            i++;
            body += ' ' + lines[i].trim();
        }
        for (let k = start; k <= i; k++) drop.add(k);
        defs.push({ id: m[1], text: body.trim() });
    }
    if (!defs.length) return src;                               // 没有定义 ⇒ 一个字符都不动 ✓

    const no = new Map<string, number>();
    defs.forEach((d, i) => { if (!no.has(d.id)) no.set(d.id, i + 1); });

    const kept: string[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (drop.has(i)) continue;
        kept.push(inFence[i] ? lines[i] : replaceFootRefs(lines[i], no));
    }
    const list = defs.map((d, i) => (i + 1) + '. ' + replaceFootRefs(d.text, no)).join('\n');
    return kept.join('\n').replace(/\n{3,}/g, '\n\n') + '\n\n---\n\n' + list + '\n';
}

/* ============================================================================
 * Mermaid 图渲染
 *   · 依赖直接打进主包（与 marked / shiki / katex 一致 ✓ 不做懒加载）
 *   · startOnLoad: false ★绝不自动扫全页★（mermaid 会往 head 注入样式 ⇒ 只在真用到时初始化）
 *   · securityLevel: 'strict' ⇒ 输出过滤 ✓
 *   · fontFamily: 'inherit' ⇒ 不覆盖主题字体 ✓
 *   · 渲染失败 ⇒ 回退成普通代码块（保持现在的样子 ✓ 不吞内容）
 * ========================================================================== */
let mermaidReady = false;
let mermaidInitTheme = '';

/** mermaid 图统一字体栈（屏幕 / PNG / 度量三处必须一致 ✓ 含中文回退 ✓） */
export const MERMAID_FONT =
    "Trebuchet MS, Verdana, Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif";
let mermaidSeq = 0;

function mermaidThemeVariables(_theme: string) {
    // ★不要覆盖 fontFamily★（2026-11-03 修"节点框里的文字被裁"）
    //   mermaid 画节点框时用【它内置的字体度量】算宽度 ✗
    //   如果设成 inherit（页面字体，中文更宽）⇒ 框算小 ⇒ 文字溢出被裁 ✓
    //   ⇒ 让 mermaid 用自己那套字体与字号，它算得准 ✓
    // 统一字体栈：mermaid 量框与 SVG <text> 渲染都用它 ✓
    // （关掉 htmlLabels 后文字是原生 <text> ✓ 屏幕与栅格化一致 ✓）
    return {
        background: 'transparent',
        fontSize: '16px',
        fontFamily: MERMAID_FONT,
    };
}

async function ensureMermaid(theme: string) {
    // 主题变了要重新 initialize ✗（否则深色下还用浅色那套配色）
    if (mermaidReady && mermaidInitTheme === theme) return;
    mermaidReady = false;
    mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        // ★两种主题都固定用 'default'（浅色图）★（2026-11-03 定）
        //   原因：dark 主题会把【文字】改成白色 ✗
        //         agent 若把节点画成浅色底 ⇒ 白字浅底 ⇒ 看不清 ✗
        //   现在：统一白底深字 ✓ 深浅 App 里都是"白卡片 + 彩色图" ✓
        //         和 GitHub / VSCode / 语雀 的做法一致 ✓ 语义配色全部保留 ✓
        theme: 'default',
        fontFamily: MERMAID_FONT,   // 与 SVG 内 <text> 用同一字体 ✓
        // ★禁用 foreignObject★（2026-11-03 修"保存/分享的图文字被裁"）
        //   htmlLabels:true 时节点文字是 foreignObject 里的 HTML div ✗
        //   屏幕渲染正常 ✓ 但转成 <img src="data:svg"> 后那套 HTML 的
        //   字体/内边距/换行规则全变 ⇒ 文字被 foreignObject 的固定宽高裁掉 ✓
        //   改成 SVG 原生 <text> ⇒ 屏幕 / PNG / 分享 三处完全一致 ✓
        htmlLabels: false,
        flowchart: { htmlLabels: false, curve: 'basis' },
        sequence: { useMaxWidth: true },
        class: { htmlLabels: false },
        state: { htmlLabels: false },
        er: { useMaxWidth: true },
        gantt: { useMaxWidth: true },
        themeVariables: mermaidThemeVariables(theme),
    } as any);
    mermaidReady = true;
    mermaidInitTheme = theme;
}

export const md = {
    /** markdown → HTML（async：首次要初始化 shiki ✓） */
    async render(source: string, theme?: string): Promise<string> {
        const text = String(source == null ? '' : source);
        if (!text.trim()) return '';
        const hl = await highlighter();
        const useTheme = theme || currentTheme();   // ★ 深色 github-dark / 浅色 github-light ★
        if (!katexLib()) await ensureKatex();       // ★ 用户主题没引 katex ⇒ 等兜底加载（只等一次 ✓）★
        const src = preprocessFootnotes(text);      // ★ 脚注：先摘定义/编号，文末列出（不吞内容、不造假链 ✓）★
        activeTheme = useTheme;                     // ★ 下面到 parse 结束全是同步段 ⇒ errorColor 无竞态 ✓ ★
        const renderer = new marked.Renderer();
        const mmdQueue: Array<{ id: string; code: string }> = [];
        renderer.code = ((token: any) => {
            const code = typeof token === 'string' ? token : (token && token.text) || '';
            const lang = typeof token === 'string' ? arguments[1] : (token && token.lang);
            const language = String(lang || '').trim().split(/\s+/)[0] || 'text';
            // ★```svg 块：本来就是图 ⇒ 直接内联，不再当代码高亮★
            if (language.toLowerCase() === 'svg') {
                const raw = String(code || '').trim();
                if (raw.startsWith('<svg') || raw.startsWith('<?xml')) {
                    return '<div class="rclaw-svg-figure" data-zoomable="svg">' + raw + '</div>';
                }
            }
            // ★ mermaid：先占位，parse 完之后统一异步渲染再替换（marked 的 renderer 是同步的）★
            if (language.toLowerCase() === 'mermaid') {
                const id = 'rclaw-mmd-' + (++mermaidSeq);
                mmdQueue.push({ id, code });
                return '<div class="rclaw-mermaid" data-mmd="' + id + '"></div>';
            }
            try { return hl.codeToHtml(code, { lang: language, theme: useTheme }); }
            catch (e) { return '<pre class="rclaw-md-pre"><code>' + esc(code) + '</code></pre>'; }
        }) as any;
        marked.setOptions({ gfm: true, breaks: true });
        let out = await marked.parse(src, { renderer });

        // ★ mermaid：把占位替换成 SVG★（失败回退代码块 ✓ 不影响其它内容）
        if (mmdQueue.length) {
            await ensureMermaid(useTheme);
            for (const item of mmdQueue) {
                const holder = '<div class="rclaw-mermaid" data-mmd="' + item.id + '"></div>';
                if (out.indexOf(holder) < 0) continue;
                let html: string;
                try {
                    const { svg } = await mermaid.render(item.id + '-svg', item.code);
                    // data-zoomable：主题侧点击后交给全屏查看器（可缩放/拖动/保存）
                    html = '<div class="rclaw-mermaid" data-zoomable="svg">' + svg + '</div>';
                } catch (e) {
                    html = '<pre class="rclaw-md-pre"><code>' + esc(item.code) + '</code></pre>';
                }
                out = out.split(holder).join(html);
            }
        }
        return out;
    },
    /** 预热：在"等待动画"里调一次 ✓ */
    async warm(): Promise<boolean> {
        try { await highlighter(); return true; } catch (e) { return false; }
    },
};
