/* QA: C 部分 —— UI 与路由 */
const path = require('path');
const { buildSandbox, load, scriptOrder, htmlLog, ROOT } = require('./qa_dom_stub.js');

let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }

const IDX = path.join(ROOT, 'index.html');
const order = scriptOrder(IDX);
console.log('== index.html script 顺序 ==');
console.log('  ' + order.join('\n  '));
const iKy = order.indexOf('js/kaoyan.js'), iApp = order.indexOf('js/app.js');
ok(iKy >= 0 && iApp >= 0, 'index.html 引入 js/kaoyan.js 与 js/app.js');
ok(iKy < iApp, 'js/kaoyan.js 在 js/app.js 之前引入 (kaoyan ' + iKy + ' < app ' + iApp + ')');
const iKb = order.indexOf('js/kb.js'), iQuiz = order.indexOf('js/quiz.js');
ok(iKb < iQuiz, 'js/kb.js 在 js/quiz.js 之前引入');

console.log('\n== 加载全部脚本（按 index.html 顺序） ==');
const { sandbox, byId, subtabs, subpanels, hashState } = buildSandbox(IDX);
const local = order.filter(s => !/^https?:/.test(s));
const loadErr = [];
local.forEach(f => {
  const r = load(f, sandbox);
  if (!r.ok) loadErr.push(f + ' :: ' + r.err.message);
});
ok(loadErr.length === 0, '全量脚本按 index.html 顺序加载无异常' + (loadErr.length ? '\n     ' + loadErr.join('\n     ') : ''));

console.log('\n== 全局模块存在性 ==');
const MODS = ['BioKB', 'BioChat', 'BioStream', 'BioMindmap', 'BioImages', 'BioMol3D', 'BioQuiz',
  'BioNotes', 'BioExport', 'BioReport', 'BioKeywords', 'BioVideos', 'BioStore', 'BioTheme',
  'BioUI', 'BioApp', 'BioKaoyan'];
const missing = MODS.filter(n => !sandbox[n]);
ok(missing.length === 0, '17 个全局模块全部存在 (缺: ' + missing.join(',') + ')');

console.log('\n== 路由 ==');
const App = sandbox.BioApp;
ok(!!App, 'BioApp 存在');
ok(App.SUB_VIEWS.learning.indexOf('kaoyan') >= 0, "SUB_VIEWS.learning 含 'kaoyan' -> " + JSON.stringify(App.SUB_VIEWS.learning));
ok(App.MODULES['learning/kaoyan'] === 'BioKaoyan', "MODULES['learning/kaoyan'] === 'BioKaoyan'");
ok(typeof App.go === 'function' && typeof App.openChatWith === 'function' && typeof App.current === 'function',
   'BioApp.go / openChatWith / current 契约不变');

function route(hash) {
  hashState.value = hash;
  sandbox.dispatchWin('hashchange', {});
  return App.current();
}
let r;
r = route('#learning/kaoyan');
ok(r.view === 'learning' && r.sub === 'kaoyan', '#learning/kaoyan 解析为 learning/kaoyan -> ' + JSON.stringify(r));
const kyPanel = byId['learning-kaoyan'];
ok(!!kyPanel && kyPanel.classList.contains('active'), '#learning-kaoyan 面板被激活');
const kyRoot = byId['kaoyanRoot'];
// 渲染落在 #kaoyanRoot 内部自建的 .ky-wrap 节点上，故从 htmlLog 全量取
const kyHtml = htmlLog.map(x => x.html).join('\n');
ok(!!kyRoot && kyHtml.length > 1000 && /class="ky-/.test(kyHtml), 'BioKaoyan.init 渲染了分区主体 (' + kyHtml.length + ' 字符)');
{
  const h = kyHtml;
  ok(h.indexOf('ky-') >= 0, '渲染产物含 ky-* 结构');
  ok(h.indexOf('非历年真题') >= 0, '渲染产物含否定式免责「非历年真题」');
  const pos = (h.match(/真题/g) || []).length;
  console.log('  INFO 考研专区渲染 HTML 中"真题"出现 ' + pos + ' 次');
  const lines = h.split(/[。；]/).filter(s => s.indexOf('真题') >= 0 || s.indexOf('原题') >= 0);
  lines.forEach(l => console.log('   含题字样句 -> ' + l.replace(/<[^>]*>/g, '').trim()));
  const bad = lines.filter(l => !/非历年真题|不收录|不提供|不含任何|不复制|冒充|受版权保护|原创模拟题|请通过/.test(l));
  ok(bad.length === 0, '考研专区渲染文案中"真题"均为否定/引导式 (可疑: ' + bad.join(' | ') + ')');
  ok(h.indexOf('研招网') >= 0, '渲染含研招网官方渠道');
}

r = route('#learning/xxx');
ok(r.view === 'learning' && r.sub === 'quiz', '非法子页签 #learning/xxx 回退为 quiz -> ' + JSON.stringify(r));
r = route('#learning');
ok(r.sub === 'quiz', '#learning 无子页签回退 quiz');
r = route('#learning/notes');
ok(r.sub === 'notes', '#learning/notes 正常');
r = route('#nonsense/xx');
ok(r.view === 'chat', '非法一级视图回退 chat -> ' + JSON.stringify(r));
r = route('#learning/kaoyan');
ok(r.sub === 'kaoyan', '#learning/kaoyan 二次进入正常');
// 幂等：重复进入不报错
let repErr = null;
try { route('#learning/kaoyan'); route('#learning/quiz'); route('#learning/kaoyan'); } catch (e) { repErr = e; }
ok(!repErr, '反复切换子页签无异常' + (repErr ? ' :: ' + repErr.message : ''));

console.log('\n== BioKaoyan 接口 ==');
const KY = sandbox.BioKaoyan;
const sz = KY.size();
console.log('  INFO size() = ' + JSON.stringify(sz));
ok(sz.books === 142 && sz.points === 595 && sz.channels === 79 && sz.resources === 85, 'size() 与交付说明一致');
ok(typeof KY.init === 'function' && typeof KY.refresh === 'function' && typeof KY.onThemeChange === 'function',
   'BioKaoyan.init/refresh/onThemeChange 存在');
let kyErr = null;
try { KY.refresh(); KY.onThemeChange(); } catch (e) { kyErr = e; }
ok(!kyErr, 'BioKaoyan.refresh/onThemeChange 无异常' + (kyErr ? ' :: ' + kyErr.message : ''));

console.log('\n== quiz.js B9 渲染冒烟 ==');
const QZ = sandbox.BioQuiz;
ok(typeof QZ.start === 'function' && typeof QZ.submit === 'function' && typeof QZ.finish === 'function'
   && typeof QZ.startWrong === 'function' && typeof QZ.init === 'function' && typeof QZ.getState === 'function',
   'BioQuiz.init/start/submit/finish/startWrong/getState 契约不变');
htmlLog.length = 0;
let qErr = null;
try {
  QZ.init(byId['learning-quiz'] || byId['quizRoot']);
} catch (e) { qErr = e; }
ok(!qErr, 'BioQuiz.init(container) 无异常' + (qErr ? ' :: ' + qErr.message : ''));
const shellHtml = htmlLog.map(x => x.html).join('\n');
ok(shellHtml.indexOf('qz-banner') >= 0, '题库页顶部含 D1 免责横幅 .qz-banner');
ok(shellHtml.indexOf('非历年真题') >= 0, 'D1 横幅含否定式「非历年真题」');
try { QZ.start('molbio', 5); } catch (e) { qErr = e; }
ok(!qErr, 'BioQuiz.start(cat,count) 无异常' + (qErr ? ' :: ' + qErr.message : ''));
const allHtml = htmlLog.map(x => x.html).join('\n');
ok(allHtml.indexOf('qz-banner') >= 0, '渲染产物含 D1 免责横幅 .qz-banner');
ok(allHtml.indexOf('非历年真题') >= 0, '横幅含否定式「非历年真题」');
ok(allHtml.indexOf('qz-chips') >= 0, '题目卡含 .qz-chips');
ok(allHtml.indexOf('依据考纲原创模拟题') >= 0 || allHtml.indexOf('原创模拟题') >= 0, 'chips 含原创标注 source');
ok(allHtml.indexOf('qz-note') >= 0, '解析区含 .qz-note (D3 短免责)');
// 答题 / 判分 / 交卷
let sqErr = null, correct = null;
try {
  const st = QZ.getState();
  const list = st.questions || st.items || [];
  console.log('  INFO 组卷题目数: ' + list.length + ' 题型: ' + list.map(x => x.type).join(','));
  ok(list.length > 0, '组卷成功，题目数 ' + list.length);
  // 单选：正确作答判对 / 错误作答判错
  const singles = [];
  list.forEach((q, i) => { if (q.type === 'single' && Array.isArray(q.options) && q.options.length > 1 && typeof q.answer === 'number') singles.push(i); });
  if (singles.length >= 1) {
    const i = singles[0], q = list[i];
    correct = QZ.submit(i, q.answer);
    ok(correct === true, '单选正确作答判对 (submit 返回 true)');
  }
  if (singles.length >= 2) {
    const i = singles[1], q = list[i];
    const wrong = (Number(q.answer) + 1) % q.options.length;
    const r2 = QZ.submit(i, wrong);
    console.log('  INFO 错误作答: 正确 ' + q.answer + ' / 作答 ' + wrong + ' -> ' + r2);
    ok(r2 === false, '单选错误作答判错 (submit 返回 false)');
  } else { console.log('  INFO 卷内单选不足 2 题，跳过错误作答断言'); }
  // 其余题全部作答，确保 finish 统计正常
  list.forEach((q, i) => { if (st.answers[i]) return; QZ.submit(i, typeof q.answer === 'number' ? q.answer : 0); });
  const rec = QZ.finish();
  ok(!!rec, 'finish() 返回记录对象');
  console.log('  INFO finish 记录: total=' + rec.total + ' correct=' + rec.correct);
  ok(Number(rec.total) === list.length, '成绩统计 total 与题量一致');
} catch (e) { sqErr = e; }
ok(!sqErr, '答题→判分→交卷全流程无异常' + (sqErr ? ' :: ' + sqErr.message : ''));
// 错题本
let wErr = null;
try { QZ.startWrong(3); } catch (e) { wErr = e; }
ok(!wErr, 'startWrong（错题本）无异常' + (wErr ? ' :: ' + wErr.message : ''));
// 幂等渲染
let idemErr = null;
try { QZ.refresh(); QZ.refresh(); QZ.onThemeChange(); } catch (e) { idemErr = e; }
ok(!idemErr, 'refresh/onThemeChange 幂等无异常' + (idemErr ? ' :: ' + idemErr.message : ''));

console.log('\n==== 小结: PASS ' + pass + ' / FAIL ' + fail + ' ====');
process.exit(fail ? 1 : 0);
