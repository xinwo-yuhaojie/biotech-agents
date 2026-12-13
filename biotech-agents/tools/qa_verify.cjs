#!/usr/bin/env node
/**
 * tools/qa_verify.cjs —— QA 扩展验证（B-5 捕获改写 URL / B-6 降级链）
 * 在 eval 内联脚本【之前】挂上 fetch spy，让离线适配层（window.fetch 包装）
 * 把 spy 当作 _origFetch 捕获；随后触发 BioChat.ask，断言：
 *   - 实际命中 fetch 的 URL 已被改写为 __API_BASE__ + '/api/chat/stream'
 *   - fetch 模拟后端不可达后，最终降级 finishWithLocal（getLog 出现 kb 回文）
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { TextDecoder } = require('util');
// 注意：Node 22 的 util.AbortController 已移除，应使用全局 global.AbortController
const AbortController = global.AbortController;

const STANDALONE = path.resolve(__dirname, '..', '..', 'biotech-agent-standalone.html');
const html = fs.readFileSync(STANDALONE, 'utf8');

function makeNode() {
  const node = {
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    children: [], attributes: {},
    appendChild() { return node; }, removeChild() { return node; }, insertBefore() { return node; },
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    querySelector() { return makeNode(); }, querySelectorAll() { return []; },
    getElementById() { return makeNode(); }, cloneNode() { return makeNode(); },
    remove() {}, contains() { return false; }, focus() {}, blur() {}, click() {},
    insertAdjacentHTML() {}, replaceChild() { return node; }, append() {}, prepend() {},
    getBoundingClientRect() { return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }; },
    textContent: '', innerHTML: '', value: '', className: '', id: '', hidden: false, length: 0,
  };
  return node;
}
const documentStub = Object.assign(makeNode(), {
  createElement: () => makeNode(), createTextNode: () => ({}),
  getElementById: () => makeNode(), querySelector: () => makeNode(),
  querySelectorAll: () => [], addEventListener() {},
  documentElement: makeNode(), body: makeNode(), head: makeNode(),
  readyState: 'loading',
});
const windowStub = {
  addEventListener() {}, removeEventListener() {}, scrollTo() {},
  matchMedia() { return { matches: false, addEventListener() {}, addListener() {} }; },
  location: { protocol: 'file:', href: 'file:///x.html', host: '', search: '', hash: '' },
  localStorage: { _d: {}, getItem(k){return this._d[k]!=null?this._d[k]:null;}, setItem(k,v){this._d[k]=String(v);}, removeItem(k){delete this._d[k];} },
  navigator: { onLine: true, userAgent: 'node-stub' },
  document: documentStub, console,
  setTimeout, clearTimeout, TextDecoder, AbortController,
};
global.window = windowStub;
global.document = documentStub;
global.location = windowStub.location;
global.localStorage = windowStub.localStorage;
global.matchMedia = windowStub.matchMedia;
global.AbortController = AbortController;
global.TextDecoder = TextDecoder;

// —— fetch spy：必须在脚本 eval 之前挂上，才能被离线适配层捕获为 _origFetch ——
const fetchedUrls = [];
global.fetch = function (url, opts) {
  fetchedUrls.push(String(url));
  // 模拟线上后端不可达：直接 reject，触发三级降级
  return Promise.reject(new Error('simulated-backend-unreachable'));
};
global.window.fetch = global.fetch;

// 抽取内联脚本（排除带 src 的 CDN 标签）
const scripts = [];
const re = /<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/g;
let mm;
while ((mm = re.exec(html)) !== null) {
  const openTag = html.slice(mm.index, mm.index + html.slice(mm.index).indexOf('>') + 1);
  if (/\ssrc=/.test(openTag)) continue;
  const code = mm[1];
  if (code && code.trim().length) scripts.push(code);
}
for (const code of scripts) { (0, eval)(code); }

let failed = 0;
const assert = (c, m) => { if (c) console.log('[qa][ok] ' + m); else { console.error('[qa][FAIL] ' + m); failed++; } };

// 触发离线问答（file:// + online）
assert(typeof window.BioChat === 'object' && typeof window.BioChat.ask === 'function', 'BioChat.ask 可用');
window.BioChat.init();
window.BioChat.ask('什么是 CRISPR？');

setTimeout(() => {
  // B-5：捕获改写后的 URL
  console.log('[qa] 实际命中 fetch 的 URL 列表：' + JSON.stringify(fetchedUrls));
  const expectedBase = 'https://aefdd7a1922e63ae5.app.workbuddy.host';
  const sawStream = fetchedUrls.some(u => u === expectedBase + '/api/chat/stream');
  const sawOnce = fetchedUrls.some(u => u === expectedBase + '/api/chat');
  assert(sawStream, 'B-5 一级 SSE 请求被改写为 ' + expectedBase + '/api/chat/stream（非相对 /api/chat/stream）');
  assert(sawOnce, 'B-6 二级一次性请求被改写为 ' + expectedBase + '/api/chat（降级链 runStream→runOnce 触发）');

  // B-6：最终降级到本地 KB —— getLog 应出现 bot 回文（kb 来源）
  const log = window.BioChat.getLog();
  const bot = log.filter(m => m.role === 'assistant');
  assert(bot.length >= 1, 'B-6 降级链末端 finishWithLocal 已产出 bot 回文（getLog 含 ' + bot.length + ' 条 bot）');
  if (bot[0]) console.log('[qa] 本地 KB 回文前 80 字：' + String(bot[0].content || '').slice(0, 80).replace(/\n/g, ' '));

  if (failed) { console.error('[qa] 存在 ' + failed + ' 项失败'); process.exit(1); }
  else console.log('[qa] B-5 / B-6 验证通过 ✅');
}, 300);
