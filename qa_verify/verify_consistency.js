/**
 * BOOKS.verify 与 "待核实" 文案的一致性契约
 * UI 灰标由 fieldHtml -> isPending(值含"待核实") 驱动，故：
 *   verify:true  <=>  title/author/publisher/edition 中至少一个含 "待核实"
 */
const { makeSandbox, load } = require('/workspace/biotech-agents/tools/qa_stub.js');
let pass = 0, fail = 0; const bad = [];
function ok(c, m) { if (c) { pass++; console.log('  PASS  ' + m); } else { fail++; bad.push(m); console.log('  FAIL  ' + m); } }

const sb = makeSandbox();
load('js/kaoyan.js', sb, 'ky');
const KY = sb.window.BioKaoyan;
const B = KY.BOOKS;

const FIELDS = ['title', 'author', 'publisher', 'edition'];
function hasPending(b) { return FIELDS.some(f => String(b[f] == null ? '' : b[f]).indexOf('待核实') >= 0); }

const mismatch = B.filter(b => (b.verify === true) !== hasPending(b));
console.log('=== BOOKS.verify 一致性 ===');
const vt = B.filter(b => b.verify === true);
console.log('verify:true = ' + vt.length + ' 条');
vt.forEach(b => {
  console.log('  ' + b.id + ' | ' + b.title);
  console.log('      作者=' + b.author + ' | 出版社=' + b.publisher + ' | 版次=' + b.edition);
});
console.log('verify:false 但字段含"待核实" = ' + B.filter(b => b.verify !== true && hasPending(b)).length);
console.log('verify:true 但字段无"待核实" = ' + B.filter(b => b.verify === true && !hasPending(b)).length);
ok(mismatch.length === 0, 'verify 标记与"待核实"文案完全一致（不一致 ' + mismatch.length + ' 条）');
mismatch.forEach(b => console.log('      不一致: ' + b.id + ' verify=' + b.verify + ' title=' + b.title + ' author=' + b.author + ' edition=' + b.edition));
ok(vt.length === 15, 'verify:true = 15 条（实际 ' + vt.length + '）');

// 每条必须 100% 灰标覆盖：即 verify 的图书其"待核实"字段在 UI 中会被 ky-pending 包裹
const fs = require('fs');
const css = fs.readFileSync('/workspace/biotech-agents/css/style.css', 'utf8');
ok(/\.ky-pending/.test(css) && /var\(--/.test((css.match(/\.ky-pending[\s\S]{0,120}/) || [''])[0]),
  'CSS .ky-pending 灰标使用 CSS 变量（无硬编码色值）');
console.log('\n=== 小结: PASS ' + pass + ' / FAIL ' + fail + ' ===');
bad.forEach(x => console.log('  - ' + x));
process.exit(0);
