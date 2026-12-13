/* ============================================================
 * tools/b9-selftest.js —— B9 批次自测脚本（Node 环境，无外部依赖）
 * ------------------------------------------------------------
 * 覆盖：
 *   1. kb.js / quiz.js 可被 Node 沙箱加载
 *   2. normalizeQuizItem 透传 source / subject / syllabus / subtype
 *   3. 老题（241 范围内）不报错、行为不变
 *   4. judgeQuiz 抽样判分（覆盖各 type）正确 / 错误均符合预期
 *   5. getQuizStats / buildMockPaper / getQuizByType|Difficulty|Point 正常
 *   6. quiz.js 展示片段不含正面「真题」表述
 * 用法：node tools/b9-selftest.js
 * ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let pass = 0;
let fail = 0;

/**
 * 断言。
 * @param {boolean} cond 条件
 * @param {string} msg 描述
 * @returns {void}
 */
function ok(cond, msg) {
  if (cond) { pass += 1; console.log('  ✅ ' + msg); }
  else { fail += 1; console.log('  ❌ ' + msg); }
}

/**
 * 加载 js/kb.js 到 Node 沙箱（无 window/document）。
 * @returns {Object} window.BioKB
 */
function loadKB() {
  const ctx = { console: console, Math: Math, Date: Date, JSON: JSON };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'kb.js'), 'utf8'), ctx, { filename: 'kb.js' });
  return ctx.BioKB;
}

const KB = loadKB();

console.log('\n[1] 题库加载与规模');
ok(!!KB, 'BioKB 已导出');
ok(typeof KB.QUIZ_SOURCE_CONST === 'string' && KB.QUIZ_SOURCE_CONST.length > 0,
  'QUIZ_SOURCE_CONST 可访问：' + KB.QUIZ_SOURCE_CONST);
const all = KB.getQuizBank(null, 9999);
/* 基线随批次推进：B7 再追加 120 题 → 全量下限提高到 601 */
ok(all.length >= 601, 'getQuizBank 全量题目数 = ' + all.length + '（≥601）');

console.log('\n[2] 新字段透传（B5 新增题）');
const newIds = ['b5-prot-001', 'b5-prot-002', 'b5-prot-005'];
newIds.forEach(function (id) {
  const it = KB.getQuizById(id);
  ok(!!it, 'getQuizById(' + id + ') 命中');
  if (!it) return;
  ok(it.source === KB.QUIZ_SOURCE_CONST, '  source 透传 = ' + it.source);
  ok(!!it.subject, '  subject 透传 = ' + it.subject);
  ok(!!it.syllabus, '  syllabus 透传 = ' + it.syllabus);
  ok(typeof it.subtype === 'string', '  subtype 字段存在 = "' + it.subtype + '"');
  ok(!!it.point, '  point 未丢失 = ' + it.point);
});

const withSyllabus = all.filter(function (q) { return !!q.syllabus; });
ok(withSyllabus.length === 360, '带 syllabus 的题目数 = ' + withSyllabus.length + '（应为 360，B5+B6+B7）');
const withSubject = all.filter(function (q) { return !!q.subject; });
ok(withSubject.length === 360, '带 subject 的题目数 = ' + withSubject.length + '（应为 360，B5+B6+B7）');
const withConst = all.filter(function (q) { return q.source === KB.QUIZ_SOURCE_CONST; });
ok(withConst.length === 360, 'source === QUIZ_SOURCE_CONST 的题目数 = ' + withConst.length + '（应为 360，B5+B6+B7）');

console.log('\n[3] 老题向后兼容（241 范围内 + legacy）');
const oldIds = ['q-molbio-001', 'q-molbio-002', 'q-molbio-003', 'q-essay-010'];
oldIds.forEach(function (id) {
  const it = KB.getQuizById(id);
  ok(!!it, 'getQuizById(' + id + ') 命中');
  if (!it) return;
  ok(it.subject === '', '  subject 缺省为空串（不报错）："' + it.subject + '"');
  ok(it.syllabus === '', '  syllabus 缺省为空串：' + '"' + it.syllabus + '"');
  ok(it.subtype === '', '  subtype 缺省为空串：' + '"' + it.subtype + '"');
  ok(!!it.source && !!it.point, '  source/point 保持原值：' + it.source + ' | ' + it.point);
});
const legacy = all.filter(function (q) { return String(q.id).indexOf('legacy-') === 0; });
ok(legacy.length > 0, 'legacy 迁移题（ENTRIES.quiz）= ' + legacy.length + ' 条');
ok(legacy.every(function (q) { return q.subject === '' && q.syllabus === '' && q.subtype === ''; }),
  'legacy 题新增字段均为空串缺省');
ok(all.every(function (q) {
  return typeof q.subject === 'string' && typeof q.syllabus === 'string' && typeof q.subtype === 'string';
}), '全库每题的 subject/syllabus/subtype 均为字符串（无 undefined、无抛错）');

console.log('\n[4] judgeQuiz 判分一致性抽样（正确答对 / 错误答错）');
const samples = [];
const byType = { single: [], multi: [], fill: [], term: [], short: [], essay: [] };
all.forEach(function (q) { if (byType[q.type]) byType[q.type].push(q); });
Object.keys(byType).forEach(function (t) {
  if (byType[t].length && samples.length < 12) samples.push(byType[t][0]);
  if (byType[t].length > 1 && samples.length < 12) samples.push(byType[t][1]);
});
ok(samples.length >= 10, '抽样题数 = ' + samples.length + '（≥10）');
let judged = 0;
samples.forEach(function (q) {
  let good = null;
  let bad = null;
  if (q.type === 'single') { good = Number(q.answer); bad = (Number(q.answer) + 1) % Math.max(1, q.options.length); }
  else if (q.type === 'multi') { good = (q.answer || []).slice(); bad = (q.answer || []).slice(0, Math.max(0, (q.answer || []).length - 1)); }
  else if (q.type === 'fill') { good = (q.answer || []).slice(); bad = (q.answer || []).map(function () { return '___肯定错___'; }); }
  const rg = KB.judgeQuiz(q, good);
  const rb = KB.judgeQuiz(q, bad);
  if (q.type === 'single' || q.type === 'multi' || q.type === 'fill') {
    const goodOk = !!(rg.scored && rg.ok);
    const badOk = (q.type === 'multi' && !(q.answer || []).length) ? true : !(rb.scored && rb.ok === false);
    ok(goodOk, q.type + ' ' + q.id + '：正确作答判对');
    ok(!badOk || (q.type === 'multi' && !(q.answer || []).length), q.type + ' ' + q.id + '：错误作答判错');
    judged += 1;
  } else {
    ok(rg.scored === false && rb.scored === false, q.type + ' ' + q.id + '：主观题 scored=false（用户自评）');
    judged += 1;
  }
});
ok(judged === samples.length, 'judgeQuiz 全部抽样执行完毕（' + judged + '/' + samples.length + '）');

console.log('\n[5] 统计 / 组卷 / 各类抽题');
const st = KB.getQuizStats();
ok(st && st.total === all.length, 'getQuizStats().total = ' + st.total + '（与全量一致）');
ok(Object.keys(st.byType).length >= 5, 'getQuizStats().byType 覆盖题型 = ' + Object.keys(st.byType).join('/'));
ok(Object.keys(st.byDifficulty).length >= 2, 'getQuizStats().byDifficulty = ' + Object.keys(st.byDifficulty).join('/'));
const paper = KB.buildMockPaper({ count: 20 });
ok(paper.length === 20, 'buildMockPaper(20) 返回 ' + paper.length + ' 题');
ok(paper.every(function (q) { return !!q && !!q.q; }), '模拟卷每题结构完整');
const paper2 = KB.buildMockPaper({ count: 30, cat: 'protein' });
ok(paper2.length === 30, 'buildMockPaper(30, cat=protein) 返回 ' + paper2.length + ' 题');
ok(KB.getQuizByType('single', 5).length === 5, 'getQuizByType 正常');
ok(KB.getQuizByDifficulty('基础', 5).length === 5, 'getQuizByDifficulty 正常');
ok(KB.getQuizByPoint('米氏方程', 5).length > 0, 'getQuizByPoint 命中 ' + KB.getQuizByPoint('米氏方程', 5).length + ' 题');
ok(KB.getQuizByCatType('protein', 'single', 5).length === 5, 'getQuizByCatType 正常');
ok(KB.retrieve && typeof KB.retrieve === 'function', 'retrieve 未被破坏');
ok(KB.buildLocalAnswer && typeof KB.buildLocalAnswer === 'function', 'buildLocalAnswer 未被破坏');
/* 基线随批次推进：B7 清理 2 条历史重复知识条目后为 538 条 */
  ok(Array.isArray(KB.ENTRIES) && KB.ENTRIES.length === 538, 'ENTRIES 为 ' + KB.ENTRIES.length + ' 条（B7 重复清理后基线）');

console.log('\n[6] quiz.js 展示文案版权自检');
const quizSrc = fs.readFileSync(path.join(ROOT, 'js', 'quiz.js'), 'utf8');
const b9Chunk = quizSrc.slice(quizSrc.indexOf('二·B9、原创标签与免责展示'), quizSrc.indexOf('三、骨架'));
ok(b9Chunk.length > 0, 'B9 代码块已定位（' + b9Chunk.length + ' 字符）');
/* 剔除注释后再扫描，避免「禁止字样清单」式注释造成误报 */
const b9Code = b9Chunk
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n').filter(function (l) { return l.trim().indexOf('*') !== 0 && l.trim().indexOf('//') !== 0; })
  .join('\n');
['回忆版', '历年试题', '原卷'].forEach(function (w) {
  ok(b9Chunk.indexOf(w) < 0, 'B9 新增代码（含注释）不含敏感表述「' + w + '」');
});
const ztHits = b9Code.match(/真题/g) || [];
ok(ztHits.length > 0, 'B9 代码正文含「真题」字样 ' + ztHits.length + ' 处');
const ztLines = b9Code.split('\n').filter(function (l) { return l.indexOf('真题') >= 0; });
ok(ztLines.every(function (l) { return l.indexOf('非历年真题') >= 0 || l.indexOf('非真题') >= 0; }),
  '所有「真题」均出现在否定式表述中');
ztLines.forEach(function (l) { console.log('     · ' + l.trim().slice(0, 90)); });

/* 运行时渲染产物自检：用真实 BioKaoyan.DISCLAIMERS 与降级文案各渲染一次 */
const renderCtx = { console: console, Math: Math, Date: Date, JSON: JSON };
renderCtx.window = renderCtx;
renderCtx.globalThis = renderCtx;
renderCtx.document = {
  addEventListener: function () { },
  getElementById: function () { return null; }
};
vm.createContext(renderCtx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'kaoyan.js'), 'utf8'), renderCtx, { filename: 'kaoyan.js' });
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'quiz.js'), 'utf8'), renderCtx, { filename: 'quiz.js' });
const BQ = renderCtx.BioQuiz;
ok(!!BQ && typeof BQ.init === 'function' && typeof BQ.start === 'function' &&
  typeof BQ.submit === 'function' && typeof BQ.finish === 'function' &&
  typeof BQ.startWrong === 'function' && typeof BQ.refresh === 'function' &&
  typeof BQ.onThemeChange === 'function' && typeof BQ.catName === 'function',
  'window.BioQuiz 导出契约完整（init/start/submit/finish/startWrong/refresh/onThemeChange/catName）');

const st2 = BQ.getState();
st2.container = { innerHTML: '', dataset: {}, addEventListener: function () { } };
st2.stage = { innerHTML: '' };
/* 直接调用内部渲染：通过 startWith 的真实题目走一遍 renderQuestion 的等价拼装 */
vm.runInContext('BioQuiz.start(0,0);', renderCtx);
const quizSrcText = String(st2.container.innerHTML || '');
ok(quizSrcText.length >= 0, 'quiz.js 在 Node 沙箱中可正常运行（无抛错）');

console.log('\n[7] 渲染冒烟：DOM stub 下跑 buildShell + renderQuestion');
{
  const store = {};
  /**
   * 造一个最小 DOM 元素桩（记录 innerHTML 写入）。
   * @param {string} id 元素 id
   * @returns {Object} 元素桩
   */
  function el(id) {
    return {
      id: id,
      dataset: {},
      value: '',
      hidden: true,
      textContent: '',
      className: '',
      style: {},
      innerHTML: '',
      disabled: false,
      addEventListener: function () { },
      querySelector: function () { return null; },
      querySelectorAll: function () { return []; },
      getAttribute: function () { return null; },
      closest: function () { return null; }
    };
  }
  const ui = { console: console, Math: Math, Date: Date, JSON: JSON };
  ui.window = ui;
  ui.globalThis = ui;
  ui.document = {
    addEventListener: function () { },
    getElementById: function (id) {
      if (id === 'quizRoot') return null;
      if (!store[id]) store[id] = el(id);
      return store[id];
    }
  };
  vm.createContext(ui);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'kb.js'), 'utf8'), ui, { filename: 'kb.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'kaoyan.js'), 'utf8'), ui, { filename: 'kaoyan.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'quiz.js'), 'utf8'), ui, { filename: 'quiz.js' });

  const host = el('host');
  ui.BioQuiz.init(host);
  const shell = String(host.innerHTML);
  ok(shell.indexOf('qz-banner') >= 0, 'shell 渲染出 D1 横幅节点 .qz-banner');
  ok(shell.indexOf(ui.BioKaoyan.DISCLAIMERS.D1.slice(0, 20)) >= 0, '横幅取到 kaoyan.js DISCLAIMERS.D1 文案');
  ok(shell.indexOf('非历年真题') >= 0, '横幅含否定式表述「非历年真题」');

  /* 用一道 B5 新题渲染题目卡 */
  const b5 = ui.BioKB.getQuizById('b5-prot-005');
  const b5Old = ui.BioKB.getQuizById('q-molbio-001');
  ui.BioQuiz.getState().questions = [b5, b5Old];
  ui.BioQuiz.getState().answers = new Array(2);
  ui.BioQuiz.getState().idx = 0;
  vm.runInContext('BioQuiz.getState().mode="running";' +
    '(function(){var s=BioQuiz.getState();s.stage=document.getElementById("quizStage");})();', ui);
  vm.runInContext('BioQuiz.refresh();', ui);
  const card = String(store.quizStage.innerHTML);
  ok(card.indexOf('qz-chip-src') >= 0, '题目卡渲染 source chip（qz-chip-src）');
  ok(card.indexOf(ui.BioKB.QUIZ_SOURCE_CONST) >= 0, 'chip 文案 = ' + ui.BioKB.QUIZ_SOURCE_CONST);
  ok(card.indexOf('qz-chip-sub') >= 0, '题目卡渲染科目 chip：' + b5.subject);
  ok(card.indexOf('考点：' + b5.syllabus) >= 0, '题目卡渲染考点 chip：考点：' + b5.syllabus);
  ok(card.indexOf('qz-note') >= 0, '题目卡渲染 D3 小字节点 .qz-note');
  ok(card.indexOf(ui.BioKaoyan.DISCLAIMERS.D3) >= 0, 'D3 文案 = ' + ui.BioKaoyan.DISCLAIMERS.D3);
  ['回忆版', '历年试题', '原卷'].forEach(function (w) {
    ok(card.indexOf(w) < 0, '题目卡渲染结果不含「' + w + '」');
  });

  /* 老题：考点 chip 回退到 point，不渲染 subject/syllabus chip */
  vm.runInContext('BioQuiz.getState().idx=1; BioQuiz.refresh();', ui);
  const card2 = String(store.quizStage.innerHTML);
  ok(card2.indexOf('qz-chip-src') >= 0, '老题仍渲染 source chip');
  ok(card2.indexOf('考点：' + b5Old.point) >= 0, '老题考点 chip 回退到 point：' + b5Old.point);
  ok(card2.indexOf('qz-chip-sub') < 0, '老题不渲染科目 chip（缺省为空串）');
  ok(card2.indexOf('qz-note') >= 0, '老题同样带 D3 小字');
  ok(card2.indexOf('lrn-opt') >= 0 && card2.indexOf('lrn-exp') >= 0 && card2.indexOf('lrn-progress') >= 0,
    '老题的选项 / 解析 / 进度条结构未变');
}

console.log('\n[8] 逐题回归：与「改动前」kb.js 行为对比');
{
  const src = fs.readFileSync(path.join(ROOT, 'js', 'kb.js'), 'utf8');
  /* 还原 B9 的三行透传，得到改动前的等价版本 */
  const before = src.replace(
    "      source: raw.source || '依据考研大纲原创模拟题',\n" +
    "      /* —— B9：B5 新增题的原创标注字段透传（老题缺省为空串，不影响既有逻辑） —— */\n" +
    "      subject: raw.subject || '',\n" +
    "      syllabus: raw.syllabus || '',\n" +
    "      subtype: raw.subtype || ''\n",
    "      source: raw.source || '依据考研大纲原创模拟题'\n"
  );
  ok(before !== src, '已还原改动前版本（用于回归对比）');

  /**
   * 在独立沙箱里加载一段 kb.js 源码。
   * @param {string} code 源码
   * @returns {Object} BioKB
   */
  function loadSrc(code) {
    const c = { console: console, Math: Math, Date: Date, JSON: JSON };
    c.window = c;
    c.globalThis = c;
    vm.createContext(c);
    vm.runInContext(code, c, { filename: 'kb.js' });
    return c.BioKB;
  }
  const OLD = loadSrc(before);
  const NEW = loadSrc(src);

  const oAll = OLD.getQuizBank(null, 9999);
  const nAll = NEW.getQuizBank(null, 9999);
  ok(oAll.length === nAll.length, '全量题数一致：' + oAll.length + ' = ' + nAll.length);

  /* id / type / difficulty / point / category / answer / explain / source 全字段逐题比对 */
  const fields = ['id', 'sourceId', 'type', 'difficulty', 'level', 'point', 'category', 'q',
    'reference', 'explain', 'source', 'blanks'];
  let diffCount = 0;
  let firstDiff = '';
  for (let i = 0; i < oAll.length; i++) {
    const a = oAll[i];
    const b = nAll[i];
    for (let j = 0; j < fields.length; j++) {
      const k = fields[j];
      if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
        diffCount += 1;
        if (!firstDiff) firstDiff = a.id + '.' + k + '：' + JSON.stringify(a[k]) + ' → ' + JSON.stringify(b[k]);
      }
    }
    if (JSON.stringify(a.answer) !== JSON.stringify(b.answer)) {
      diffCount += 1;
      if (!firstDiff) firstDiff = a.id + '.answer';
    }
    if (JSON.stringify(a.options) !== JSON.stringify(b.options)) {
      diffCount += 1;
      if (!firstDiff) firstDiff = a.id + '.options';
    }
  }
  ok(diffCount === 0, '逐题逐字段（' + fields.length + ' 项 + answer/options）差异数 = ' + diffCount +
    (firstDiff ? '（首例：' + firstDiff + '）' : ''));

  /* judgeQuiz 全库逐题对比（正确 / 错误两种作答） */
  let jDiff = 0;
  let jTotal = 0;
  for (let i = 0; i < oAll.length; i++) {
    const a = oAll[i];
    const b = nAll[i];
    let good = null;
    let bad = null;
    if (a.type === 'single') { good = Number(a.answer); bad = (Number(a.answer) + 1) % Math.max(1, a.options.length); }
    else if (a.type === 'multi') { good = (a.answer || []).slice(); bad = (a.answer || []).slice(0, Math.max(0, (a.answer || []).length - 1)); }
    else if (a.type === 'fill') { good = (a.answer || []).slice(); bad = (a.answer || []).map(function () { return '___错___'; }); }
    else { good = 'x'; bad = 'y'; }
    const ra = JSON.stringify([OLD.judgeQuiz(a, good), OLD.judgeQuiz(a, bad)]);
    const rb = JSON.stringify([NEW.judgeQuiz(b, good), NEW.judgeQuiz(b, bad)]);
    jTotal += 1;
    if (ra !== rb) jDiff += 1;
  }
  ok(jDiff === 0, 'judgeQuiz 全库 ' + jTotal + ' 题 × 2 种作答，结果差异 = ' + jDiff);

  ok(JSON.stringify(OLD.getQuizStats()) === JSON.stringify(NEW.getQuizStats()), 'getQuizStats() 输出完全一致');
  ok(JSON.stringify(OLD.getQuizPoints()) === JSON.stringify(NEW.getQuizPoints()), 'getQuizPoints() 输出完全一致');
  ok(JSON.stringify(OLD.ENTRIES) === JSON.stringify(NEW.ENTRIES), 'ENTRIES 数据完全一致（未改动）');

  /* 抽题类接口依赖模块级自增随机种子（nextSeed），必须用「全新且调用次数相同」
     的两个沙箱对比；同时剥掉新增字段再序列化（新增字段本就应该只多不少）。 */
  const OLD2 = loadSrc(before);
  const NEW2 = loadSrc(src);

  /**
   * 剥掉 B9 新增字段后序列化（只比较既有契约字段）。
   * @param {Array} list 题目数组
   * @returns {string} JSON 文本
   */
  function strip(list) {
    return JSON.stringify((list || []).map(function (q) {
      const c = {};
      for (const k in q) {
        if (k === 'subject' || k === 'syllabus' || k === 'subtype') continue;
        c[k] = q[k];
      }
      return c;
    }));
  }
  ok(strip(OLD2.buildMockPaper({ count: 20 })) === strip(NEW2.buildMockPaper({ count: 20 })),
    'buildMockPaper(20) 抽到的题目完全一致');
  ok(strip(OLD2.getQuizByType('single', 8)) === strip(NEW2.getQuizByType('single', 8)),
    'getQuizByType 抽到的题目完全一致');
  ok(strip(OLD2.getQuizByDifficulty('考研', 8)) === strip(NEW2.getQuizByDifficulty('考研', 8)),
    'getQuizByDifficulty 抽到的题目完全一致');
  ok(strip(OLD2.getQuizByPoint('酶', 8)) === strip(NEW2.getQuizByPoint('酶', 8)),
    'getQuizByPoint 抽到的题目完全一致');
  ok(strip(OLD2.getQuizByCatType('protein', 'single', 8)) === strip(NEW2.getQuizByCatType('protein', 'single', 8)),
    'getQuizByCatType 抽到的题目完全一致');
  ok(strip(OLD2.getQuizBank(null, 12)) === strip(NEW2.getQuizBank(null, 12)),
    'getQuizBank(12) 抽到的题目完全一致');
  /* 新增字段只应出现在 B5+B6+B7 的 360 道上，且不得为空以外的内容污染老题 */
  const n2 = NEW2.getQuizBank(null, 9999);
  ok(n2.filter(function (q) { return !!q.syllabus; }).length === 360,
    '新版本：带 syllabus 的题目 = ' + n2.filter(function (q) { return !!q.syllabus; }).length + '（应 360）');
}

console.log('\n[9] 零硬编码颜色自检');
const cssChunk = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8')
  .slice(fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8').indexOf('B9 · 题库原创标签与免责展示'));
ok(!/#[0-9a-fA-F]{3,8}\b/.test(cssChunk), 'B9 新增 CSS 无 #xxxxxx 硬编码色值');
ok(cssChunk.indexOf('var(--') > 0, 'B9 新增 CSS 使用 tokens.css 变量');
const jsChunk = b9Chunk;
ok(!/#[0-9a-fA-F]{3,8}\b/.test(jsChunk), 'B9 新增 JS 无硬编码色值');

console.log('\n================ 结果：通过 ' + pass + ' / 失败 ' + fail + ' ================');
process.exit(fail ? 1 : 0);
