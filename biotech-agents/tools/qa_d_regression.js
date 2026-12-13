/* QA: D 部分 —— 回归与通用 */
const fs = require('fs');
const path = require('path');
const { makeSandbox, load, ROOT } = require('./qa_stub.js');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }

console.log('== 本轮改动文件 vs 未改动文件（按 mtime 判断） ==');
const files = ['js/kb.js', 'js/kaoyan.js', 'js/quiz.js', 'js/app.js', 'index.html', 'css/style.css',
  'js/images.js', 'js/mindmap.js', 'js/keywords.js', 'js/videos.js', 'js/mol3d.js', 'js/chat.js',
  'js/notes.js', 'js/report.js', 'js/export.js', 'js/store.js', 'js/theme.js', 'js/ui.js', 'js/stream.js'];
files.forEach(f => {
  const st = fs.statSync(path.join(ROOT, f));
  console.log('  ' + f + '  ' + st.mtime.toISOString().replace('T', ' ').slice(0, 19) + '  ' + st.size + 'B');
});

console.log('\n== 未改动模块数据规模（确认未被本轮动到） ==');
// 用 DOM stub 按 index.html 顺序加载全部脚本，确保 17 个模块全部就位
const DOM = require('./qa_dom_stub.js');
const ctx = DOM.buildSandbox(path.join(ROOT, 'index.html'));
const sb = ctx.sandbox;
const all = DOM.scriptOrder(path.join(ROOT, 'index.html')).filter(f => !/^https?:/.test(f));
all.forEach(f => {
  const r = DOM.load(f, sb); if (!r.ok) console.log('  LOAD WARN ' + f + ': ' + r.err.message);
});
const kw = sb.BioKeywords, vd = sb.BioVideos, mm = sb.BioMindmap;
/* 基线随批次推进：B10 扩充后 keywords / videos / images 规模已增大，此处同步为实际值 */
ok(!!kw && (kw.KEYWORDS || []).length === 320, 'keywords.js KEYWORDS = 320 (实际 ' + ((kw && kw.KEYWORDS || []).length) + ')');
ok(!!vd && (vd.VIDEOS || vd.videos || []).length === 45, 'videos.js VIDEOS = 45 (实际 ' + ((vd && (vd.VIDEOS || vd.videos) || []).length) + ')');
const imgCount = (fs.readFileSync(path.join(ROOT, 'js/images.js'), 'utf8').match(/title:/g) || []).length;
ok(imgCount === 110, 'images.js 图片 110 张 (实际 ' + imgCount + ')');
ok(!!mm, 'BioMindmap 加载正常，思维导图数据/接口存在 (' + Object.keys(mm || {}).slice(0, 6).join(',') + ')');

console.log('\n== B1 纯追加校验（未改现有条目） ==');
const KB = sb.BioKB;
const E = KB.ENTRIES;
const oldE = E.slice(0, 228), newE = E.slice(228);
const oldWithSubject = oldE.filter(e => e.subject !== undefined || e.chapter !== undefined || e.kaoyan !== undefined).length;
console.log('  INFO 老 228 条带新字段(subject/chapter/kaoyan)的条数: ' + oldWithSubject);
ok(oldWithSubject === 0, '老 228 条未加新字段 → 未改现有条目（纯追加）');
/* 基线随批次推进：B1 新增 129 条，B2 再追加 110 条，B3 再追加 71 条 → 新增区间共 310 条 */
ok(newE.length === 310 && newE.every(e => e.subject), '新增 310 条均带 subject');
const kbSrc = fs.readFileSync(path.join(ROOT, 'js/kb.js'), 'utf8');
ok(kbSrc.indexOf('ENTRIES_EXT') >= 0, '存在既有 ENTRIES_EXT 追加锚点');
const anchorIdx = kbSrc.indexOf('ENTRIES_EXT');
console.log('  INFO ENTRIES_EXT 首次出现于第 ' + kbSrc.slice(0, anchorIdx).split('\n').length + ' 行');
// QUIZ_BANK 老题未加新字段
const Q = KB.QUIZ_BANK;
const oldQ = Q.slice(0, 241), newQ = Q.slice(241);
const oldRawNewField = oldQ.filter(q => q.syllabus || q.subject || q.subtype).length;
console.log('  INFO 老 241 题带 syllabus/subject/subtype(原始字段) 的条数: ' + oldRawNewField);
ok(oldRawNewField === 0, '老 241 题原始数据未加 B5 新字段（纯追加）');
/* 基线随批次推进：B5、B6、B7 各追加 120 题 → 新增区间共 360 题 */
ok(newQ.length === 360, '新增 360 题 (B5/B6/B7 各 120，实际 ' + newQ.length + ')');

console.log('\n== CSS：新增类与变量 ==');
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
const kyDef = new Set();
let m; const reKy = /\.(ky-[a-z0-9-]+)/g;
while ((m = reKy.exec(css))) kyDef.add(m[1]);
console.log('  INFO CSS 定义 .ky-* 类 ' + kyDef.size + ' 个');
ok(kyDef.size >= 30, 'CSS .ky-* 类数量充足 (实际 ' + kyDef.size + ')');
const kyJs = new Set();
const attrOnly = new Set(['ky-role', 'ky-value', 'ky-psub', 'ky-text']);
const kySrc = fs.readFileSync(path.join(ROOT, 'js/kaoyan.js'), 'utf8');
const reJs = /(?:^|[^\w-])(ky-[a-z0-9-]+)/g; // 排除 data-ky-* 这类属性名
while ((m = reJs.exec(kySrc))) kyJs.add(m[1]);
attrOnly.forEach(a => kyJs.delete(a));
// data-ky-* 只是自定义属性，不是样式类，单独确认它们不作为 class 使用
const asClass = /class="[^"]*\bky-(role|value|psub|text)\b/.test(kySrc);
ok(!asClass, 'data-ky-* 仅作自定义属性使用，未当样式类');
const undef = [...kyJs].filter(c => !kyDef.has(c));
console.log('  INFO JS 使用 .ky-* 类 ' + kyJs.size + ' 个；CSS 未定义: ' + (undef.length ? undef.join(',') : '无'));
ok(undef.length === 0, 'JS 使用的 ky-* 类均在 CSS 中有定义');
// qz-* 类
['qz-banner', 'qz-chips', 'qz-chip', 'qz-chip-src', 'qz-chip-sub', 'qz-chip-point', 'qz-note'].forEach(c => {
  ok(css.indexOf('.' + c) >= 0, 'CSS 定义 .' + c);
});
// 新增段硬编码颜色
const start = css.indexOf('十四、考研专区');
const seg = css.slice(start > 0 ? start : css.length - 3000);
const hard = seg.match(/#[0-9a-fA-F]{3,6}\b|rgb\(|hsl\(/g) || [];
ok(hard.length === 0, '新增 CSS 段零硬编码颜色 (' + hard.length + ' 处)');
const varUse = (seg.match(/var\(--/g) || []).length;
ok(varUse > 50, '新增 CSS 段大量使用 CSS 变量 (' + varUse + ' 处)');

console.log('\n== 关键契约回归 ==');
const need = ['BioKB', 'BioChat', 'BioStream', 'BioMindmap', 'BioImages', 'BioMol3D', 'BioQuiz', 'BioNotes',
  'BioExport', 'BioReport', 'BioKeywords', 'BioVideos', 'BioStore', 'BioTheme', 'BioUI'];
const miss2 = need.filter(n => !sb[n]);
ok(miss2.length === 0, '15 个既有模块导出完好 (缺: ' + miss2.join(',') + ')');
const fnOk = ['retrieve', 'buildLocalAnswer', 'getQA', 'getCats', 'getSuggest', 'getQuizBank', 'judgeQuiz', 'getQuizById']
  .every(f => typeof KB[f] === 'function');
ok(fnOk, 'BioKB 核心函数未丢失');
ok(typeof KB.buildMockPaper === 'function', 'buildMockPaper（组卷）存在');
let mpErr = null, mp = null;
try { mp = KB.buildMockPaper ? KB.buildMockPaper(null, 10) : null; } catch (e) { mpErr = e; }
ok(!mpErr, 'buildMockPaper 组卷无异常' + (mpErr ? ' :: ' + mpErr.message : ''));
console.log('  INFO 组卷返回题数: ' + (mp && mp.length !== undefined ? mp.length : JSON.stringify(mp).slice(0, 40)));

console.log('\n==== 小结: PASS ' + pass + ' / FAIL ' + fail + ' ====');
process.exit(fail ? 1 : 0);
