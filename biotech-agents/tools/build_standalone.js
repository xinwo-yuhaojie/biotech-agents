#!/usr/bin/env node
/**
 * tools/build_standalone.js
 * ---------------------------------------------------------------------------
 * 离线单文件版构建脚本（无外部依赖，仅用 Node 内置模块）。
 *
 * 目标：把线上多文件前端（index.html + css/* + js/*，按 index.html 的加载顺序）
 *       自包含地拼装进一个 /workspace/biotech-agent-standalone.html，
 *       可直接 file:// 打开。离线版联网时调用线上已部署后端代理
 *       https://aefdd7a1922e63ae5.app.workbuddy.host 的真实大模型（该后端持有 Key，
 *       前端不持有任何 Key）；断网/后端不可达时降级本地知识库 BioKB。
 *
 * 关键设计：
 *   1) 脚本顺序：直接解析 index.html 中的 <script src="js/..."> 顺序，
 *      依次读入并内联，顺序与原版完全一致（模块依赖靠顺序保证）。
 *   2) CSS 顺序：tokens.css 必须在 style.css 之前（设计令牌在前），内联为一个 <style>。
 *   3) 唯一外部引用保留：3Dmol.js 的 CDN（3D 需联网加载），其余全部内联。
 *   4) 离线适配层（注入在最后一个业务脚本之后、</body> 之前）：
 *        a. 定义 window.__API_BASE__ = 'https://aefdd7a1922e63ae5.app.workbuddy.host'
 *           （公开部署域名常量，不含任何 Key）。
 *        b. 包装 window.fetch：把相对路径 /api/* 改写成 __API_BASE__ + /api/*，
 *           从而让 stream.js 的 SSE 端点 '/api/chat/stream' 与 chat.js 的一次性
 *           接口 '/api/chat' 在 file:// 下也能命中线上后端。
 *   5) isOnline 适配：chat.js 原 isOnline() 在 file:// 下返回 false（永远跳过联网）。
 *      构建时对内联的 chat.js 做“单点、锚定”的 isOnline 函数体替换：
 *      file:// 下返回 true（去尝试线上后端），仅当 navigator.onLine===false（真断网）
 *      时才降级本地 KB。这是对内联副本的精准替换，绝不改动线上源文件。
 * ---------------------------------------------------------------------------
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');              // /workspace/biotech-agents
const SRC_HTML = path.join(ROOT, 'index.html');
const CSS_TOKENS = path.join(ROOT, 'css', 'tokens.css');
const CSS_STYLE = path.join(ROOT, 'css', 'style.css');
const JS_DIR = path.join(ROOT, 'js');
const OUT_HTML = path.resolve(ROOT, '..', 'biotech-agent-standalone.html');

/** 线上后端公开域名（仅此一处写死，绝不携带 Key / Token） */
const API_BASE = 'https://aefdd7a1922e63ae5.app.workbuddy.host';

/* -------------------------------------------------------------------------- */
/* 工具函数                                                                    */
/* -------------------------------------------------------------------------- */

/** 轻量压缩 CSS：去注释 + 合并多余空白（保留单空格，避免破坏 calc() 等）。 */
function minifyCss(css) {
  return String(css)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')   // 去掉 /* ... */ 注释
    .replace(/[\r\n]+/g, ' ')            // 换行 -> 空格
    .replace(/[ \t]{2,}/g, ' ')          // 连续空白 -> 单空格
    .replace(/<!--[\s\S]*?-->/g, ' ')    // 防御：若 CSS 内夹带注释
    .trim();
}

/** 读取文件，找不到则报错退出。 */
function read(file) {
  return fs.readFileSync(file, 'utf8');
}

/* -------------------------------------------------------------------------- */
/* 1) 解析 index.html 的脚本加载顺序（保证模块依赖顺序原样保留）                */
/* -------------------------------------------------------------------------- */

const html = read(SRC_HTML);

// 抽取所有 <script src="js/xxx.js"></script> 的顺序（顺序即依赖顺序）
const scriptOrder = [];
const scriptSrcRe = /<script\s+src="(js\/[^"]+\.js)"\s*><\/script>/g;
let m;
while ((m = scriptSrcRe.exec(html)) !== null) {
  scriptOrder.push(m[1]);
}
if (scriptOrder.length === 0) {
  console.error('[build] 未在 index.html 中发现任何 js 脚本引用，请检查。');
  process.exit(1);
}
console.log('[build] 解析到脚本加载顺序（共 ' + scriptOrder.length + ' 个）：');
scriptOrder.forEach((s, i) => console.log('   ' + (i + 1) + '. ' + s));

/* -------------------------------------------------------------------------- */
/* 2) 内联 CSS（tokens 在前，style 在后）                                       */
/* -------------------------------------------------------------------------- */

const tokensCss = minifyCss(read(CSS_TOKENS));
const styleCss = minifyCss(read(CSS_STYLE));
const combinedCss = tokensCss + '\n' + styleCss;
console.log('[build] CSS 内联完成：tokens(' + tokensCss.length + 'B) + style(' + styleCss.length + 'B)');

// 把 index.html 里的两个 <link> 换成单个内联 <style>
let out = html
  .replace('<link rel="stylesheet" href="css/tokens.css" />',
    '<style>\n' + combinedCss + '\n</style>')
  .replace('<link rel="stylesheet" href="css/style.css" />', '');

/* -------------------------------------------------------------------------- */
/* 3) 逐个内联 JS 模块（按 scriptOrder 顺序），并对 chat.js 做 isOnline 适配     */
/* -------------------------------------------------------------------------- */

/**
 * 对 chat.js 内联副本做“锚定”替换：让 file:// 下 isOnline() 也返回 true，
 * 从而离线版（file://）会去尝试线上后端，断网再降级本地 KB。
 * 仅替换 isOnline 函数体，不动其它逻辑，不改线上源文件。
 */
function adaptChatJs(src) {
  const oldRe = /function isOnline\(\)\s*\{\s*return String\(root\.location && root\.location\.protocol \|\| ''\)\.indexOf\('http'\) === 0;\s*\}/;
  if (!oldRe.test(src)) {
    console.warn('[build][warn] chat.js 未匹配到预期的 isOnline 定义，未做适配（请人工复核）。');
    return src;
  }
  const adapted = `function isOnline() {
    // [standalone 适配] file:// 直接打开时也允许尝试线上后端；仅当 navigator.onLine===false（真正断网）才降级本地 KB
    try { if (typeof navigator !== 'undefined' && navigator.onLine === false) return false; } catch (e) {}
    if (root.location && root.location.protocol === 'file:') return true;
    return String(root.location && root.location.protocol || '').indexOf('http') === 0;
  }`;
  return src.replace(oldRe, adapted);
}

let inlineReport = [];
for (const rel of scriptOrder) {
  const abs = path.join(JS_DIR, path.basename(rel));
  if (!fs.existsSync(abs)) {
    console.error('[build] 找不到脚本文件：' + abs);
    process.exit(1);
  }
  let code = read(abs);
  if (path.basename(rel) === 'chat.js') {
    code = adaptChatJs(code);
  }
  // 用注释分隔各模块，便于调试；保留原始 IIFE 结构
  const block = '\n<!-- ===== inline: ' + rel + ' ===== -->\n<script>\n' + code + '\n</script>';
  // 把对应的 <script src="js/xxx.js"></script> 替换为内联块
  const tag = '<script src="' + rel + '"></script>';
  if (out.indexOf(tag) === -1) {
    console.error('[build] 无法在 HTML 中定位标签：' + tag);
    process.exit(1);
  }
  out = out.replace(tag, block);
  inlineReport.push(rel + ' (' + code.length + 'B)');
}
console.log('[build] JS 内联完成：');
inlineReport.forEach((r) => console.log('   ' + r));

/* -------------------------------------------------------------------------- */
/* 4) 注入离线适配层（在最后一个业务脚本之后、</body> 之前）                       */
/* -------------------------------------------------------------------------- */

const adaptLayer = `
<!-- ===== offline adapter layer (injected by build_standalone.js) ===== -->
<script>
(function () {
  'use strict';
  // 离线版接入线上已部署后端代理（公开部署域名常量，前端不持有任何 Key / Token）。
  window.__API_BASE__ = '${API_BASE}';

  // 运行时把相对 /api/* 请求改写到线上后端：
  //   - stream.js 的 SSE 端点 '/api/chat/stream'
  //   - chat.js 的一次性接口 '/api/chat'
  // 二者在 file:// 下也能命中线上后端；后端不可达/超时由 chat.js 三级降级兜底到本地 KB。
  var _origFetch = (typeof window.fetch === 'function') ? window.fetch.bind(window) : null;
  if (_origFetch) {
    window.fetch = function (url, opts) {
      if (typeof url === 'string' && url.charAt(0) === '/' && url.indexOf('/api') === 0) {
        url = (window.__API_BASE__ || '') + url;
      }
      return _origFetch(url, opts);
    };
  } else {
    console.warn('[offline] 当前环境无 fetch，无法调用线上后端，将直接使用本地知识库。');
  }
})();
</script>`;

// 仅替换第一个 </body>（index.html 只有一个），确保适配层在业务脚本之后
if (out.indexOf('</body>') === -1) {
  console.error('[build] 未找到 </body> 注入点。');
  process.exit(1);
}
out = out.replace('</body>', adaptLayer + '\n</body>');

/* -------------------------------------------------------------------------- */
/* 5) 写出 standalone.html                                                     */
/* -------------------------------------------------------------------------- */

fs.writeFileSync(OUT_HTML, out, 'utf8');
const stats = fs.statSync(OUT_HTML);
console.log('[build] 已生成：' + OUT_HTML);
console.log('[build] 大小：' + stats.size + ' 字节（' + (stats.size / 1024).toFixed(1) + ' KB），行数约 ' +
  out.split('\n').length);

/* -------------------------------------------------------------------------- */
/* 6) 构建期自检（不依赖外部）                                                  */
/* -------------------------------------------------------------------------- */

function assert(cond, msg) {
  if (!cond) { console.error('[build][FAIL] ' + msg); process.exitCode = 1; }
  else console.log('[build][ok] ' + msg);
}

// 不得再出现相对外部引用（js/css）
assert(!/src="js\//.test(out), '无 <script src="js/..."> 相对引用');
assert(!/href="css\//.test(out), '无 <link href="css/..."> 相对引用');
// 唯一允许的外部脚本是 3Dmol CDN（版本锁定，且必须带 SRI 完整性校验）
assert(/src="https:\/\/cdn\.jsdelivr\.net\/npm\/3dmol@[^"]+\/build\/3Dmol-min\.js"/.test(out),
  '保留 3Dmol.js CDN 引用');
assert(/integrity="sha384-[A-Za-z0-9+/=]+"/.test(out), '3Dmol CDN 带 SRI 完整性校验');
// 不得出现任何 Key / Token 痕迹（__API_BASE__ 仅含公开域名）
// 真实 Key 形如 sk- + 大量字母数字（OpenAI 约 48 位）；sk-image 等 CSS 类名不算。
assert(!/sk-[A-Za-z0-9_-]{20,}/.test(out), '无 sk- 密钥痕迹');
assert(!/LLM_API_KEY|API_KEY\s*[:=]|Bearer\s+[A-Za-z0-9]/.test(out), '无 API_KEY / Bearer 痕迹');
// 7 个 view 区块
const viewCount = (out.match(/id="view-/g) || []).length;
assert(viewCount === 7, '7 个 view 区块齐全（实际 ' + viewCount + '）');
// __API_BASE__ 写入且不含路径/Key
assert(out.indexOf("window.__API_BASE__ = '" + API_BASE + "'") !== -1, '__API_BASE__ 已注入为公开域名');
assert(!/__API_BASE__\s*=\s*['"][^'"]*sk-/.test(out), '__API_BASE__ 不含密钥');

if (process.exitCode) {
  console.error('[build] 自检未全部通过，请检查。');
} else {
  console.log('[build] 构建期自检全部通过。');
}
