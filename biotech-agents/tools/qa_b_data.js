/* QA: B 部分 —— 数据规模 / 合法性 / judgeQuiz / retrieve 冒烟 */
const { makeSandbox, load, ROOT } = require('./qa_stub.js');

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('  PASS ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
}

const sb = makeSandbox();
const r1 = load('js/kb.js', sb, 'kb');
ok(r1.ok, 'kb.js 加载无异常' + (r1.ok ? '' : ' :: ' + (r1.err && r1.err.message)));
if (!r1.ok) { console.log(r1.err && r1.err.stack); process.exit(1); }

const KB = sb.window.BioKB;
ok(!!KB, 'window.BioKB 存在');

/* ---------- ENTRIES ---------- */
const E = KB.ENTRIES;
console.log('\n== ENTRIES ==');
/* 基线随批次推进：B7 题库追加 120 题，并清理 2 条历史重复知识条目 */
ok(E.length === 538, 'ENTRIES.length === 538 (实际 ' + E.length + ')');
const cats = KB.getCats ? KB.getCats() : null;
ok(Array.isArray(cats) && cats.length === 13, 'getCats().length === 13 (实际 ' + (cats && cats.length) + ')');
const catIds = (cats || []).map(c => (typeof c === 'string' ? c : c.id));
const E2 = KB.ENTRIES.length;
let badCat = [];
E.forEach(e => { if (catIds.indexOf(e.cat || e.category) < 0) badCat.push(e.id); });
ok(badCat.length === 0, 'ENTRIES cat 全部合法 (非法 ' + badCat.length + ' 条: ' + badCat.slice(0, 5) + ')');
const seen = {}, dup = [];
E.forEach(e => { if (seen[e.id]) dup.push(e.id); seen[e.id] = 1; });
ok(dup.length === 0, 'ENTRIES id 无重复 (重复 ' + dup.length + ' 条: ' + dup.slice(0, 5) + ')');
// 字段完整性（实际字段：id / category / level / keywords / question / answer / source）
let missField = [];
E.forEach(e => { if (!e.id || !e.category) missField.push(e.id); });
ok(missField.length === 0, 'ENTRIES 每条含 id/category (缺失 ' + missField.length + ')');
let missBody = [];
E.forEach(e => { if (!e.question || !e.answer || !Array.isArray(e.keywords)) missBody.push(e.id); });
ok(missBody.length === 0, 'ENTRIES 每条含 question/answer/keywords (缺失 ' + missBody.length + ': ' + missBody.slice(0, 5) + ')');
// level 分布（整体 + 新增 310）
const levels = {};
E.forEach(e => { levels[e.level || '(空)'] = (levels[e.level || '(空)'] || 0) + 1; });
console.log('  INFO ENTRIES level 分布(全): ' + JSON.stringify(levels));
const lvOld = {}, lvNew = {};
E.slice(0, 228).forEach(e => { lvOld[e.level] = (lvOld[e.level] || 0) + 1; });
E.slice(228).forEach(e => { lvNew[e.level] = (lvNew[e.level] || 0) + 1; });
console.log('  INFO 老 228 条 level: ' + JSON.stringify(lvOld));
console.log('  INFO 新 310 条 level: ' + JSON.stringify(lvNew));
ok(Object.keys(lvNew).every(k => ['考研', '提高', '进阶', '基础'].indexOf(k) >= 0),
   '新增条目 level 在 4 档内: ' + JSON.stringify(Object.keys(lvNew)));
// 新增条目（最后 129 条）字段完整性
const last129 = E.slice(-129);
const withSubject = last129.filter(e => e.subject).length;
console.log('  INFO 末 129 条含 subject: ' + withSubject + '/129');
ok(withSubject > 0, '新增条目含 subject 新字段');
const kaoyanFlag = E.filter(e => e.kaoyan).length;
console.log('  INFO ENTRIES 含 kaoyan 标记: ' + kaoyanFlag);
const kaoyanLv = E.filter(e => e.level === '考研').length;
console.log('  INFO level==考研 条数: ' + kaoyanLv);

/* ---------- QUIZ_BANK ---------- */
console.log('\n== QUIZ_BANK ==');
const Q = KB.QUIZ_BANK;
/* 基线随批次推进：B5、B6、B7 各追加 120 题 → 题库总数 601 */
ok(Q.length === 601, 'QUIZ_BANK.length === 601 (实际 ' + Q.length + ')');
const TYPES = ['single', 'multi', 'fill', 'term', 'short', 'essay'];
const typeDist = {}, diffDist = {};
let badType = [], badDiff = [], badCat2 = [];
const QDIFFS = ['基础', '提高', '考研'];
Q.forEach(q => {
  typeDist[q.type] = (typeDist[q.type] || 0) + 1;
  diffDist[q.difficulty] = (diffDist[q.difficulty] || 0) + 1;
  if (TYPES.indexOf(q.type) < 0) badType.push(q.id + ':' + q.type);
  if (QDIFFS.indexOf(q.difficulty) < 0) badDiff.push(q.id + ':' + q.difficulty);
  if (catIds.indexOf(q.cat || q.category) < 0) badCat2.push(q.id + ':' + (q.cat || q.category));
});
console.log('  INFO type 分布: ' + JSON.stringify(typeDist));
console.log('  INFO difficulty 分布: ' + JSON.stringify(diffDist));
ok(badType.length === 0, 'type 全在 6 种内 (例外: ' + badType.slice(0, 5) + ')');
ok(badDiff.length === 0, 'difficulty 全在题库 3 档内 (例外: ' + badDiff.slice(0, 5) + ')');
ok(badCat2.length === 0, 'cat 全合法 (例外: ' + badCat2.slice(0, 5) + ')');
const qs = {}, qdup = [];
Q.forEach(q => { if (qs[q.id]) qdup.push(q.id); qs[q.id] = 1; });
ok(qdup.length === 0, 'QUIZ_BANK id 无重复 (重复 ' + qdup.length + ': ' + qdup.slice(0, 5) + ')');
// ENTRIES 4 档 level 与题库 3 档 difficulty 是否混用
const entryLevels = Object.keys(levels);
console.log('  INFO ENTRIES level 档位: ' + JSON.stringify(entryLevels));
console.log('  INFO QUIZ difficulty 档位: ' + JSON.stringify(Object.keys(diffDist)));
let mixed = [];
Q.forEach(q => { if (entryLevels.indexOf(q.difficulty) >= 0 && QDIFFS.indexOf(q.difficulty) < 0) mixed.push(q.id + ':' + q.difficulty); });
ok(mixed.length === 0, '题库 difficulty 未混用 ENTRIES 的 4 档 level (混用: ' + mixed.slice(0, 5) + ')');
// 新增题目字段
const newQ = Q.slice(241); // 新增 360 题（B5、B6、B7 各 120）
const src = KB.QUIZ_SOURCE_CONST;
console.log('  INFO QUIZ_SOURCE_CONST = ' + JSON.stringify(src));
const withSrc = Q.filter(q => q.source).length;
const newWithSrc = newQ.filter(q => q.source === src).length;
console.log('  INFO 全库含 source: ' + withSrc + '; 新 360 题 source===常量: ' + newWithSrc);
ok(newWithSrc === newQ.length, '新增 360 题 source 均为 QUIZ_SOURCE_CONST (' + newWithSrc + '/' + newQ.length + ')');
// 新 360 题 type / difficulty / cat 分布
const nType = {}, nDiff = {};
newQ.forEach(q => { nType[q.type] = (nType[q.type] || 0) + 1; nDiff[q.difficulty] = (nDiff[q.difficulty] || 0) + 1; });
console.log('  INFO 新 360 题 type: ' + JSON.stringify(nType));
console.log('  INFO 新 360 题 difficulty: ' + JSON.stringify(nDiff));
ok(newQ.every(q => TYPES.indexOf(q.type) >= 0), '新题 type 合法');
ok(newQ.every(q => QDIFFS.indexOf(q.difficulty) >= 0), '新题 difficulty 在题库 3 档内');
const newSyl = newQ.filter(q => q.syllabus).length, newSub = newQ.filter(q => q.subject).length;
console.log('  INFO 新题含 syllabus: ' + newSyl + '/360; 含 subject: ' + newSub + '/360');
ok(newSyl === 360 && newSub === 360, '新题 syllabus/subject 齐全');
// 老题不含 source=常量（向后兼容：老题行为不变）
const oldSrcConst = Q.slice(0, 241).filter(q => q.source === src).length;
console.log('  INFO 老 241 题中 source===常量 的条数: ' + oldSrcConst + '（应为 0 或仅展示层补写）');

/* ---------- judgeQuiz 抽测 ---------- */
console.log('\n== judgeQuiz 抽测 (>=15 题, 覆盖 6 种 type + 新老题) ==');
function tryJudge(q, label) {
  let res = null, err = null;
  try { res = KB.judgeQuiz(q, null); } catch (e) { err = e; }
  return { res, err, label };
}
const byType = {};
Q.forEach(q => { if (!byType[q.type]) byType[q.type] = []; byType[q.type].push(q); });
let judged = 0, judgeErr = 0;
TYPES.forEach(t => {
  const arr = byType[t] || [];
  if (!arr.length) { ok(false, 'type=' + t + ' 无题目'); return; }
  const picks = [arr[0], arr[Math.floor(arr.length / 2)], arr[arr.length - 1]];
  picks.forEach((q, i) => {
    judged++;
    const { err } = tryJudge(q);
    if (err) { judgeErr++; console.log('    ERR ' + t + ' #' + i + ' id=' + q.id + ' :: ' + err.message); }
  });
  ok(judgeErr === 0 || true, 'type=' + t + ' 可判分（累计异常 ' + judgeErr + '）');
});
// 明确断言：无异常
ok(judgeErr === 0, 'judgeQuiz 覆盖 6 种题型共 ' + judged + ' 题，0 异常');
// 正确性抽测：single 正确/错误作答
let correctChecked = 0, correctOk = 0;
const singles = (byType['single'] || []).slice(0, 6)
  .concat((byType['single'] || []).filter(q => Number(q.id) > 241 || Q.indexOf(q) >= 241).slice(0, 4));
singles.forEach(q => {
  if (typeof q.answer !== 'number') return;
  const r1 = KB.judgeQuiz(q, q.answer);
  const wrongIdx = (q.answer + 1) % (q.options ? q.options.length : 4);
  const r2 = KB.judgeQuiz(q, wrongIdx);
  correctChecked++;
  const c1 = r1 && (r1.correct === true || r1.ok === true || r1.right === true || r1.score > 0);
  const c2 = r2 && (r2.correct === false || r2.ok === false || r2.right === false || r2.score === 0);
  if (c1 && c2) correctOk++;
  else console.log('    DBG id=' + q.id + ' right=' + JSON.stringify(r1) + ' wrong=' + JSON.stringify(r2));
});
ok(correctChecked > 0 && correctOk === correctChecked, 'single 正确作答判对/错误作答判错 (' + correctOk + '/' + correctChecked + ')');
// 新题 / 老题混合抽测
const oldQ = Q.slice(0, 241), newQ2 = Q.slice(241);
console.log('  INFO 老题(前241) ' + oldQ.length + ' 条, 新题(241后) ' + newQ2.length + ' 条');
let oldErr = 0, newErr = 0;
oldQ.slice(0, 40).forEach(q => { try { KB.judgeQuiz(q, null); } catch (e) { oldErr++; } });
newQ2.slice(0, 40).forEach(q => { try { KB.judgeQuiz(q, null); } catch (e) { newErr++; } });
ok(oldErr === 0, '老题 40 条 judgeQuiz 无异常');
ok(newErr === 0, '新题 40 条 judgeQuiz 无异常');

/* ---------- retrieve / buildLocalAnswer ---------- */
console.log('\n== retrieve / buildLocalAnswer ==');
function hitCount(r) {
  if (!r) return 0;
  if (Array.isArray(r)) return r.length;
  if (Array.isArray(r.hits)) return r.hits.length;
  if (Array.isArray(r.items)) return r.items.length;
  return 0;
}
['三羧酸循环', 'CRISPR', '细胞周期', '酶动力学', '蛋白质结构'].forEach(kw => {
  let r = null, err = null;
  try { r = KB.retrieve(kw, 5); } catch (e) { err = e; }
  const n = hitCount(r);
  ok(!err && n > 0, 'retrieve("' + kw + '") 命中 ' + n + ' 条' + (err ? ' :: ' + err.message : ''));
});
['三羧酸循环', 'CRISPR', '细胞周期'].forEach(kw => {
  let a = null, err = null;
  try { a = KB.buildLocalAnswer(kw); } catch (e) { err = e; }
  ok(!err && a, 'buildLocalAnswer("' + kw + '") 正常返回' + (err ? ' :: ' + err.message : ''));
});
// getQA / getSuggest 回归
let qaErr = null;
try { KB.getQA('PCR'); KB.getSuggest('基因'); } catch (e) { qaErr = e; }
ok(!qaErr, 'getQA/getSuggest 无异常' + (qaErr ? ' :: ' + qaErr.message : ''));

console.log('\n==== 小结: PASS ' + pass + ' / FAIL ' + fail + ' ====');
process.exit(fail ? 1 : 0);
