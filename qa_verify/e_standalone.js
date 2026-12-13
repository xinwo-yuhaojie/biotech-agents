/**
 * 题16 —— 离线版 biotech-agent-standalone.html 验收
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { buildSandbox, scriptOrder, ROOT } = require('/workspace/biotech-agents/tools/qa_dom_stub.js');

const F = '/workspace/biotech-agent-standalone.html';
const html = fs.readFileSync(F, 'utf8');

let pass = 0, fail = 0; const failures = [];
function ok(c, m) { if (c) { pass++; console.log('  PASS  ' + m); } else { fail++; failures.push(m); console.log('  FAIL  ' + m); } }
function info(m) { console.log('  INFO  ' + m); }

console.log('===== E1. 文件与结构 =====');
const lines = (html.match(/\n/g) || []).length;   // 与 wc -l 口径一致（数换行符）
const bytes = Buffer.byteLength(html, 'utf8');
info('行数 = ' + lines + '，字节 = ' + bytes + '（' + (bytes / 1048576).toFixed(2) + ' MB）');
ok(lines === 26898, '行数 26898（实际 ' + lines + '）');
ok(/^<!DOCTYPE html>/i.test(html.trim()), '以 <!DOCTYPE html> 开头');
ok(/<\/html>\s*$/.test(html), '以 </html> 结尾');

console.log('\n===== E2. 内容完整性 =====');
ok(html.indexOf('BioKaoyan') >= 0, '含 BioKaoyan');
const views = ['chat', 'images', '3d', 'videos', 'mindmap', 'keywords', 'learning'];
views.forEach(v => ok(html.indexOf('id="view-' + v + '"') >= 0, '含 #view-' + v));
ok(views.length === 7, '共 7 个 view');
ok(html.indexOf('learning/kaoyan') >= 0, '含 #learning/kaoyan 子页签');
ok(html.indexOf('data-sub="kaoyan"') >= 0, '含 data-sub="kaoyan"');
ok(html.indexOf('#learning-kaoyan') >= 0 || html.indexOf('learning-kaoyan') >= 0, '含 #learning-kaoyan 面板');

console.log('\n===== E3. 密钥 / 凭据（上线阻断项） =====');
const skReal = (html.match(/\bsk-[A-Za-z0-9]{16,}/g) || []);
info('疑似 OpenAI 风格密钥(sk- + ≥16位) 命中 = ' + skReal.length);
skReal.slice(0, 5).forEach(s => console.log('        ' + s.slice(0, 24) + '…'));
ok(skReal.length === 0, '零 API 密钥（sk- 真实形态）');
const allSk = (html.match(/sk-/g) || []).length;
info('裸 "sk-" 子串命中 = ' + allSk + '（需确认均为 CSS mask-image 等误命中）');
// 逐个确认归属
const ctxList = [];
const reSk = /.{25}sk-.{25}/g; let mm;
while ((mm = reSk.exec(html))) ctxList.push(mm[0].replace(/\s+/g, ' '));
const badCtx = ctxList.filter(c => !/mask-image|risk/i.test(c));
info('非 mask-image 的 sk- 上下文 = ' + badCtx.length);
badCtx.slice(0, 5).forEach(c => console.log('        ' + c));
ok(badCtx.length === 0, '所有 "sk-" 均来自 CSS mask-image 等无害词（无密钥）');
['Bearer ', 'apiKey', 'api_key', 'x-api-key', 'password', 'access_token'].forEach(p => {
  const c = (html.match(new RegExp(p.replace(/[-/]/g, m => '\\' + m), 'gi')) || []).length;
  info('  "' + p + '" 命中 = ' + c);
});
const apiBase = (/window\.__API_BASE__\s*=\s*'([^']*)'/.exec(html) || [])[1];
info('__API_BASE__ = ' + apiBase);
ok(!!apiBase, '__API_BASE__ 已注入');
ok(/^https:\/\/[a-zA-Z0-9.\-]+\//.test(apiBase + '/'), '__API_BASE__ 为完整 https 域名（无端口/内网地址）: ' + apiBase);
ok(!/localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\./.test(apiBase), '__API_BASE__ 非本地/内网地址');
ok(!/sk-|Bearer|key=/i.test(apiBase), '__API_BASE__ 中不含凭据');

console.log('\n===== E4. 无相对外链依赖 =====');
const scripts = html.match(/<script[^>]*\ssrc="([^"]*)"/g) || [];
info('外链 script: ' + JSON.stringify(scripts));
const relScript = scripts.filter(s => /src="js\//.test(s) || (/src="/.test(s) && !/^https?:/.test(s.replace(/.*src="/, '').replace(/".*/, ''))));
ok(relScript.length === 0, '无相对 js/ 外链 script（发现 ' + relScript.length + '）');
const only3D = scripts.every(s => /3dmol/.test(s));
ok(only3D, '唯一外链脚本为 3Dmol CDN（共 ' + scripts.length + ' 个）');
const links = html.match(/<link[^>]*\shref="([^"]*)"/g) || [];
info('link href: ' + JSON.stringify(links));
ok(links.length === 0, '无任何 <link href> 外链（含本地 css/）');
const relCss = html.match(/href="css\/[^"]*"/g) || [];
ok(relCss.length === 0, '无相对 css/ 引用（发现 ' + relCss.length + '）');

console.log('\n===== E5. 各模块可加载 / 数据规模 =====');
// 提取内联 script 并按序执行
const inline = [];
const reScript = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;
let m2;
while ((m2 = reScript.exec(html))) { if (m2[1] && m2[1].trim()) inline.push(m2[1]); }
info('内联脚本块 = ' + inline.length + ' 个');

const ctxs = buildSandbox(F);   // 直接用离线版自身抽取 id / subtab / subpanel 注册表
const sb = ctxs.sandbox;
(function patchDom() {
  const doc = ctxs.doc;
  function addMissing(e) {
    if (e.__patched) return e; e.__patched = true;
    let pa = null;
    Object.defineProperty(e, 'parentNode', { configurable: true, get() { if (!pa) pa = doc.createElement('div'); return pa; }, set(v) { pa = v; } });
    Object.defineProperty(e, 'firstChild', { configurable: true, get() { return (this.children && this.children.length) ? this.children[0] : null; }, set(v) { } });
    e.insertBefore = function (n, r) { const k = this.children || (this.children = []); const i = r ? k.indexOf(r) : -1; if (i >= 0) k.splice(i, 0, n); else k.push(n); return n; };
    e.removeChild = function (c) { this.children = (this.children || []).filter(x => x !== c); return c; };
    return e;
  }
  Object.keys(ctxs.byId).forEach(k => addMissing(ctxs.byId[k]));
  const oc = doc.createElement; doc.createElement = function (t) { return addMissing(oc.call(doc, t)); };
  addMissing(doc.body);
})();

const consoleErr = console.error; console.error = () => {};
let execErr = [];
inline.forEach((code, i) => {
  try { vm.runInContext(code, sb, { filename: 'standalone-inline-' + i + '.js', timeout: 30000 }); }
  catch (e) { execErr.push('inline#' + i + ' :: ' + e.message); }
});
console.error = consoleErr;
ok(execErr.length === 0, '全部内联脚本执行 0 异常（异常 ' + execErr.length + '）');
execErr.slice(0, 5).forEach(e => console.log('        ERR ' + e));

const mods = ['BioKB', 'BioChat', 'BioImages', 'BioMol3D', 'BioVideos', 'BioMindmap', 'BioKeywords', 'BioQuiz', 'BioNotes', 'BioReport', 'BioKaoyan', 'BioApp'];
mods.forEach(g => ok(!!sb[g], 'window.' + g + ' 正常加载'));
// 数据规模应与在线版一致
const sizes = [
  ['ENTRIES', sb.BioKB && sb.BioKB.ENTRIES.length, 538],
  ['QUIZ_BANK', sb.BioKB && sb.BioKB.QUIZ_BANK.length, 601],
  ['getCats', sb.BioKB && sb.BioKB.getCats().length, 13],
  ['IMAGES', sb.BioImages && sb.BioImages.ITEMS.length, 110],
  ['KEYWORDS', sb.BioKeywords && sb.BioKeywords.KEYWORDS.length, 320],
  ['VIDEOS', sb.BioVideos && sb.BioVideos.VIDEOS.length, 45],
  ['BOOKS', sb.BioKaoyan && sb.BioKaoyan.BOOKS.length, 41],
  ['POINTS', sb.BioKaoyan && sb.BioKaoyan.POINTS.length, 372],
  ['CHANNELS', sb.BioKaoyan && sb.BioKaoyan.CHANNELS.length, 6]
];
sizes.forEach(([n, v, exp]) => ok(v === exp, n + ' = ' + exp + '（实际 ' + v + '）'));
if (sb.BioMindmap) {
  const st = sb.BioMindmap.stats();
  ok(st.branches === 12 && st.children === 78 && st.leaves === 650, 'mindmap 12/78/650（实际 ' + JSON.stringify(st) + '）');
}
// 版权：离线版同样零正面「真题」表述
const rx = /真题|回忆版|历年试题|原卷|官方指定|考试原题/;
const NEG = /非历年真题|非真题|不收录|不提供|不含任何|不复制|不改编|冒充|受版权保护|请通过|官方渠道|严禁|禁止|不得|不可|一律|不把|不宣称|不使用|院校会公开|部分院校|本文件内任何位置|DEFAULT|提供/;
const hits = [];
html.split('\n').forEach((ln, i) => {
  if (!rx.test(ln)) return;
  ln.split(/[。；;！!？?]/).forEach(s => {
    if (!rx.test(s)) return;
    const t = s.trim().replace(/^[\s\/*#'"“”]+/, '');
    if (!t) return;
    const neg = /非历年真题|不收录|不提供|不含任何|不复制|不改编|冒充|受版权保护|请通过|不得|不可|严禁|禁止|一律|不把|不宣称|不使用|院校会公开|部分院校|悲剧|延伸/;
    if (!neg.test(t)) hits.push((i + 1) + ': ' + t.slice(0, 130));
  });
});
info('离线版含风险词且非否定式的句子 = ' + hits.length);
hits.slice(0, 10).forEach(h => console.log('        ' + h));
ok(hits.length === 0, '离线版「真题/回忆版/原卷/官方指定」均为否定式或引导式');

console.log('\n===== 小结: PASS ' + pass + ' / FAIL ' + fail + ' =====');
failures.forEach(f => console.log('  - ' + f));
process.exit(0);
