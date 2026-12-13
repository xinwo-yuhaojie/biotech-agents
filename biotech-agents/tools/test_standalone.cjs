#!/usr/bin/env node
/**
 * tools/test_standalone.js
 * ---------------------------------------------------------------------------
 * 离线版自测（Node，无外部依赖）：
 *   用最小 stub 模拟浏览器全局（window / document / navigator / location /
 *   localStorage / fetch / matchMedia / AbortController / TextDecoder），
 *   把 standalone.html 中的内联 <script> 段依次 eval 加载，校验：
 *     1) 关键 window.BioXxx 全部存在（导出契约保持）；
 *     2) window.__API_BASE__ === 线上公开域名；
 *     3) 模拟 file:// 且 navigator.onLine=true 时，isOnline() 返回 true；
 *     4) 零 API Key 硬编码（sk- / apiKey / LLM_API_KEY 为 0）；
 *     5) 7 个 view 区块 DOM 齐全；
 *     6) 无相对外部 <script src>/<link href>（除 3Dmol CDN）。
 * ---------------------------------------------------------------------------
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { TextDecoder: _UtilTextDecoder } = require('util');
// Node 18+ 内置全局 TextDecoder / AbortController；util 在 Node 22 已移除 AbortController 导出，故优先用全局。
const TextDecoder = global.TextDecoder || _UtilTextDecoder;
const AbortController = global.AbortController;

const STANDALONE = path.resolve(__dirname, '..', '..', 'biotech-agent-standalone.html');
const html = fs.readFileSync(STANDALONE, 'utf8');

/* ---------------- 浏览器全局 stub ---------------- */

function makeNode() {
  const node = {
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    children: [],
    attributes: {},
    appendChild() { return node; },
    removeChild() { return node; },
    insertBefore() { return node; },
    setAttribute() {},
    getAttribute() { return null; },
    removeAttribute() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    querySelector() { return makeNode(); },
    querySelectorAll() { return []; },
    getElementById() { return makeNode(); },
    cloneNode() { return makeNode(); },
    remove() {},
    contains() { return false; },
    focus() {},
    blur() {},
    click() {},
    getBoundingClientRect() { return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }; },
    textContent: '',
    innerHTML: '',
    value: '',
    className: '',
    id: '',
    hidden: false,
    length: 0,
  };
  return node;
}

const documentStub = Object.assign(makeNode(), {
  createElement: () => makeNode(),
  createTextNode: () => ({}),
  getElementById: () => makeNode(),
  querySelector: () => makeNode(),
  querySelectorAll: () => [],
  addEventListener() {},
  documentElement: makeNode(),
  body: makeNode(),
  head: makeNode(),
  readyState: 'loading',   // 让 app.js 注册 DOMContentLoaded 监听而非立即 boot()
});

const windowStub = {
  addEventListener() {},
  removeEventListener() {},
  scrollTo() {},
  matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; },
  location: { protocol: 'file:', href: 'file:///biotech-agent-standalone.html', host: '', search: '', hash: '' },
  localStorage: {
    _d: {},
    getItem(k) { return this._d[k] != null ? this._d[k] : null; },
    setItem(k, v) { this._d[k] = String(v); },
    removeItem(k) { delete this._d[k]; },
  },
  navigator: { onLine: true, userAgent: 'node-stub' },
  document: documentStub,
  console,
  setTimeout,
  clearTimeout,
  TextDecoder,
  AbortController,
};

// 把 stub 挂到全局，供脚本内的裸引用（window/document/navigator/location/...）解析
global.window = windowStub;
global.document = documentStub;
// 注意：Node 22 的 global.navigator 是只读 getter，不能重新赋值；
// 业务脚本里的 window.navigator 走 windowStub.navigator，裸 navigator 走 Node 自带（onLine 不影响加载期）。
global.location = windowStub.location;
global.localStorage = windowStub.localStorage;
global.matchMedia = windowStub.matchMedia;
global.AbortController = AbortController;
global.TextDecoder = TextDecoder;
global.fetch = function () { return Promise.reject(new Error('stub-fetch-not-called-at-load')); };
global.window.fetch = global.fetch;

/* ---------------- 抽取内联 <script>（排除带 src 的 CDN 标签） ---------------- */

const scripts = [];
const re = /<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/g;
let mm;
while ((mm = re.exec(html)) !== null) {
  // 含 src 属性的（如 3Dmol CDN）无内联内容，跳过
  const openTag = html.slice(mm.index, mm.index + html.slice(mm.index).indexOf('>') + 1);
  if (/\ssrc=/.test(openTag)) continue;
  const code = mm[1];
  if (code && code.trim().length) scripts.push(code);
}
console.log('[test] 抽取到内联脚本段：' + scripts.length + ' 个');

/* ---------------- 依次 eval 加载 ---------------- */

let loadError = null;
try {
  for (const code of scripts) {
    // 在全局作用域执行，裸 window/document 等解析到上面的 stub
    (0, eval)(code);
  }
} catch (e) {
  loadError = e;
}
if (loadError) {
  console.error('[test][FAIL] 脚本加载抛错：' + (loadError && loadError.stack || loadError));
  process.exit(1);
}
console.log('[test][ok] 全部内联脚本在 stub 环境下加载无异常');

/* ---------------- 断言 ---------------- */

let failed = 0;
function assert(cond, msg) {
  if (cond) console.log('[test][ok] ' + msg);
  else { console.error('[test][FAIL] ' + msg); failed++; }
}

// 1) 导出契约
const bioExports = [
  'BioKB', 'BioChat', 'BioStream', 'BioMindmap', 'BioImages', 'BioMol3D',
  'BioQuiz', 'BioNotes', 'BioExport', 'BioReport', 'BioKeywords', 'BioVideos',
  'BioStore', 'BioTheme', 'BioUI', 'BioApp',
];
const missing = bioExports.filter((n) => typeof windowStub[n] === 'undefined');
assert(missing.length === 0, '关键 window.BioXxx 全部存在（缺失：' + (missing.join(',') || '无') + '）');

// 2) __API_BASE__
assert(windowStub.__API_BASE__ === 'https://aefdd7a1922e63ae5.app.workbuddy.host',
  'window.__API_BASE__ === 线上公开域名（' + windowStub.__API_BASE__ + '）');

// 3) isOnline(file://) 应返回 true —— 抽取 chat.js 中被适配的 isOnline 函数并单测
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start === -1) return null;
  const open = src.indexOf('{', start);
  let depth = 0, i = open;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { i++; break; } }
  }
  return src.slice(start, i);
}
const fnText = extractFunction(html, 'isOnline');
if (fnText) {
  // 通过参数注入 navigator / root，模拟 file:// 与断网场景
  const makeIsOnline = (nav) => (root) => new Function('root', 'navigator', fnText + '\n return isOnline();')(root, nav);
  const fileRoot = { location: { protocol: 'file:' } };
  assert(makeIsOnline({ onLine: true })(fileRoot) === true,
    'file:// 且 navigator.onLine=true 时 isOnline() 返回 true（去尝试线上后端）');
  assert(makeIsOnline({ onLine: false })(fileRoot) === false,
    'file:// 且 navigator.onLine=false（真断网）时 isOnline() 返回 false（降级本地 KB）');
  assert(makeIsOnline({ onLine: true })({ location: { protocol: 'https:' } }) === true,
    'https:// 下 isOnline() 仍返回 true');
} else {
  assert(false, '未在 standalone 中找到被适配的 isOnline 函数');
}

// 4) 零 Key
assert(!/sk-[A-Za-z0-9_-]{20,}/.test(html), '无 sk- 密钥（>=20 位）');
assert(!/apiKey\s*[:=]\s*['"][A-Za-z0-9]/.test(html), '无 apiKey 赋值真实值');
assert(!/LLM_API_KEY/.test(html), '无 LLM_API_KEY');

// 5) 7 view
const viewCount = (html.match(/id="view-/g) || []).length;
assert(viewCount === 7, '7 个 view 区块齐全（实际 ' + viewCount + '）');

// 6) 外部引用
assert(!/src="js\//.test(html), '无相对 <script src="js/...">');
assert(!/href="css\//.test(html), '无相对 <link href="css/...">');
assert(/src="https:\/\/cdn\.jsdelivr\.net\/npm\/3dmol@[^"]+\/build\/3Dmol-min\.js"/.test(html), '保留 3Dmol CDN');
assert(/integrity="sha384-[A-Za-z0-9+/=]+"/.test(html), '3Dmol CDN 带 SRI 完整性校验');

/* ---------------- 汇总 ---------------- */

if (failed) {
  console.error('[test] 存在 ' + failed + ' 项失败。');
  process.exit(1);
} else {
  console.log('[test] 全部自测通过 ✅');
}
