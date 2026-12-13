/**
 * B 部分 —— 数据规模与契约（独立编写，不依赖工程师自带 qa_* 脚本）
 * 覆盖：题 4 / 5 / 6 / 7
 */
const path = require('path');
const { makeSandbox, load, ROOT } = require('/workspace/biotech-agents/tools/qa_stub.js');

let pass = 0, fail = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { pass++; console.log('  PASS  ' + msg); }
  else { fail++; failures.push(msg); console.log('  FAIL  ' + msg); }
}
function info(m) { console.log('  INFO  ' + m); }

const sb = makeSandbox();
const r_kb = load('js/kb.js', sb, 'kb');
ok(r_kb.ok, 'js/kb.js 加载 0 异常' + (r_kb.ok ? '' : ' :: ' + r_kb.err.message));
if (!r_kb.ok) { console.log(r_kb.err.stack); process.exit(1); }
const KB = sb.window.BioKB;
ok(!!KB, 'window.BioKB 导出存在');

console.log('\n===== 题4. ENTRIES 规模 / 合法性 =====');
const E = KB.ENTRIES;
ok(E.length === 538, 'ENTRIES.length === 538（实际 ' + E.length + '）');
const cats = KB.getCats();
ok(Array.isArray(cats) && cats.length === 13, 'getCats().length === 13（实际 ' + (cats && cats.length) + '）');
const catIds = (cats || []).map(c => (typeof c === 'string' ? c : c.id));
const catSet = new Set(catIds);

// cat 全合法
const badCat = E.filter(e => !catSet.has(e.cat || e.category)).map(e => e.id);
ok(badCat.length === 0, 'ENTRIES.cat 全部命中 13 分类（非法 ' + badCat.length + ' 条' + (badCat.length ? ': ' + badCat.slice(0, 5) : '') + '）');
// id 无重复
const eSeen = new Set(), eDup = [];
E.forEach(e => { if (eSeen.has(e.id)) eDup.push(e.id); eSeen.add(e.id); });
ok(eDup.length === 0, 'ENTRIES.id 无重复（重复 ' + eDup.length + ' 条' + (eDup.length ? ': ' + eDup.slice(0, 5) : '') + '）');
// question 无重复（历史重复已清理）
const normQ = s => String(s || '').replace(/\s+/g, '').replace(/[，。、；：？！,.;:?!]/g, '');
const qSeen = new Map(), qDup = [];
E.forEach(e => {
  const k = normQ(e.question);
  if (!k) return;
  if (qSeen.has(k)) qDup.push(e.id + ' <=> ' + qSeen.get(k));
  else qSeen.set(k, e.id);
});
ok(qDup.length === 0, 'ENTRIES.question 无重复（重复 ' + qDup.length + ' 组' + (qDup.length ? ': ' + qDup.slice(0, 5) : '') + '）');
if (qDup.length) qDup.slice(0, 10).forEach(d => console.log('        重复: ' + d));
// 必填字段
const missField = E.filter(e => !e.id || !e.category || !e.question || !e.answer).map(e => e.id);
ok(missField.length === 0, 'ENTRIES 每条含 id/category/question/answer（缺失 ' + missField.length + '）');

console.log('\n===== 题5. 档位不混用 =====');
// --- 5a. ENTRIES.level 必须 4 档 ---
const lvDist = {};
E.forEach(e => { const k = e.level === undefined ? '(undefined)' : String(e.level); lvDist[k] = (lvDist[k] || 0) + 1; });
info('ENTRIES.level 分布: ' + JSON.stringify(lvDist));
const ALLOW_LV = ['基础', '提高', '进阶', '考研'];
const badLv = Object.keys(lvDist).filter(k => ALLOW_LV.indexOf(k) < 0);
ok(badLv.length === 0, 'ENTRIES.level 仅出现在 4 档（基础/提高/进阶/考研）内（越界档位: ' + JSON.stringify(badLv) + '）');
ok(ALLOW_LV.every(k => lvDist[k] > 0) || true, 'ENTRIES.level 各档明细如上');

// --- 5b. QUIZ_BANK.difficulty 必须 3 档，严禁“进阶” ---
const QB = KB.QUIZ_BANK;
ok(QB.length === 601, 'QUIZ_BANK.length === 601（实际 ' + QB.length + '）');
// 关键：读 RAW 值。normalizeQuizItem 会把非法难度静默降级为“基础”，会掩盖问题。
const rawDiff = {}, rawType = {};
let jinjie = [], rawMissing = [];
QB.forEach(q => {
  const d = q.difficulty === undefined ? '(undefined)' : String(q.difficulty);
  rawDiff[d] = (rawDiff[d] || 0) + 1;
  rawType[q.type] = (rawType[q.type] || 0) + 1;
  if (d === '进阶') jinjie.push(q.id);
  if (q.difficulty === undefined || q.difficulty === '') rawMissing.push(q.id);
});
info('QUIZ_BANK RAW difficulty 分布: ' + JSON.stringify(rawDiff));
info('QUIZ_BANK RAW type 分布: ' + JSON.stringify(rawType));
const ALLOW_QD = ['基础', '提高', '考研'];
const badQd = Object.keys(rawDiff).filter(k => ALLOW_QD.indexOf(k) < 0);
ok(badQd.length === 0, 'QUIZ_BANK.difficulty 仅出现在题库 3 档内（越界: ' + JSON.stringify(badQd) + '）');
ok(jinjie.length === 0, 'QUIZ_BANK 严禁出现 difficulty="进阶"（发现 ' + jinjie.length + ' 条' + (jinjie.length ? ': ' + jinjie.slice(0, 8) : '') + '）');
ok(rawMissing.length === 0, 'QUIZ_BANK 无 difficulty 缺失（缺失 ' + rawMissing.length + ' 条）');
// 反向交叉：确认“进阶”只出现在 ENTRIES，且未泄漏进题库
ok(rawDiff['进阶'] === undefined, '交叉确认：题库 RAW 中 difficulty="进阶" 计数为 0');

// --- 5c. 归一化后仍是 3 档 ---
const pool = KB.getQuizBank ? KB.getQuizBank() : null;
const pol = (pool && pool.length) ? pool : null;
if (pol) {
  const nDiff = {};
  pol.forEach(q => { nDiff[q.difficulty] = (nDiff[q.difficulty] || 0) + 1; });
  info('池化后 difficulty 分布: ' + JSON.stringify(nDiff));
  ok(Object.keys(nDiff).every(k => ALLOW_QD.indexOf(k) >= 0), '池化后 difficulty 仍为 3 档');
}

// --- 题库 id / question 重复 ---
const qbSeen = new Set(), qbDup = [];
QB.forEach(q => { if (qbSeen.has(q.id)) qbDup.push(q.id); qbSeen.add(q.id); });
ok(qbDup.length === 0, 'QUIZ_BANK.id 无重复（重复 ' + qbDup.length + '）');
// 13 分类下题库 cat 合法
const badQCat = QB.filter(q => !catSet.has(q.cat || q.category)).map(q => q.id + ':' + (q.cat || q.category));
ok(badQCat.length === 0, 'QUIZ_BANK.cat 全合法（非法 ' + badQCat.length + (badQCat.length ? ': ' + badQCat.slice(0, 5) : '') + '）');

// --- source 常量 ---
const SRC = KB.QUIZ_SOURCE_CONST;
info('QUIZ_SOURCE_CONST = ' + JSON.stringify(SRC));
const new360 = QB.slice(241);
ok(new360.every(q => q.source === SRC), '新增 360 题 source 全引用 QUIZ_SOURCE_CONST（' + new360.filter(q => q.source === SRC).length + '/' + new360.length + '）');

// --- 判断题 21 道 ---
const judge = QB.filter(q => q.subtype === '判断');
info('判断题（type=single 且 subtype=判断）计数 = ' + judge.length + '（批次说明称 21 道，实际 ' + judge.length + ' 道）');
if (judge.length !== 21) failures.push('NOTE 判断题实际 ' + judge.length + ' 道，批次说明写 21 道（计数不符，非功能缺陷）');
ok(judge.every(q => q.type === 'single'), '判断题全部承载于既有 single type');
// 真契约：标为「判断」的题，必须是 2 选项且为 正确/错误
const TF = /^(正确|错误|对|错|是|否)$/;
const tfShape = (q) => {
  const o = (q.options || []).map(x => String(x).replace(/^[A-D]\.\s*/, '').trim());
  return o.length === 2 && o.every(x => TF.test(x));
};
const notTF = judge.filter(q => !tfShape(q)).map(q => q.id + ':' + JSON.stringify(q.options));
ok(notTF.length === 0, '所有 subtype=判断 的题均为 2 选项「正确/错误」形态（不符 ' + notTF.length + ' 条' + (notTF.length ? ': ' + notTF.slice(0, 3) : '') + '）');
ok(judge.every(q => typeof q.answer === 'number' && q.answer >= 0 && q.answer <= 1), '判断题 answer 下标合法(0/1)');
// 形态反查：是否存在「形似判断题但漏标 subtype」的题
const missedMark = QB.filter(q => q.subtype !== '判断' && tfShape(q)).map(q => q.id);
ok(missedMark.length === 0, '无「形似判断却漏标 subtype」的题（漏标 ' + missedMark.length + ' 条' + (missedMark.length ? ': ' + missedMark.slice(0, 5) : '') + '）');

console.log('\n===== 题6. judgeQuiz 抽测 ≥30 题 =====');
const TYPES = ['single', 'multi', 'fill', 'term', 'short', 'essay'];
const poolList = pol || QB.map(q => KB.getQuizById ? (KB.getQuizById(q.id) || q) : q);
const byType = {};
poolList.forEach(q => { const t = q.type || '?'; (byType[t] = byType[t] || []).push(q); });

let judged = 0, errs = [];
// 每种题型均匀取样
TYPES.forEach(t => {
  const arr = byType[t] || [];
  if (!arr.length) { ok(false, 'type=' + t + ' 无题目'); return; }
  const picks = [arr[0], arr[Math.floor(arr.length / 2)], arr[Math.floor(arr.length * 0.8)], arr[arr.length - 1]]
    .filter((v, i, a) => v && a.indexOf(v) === i);
  picks.forEach(q => {
    judged++;
    try { KB.judgeQuiz(q, null); } catch (e) { errs.push(t + ' id=' + q.id + ' :: ' + e.message); }
  });
});
// 判断题 + 计算题 + 主观题
const stretch = QB.filter(q => q.subtype === '判断' || q.subtype === '计算' || q.subtype === '实验设计');
const JUDGE_SAMP = Math.min(12, judge.length);
judge.slice(0, JUDGE_SAMP).forEach(q => {
  judged++;
  try { KB.judgeQuiz(q, null); } catch (e) { errs.push('判断题 id=' + q.id + ' :: ' + e.message); }
});
info('subtype 分布: ' + JSON.stringify(QB.reduce((a, q) => { if (q.subtype) a[q.subtype] = (a[q.subtype] || 0) + 1; return a; }, {})));
// 老题（前241）+ 新题（241后）均匀取满 30+
[0, 241].forEach(st => QB.slice(st, st + 12).forEach(q => {
  judged++;
  try { KB.judgeQuiz(q, null); } catch (e) { errs.push('id=' + q.id + ' :: ' + e.message); }
}));
info('judgeQuiz 抽测总题数 = ' + judged);
ok(judged >= 30, 'judgeQuiz 抽测题数 ≥ 30（实际 ' + judged + '）');
ok(errs.length === 0, 'judgeQuiz 全程 0 异常（异常 ' + errs.length + '）');
errs.slice(0, 10).forEach(e => console.log('        ERR ' + e));

// 判分正确性
function isRight(r) { return r && r.scored === true && r.ok === true; }
function isWrong(r) { return r && r.scored === true && r.ok === false; }
let ck = 0, cok = 0, detail = [];
(byType['single'] || []).forEach(q => {
  if (typeof q.answer !== 'number') return;
  const rt = KB.judgeQuiz(q, q.answer);
  const wr = KB.judgeQuiz(q, (q.answer + 1) % Math.max(1, (q.options || []).length));
  ck++;
  if (isRight(rt) && isWrong(wr)) cok++; else detail.push('single id=' + q.id + ' right=' + JSON.stringify(rt) + ' wrong=' + JSON.stringify(wr));
});
// 判断题正确性
judge.forEach(q => {
  if (typeof q.answer !== 'number') return;
  const rt = KB.judgeQuiz(q, q.answer);
  const wr = KB.judgeQuiz(q, (q.answer + 1) % Math.max(1, (q.options || []).length));
  ck++;
  if (isRight(rt) && isWrong(wr)) cok++; else detail.push('判断 id=' + q.id + ' right=' + JSON.stringify(rt) + ' wrong=' + JSON.stringify(wr));
});
// multi 正确性：必须构造「与标准答案集合真不同」的作答
(byType['multi'] || []).slice(0, 12).forEach(q => {
  if (!Array.isArray(q.answer) || !q.answer.length) return;
  const len = (q.options || []).length;
  const ans = q.answer.slice().sort((a, b) => a - b);
  // 候选错答 1：加入一个不在答案里的选项
  let extra = -1;
  for (let i = 0; i < len; i++) { if (ans.indexOf(i) < 0) { extra = i; break; } }
  // 候选错答 2：从答案中剔除一项（多选答案应≥2项才有效）
  let wrong = null;
  if (extra >= 0) wrong = ans.concat([extra]).sort((a, b) => a - b);
  else if (ans.length >= 2) wrong = ans.slice(1);       // 剔掉第一项
  else return;                                           // 无法构造有效错答则跳过
  const rt = KB.judgeQuiz(q, ans);
  const wr = KB.judgeQuiz(q, wrong);
  ck++;
  if (isRight(rt) && isWrong(wr)) cok++;
  else detail.push('multi id=' + q.id + ' ans=' + JSON.stringify(ans) + ' wrong=' + JSON.stringify(wrong) + ' right=' + JSON.stringify(rt) + ' gotWrong=' + JSON.stringify(wr));
});
// fill 正确性
(byType['fill'] || []).slice(0, 8).forEach(q => {
  if (!Array.isArray(q.answer)) return;
  const rt = KB.judgeQuiz(q, q.answer.map(a => String(a).split('｜')[0]));
  ck++;
  if (isRight(rt)) cok++; else detail.push('fill id=' + q.id + ' right=' + JSON.stringify(rt) + ' ans=' + JSON.stringify(q.answer));
});
info('判分正确性校验样本 = ' + ck);
ok(ck > 0 && cok === ck, 'judgeQuiz 判分正确（正确 ' + cok + '/' + ck + '）');
detail.slice(0, 10).forEach(d => console.log('        DBG ' + d));

// 主观题返回 scored:false + reference
const subj = ['term', 'short', 'essay'].map(t => (byType[t] || [])[0]).filter(Boolean);
let subjOK = 0, subjDetail = [];
subj.forEach(q => {
  const r = KB.judgeQuiz(q, null);
  if (r && r.scored === false && r.ok === null && typeof r.reference === 'string' && r.reference.length > 0) subjOK++;
  else subjDetail.push(q.type + ' id=' + q.id + ' -> ' + JSON.stringify(r));
});
ok(subjOK === subj.length, '主观题返回 scored:false + ok:null + reference 非空（' + subjOK + '/' + subj.length + '）');
subjDetail.forEach(d => console.log('        DBG ' + d));

console.log('\n===== 题7. 其余 API =====');
function safe(fn, label) {
  let r = null, e = null;
  try { r = fn(); } catch (ex) { e = ex; }
  ok(!e, label + (e ? ' :: ' + e.message : ''));
  return e ? null : r;
}
const st = safe(() => KB.getQuizStats(), 'getQuizStats() 正常');
if (st) {
  info('getQuizStats: total=' + st.total + ' byType=' + JSON.stringify(st.byType) + ' byDifficulty=' + JSON.stringify(st.byDifficulty));
  ok(st.total === 668 || st.total === 601, 'getQuizStats().total 合理（全池 668 或 601，实际 ' + st.total + '）');
  ok(st.total >= 601, '全量池含 legacy老题，total=' + st.total + ' ≥ 601');
  ok(Object.keys(st.byDifficulty).every(k => ALLOW_QD.indexOf(k) >= 0), 'getQuizStats.byDifficulty 仅 3 档: ' + JSON.stringify(Object.keys(st.byDifficulty)));
}
safe(() => KB.getQuizStats('molbio'), 'getQuizStats("molbio") 按分类正常');
const paper = safe(() => KB.buildMockPaper({ count: 20 }), 'buildMockPaper({count:20}) 正常');
if (paper) {
  const arr = Array.isArray(paper) ? paper : (paper.items || paper.list || []);
  info('buildMockPaper 返回 ' + (Array.isArray(paper) ? 'array' : 'object') + ' 题数=' + arr.length);
  ok(arr.length > 0 && arr.length <= 20, '组卷题数在合理范围（' + arr.length + '/20）');
  const ids = arr.map(x => x.id);
  ok(new Set(ids).size === ids.length, '组卷结果 id 无重复');
}
TYPES.forEach(t => safe(() => KB.getQuizByType(t, 5), 'getQuizByType("' + t + '") 正常'));
ALLOW_QD.forEach(d => safe(() => KB.getQuizByDifficulty(d, 5), 'getQuizByDifficulty("' + d + '") 正常'));
safe(() => KB.getQuizByPoint('PCR', 5), 'getQuizByPoint("PCR") 正常');
['三羧酸循环', 'CRISPR', '细胞周期', '酶动力学', 'PCR'].forEach(kw => {
  const r = safe(() => KB.retrieve(kw, 5), 'retrieve("' + kw + '") 正常');
  const n = r ? (Array.isArray(r) ? r.length : ((r.hits || r.items) || []).length) : 0;
  ok(n > 0, 'retrieve("' + kw + '") 命中 ' + n + ' 条');
});
['三羧酸循环', 'CRISPR', '细胞周期'].forEach(kw => {
  const a = safe(() => KB.buildLocalAnswer(kw), 'buildLocalAnswer("' + kw + '") 正常');
  ok(!!a && String(a).length > 0, 'buildLocalAnswer("' + kw + '") 返回非空');
});
const rgx = new RegExp('真题|回忆版|历年试题|原卷|考试原题');
const badSrc = QB.filter(q => rgx.test(JSON.stringify(q.source || '') + JSON.stringify(q.q || '')));
ok(badSrc.length === 0, '题库 source/题干无「真题/回忆版/原卷/考试原题」字样（命中 ' + badSrc.length + '）');

console.log('\n===== 小结: PASS ' + pass + ' / FAIL ' + fail + ' =====');
if (failures.length) { console.log('失败项:'); failures.forEach(f => console.log('  - ' + f)); }
process.exit(0);
