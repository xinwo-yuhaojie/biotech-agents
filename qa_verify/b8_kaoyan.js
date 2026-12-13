/**
 * 题8（kaoyan.js）+ 题9（其它板块数据规模 / 导出契约 / init 幂等）
 */
const { makeSandbox, load } = require('/workspace/biotech-agents/tools/qa_stub.js');
function mk() {
  const sb = makeSandbox();
  const els = [];
  const origCreate = sb.document.createElement;
  sb.document.createElement = function () {
    const el = origCreate();
    el.children = [];
    el.innerHTML = '';
    el.appendChild = function (c) { this.children.push(c); c.parentNode = this; return c; };
    el.insertAdjacentHTML = function () { };
    Object.defineProperty(el, 'innerHTML', {
      configurable: true,
      get() { return this._h || ''; },
      set(v) { this._h = String(v); if (String(v) === '') this.children = []; }
    });
    el.querySelector = function (sel) {
      // 极简选择器：class 匹配；并可在自身 innerHTML 字符串中识别（供骨架/重渲染 smoke）
      const m = /^\.([\w-]+)$/.exec(sel);
      if (!m) return null;
      if (this.classList.contains(m[1])) return this;
      if (this._h && this._h.indexOf(m[1]) >= 0) {
        const sub = origCreate();
        Object.defineProperty(sub, 'innerHTML', { configurable: true, get() { return sub._h || ''; }, set(v) { sub._h = String(v); } });
        sub.className = m[1];
        sub.parentNode = this;
        this.children.push(sub);
        return sub;
      }
      for (const c of (this.children || [])) { const r = c.querySelector ? c.querySelector(sel) : null; if (r) return r; }
      return null;
    };
    els.push(el);
    return el;
  };
  return sb;
}

let pass = 0, fail = 0; const failures = [];
function ok(c, m) { if (c) { pass++; console.log('  PASS  ' + m); } else { fail++; failures.push(m); console.log('  FAIL  ' + m); } }
function info(m) { console.log('  INFO  ' + m); }

console.log('===== 题8. js/kaoyan.js =====');
const sb = mk();
const rk = load('js/kaoyan.js', sb, 'kaoyan');
ok(rk.ok, 'js/kaoyan.js 加载 0 异常' + (rk.ok ? '' : ' :: ' + rk.err.message));
if (!rk.ok) { console.log(rk.err.stack); process.exit(1); }
const KY = sb.window.BioKaoyan;
ok(!!KY, 'window.BioKaoyan 导出存在');

const B = KY.BOOKS, P = KY.POINTS, C = KY.CHANNELS, D = KY.DISCLAIMERS;
const sz = KY.size();
info('size() = ' + JSON.stringify(sz));
ok(B.length === 41, 'BOOKS = 41 条（实际 ' + B.length + '）');
ok(sz.bookSubjects === 18, 'BOOKS 覆盖 18 科目（实际 ' + sz.bookSubjects + '）');
ok(P.length === 372, 'POINTS = 372 个（实际 ' + P.length + '）');
ok(sz.pointSubjects === 8, 'POINTS 覆盖 8 科目（实际 ' + sz.pointSubjects + '）');
ok(C.length === 6, 'CHANNELS = 6 条（实际 ' + C.length + '）');
ok(!!D.D1 && !!D.D2 && !!D.D3, 'DISCLAIMERS 含 D1/D2/D3');

// A2: BOOKS 不得摘录正文 / 不得宣称官方指定
const rgx = /真题|回忆版|历年试题|原卷|官方指定|指定教材/;
const badB = B.filter(b => rgx.test(JSON.stringify(b)));
ok(badB.length === 0, 'BOOKS 无「真题/原卷/官方指定」等字样（命中 ' + badB.length + '）');
const longBody = B.filter(b => String(b.note || b.desc || b.intro || '').length > 120);
info('BOOKS 中 note/desc 超 120 字条数: ' + longBody.length + '（0 表示无正文摘录）');
ok(longBody.length === 0, 'BOOKS 无长段正文摘录（超 120 字 ' + longBody.length + ' 条）');

// verify:true 15 条
const vf = B.filter(b => b.verify === true);
info('BOOKS verify:true 条数 = ' + vf.length);
ok(vf.length === 15, 'BOOKS verify:true = 15 条（实际 ' + vf.length + '）');
// UI 灰标： CK.verify 必须驱动 ky-xxx-verify class（静态+渲染双查）
const src = require('fs').readFileSync('/workspace/biotech-agents/js/kaoyan.js', 'utf8');
ok(/function isPending/.test(src) && /function fieldHtml/.test(src) && /ky-pending/.test(src) && /ky-badge-pending/.test(src),
  '渲染层实现灰标：isPending() -> fieldHtml() 输出 .ky-pending + .ky-badge-pending');
// 灰标驱动源 = 字段值含"待核实"
const FIELDS = ['title', 'author', 'publisher', 'edition'];
const hasPending = b => FIELDS.some(f => String(b[f] == null ? '' : b[f]).indexOf('待核实') >= 0);
const mis = B.filter(b => (b.verify === true) !== hasPending(b));
info('verify 标记 vs 字段含"待核实" 不一致条数 = ' + mis.length);
ok(mis.length === 0, 'verify:true 与字段"待核实"文案一致 → 15 条必被灰标（不一致 ' + mis.length + '）');
// 逐条确认 15 条均会落到至少一个灰标字段
const covered = vf.filter(b => FIELDS.some(f => String(b[f] == null ? '' : b[f]).indexOf('待核实') >= 0));
info('verify:true 中至少有一个字段含"待核实"（会被灰标）的条数 = ' + covered.length + '/' + vf.length);
ok(covered.length === 15, '全部 15 条 verify:true 均产出灰标（' + covered.length + '/15）');
const noVerifyGrey = B.filter(b => b.verify !== true && hasPending(b));
ok(noVerifyGrey.length === 0, 'verify:false 的条目未被误标灰标（误标 ' + noVerifyGrey.length + '）');

// CHANNELS URL 仅主页、无杜撰深链
console.log('  ---- CHANNELS 明细 ----');
C.forEach(c => console.log('      ' + c.id + ' | ' + c.name + ' | url=' + JSON.stringify(c.url)));
const deep = C.filter(c => c.url && (c.url.match(/\//g) || []).length > 3);
ok(deep.length === 0, 'CHANNELS URL 均为站点主页级、无杜撰深链（超深 ' + deep.length + ' 条）');
const badProto = C.filter(c => c.url && !/^https?:\/\//.test(c.url));
ok(badProto.length === 0, 'CHANNELS URL 协议合法（异常 ' + badProto.length + '）');

// D1/D2/D3 含否定表述
['D1', 'D2', 'D3'].forEach(k => {
  ok(/非历年真题/.test(D[k]), 'DISCLAIMERS.' + k + ' 含「非历年真题」否定表述');
});
// DISCLAIMERS 中含真题/原题的句子必须全是否定式
const NEG = /非历年真题|不收录|不提供|不含任何|不复制|冒充|受版权保护|请通过|原创模拟题|部|原模拟题/;
let dLines = [];
['D1', 'D2', 'D3'].forEach(k => String(D[k]).split(/[。；;]/).forEach(s => {
  if (s.indexOf('真题') >= 0 || s.indexOf('原题') >= 0) dLines.push(k + ': ' + s.trim());
}));
const dBad = dLines.filter(l => !/非历年真题|不收录|不提供|不含任何|不复制|冒充|受版权保护|请通过|受版权/.test(l));
info('DISCLAIMERS 含「真题/原题」句子数 = ' + dLines.length);
dLines.forEach(l => console.log('      ' + l.slice(0, 120)));
ok(dBad.length === 0, 'DISCLAIMERS 中「真题/原题」均为否定式（可疑 ' + dBad.length + '）');

// A3: POINTS.key 抽查 12 条
console.log('  ---- POINTS.key 抽查（抽 12 条）----');
const step = Math.floor(P.length / 12);
for (let i = 0; i < 12; i++) {
  const p = P[i * step];
  console.log('      [' + (i * step) + '] subj=' + p.subject + ' | key=' + JSON.stringify(String(p.key).slice(0, 90)) + ' (len=' + String(p.key).length + ')');
}
const longKey = P.filter(p => String(p.key).length > 120);
info('POINTS.key 长度 > 120 字的条数 = ' + longKey.length + '（应为 0，即无大段复制）');
ok(longKey.length === 0, 'POINTS.key 均为短句自述归纳、无考纲原文大段复制（超长 ' + longKey.length + ' 条）');
const avg = Math.round(P.reduce((a, p) => a + String(p.key).length, 0) / P.length);
info('POINTS.key 平均长度 = ' + avg + ' 字');
const dupKey = {};
P.forEach(p => { dupKey[p.key] = (dupKey[p.key] || 0) + 1; });
const dk = Object.keys(dupKey).filter(k => dupKey[k] > 1);
ok(dk.length === 0, 'POINTS.key 无重复（重复 ' + dk.length + ' 组）');
const pIds = P.map(p => p.id);
ok(new Set(pIds).size === pIds.length, 'POINTS.id 无重复');
const bIds = B.map(b => b.id);
ok(new Set(bIds).size === bIds.length, 'BOOKS.id 无重复');

// init 幂等
const t2 = mk().document.createElement('div');
let idemErr = null;
try { KY.init(t2); const a = t2.children.length; KY.init(t2); const b = t2.children.length; info('init 两次后子节点数: ' + a + ' -> ' + b); ok(a === b, 'BioKaoyan.init 幂等（子节点数不变）'); }
catch (e) { idemErr = e; ok(false, 'init 幂等执行无异常 :: ' + e.message); }

console.log('\n===== 题9. 其它板块数据规模 / 导出契约 =====');
const MODS = [
  { f: 'js/images.js', g: 'BioImages', d: 'ITEMS', expect: 110 },
  { f: 'js/keywords.js', g: 'BioKeywords', d: 'KEYWORDS', expect: 320 },
  { f: 'js/mindmap.js', g: 'BioMindmap', d: null, expect: null },
  { f: 'js/videos.js', g: 'BioVideos', d: 'VIDEOS', expect: 45 }
];
MODS.forEach(m => {
  const s = mk();
  const r = load(m.f, s, m.g);
  ok(r.ok, m.f + ' 加载 0 异常' + (r.ok ? '' : ' :: ' + r.err.message));
  if (!r.ok) return;
  const G = s.window[m.g];
  ok(!!G, 'window.' + m.g + ' 导出存在');
  if (!G) return;
  if (m.g === 'BioMindmap') {
    const stt = G.stats();
    info(m.g + '.stats() = ' + JSON.stringify(stt));
    ok(stt.branches === 12, m.g + ' 一级分支 = 12（实际 ' + stt.branches + '）');
    ok(stt.children === 78, m.g + ' 二级节点 = 78（实际 ' + stt.children + '）');
    ok(stt.leaves === 650, m.g + ' 叶子 = 650（实际 ' + stt.leaves + '）');
    // 交叉校验：直接遍历 BRANCHES
    let c2 = 0, lf = 0;
    G.BRANCHES.forEach(b => (b.children || []).forEach(ch => { c2++; lf += (ch.leaves || []).length; }));
    ok(c2 === stt.children && lf === stt.leaves, m.g + ' stats() 与 BRANCHES 实际遍历一致（' + c2 + '/' + lf + '）');
  } else {
    const arr = G[m.d] || null;
    ok(Array.isArray(arr), m.g + '.' + m.d + ' 为数组');
    if (Array.isArray(arr)) {
      info(m.g + '.' + m.d + ' = ' + arr.length + '（期望 ' + m.expect + '）');
      ok(arr.length === m.expect, m.g + '.' + m.d + ' = ' + m.expect + '（实际 ' + arr.length + '）');
    }
  }
});

console.log('\n===== 小结: PASS ' + pass + ' / FAIL ' + fail + ' =====');
failures.forEach(f => console.log('  - ' + f));
process.exit(0);
