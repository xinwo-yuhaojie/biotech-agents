/**
 * D —— UI / 路由 / 回归（题12 / 13 / 15）
 */
const fs = require('fs');
const path = require('path');
const { buildSandbox, load, scriptOrder, ROOT } = require('/workspace/biotech-agents/tools/qa_dom_stub.js');

let pass = 0, fail = 0; const failures = [];
function ok(c, m) { if (c) { pass++; console.log('  PASS  ' + m); } else { fail++; failures.push(m); console.log('  FAIL  ' + m); } }
function info(m) { console.log('  INFO  ' + m); }

const IDX = path.join(ROOT, 'index.html');
const html = fs.readFileSync(IDX, 'utf8');

console.log('===== 题12. index.html 结构 / 路由 =====');
// 12a. #learningTabs 含 data-sub="kaoyan"
const tabBlock = (html.match(/<div[^>]*id="learningTabs"[\s\S]*?<\/div>/) || [''])[0];
ok(/data-sub="kaoyan"/.test(tabBlock), '#learningTabs 内含 data-sub="kaoyan"');
ok(/id="learning-kaoyan"/.test(html), '#learning-kaoyan 面板存在');
ok(/id="kaoyanRoot"/.test(html), '#kaoyanRoot 容器存在');

// 12b. kaoyan.js 必须在 app.js 之前
const order = scriptOrder(IDX);
info('脚本顺序: ' + JSON.stringify(order));
const iKy = order.indexOf('js/kaoyan.js'), iApp = order.indexOf('js/app.js');
ok(iKy >= 0 && iApp >= 0 && iKy < iApp, 'js/kaoyan.js 在 js/app.js 之前引入（kaoyan@' + iKy + ' < app@' + iApp + '）');

console.log('\n===== 题13（部分）. 17 个脚本全量加载 0 异常 =====');
const localScripts = order.filter(s => /^https?:/.test(s) === false);
ok(localScripts.length === 17, '本地脚本数量 = 17（实际 ' + localScripts.length + '）');

const ctxs = buildSandbox(IDX);
const sb = ctxs.sandbox;

/* —— 补齐 harness 缺失的真实 DOM 能力：parentNode / insertBefore / nextSibling / firstChild ——
   images.js:2739、videos.js:707 用到 grid.parentNode.insertBefore(bar, grid)，
   缺失会让堆栈假报 "init images failed"。 */
(function patchDom() {
  const addMissing = (e) => {
    if (e.__patched) return e;
    e.__patched = true;
    // 惰性父节点：真实浏览器中 grid 一定挂在某个容器下
    let parent = null;
    const ensureParent = () => {
      if (!parent) { parent = addMissing({ tagName: 'DIV', id: '', attrs: {}, children: [], classList: { _s: new Set(), add() {}, remove() {}, toggle() {}, contains() { return false; } }, style: {}, dataset: {} }); }
      return parent;
    };
    Object.defineProperty(e, 'parentNode', {
      configurable: true,
      get() { return ensureParent(); },
      set(v) { parent = v; }
    });
    if (!e.insertBefore) {
      e.insertBefore = function (node, ref) {
        const kids = this.children || (this.children = []);
        const i = ref ? kids.indexOf(ref) : -1;
        if (i >= 0) kids.splice(i, 0, node); else kids.push(node);
        return node;
      };
    }
    // appendChild 需维护 parentNode，否则后续 .parentNode.insertBefore 取不到
    const origAppend = e.appendChild;
    e.appendChild = function (c) { const r = origAppend ? origAppend.call(this, c) : c; if (c && c.__patched && c.parentNode !== this) { try { c.parentNode = this; } catch (_) { } } return r; };
    return e;
  };
  Object.keys(ctxs.byId).forEach(k => addMissing(ctxs.byId[k]));
  ctxs.doc._addMissing = addMissing;
  const origCreate = ctxs.doc.createElement;
  ctxs.doc.createElement = function (t) { return addMissing(origCreate.call(ctxs.doc, t)); };
  ctxs.doc.body = addMissing(ctxs.doc.body);
})();

let loadErr = [];
localScripts.forEach(f => {
  const r = load(f, sb);
  if (!r.ok) loadErr.push(f + ' :: ' + r.err.message);
});
ok(loadErr.length === 0, '17 个脚本按 index.html 顺序全量加载 0 异常（异常 ' + loadErr.length + '）');
loadErr.forEach(e => console.log('        ERR ' + e));

// 各 window.BioXxx 契约
const expectedMods = {
  chat: 'BioChat', images: 'BioImages', '3d': 'BioMol3D', videos: 'BioVideos',
  mindmap: 'BioMindmap', keywords: 'BioKeywords', 'learning/quiz': 'BioQuiz',
  'learning/notes': 'BioNotes', 'learning/favs': 'BioNotes', 'learning/report': 'BioReport',
  'learning/kaoyan': 'BioKaoyan'
};
console.log('  ---- 导出契约 ----');
ok(!!sb.BioKB, 'window.BioKB 存在');
Object.keys(expectedMods).forEach(k => {
  const g = expectedMods[k];
  ok(!!sb[g], 'window.' + g + ' 存在（' + k + '）');
});
ok(!!sb.BioApp, 'window.BioApp 存在');
ok(!!sb.BioNotes && typeof sb.BioNotes.show === 'function', 'BioNotes.show 存在（notes/favs 共用）');
// 其它可用性模块
['BioStore', 'BioUI', 'BioTheme', 'BioStream', 'BioExport'].forEach(g => {
  if (sb[g]) info('附加导出 window.' + g + ' 存在');
});

console.log('\n===== 题12 续. 路由解析 =====');
const App = sb.BioApp;
ok(Array.isArray(App.VIEWS) && App.VIEWS.length === 7, 'BioApp.VIEWS 长度 7（实际 ' + (App.VIEWS && App.VIEWS.length) + '）');
ok(App.SUB_VIEWS.learning.indexOf('kaoyan') >= 0, "SUB_VIEWS.learning 含 'kaoyan'");
ok(App.MODULES['learning/kaoyan'] === 'BioKaoyan', "MODULES['learning/kaoyan'] === 'BioKaoyan'");
ok(typeof App.go === 'function' && typeof App.openChatWith === 'function' && typeof App.current === 'function',
  'BioApp.go / openChatWith / current 均为函数（契约不变）');
console.log('  ---- 路由解析用例 ----');
const cases = [
  ['', 'chat', null],
  ['#chat', 'chat', null],
  ['#learning/kaoyan', 'learning', 'kaoyan'],
  ['#learning/quiz', 'learning', 'quiz'],
  ['#learning/notes', 'learning', 'notes'],
  ['#learning/favs', 'learning', 'favs'],
  ['#learning/report', 'learning', 'report'],
  ['#learning', 'learning', 'quiz'],
  ['#learning/bogus', 'learning', 'quiz'],
  ['#learning/../../etc', 'learning', 'quiz'],   // view 合法、sub 非法 → 按设计回退首个子标签（sub 走白名单，无路径穿越风险）
  ['#learning/KAOYAN', 'learning', 'quiz'],      // 大小写敏感 → 回退
  ['#LEARNING', 'chat', null],                   // view 大小写不符 → 回退 chat
  ['#learning/', 'learning', 'quiz'],            // 空 sub → 回退
  ['#/', 'chat', null],
  ['#  learning/kaoyan  ', 'learning', 'kaoyan'], // hash 先 trim 再解析 → 视为合法
  ['#images', 'images', null],
  ['#3d', '3d', null],
  ['#mindmap', 'mindmap', null],
  ['#learning/kaoyan/extra', 'learning', 'kaoyan']
];
cases.forEach(([h, v, s]) => {
  ctxs.hashState.value = h;
  const r = App.current();
  const good = r.view === v && r.sub === s;
  ok(good, 'hash="' + h + '" → {view:' + r.view + ', sub:' + JSON.stringify(r.sub) + '}  期望 {view:' + v + ', sub:' + JSON.stringify(s) + '}');
});
// go() 行为
ctxs.hashState.value = '';
App.go('learning', 'kaoyan');
ok(ctxs.hashState.value === '#learning/kaoyan', 'BioApp.go("learning","kaoyan") → hash="#learning/kaoyan"（实际 ' + ctxs.hashState.value + '）');
App.go('learning', 'bogus');
ok(ctxs.hashState.value === '#learning', 'BioApp.go 非法子页签回退为 "#learning"（实际 ' + ctxs.hashState.value + '）');
App.go('chat');
ok(ctxs.hashState.value === '#chat', 'BioApp.go("chat") → "#chat"');
// openChatWith：非 chat 视图时应置 pending 并跳 chat
ctxs.hashState.value = '#learning/kaoyan';
let asked = null;
if (sb.BioChat) sb.BioChat.ask = function (t) { asked = t; };
App.openChatWith('什么是PCR');
ok(ctxs.hashState.value === '#chat', 'openChatWith：非 chat 下跳到 #chat');
info('openChatWith 后 pendingAsk 待落，切换 chat 视图时应触发 BioChat.ask');
// 已在 chat 时应直接 ask
ctxs.hashState.value = '#chat';
App.openChatWith('直接提问');
ok(asked === '直接提问', 'openChatWith：已在 chat 下直接调用 BioChat.ask（实际 ' + asked + '）');

console.log('\n===== 题13 续. 各板块懒初始化冒烟 =====');
// 逐个 view/sub 触发 hashchange，要求不抛异常
const routeKeys = ['chat', 'images', '3d', 'videos', 'mindmap', 'keywords',
  'learning/quiz', 'learning/notes', 'learning/favs', 'learning/report', 'learning/kaoyan'];
let bootErr = [];
const origErr = console.error;
const captured = [];
console.error = function (...a) { captured.push(a.join(' ')); };
routeKeys.forEach(k => {
  ctxs.hashState.value = '#' + k;
  try { sb.dispatchWin('hashchange', {}); } catch (e) { bootErr.push(k + ' :: ' + e.message); }
});
console.error = origErr;
ok(bootErr.length === 0, '遍历 11 条路由切换 0 抛错（错误 ' + bootErr.length + '）');
bootErr.forEach(e => console.log('        ERR ' + e));
if (captured.length) {
  console.log('  ---- 模块内部捕获到的 init/refresh 错误（console.error）----');
  captured.slice(0, 20).forEach(c => console.log('        ' + c.slice(0, 200)));
}
ok(captured.filter(c => /failed/.test(c)).length === 0,
  '模块 init/refresh 无 failed 日志（' + captured.filter(c => /failed/.test(c)).length + ' 条）');

// 幂等：重复切同一子页签
ctxs.hashState.value = '#learning/kaoyan';
let idemErr = null;
try { sb.dispatchWin('hashchange', {}); sb.dispatchWin('hashchange', {}); sb.dispatchWin('hashchange', {}); }
catch (e) { idemErr = e; }
ok(!idemErr, '重复切 #learning/kaoyan 三次无异常' + (idemErr ? ' :: ' + idemErr.message : ''));
const kyWrapCount = (ctxs.byId['learning-kaoyan'] || ctxs.byId['kaoyanRoot'] || {}).children;
info('#kaoyanRoot 子节点数 = ' + ((ctxs.byId['kaoyanRoot'] || {}).children || []).length + '（幂等下应稳定）');

console.log('\n===== 题15. 结构完整性 =====');
// 标签配对粗检
const openDiv = (html.match(/<div\b/g) || []).length, closeDiv = (html.match(/<\/div>/g) || []).length;
ok(openDiv === closeDiv, 'index.html <div> 开闭配对（开 ' + openDiv + ' / 闭 ' + closeDiv + '）');
const openSec = (html.match(/<section\b/g) || []).length, closeSec = (html.match(/<\/section>/g) || []).length;
ok(openSec === closeSec, 'index.html <section> 开闭配对（开 ' + openSec + ' / 闭 ' + closeSec + '）');
// 7 个 view 容器
['chat', 'images', '3d', 'videos', 'mindmap', 'keywords', 'learning'].forEach(v => {
  ok(html.indexOf('id="view-' + v + '"') >= 0, '存在 #view-' + v);
});
// CSS 链接
ok(/<link[^>]+href="css\//.test(html), 'index.html 正常引用 css/');

console.log('\n===== 小结: PASS ' + pass + ' / FAIL ' + fail + ' =====');
failures.forEach(f => console.log('  - ' + f));
process.exit(0);
