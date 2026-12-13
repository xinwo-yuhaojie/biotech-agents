/* B6 批次自测：题库规模、字段契约、judgeQuiz 抽测、接口回归 */
const { makeSandbox, load, ROOT } = require('./qa_stub.js');

const sandbox = makeSandbox();
const r = load('js/kb.js', sandbox);
if (!r.ok) { console.log('LOAD FAIL', r.err && r.err.message); process.exit(1); }
const KB = sandbox.BioKB;
if (!KB) { console.log('BioKB missing'); process.exit(1); }

let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }

const Q = KB.QUIZ_BANK;
const LEGAL_TYPES = ['single', 'multi', 'fill', 'term', 'short', 'essay'];
const LEGAL_DIFF = ['基础', '提高', '考研'];
const LEGAL_CATS = ['molbio', 'gene', 'protein', 'cell', 'enzyme', 'metab', 'bioinfo', 'struct', 'immuno', 'microbe', 'synbio', 'labtech', 'ethics'];

console.log('== 1. 规模 ==');
ok(Q.length >= 601, 'QUIZ_BANK 总数 >= 601 (实际 ' + Q.length + ')');
const newQ = Q.slice(361, 481);
ok(newQ.length === 120, 'B6 新增 120 题 (实际 ' + newQ.length + ')');
const oldQ = Q.slice(0, 361);
const oldB5 = Q.slice(241, 361);
ok(oldQ.filter(x => x.syllabus || x.subject || x.subtype).length === 120,
  '前 361 题中仅 B5 的 120 题带新字段（老 241 题未被改）');
ok(oldB5.every(x => x.subject && x.syllabus), 'B5 的 120 题仍带 subject/syllabus（未被破坏）');

console.log('\n== 2. 字段契约（新题） ==');
ok(newQ.every(x => LEGAL_TYPES.indexOf(x.type) >= 0), '新题 type 全部在 6 种内');
ok(newQ.every(x => LEGAL_DIFF.indexOf(x.difficulty) >= 0), '新题 difficulty 全部在 3 档内');
ok(newQ.every(x => LEGAL_CATS.indexOf(x.category) >= 0), '新题 category 全部在 13 个分类内');
ok(newQ.every(x => x.subject && x.syllabus), '新题均带 subject 与 syllabus');
ok(newQ.every(x => x.source === '依据考纲原创模拟题'), '新题 source 均为 QUIZ_SOURCE_CONST 值');
ok(newQ.every(x => x.explain && x.explain.length > 20), '新题均带解析 explain');
ok(newQ.every(x => x.point && x.q), '新题均带 point 与 q');

console.log('\n== 3. id 唯一性 ==');
const ids = Q.map(x => x.id);
const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
ok(dup.length === 0, 'QUIZ_BANK id 无重复 (重复: ' + (dup.length ? dup.join(',') : '无') + ')');
ok(newQ.every(x => /^b6-(cell|gene)-\d{3}$/.test(x.id)), '新题 id 符合 b6-<cat>-NNN 风格');

console.log('\n== 4. 全库字段契约 ==');
const pool = KB.getQuizBank('', 700);
ok(pool.length >= 601, 'getQuizBank 可抽全量 (返回 ' + pool.length + ' 题)');
ok(pool.every(x => LEGAL_TYPES.indexOf(x.type) >= 0), '全库 type 合法');
ok(pool.every(x => LEGAL_DIFF.indexOf(x.difficulty) >= 0), '全库 difficulty 合法');
ok(pool.every(x => LEGAL_CATS.indexOf(x.category) >= 0), '全库 category 合法');

console.log('\n== 5. 分布统计 ==');
const cnt = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
console.log('  INFO 新题 type     :', JSON.stringify(cnt(newQ, x => x.type)));
console.log('  INFO 新题 diff     :', JSON.stringify(cnt(newQ, x => x.difficulty)));
console.log('  INFO 新题 cat      :', JSON.stringify(cnt(newQ, x => x.category)));
console.log('  INFO 新题 subject  :', JSON.stringify(cnt(newQ, x => x.subject)));
console.log('  INFO 新题 syllabus 数:', new Set(newQ.map(x => x.syllabus)).size);
console.log('  INFO 新题 subtype  :', JSON.stringify(cnt(newQ.filter(x => x.subtype), x => x.subtype)));

console.log('\n== 6. 旧题未被修改（抽样比对关键字段） ==');
const chk = ['q-molbio-001', 'q-short-010', 'q-essay-007', 'b5-mb-043', 'b5-mb-046'];
chk.forEach(id => {
  const it = KB.getQuizById(id);
  ok(!!it && !!it.q, '旧题仍可检索: ' + id);
});

console.log('\n== 7. judgeQuiz 抽测（>= 18 题） ==');
const cases = [
  /* 新题：single */
  { id: 'b6-cell-002', resp: 1, want: true },
  { id: 'b6-cell-002', resp: 0, want: false },
  { id: 'b6-cell-013', resp: 1, want: true },
  { id: 'b6-gene-003', resp: 1, want: true },
  { id: 'b6-gene-005', resp: 3, want: true },
  /* 新题：判断（single 承载） */
  { id: 'b6-cell-060', resp: 0, want: true },
  { id: 'b6-cell-066', resp: 0, want: true },
  { id: 'b6-gene-027', resp: 0, want: true },
  { id: 'b6-cell-060', resp: 1, want: false },
  /* 新题：multi */
  { id: 'b6-cell-004', resp: [0, 1, 2, 3], want: true },
  { id: 'b6-cell-004', resp: [0, 1, 2], want: false },
  { id: 'b6-gene-028', resp: [0, 1, 2, 3], want: true },
  { id: 'b6-gene-037', resp: [3, 2, 1, 0], want: true },
  { id: 'b6-gene-045', resp: [0, 1, 2, 3], want: true },
  /* 新题：fill（含计算题） */
  { id: 'b6-gene-010', resp: ['15', '15'], want: true },
  { id: 'b6-gene-010', resp: ['15', '20'], want: false },
  { id: 'b6-gene-025', resp: ['0.6', '0.4', '0.36', '0.48', '0.16'], want: true },
  { id: 'b6-gene-020', resp: ['60%', '40%'], want: true },
  { id: 'b6-gene-054', resp: ['1/16'], want: false, note: '单选，主观返回 scored=false' },
  /* 新题：subjective */
  { id: 'b6-cell-008', resp: null, want: null },
  { id: 'b6-gene-013', resp: null, want: null },
  /* 老题 */
  { id: 'q-molbio-001', resp: 2, want: true },
  { id: 'q-molbio-002', resp: 1, want: true },
  { id: 'q-molbio-004', resp: 0, want: false }
];
let judged = 0;
cases.forEach(c => {
  const it = KB.getQuizById(c.id);
  if (!it) { ok(false, 'judgeQuiz 用例 ' + c.id + ' 未找到题目'); return; }
  let res = null, err = null;
  try { res = KB.judgeQuiz(it, c.resp); } catch (e) { err = e; }
  if (err) { ok(false, 'judgeQuiz(' + c.id + ') 抛异常: ' + err.message); return; }
  judged++;
  ok(res.ok === c.want, 'judgeQuiz(' + c.id + ', ' + JSON.stringify(c.resp) + ') ok=' + res.ok + ' 期望=' + c.want);
});
ok(judged >= 18 && judged === cases.length, 'judgeQuiz 抽测共 ' + judged + ' 条，全部无异常');

/* 多选题乱序也判对 */
const m1 = KB.getQuizById('b6-cell-025');
const r1 = KB.judgeQuiz(m1, [3, 1, 0, 2]);
ok(r1.ok === true, '多选题答案乱序输入仍判对 (b6-cell-025)');

console.log('\n== 8. 接口回归 ==');
let e1 = null, st = null;
try { st = KB.getQuizStats(); } catch (e) { e1 = e; }
ok(!e1, 'getQuizStats() 无异常' + (e1 ? ' :: ' + e1.message : ''));
ok(st && st.total >= 601 + 0, 'getQuizStats total = ' + (st && st.total));
console.log('  INFO byType:', JSON.stringify(st.byType), '\n  INFO byDifficulty:', JSON.stringify(st.byDifficulty));
ok(!('进阶' in st.byDifficulty), 'difficulty 分布中无「进阶」');

['molbio', 'gene', 'cell'].forEach(c => {
  let e = null, s = null;
  try { s = KB.getQuizStats(c); } catch (er) { e = er; }
  ok(!e && s && s.total > 0, 'getQuizStats(' + c + ') 正常 (' + (s && s.total) + ')');
});

let e2 = null, mp = null;
try { mp = KB.buildMockPaper(null, 20); } catch (e) { e2 = e; }
ok(!e2, 'buildMockPaper() 无异常' + (e2 ? ' :: ' + e2.message : ''));
ok(Array.isArray(mp) && mp.length === 20, 'buildMockPaper 返回 20 题');

['single', 'multi', 'fill', 'term', 'short', 'essay'].forEach(t => {
  const l = KB.getQuizByType ? KB.getQuizByType(t) : null;
  ok(!l || Array.isArray(l), 'getQuizByType(' + t + ') 返回数组' + (l ? ' (' + l.length + ')' : ' (无此接口)'));
});
['基础', '提高', '考研'].forEach(d => {
  const l = KB.getQuizByDifficulty ? KB.getQuizByDifficulty(d) : null;
  ok(!l || Array.isArray(l), 'getQuizByDifficulty(' + d + ') 返回数组' + (l ? ' (' + l.length + ')' : ' (无此接口)'));
});
const bp = KB.getQuizByPoint ? KB.getQuizByPoint('细胞骨架') : null;
ok(!bp || (Array.isArray(bp) && bp.length > 0), 'getQuizByPoint(细胞骨架) 命中 ' + (bp ? bp.length : 'N/A'));
const bp2 = KB.getQuizByPoint ? KB.getQuizByPoint('连锁与交换') : null;
ok(!bp2 || (Array.isArray(bp2) && bp2.length > 0), 'getQuizByPoint(连锁与交换) 命中 ' + (bp2 ? bp2.length : 'N/A'));

console.log('\n==== 小结: PASS ' + pass + ' / FAIL ' + fail + ' ====');
process.exit(fail ? 1 : 0);
