/* B2 批次自检：加载 js/kb.js，校验条目总数、分类合法性、id 唯一性、字段完整性与检索可用性 */
const path = require('path');
const { makeSandbox, load } = require('./qa_stub.js');

const sandbox = makeSandbox();
const res = load('js/kb.js', sandbox, 'kb');
if (!res.ok) {
  console.error('LOAD FAILED:', res.err && res.err.message);
  process.exit(1);
}
const KB = sandbox.BioKB || (sandbox.window && sandbox.window.BioKB);
if (!KB) { console.error('BioKB not found'); process.exit(1); }

const entries = KB.getQA();
const cats = KB.getCats();
const catIds = cats.map(c => c.id);
const VALID_CATS = ['molbio', 'gene', 'protein', 'cell', 'enzyme', 'metab', 'bioinfo', 'struct', 'immuno', 'microbe', 'synbio', 'labtech', 'ethics'];
const VALID_LEVELS = ['基础', '提高', '进阶', '考研'];

let fail = 0;
function chk(cond, label, extra) {
  if (cond) { console.log('  ✅ ' + label + (extra ? ' — ' + extra : '')); }
  else { console.log('  ❌ ' + label + (extra ? ' — ' + extra : '')); fail++; }
}

console.log('=== B2 自检 ===');
chk(entries.length >= 538, 'ENTRIES 总数 ≥ 538', '实际 ' + entries.length);
chk(cats.length === 13, 'getCats().length === 13', '实际 ' + cats.length);
chk(JSON.stringify(catIds.slice().sort()) === JSON.stringify(VALID_CATS.slice().sort()), '13 个分类 id 未变', catIds.join(','));

/* id 唯一 */
const idSet = new Set();
const dupIds = [];
entries.forEach(e => { if (!e || !e.id) return; if (idSet.has(e.id)) dupIds.push(e.id); idSet.add(e.id); });
chk(dupIds.length === 0, 'id 全局唯一', dupIds.length ? '重复: ' + dupIds.join(',') : '共 ' + idSet.size + ' 个');

/* B2 新条目 */
const b2 = entries.filter(e => e && typeof e.id === 'string' && e.id.indexOf('b2-') === 0);
console.log('\n--- B2 新增条目：' + b2.length + ' 条 ---');
chk(b2.length >= 110, 'B2 新增 ≥ 110 条', '实际 ' + b2.length);

/* cat 合法 */
const badCat = b2.filter(e => VALID_CATS.indexOf(e.category) === -1).map(e => e.id);
chk(badCat.length === 0, 'B2 全部 category 合法', badCat.length ? '非法: ' + badCat.join(',') : 'ok');

/* level 合法 */
const badLevel = b2.filter(e => VALID_LEVELS.indexOf(e.level) === -1).map(e => e.id + ':' + e.level);
chk(badLevel.length === 0, 'B2 全部 level 属于 4 档', badLevel.length ? '非法: ' + badLevel.join(',') : 'ok');

/* 字段完整性（与现有形态一致） */
const missing = [];
b2.forEach(e => {
  ['id', 'category', 'level', 'keywords', 'question', 'answer', 'source'].forEach(k => {
    if (e[k] === undefined || e[k] === null || (typeof e[k] === 'string' && !e[k].length)) missing.push(e.id + '.' + k);
  });
  if (!Array.isArray(e.keywords) || !e.keywords.length) missing.push(e.id + '.keywords(empty)');
});
chk(missing.length === 0, 'B2 字段完整（id/category/level/keywords/question/answer/source）', missing.length ? '缺失: ' + missing.slice(0, 10).join(',') : 'ok');

/* 可选字段覆盖 */
const noSubject = b2.filter(e => !e.subject).map(e => e.id);
const noChapter = b2.filter(e => !e.chapter).map(e => e.id);
chk(noSubject.length === 0, 'B2 全部含 subject', noSubject.length ? '缺: ' + noSubject.join(',') : 'ok');
chk(noChapter.length === 0, 'B2 全部含 chapter', noChapter.length ? '缺: ' + noChapter.join(',') : 'ok');
console.log('  ℹ️  kaoyan:true 条目数 = ' + b2.filter(e => e.kaoyan === true).length);

/* question 与既有条目不重复（整体唯一性） */
const qMap = {};
const dupQ = [];
entries.forEach(e => { if (!e || !e.question) return; const k = e.question.trim(); if (qMap[k]) dupQ.push(k); qMap[k] = 1; });
const b2DupQ = dupQ.filter(q => b2.some(e => e.question && e.question.trim() === q));
chk(b2DupQ.length === 0, 'B2 question 与既有条目无重复', b2DupQ.length ? '重复: ' + b2DupQ.slice(0, 5).join(' | ') : 'ok');

/* 答案长度 */
const tooShort = b2.filter(e => e.answer.length < 120).map(e => e.id + '(' + e.answer.length + ')');
chk(tooShort.length === 0, 'B2 答案长度 ≥ 120 字', tooShort.length ? '偏短: ' + tooShort.join(',') : 'ok');
const lens = b2.map(e => e.answer.length);
console.log('  ℹ️  answer 字数 min/avg/max = ' + Math.min.apply(null, lens) + ' / ' + Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) + ' / ' + Math.max.apply(null, lens));

/* 红线词 */
const redWords = ['真题', '回忆版', '历年试题'];
const redHit = [];
b2.forEach(e => redWords.forEach(w => { if (e.question.indexOf(w) >= 0 || e.answer.indexOf(w) >= 0 || (e.keywords || []).join(',').indexOf(w) >= 0) redHit.push(e.id + ':' + w); }));
chk(redHit.length === 0, 'B2 无「真题/回忆版/历年试题」字样', redHit.length ? redHit.join(',') : 'ok');

/* cat 分布 / level 分布 */
function dist(arr, key) {
  const m = {};
  arr.forEach(e => { const k = e[key] || '(空)'; m[k] = (m[k] || 0) + 1; });
  return Object.keys(m).sort().map(k => k + ':' + m[k]).join('  ');
}
console.log('\n--- B2 cat 分布 ---\n  ' + dist(b2, 'category'));
console.log('--- B2 level 分布 ---\n  ' + dist(b2, 'level'));
console.log('--- B2 subject 分布 ---\n  ' + dist(b2, 'subject'));
console.log('\n--- 全库 cat 分布 ---\n  ' + dist(entries, 'category'));
console.log('--- 全库 level 分布 ---\n  ' + dist(entries, 'level'));

/* 检索 + buildLocalAnswer 冒烟 */
console.log('\n--- 检索/回答冒烟 ---');
const queries = ['噬菌体', 'MHC', 'Hardy-Weinberg', '革兰染色', '孟德尔分离定律', '固氮酶', '补体三条途径', '模式生物', '三点测交', '肠道菌群'];
let qFail = 0;
queries.forEach(q => {
  try {
    const r = KB.retrieve(q, 5);
    const a = KB.buildLocalAnswer(q, r);
    const hits = (r && r.hits) || [];
    const ok = hits.length > 0 && typeof a === 'string' && a.length > 0;
    const top = hits.length ? hits[0].entry.question : '(无命中)';
    const isB2 = hits.length ? (String(hits[0].entry.id).indexOf('b2-') === 0 ? '[B2]' : '[既有]') : '';
    console.log((ok ? '  ✅ ' : '  ❌ ') + q + ' → 命中 ' + hits.length + '/' + ((r && r.all && r.all.length) || 0) +
      ' 条；首选 ' + isB2 + '：' + String(top).slice(0, 32));
    if (!ok) qFail++;
  } catch (err) { console.log('  ❌ ' + q + ' → 异常 ' + err.message); qFail++; }
});
chk(qFail === 0, 'retrieve + buildLocalAnswer 全部正常', qFail ? qFail + ' 个查询失败' : 'ok');

console.log('\n=== 结果：' + (fail === 0 ? '全部通过 PASS' : fail + ' 项失败') + ' ===');
process.exit(fail === 0 ? 0 : 1);
