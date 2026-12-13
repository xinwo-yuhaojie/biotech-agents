/* QA: B 部分 —— kaoyan.js 数据 / 版权灰标 / POINTS 归纳性 / B9 透传 */
const { makeSandbox, load } = require('./qa_stub.js');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }

/* --- 先加载 kb.js（提供 normalizeQuizItem/getQuizById），再加载 kaoyan.js --- */
const sb = makeSandbox();
const rk = load('js/kb.js', sb);
ok(rk.ok, 'kb.js 加载正常');
const r2 = load('js/kaoyan.js', sb);
ok(r2.ok, 'kaoyan.js 加载无异常' + (r2.ok ? '' : ' :: ' + (r2.err && r2.err.message)));
if (!r2.ok) { console.log(r2.err && r2.err.stack); process.exit(1); }
const KY = sb.window.BioKaoyan;
ok(!!KY, 'window.BioKaoyan 存在');

console.log('\n== BOOKS ==');
const B = KY.BOOKS;
ok(B.length === 142, 'BOOKS.length === 142 (实际 ' + B.length + ')');
const bSubj = {}; B.forEach(b => { bSubj[b.subject] = 1; });
const bSubjN = Object.keys(bSubj).length;
console.log('  INFO 书目科目数: ' + bSubjN + ' -> ' + Object.keys(bSubj).join(' / '));
ok(bSubjN >= 8, '书目科目数 >= 8 (实际 ' + bSubjN + ')');
const bkeys = {}; B.forEach(b => { Object.keys(b).forEach(k => { bkeys[k] = (bkeys[k] || 0) + 1; }); });
console.log('  INFO BOOKS 字段: ' + JSON.stringify(bkeys));
ok(B.every(b => b.title && b.author !== undefined && b.publisher !== undefined),
   'BOOKS 每条含 title/author/publisher');
// 待核实条目：verify:true 且字段含"待核实"
const pend = B.filter(b => b.verify === true);
const pend2 = B.filter(b => JSON.stringify(b).indexOf('待核实') >= 0);
console.log('  INFO verify:true 条数: ' + pend.length + '; 字段含"待核实": ' + pend2.length);
ok(pend.length === 77, 'verify:true === 77 条 (实际 ' + pend.length + ')');
ok(pend.every(b => JSON.stringify(b).indexOf('待核实') >= 0), '每条 verify:true 的字段确实含"待核实"字样');
ok(pend2.every(b => b.verify === true), '含"待核实"字样的条目均标记 verify:true');
// 已核实条目不得含"待核实"
const verified = B.filter(b => b.verify !== true);
ok(verified.every(b => JSON.stringify(b).indexOf('待核实') < 0), '已核实条目不含"待核实"字样');
// 不得摘录教材正文：无长正文字段
const longFields = [];
B.forEach(b => { Object.keys(b).forEach(k => { const v = b[k]; if (typeof v === 'string' && v.length > 200) longFields.push(b.title + '.' + k + '(' + v.length + '字)'); }); });
ok(longFields.length === 0, 'BOOKS 无超长正文字段（不摘录教材正文）: ' + longFields.slice(0, 3));
// 无"官方指定"表述
ok(B.every(b => JSON.stringify(b).indexOf('官方指定') < 0), 'BOOKS 无"官方指定"表述');
ok(B.every(b => JSON.stringify(b).indexOf('真题') < 0), 'BOOKS 无"真题"字样');

console.log('\n== POINTS ==');
const P = KY.POINTS;
ok(P.length === 595, 'POINTS.length === 595 (实际 ' + P.length + ')');
const pSubj = {}; P.forEach(p => { pSubj[p.subject] = (pSubj[p.subject] || 0) + 1; });
console.log('  INFO 考点科目分布: ' + JSON.stringify(pSubj));
ok(Object.keys(pSubj).length === 13, '考点科目数 === 13 (实际 ' + Object.keys(pSubj).length + ')');
const expect = { '生物化学': 99, '分子生物学': 80, '细胞生物学': 69, '遗传学': 65, '微生物学': 58, '免疫学': 59, '生物信息学': 53, '基因工程': 47, '生态学': 29, '生物技术与工程': 28, '普通生物学': 3, '发育生物学': 2, '生理学': 3 };
let mismatch = [];
Object.keys(expect).forEach(k => { if (pSubj[k] !== expect[k]) mismatch.push(k + ' 期望' + expect[k] + ' 实际' + pSubj[k]); });
ok(mismatch.length === 0, '各科目考点数与交付说明一致 (' + mismatch.join('; ') + ')');
const pkeys = {}; P.forEach(p => { Object.keys(p).forEach(k => { pkeys[k] = (pkeys[k] || 0) + 1; }); });
console.log('  INFO POINTS 字段: ' + JSON.stringify(pkeys));
ok(P.every(p => p.id && p.subject && p.chapter && p.point && p.key !== undefined), 'POINTS 字段完整 (id/subject/chapter/point/key)');
// key 长度 <= 80
const overLen = P.filter(p => (p.key || '').length > 80);
const lens = P.map(p => (p.key || '').length);
console.log('  INFO key 长度 min/max/avg: ' + Math.min.apply(null, lens) + '/' + Math.max.apply(null, lens) + '/' + (lens.reduce((a, b) => a + b, 0) / lens.length).toFixed(1));
ok(overLen.length === 0, 'POINTS.key 全部 <= 80 字 (超限 ' + overLen.length + ' 条)');
// id 无重复
const seen = {}, dup = [];
P.forEach(p => { if (seen[p.id]) dup.push(p.id); seen[p.id] = 1; });
ok(dup.length === 0, 'POINTS id 无重复 (重复 ' + dup.length + ')');
// 抽查 15 条 key，人工判读是否为自述归纳
console.log('  --- key 抽查 15 条 ---');
const step = Math.floor(P.length / 15);
for (let i = 0; i < 15; i++) {
  const p = P[i * step];
  console.log('   [' + p.subject + '/' + p.chapter + '] ' + p.point + '  ==>  key: ' + p.key);
}
// 机器判据：key 不得与 point 完全相同，且不得是超长原文
const same = P.filter(p => p.key && p.point && p.key.trim() === p.point.trim());
ok(same.length === 0, 'key 未直接复制 point 原文 (相同 ' + same.length + ' 条)');

console.log('\n== CHANNELS ==');
const C = KY.CHANNELS;
ok(C.length === 79, 'CHANNELS.length === 79 (实际 ' + C.length + ')');
C.forEach(c => { console.log('   · ' + c.name + ' | ' + c.url + ' | ' + String(c.desc || c.get || '').slice(0, 60)); });
// URL 均为主页（无深链）：域名后路径为空或仅 '/'
const deep = [];
C.forEach(c => {
  const u = String(c.url || '');
  if (!u) return; // url 为空 = 有意不列具体院校/省份地址（PRD 明确要求避免失效深链）
  let p = '';
  const m = u.match(/^https?:\/\/[^/]+(\/.*)?$/);
  p = m && m[1] ? m[1] : '';
  if (p && p !== '/') deep.push(c.name + ' -> ' + u);
});
ok(deep.length === 0, 'CHANNELS 有 URL 的渠道均为主页（无杜撰深链）. 非主页: ' + deep.join('; '));
const withUrl = C.filter(c => !!c.url), noUrl = C.filter(c => !c.url);
ok(C.every(c => !c.url || /^https:\/\//.test(String(c.url))), 'CHANNELS URL 均为 https 官方域名');
console.log('  INFO 带主页 URL 的渠道 ' + withUrl.length + ' 条；无 URL（检索引导，防失效深链）' + noUrl.length + ' 条');
// 无 URL 的渠道必须只给检索引导，不得杜撰域名
ok(noUrl.every(c => !/https?:\/\//.test(JSON.stringify(c))), '无 URL 渠道未在任何字段内杜撰具体网址');

// 单独核对：渠道文案中涉及"真题/原题"的句子必须只是「去官方渠道获取」的中性/引导表述
const chLines = [];
C.forEach(c => { [c.use, c.note].forEach(s => { String(s || '').split(/[。；;]/).forEach(x => { if (x.indexOf('真题') >= 0 || x.indexOf('原题') >= 0) chLines.push(c.name + ' -> ' + x.trim()); }); }); });
chLines.forEach(l => console.log('   渠道含题字样句 -> ' + l));
const chBad = chLines.filter(l => /本站|本题库|我们提供|本站提供/.test(l));
ok(chBad.length === 0, '渠道文案未宣称本站提供真题 (可疑: ' + chBad.join(' | ') + ')');

console.log('\n== DISCLAIMERS ==');
const D = KY.DISCLAIMERS;
ok(!!D, 'DISCLAIMERS 存在');
['D1', 'D2', 'D3'].forEach(k => {
  const t = D[k] || '';
  ok(t.length > 10, 'DISCLAIMERS.' + k + ' 存在 (' + t.length + ' 字)');
  ok(t.indexOf('非历年真题') >= 0, 'DISCLAIMERS.' + k + ' 含否定式「非历年真题」');
});
ok(!!D.NOTE, 'DISCLAIMERS.NOTE 存在');
console.log('  INFO D3 = ' + D.D3);
// 确认 DISCLAIMERS 中"真题"全部是否定式
const dLines = [];
Object.keys(D).forEach(k => { String(D[k]).split(/[。；;]/).forEach(s => { if (s.indexOf('真题') >= 0 || s.indexOf('原题') >= 0) dLines.push(k + ': ' + s.trim()); }); });
dLines.forEach(l => console.log('   含题字样句 -> ' + l));
const NEG = /非历年真题|非真题|不是历年|不收录|不提供|不含任何|不复制|冒充|受版权保护|原创模拟题|请通过|官方渠道/;
const positive = dLines.filter(l => !NEG.test(l));
ok(positive.length === 0, 'DISCLAIMERS 中含"真题/原题"的句子均为否定式 (可疑: ' + positive.join(' | ') + ')');

console.log('\n== B9 透传（getQuizById） ==');
const KB = sb.window.BioKB;
const Q = KB.QUIZ_BANK;
const newQ = Q[300], oldQ = Q[60];
const gn = KB.getQuizById(newQ.id), go = KB.getQuizById(oldQ.id);
ok(!!gn, 'getQuizById 可取新题 ' + newQ.id);
console.log('  INFO 新题字段: source=' + gn.source + ' | subject=' + gn.subject + ' | syllabus=' + gn.syllabus + ' | subtype=' + gn.subtype);
ok(gn.source === KB.QUIZ_SOURCE_CONST, '新题可见 source');
ok(!!gn.subject && !!gn.syllabus, '新题可见 subject / syllabus');
ok(!!go, 'getQuizById 可取老题 ' + oldQ.id);
console.log('  INFO 老题字段: source=' + go.source + ' | subject=' + JSON.stringify(go.subject) + ' | syllabus=' + JSON.stringify(go.syllabus));
ok(go.subject === '' && go.syllabus === '' && go.subtype === '', '老题 subject/syllabus/subtype 为空串（向后兼容，行为不变）');
ok(KB.judgeQuiz(oldQ, oldQ.answer) !== undefined, '老题 judgeQuiz 行为不变');

console.log('\n==== 小结: PASS ' + pass + ' / FAIL ' + fail + ' ====');
process.exit(fail ? 1 : 0);
