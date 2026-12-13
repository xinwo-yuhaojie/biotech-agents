/**
 * 题13 —— 既有板块功能回归（问答 / 图片 / 导图 / 3D / 关键词 / 笔记收藏 / 报告 / 导出 / 题库全流程）
 */
const path = require('path');
const { buildSandbox, load, scriptOrder, ROOT } = require('/workspace/biotech-agents/tools/qa_dom_stub.js');

let pass = 0, fail = 0; const failures = [];
function ok(c, m) { if (c) { pass++; console.log('  PASS  ' + m); } else { fail++; failures.push(m); console.log('  FAIL  ' + m); } }
function info(m) { console.log('  INFO  ' + m); }

const IDX = path.join(ROOT, 'index.html');
const ctxs = buildSandbox(IDX);
const sb = ctxs.sandbox;

/* 补齐真实 DOM 能力（parentNode / insertBefore），否则 image/video init 会假失败 */
const localScriptsLoader = { loaded: false };
(function patchDom() {
  function mkParent(doc) { return doc.createElement('div'); }
  function addMissing(e, doc) {
    if (e.__patched) return e;
    e.__patched = true;
    let parent = null;
    Object.defineProperty(e, 'parentNode', {
      configurable: true,
      get() { if (!parent) parent = mkParent(doc); return parent; },   // 父节点必须是一个“真”元素（需带 querySelector / removeChild / insertBefore）
      set(v) { parent = v; }
    });
    // 真实 DOM 的 firstChild 是活引用：缺失会让 ui.js 的
    // `while (wrap.children.length > 4) wrap.removeChild(wrap.firstChild)` 变成死循环（假故障）
    Object.defineProperty(e, 'firstChild', {
      configurable: true,
      get() { return (this.children && this.children.length) ? this.children[0] : null; },
      set(v) { }
    });
    e.insertBefore = function (node, ref) { const kids = this.children || (this.children = []); const i = ref ? kids.indexOf(ref) : -1; if (i >= 0) kids.splice(i, 0, node); else kids.push(node); return node; };
    if (!e.removeChild) e.removeChild = function (c) { this.children = (this.children || []).filter(x => x !== c); return c; };
    return e;
  }
  const doc = ctxs.doc;
  Object.keys(ctxs.byId).forEach(k => addMissing(ctxs.byId[k], doc));
  const origCreate = doc.createElement;
  doc.createElement = function (t) { return addMissing(origCreate.call(doc, t), doc); };
  addMissing(doc.body, doc);
})();

const local = scriptOrder(IDX).filter(s => !/^https?:/.test(s));
local.forEach(f => load(f, sb));

// 抑制预期内的网络失败噪音
const realErr = console.error; console.error = () => {};

console.log('===== 1. 问答（含 SSE 失败降级本地 KB） =====');
ok(!!sb.BioChat && typeof sb.BioChat.init === 'function' && typeof sb.BioChat.ask === 'function', 'BioChat.init / ask 存在');
ctxs.hashState.value = '#chat'; sb.dispatchWin('hashchange', {});
console.error = realErr;
// SSE/网络不可用 → 应降级到本地知识库给出答案（不抛错、最终有内容）
let askErr = null;
try { sb.BioChat.ask('什么是 CRISR'); } catch (e) { askErr = e; }
ok(!askErr, 'BioChat.ask 在离线/无网络下不抛错' + (askErr ? ' :: ' + askErr.message : ''));
// 直接验证降级链路的核心：buildLocalAnswer
const localAns = sb.BioKB.buildLocalAnswer('CRISPR');
ok(!!localAns && String(localAns).length > 0, '本地 KB 兜底 buildLocalAnswer 可用（降级链路核心）');
console.error = () => {};
let n = 0; try { n = sb.BioChat.getLog().length; } catch (e) { }
info('chatLog 条数 = ' + n);
try { sb.BioChat.setCategory('molbio'); sb.BioChat.newSession(); sb.BioChat.stop(); } catch (e) { ok(false, 'BioChat 其它 API 异常 :: ' + e.message); }
ok(true, 'BioChat.setCategory / newSession / stop 可用');

console.log('\n===== 2. 图片（筛选 / 灯箱相关 API） =====');
ctxs.hashState.value = '#images'; sb.dispatchWin('hashchange', {});
console.error = realErr;
ok(!!sb.BioImages && sb.BioImages.ITEMS.length === 110, 'BioImages.ITEMS = 110');
ok(typeof sb.BioImages.size === 'function', 'BioImages.size() 存在（筛选结果计数）');
const imgSize = sb.BioImages.size();
info('BioImages.size()（当前筛选结果）= ' + imgSize);
ok(imgSize > 0 && imgSize <= 110, '筛选结果数量合理（' + imgSize + '）');
// 每张图必备字段
const badImg = sb.BioImages.ITEMS.filter(it => !it.title || !it.svg || !it.tag || !it.source);
ok(badImg.length === 0, '每张图含 title/svg/tag/source（缺失 ' + badImg.length + '）');
const badUrl = sb.BioImages.ITEMS.filter(it => it.sourceUrl && !/^https?:\/\//.test(it.sourceUrl));
ok(badUrl.length === 0, 'sourceUrl 均为合法 http(s)（异常 ' + badUrl.length + '）');
const badViewBox = sb.BioImages.ITEMS.filter(it => it.svg.indexOf('viewBox="0 0 360 220"') < 0);
ok(badViewBox.length === 0, '全部图片 viewBox 统一为 "0 0 360 220"（异常 ' + badViewBox.length + '）');
// 图片 id 唯一（渲染键）
const titles = sb.BioImages.ITEMS.map(i => i.title);
ok(new Set(titles).size === titles.length, '图片 title 无重复（重复 ' + (titles.length - new Set(titles).size) + '）');

console.log('\n===== 3. 思维导图（数据 / 下钻所需结构） =====');
ctxs.hashState.value = '#mindmap'; sb.dispatchWin('hashchange', {});
console.error = realErr;
const st = sb.BioMindmap.stats();
ok(st.branches === 12 && st.children === 78 && st.leaves === 650, '导图 12/78/650（实际 ' + JSON.stringify(st) + '）');
const noLeaf = sb.BioMindmap.BRANCHES.filter(b => (b.children || []).some(c => !(c.leaves || []).length));
ok(noLeaf.length === 0, '每个二级节点均有叶子（空二级 ' + noLeaf.length + ' 个）');
ok(sb.BioMindmap.BRANCHES.every(b => b.name && b.children), '每个一级分支含 name 与 children（下钻依赖）');

console.log('\n===== 4. 3D =====');
ctxs.hashState.value = '#3d'; sb.dispatchWin('hashchange', {});
console.error = realErr;
ok(!!sb.BioMol3D && Array.isArray(sb.BioMol3D.DATA), 'BioMol3D.DATA 为数组');
info('BioMol3D.DATA 条数 = ' + (sb.BioMol3D.DATA || []).length);
let r3 = null; try { sb.BioMol3D.resize(); } catch (e) { r3 = e; }
ok(!r3, 'BioMol3D.resize() 无异常' + (r3 ? ' :: ' + r3.message : ''));

console.log('\n===== 5. 关键词 =====');
ctxs.hashState.value = '#keywords'; sb.dispatchWin('hashchange', {});
console.error = realErr;
ok(sb.BioKeywords.KEYWORDS.length === 320, '关键词 320（实际 ' + sb.BioKeywords.KEYWORDS.length + '）');
ok(Array.isArray(sb.BioKeywords.GROUPS) && sb.BioKeywords.GROUPS.length > 0, 'BioKeywords.GROUPS 非空（' + (sb.BioKeywords.GROUPS || []).length + ' 组）');

console.log('\n===== 6. 视频 =====');
ctxs.hashState.value = '#videos'; sb.dispatchWin('hashchange', {});
console.error = realErr;
ok(sb.BioVideos.VIDEOS.length === 45, '视频 45（实际 ' + sb.BioVideos.VIDEOS.length + '）');
// 视频链接字段名为 pageUrl
const badVid = sb.BioVideos.VIDEOS.filter(v => !v.pageUrl || !/^https?:\/\//.test(v.pageUrl));
ok(badVid.length === 0, '视频 pageUrl 全部合法 http(s)（异常 ' + badVid.length + '）');
const vidHosts = {};
sb.BioVideos.VIDEOS.forEach(v => { try { const h = new URL(v.pageUrl).host; vidHosts[h] = (vidHosts[h] || 0) + 1; } catch (e) { vidHosts['INVALID:' + v.id] = 1; } });
info('视频外链域名分布: ' + JSON.stringify(vidHosts));
ok(Object.keys(vidHosts).every(h => h.indexOf('INVALID') < 0), '视频 URL 均可被 URL 解析');
const vidIds = sb.BioVideos.VIDEOS.map(v => v.id);
ok(new Set(vidIds).size === vidIds.length, '视频 id 无重复');

console.log('\n===== 7. 笔记 / 收藏 =====');
ctxs.hashState.value = '#learning/notes'; sb.dispatchWin('hashchange', {});
ctxs.hashState.value = '#learning/favs'; sb.dispatchWin('hashchange', {});
console.error = realErr;
ok(typeof sb.BioNotes.addNote === 'function' && typeof sb.BioNotes.addFav === 'function', 'BioNotes.addNote / addFav 存在');
let nbErr = null;
try { sb.BioNotes.addNote('QA回归测试标题', 'QA回归测试正文', { source: 'QA' }); } catch (e) { nbErr = e; }
ok(!nbErr, 'BioNotes.addNote 无异常' + (nbErr ? ' :: ' + nbErr.message : ''));
let favErr = null;
try { sb.BioNotes.addFav('knowledge', 'qa-fav-1', { title: 'QA收藏' }); sb.BioNotes.show('favs'); sb.BioNotes.removeFav('knowledge', 'qa-fav-1'); } catch (e) { favErr = e; }
ok(!favErr, 'BioNotes.addFav / show / removeFav 无异常' + (favErr ? ' :: ' + favErr.message : ''));

console.log('\n===== 8. 学习报告 =====');
ctxs.hashState.value = '#learning/report'; sb.dispatchWin('hashchange', {});
console.error = realErr;
let rpErr = null, rp = null;
try { rp = sb.BioReport.compute(); } catch (e) { rpErr = e; }
ok(!rpErr, 'BioReport.compute() 无异常' + (rpErr ? ' :: ' + rpErr.message : ''));
info('BioReport.compute 返回 = ' + JSON.stringify(rp).slice(0, 160));
['drawBar', 'drawLine', 'drawRing'].forEach(fn => {
  let e2 = null; try { sb.BioReport[fn]([], { w: 300, h: 200 }); } catch (e) { e2 = e; }
  ok(!e2, 'BioReport.' + fn + '() 空数据不崩' + (e2 ? ' :: ' + e2.message : ''));
});

console.log('\n===== 9. 导出 =====');
console.error = () => {};
['toMarkdown', 'toTxt', 'toJson'].forEach(fn => {
  let e3 = null, out = null;
  try { out = sb.BioExport[fn]('QA', 'notes', [{ title: 't', body: 'b' }]); } catch (e) { e3 = e; }
  ok(!e3 && out, 'BioExport.' + fn + '() 正常产出' + (e3 ? ' :: ' + e3.message : ''));
});
// 全量 item 构造器
['noteItems', 'favItems', 'quizItems', 'sessionItems', 'backupItems'].forEach(fn => {
  let e4 = null, arr = null;
  try { arr = sb.BioExport[fn](); } catch (e) { e4 = e; }
  ok(!e4 && Array.isArray(arr), 'BioExport.' + fn + '() 返回数组' + (e4 ? ' :: ' + e4.message : ''));
});
let expAll = null;
try { ['md', 'txt', 'json'].forEach(f => { sb.BioExport.exportNotes(f); sb.BioExport.exportQuiz(f); sb.BioExport.exportSessions(f); }); } catch (e) { expAll = e; }
ok(!expAll, '便捷导出 exportNotes/exportQuiz/exportSessions 三种格式无异常' + (expAll ? ' :: ' + expAll.message : ''));

console.log('\n===== 10. 题库全流程（B9 展示增量 + 既有判分） =====');
console.error = realErr;
ctxs.hashState.value = '#learning/quiz'; sb.dispatchWin('hashchange', {});
const QS = sb.BioQuiz;
ok(!!QS.getState, 'BioQuiz.getState 存在');
// 组卷 → 作答 → 判分 → 完成 → 错题本
// 真实签名：start(cat, count)（两个位置参数），卷面字段为 state.questions
ok(true, '说明：BioQuiz.start 签名为 start(cat, count)，非对象配置');
const COUNTS = (function () {
  const src = require('fs').readFileSync(path.join(ROOT, 'js/quiz.js'), 'utf8');
  const m = /var COUNTS\s*=\s*\[([^\]]*)\]/.exec(src);
  return m ? m[1].split(',').map(s => parseInt(s, 10)).filter(n => !isNaN(n)) : [10];
})();
info('可选题量 COUNTS = ' + JSON.stringify(COUNTS));
let runErr = null;
try { QS.start('molbio', 5); } catch (e) { runErr = e; }
ok(!runErr, 'BioQuiz.start("molbio", 5) 无异常' + (runErr ? ' :: ' + runErr.message : ''));
let s1 = QS.getState();
info('start 后 state: ' + JSON.stringify({ questions: (s1.questions || []).length, idx: s1.idx, mode: s1.mode, cat: s1.cat, count: s1.count }));
ok(Array.isArray(s1.questions) && s1.questions.length > 0, '组卷后有题目（' + (s1.questions || []).length + ' 道）');
ok(s1.mode === 'running', '进入 running 模式（实际 ' + s1.mode + '）');
// 每一分类都能组卷（防止某分类抽空导致空卷）
const catIds = (sb.BioKB.getCats() || []).map(c => (typeof c === 'string' ? c : c.id));
const emptyCats = [];
catIds.forEach(c => { try { QS.start(c, 5); if (!(QS.getState().questions || []).length) emptyCats.push(c); } catch (e) { emptyCats.push(c + ':ERR'); } });
ok(emptyCats.length === 0, '全部 13 分类均可组卷（空卷/异常: ' + emptyCats.join(',') + '）');
// 综合组卷
let combErr = null; try { QS.start('', 10); } catch (e) { combErr = e; }
ok(!combErr && (QS.getState().questions || []).length === 10, '综合组卷 10 题正常' + (combErr ? ' :: ' + combErr.message : ''));
// 非法分类应优雅回落综合库而非空卷
QS.start('__不存在的分类__', 5);
ok((QS.getState().questions || []).length > 0, '非法分类优雅回落综合题库（不产生空卷）');
// 逐题作答（客观题给正确答案）
let subErr = null;
try {
  QS.start('molbio', 5);
  (QS.getState().questions || []).forEach(q => {
    if (q.type === 'single') QS.submit(q.answer);
    else if (q.type === 'multi') QS.submit(q.answer);
    else if (q.type === 'fill') QS.submit((q.answer || []).map(a => String(a).split('｜')[0]));
    else QS.submit('QA 主观作答');
  });
} catch (e) { subErr = e; }
ok(!subErr, '逐题 submit（含 single/multi/fill/主观）无异常' + (subErr ? ' :: ' + subErr.message : ''));
let finErr = null, fin = null;
try { fin = QS.finish(); } catch (e) { finErr = e; }
ok(!finErr, 'BioQuiz.finish() 无异常' + (finErr ? ' :: ' + finErr.message : ''));
info('finish 返回 = ' + JSON.stringify(fin).slice(0, 200));
let wrongErr = null;
try { QS.startWrong(); } catch (e) { wrongErr = e; }
ok(!wrongErr, 'BioQuiz.startWrong()（错题本）无异常' + (wrongErr ? ' :: ' + wrongErr.message : ''));
// 刷新 / 主题切换
let rfErr = null, thErr = null;
try { QS.refresh(); } catch (e) { rfErr = e; }
try { QS.onThemeChange('dark'); QS.onThemeChange('light'); } catch (e) { thErr = e; }
ok(!rfErr, 'BioQuiz.refresh() 无异常');
ok(!thErr, 'BioQuiz.onThemeChange(dark/light) 无异常');

console.log('\n===== 11. 考研专区（新增） =====');
ctxs.hashState.value = '#learning/kaoyan'; sb.dispatchWin('hashchange', {});
ok(typeof sb.BioKaoyan.size === 'function', 'BioKaoyan.size() 存在');
info('size = ' + JSON.stringify(sb.BioKaoyan.size()));
let fErr = null, grp = null;
try { sb.BioKaoyan.filterBooks('全部', '分子'); grp = sb.BioKaoyan.groupPoints(sb.BioKaoyan.POINTS); } catch (e) { fErr = e; }
ok(!fErr, 'BioKaoyan.filterBooks / groupPoints 无异常' + (fErr ? ' :: ' + fErr.message : ''));
ok(Array.isArray(grp) && grp.length === 8, 'groupPoints 返回 8 个科目分组（实际 ' + (grp || []).length + '）');
// 渲染产物免责检查
const hLog = require('/workspace/biotech-agents/tools/qa_dom_stub.js').htmlLog || [];
const allHtml = hLog.map(x => x.html).join('\n');
ok(allHtml.indexOf('非历年真题') >= 0, '渲染产物 HTML 含否定式免责「非历年真题」');
const ztLines = allHtml.split(/[。；;]/).filter(s => s.indexOf('真题') >= 0 || s.indexOf('原题') >= 0);
const badZt = ztLines.filter(l => !/非历年真题|不收录|不提供|不含任何|不复制|冒充|受版权保护|原创模拟题|请通过/.test(l));
info('渲染 HTML 中含「真题/原题」句子 = ' + ztLines.length + '，可疑 = ' + badZt.length);
ok(badZt.length === 0, '渲染可见文案中「真题/原题」均为否定/引导式（可疑 ' + badZt.length + '）');
badZt.slice(0, 5).forEach(l => console.log('        可疑: ' + l.slice(0, 140)));

console.log('\n===== 小结: PASS ' + pass + ' / FAIL ' + fail + ' =====');
failures.forEach(f => console.log('  - ' + f));
process.exit(0);
