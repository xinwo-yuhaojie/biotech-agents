const path = require('path');
const { makeSandbox, load } = require('/workspace/biotech-agents/tools/qa_stub.js');
const sb = makeSandbox();
load('js/kb.js', sb, 'kb');
const KB = sb.window.BioKB;
const QB = KB.QUIZ_BANK;

console.log('=== 1) multi 判分疑点定位 ===');
['q-multi-004', 'q-multi-027'].forEach(id => {
  const raw = QB.find(q => q.id === id);
  const n = KB.getQuizById(id);
  console.log('id=' + id);
  console.log('  options.length = ' + (raw.options || []).length);
  console.log('  options = ' + JSON.stringify(raw.options));
  console.log('  RAW answer = ' + JSON.stringify(raw.answer));
  console.log('  NORM answer = ' + JSON.stringify(n && n.answer));
  // 我脚本构造的 wrong = answer.concat([(answer[0]+1)%len]) 去重后
  const len = (raw.options || []).length;
  const wrong = Array.from(new Set(raw.answer.concat([(raw.answer[0] + 1) % len]))).sort((a, b) => a - b);
  console.log('  脚本构造的 wrong = ' + JSON.stringify(wrong) + '  <-- 与标准答案相同? ' + (JSON.stringify(wrong) === JSON.stringify(raw.answer)));
});

console.log('\n=== 2) 判断题 21 vs 24 定位 ===');
const jd = QB.filter(q => q.subtype === '判断');
console.log('subtype==="判断" 共 ' + jd.length + ' 条');
jd.forEach(q => {
  const o = (q.options || []).map(x => String(x).replace(/^[A-D]\.\s*/, ''));
  console.log('  ' + q.id + ' | diff=' + q.difficulty + ' | opts=' + JSON.stringify(o) + ' | ans=' + q.answer);
});

console.log('\n--- 是否还有其它 subtype 值形似判断 ---');
const allSub = {};
QB.forEach(q => { if (q.subtype) allSub[q.subtype] = (allSub[q.subtype] || 0) + 1; });
console.log(JSON.stringify(allSub, null, 1));
const allSubKeys = QB.reduce((a, q) => { if (q.subtype) a[q.subtype] = (a[q.subtype] || 0) + 1; return a; }, {});
console.log('含"判断"字样的 subtype: ' + JSON.stringify(Object.keys(allSubKeys).filter(k => k.indexOf('判断') >= 0)));

console.log('\n--- 按题干形态判定真·判断题（选项为 正确/错误 类）---');
const TRUE_FALSE = /^(正确|错误|对|错|是|否)$/i;
const tf = QB.filter(q => {
  const o = (q.options || []).map(x => String(x).replace(/^[A-D]\.\s*/, '').trim());
  return o.length === 2 && o.every(x => TRUE_FALSE.test(x));
});
console.log('形态上是 2 选项且为正确/错误 的题: ' + tf.length);
tf.forEach(q => console.log('  ' + q.id + ' subtype=' + JSON.stringify(q.subtype) + ' opts=' + JSON.stringify(q.options)));

console.log('\n--- 计算题 subtype 分布 ---');
const calc = QB.filter(q => (q.subtype || '').indexOf('计算') >= 0);
console.log('计算类 subtype 题数: ' + calc.length);
console.log('  按 type: ' + JSON.stringify(calc.reduce((a, q) => { a[q.type] = (a[q.type] || 0) + 1; return a; }, {})));
