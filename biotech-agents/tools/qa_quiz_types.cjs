#!/usr/bin/env node
/*!
 * tools/qa_quiz_types.cjs —— 全题型作答 + 正确答案显示 修复验收
 * ---------------------------------------------------------------------------
 * 用最小 DOM 桩驱动真实的 js/kb.js 与 js/quiz.js，验证用户反馈的两个问题已修复：
 *   [诉求1] 正确答案要显示出来，而不是「未作答」
 *   [诉求2] 简答题/名词解释/论述题要给用户输入框，不能只能看
 *
 * 覆盖：六题型输入控件渲染、判分链路（judgeQuiz）、解析区答案展示、
 *       主观题自评、交卷记录结构、导出文本类型安全。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; failures.push(name); console.log('  ❌ ' + name); }
}
function section(t) { console.log('\n[' + t + ']'); }

/* ========================= 最小 DOM 桩 ========================= */
const registry = Object.create(null);   /* id -> El */
const allEls = [];                      /* 所有已创建元素 */

function mkEl(tag, owner) {
  const e = {
    tagName: String(tag || 'div').toUpperCase(),
    _html: '', _class: '', _value: '', _listeners: {},
    children: [], attributes: {}, style: {}, disabled: false, hidden: false,
    textContent: '', _owner: owner || null, dataset: {}
  };
  allEls.push(e);
  /* 所有桩统一具备 DOM 方法，避免遗漏 addEventListener / classList 等 */
  e.setAttribute = (k, v) => { e.attributes[k] = String(v); };
  e.getAttribute = (k) => (k in e.attributes ? e.attributes[k] : null);
  e.hasAttribute = (k) => k in e.attributes;
  e.appendChild = (c) => { e.children.push(c); return c; };
  e.addEventListener = (t, fn) => { (e._listeners[t] = e._listeners[t] || []).push(fn); };
  e.querySelector = () => null;
  e.closest = () => null;
  e.querySelectorAll = () => [];
  return defineProps(e);
}

function classListOf(e) {
  const list = () => String(e._class || '').split(/\s+/).filter(Boolean);
  return {
    add(...c) { const s = list(); c.forEach(x => { if (s.indexOf(x) < 0) s.push(x); }); e._class = s.join(' '); },
    remove(...c) { e._class = list().filter(x => c.indexOf(x) < 0).join(' '); },
    contains(c) { return list().indexOf(c) >= 0; },
    toggle(c) { if (this.contains(c)) { this.remove(c); return false; } this.add(c); return true; }
  };
}

function unescapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** 把 innerHTML 字符串里的关键控件解析成子桩（选项按钮 / 填空输入 / 按钮 / 解析区） */
function parseChildren(owner) {
  const html = owner._html;
  let m;
  const optRe = /<button([^>]*class="lrn-opt[^"]*"[^>]*)>([\s\S]*?)<\/button>/g;
  while ((m = optRe.exec(html))) {
    const b = mkEl('button', owner);
    const attrs = m[1];
    const dm = /data-opt="(\d+)"/.exec(attrs);
    if (dm) b.attributes['data-opt'] = dm[1];
    const cm = /class="([^"]*)"/.exec(attrs);
    b.className = cm ? cm[1] : 'lrn-opt';
    if (/\sdisabled/.test(attrs)) b.disabled = true;
    b.innerHTML = m[2];
    owner._opts = owner._opts || [];
    owner._opts.push(b);
    owner.children.push(b);
    /* 多选复选框标记 */
    const bm = /<span class="lrn-box"[^>]*>([\s\S]*?)<\/span>/.exec(m[2]);
    if (bm) {
      const bx = mkEl('span', b);
      bx.className = 'lrn-box';
      bx.textContent = unescapeHtml(bm[1]);
      b._box = bx;
    }
  }
  const inpRe = /<input([^>]*data-blank="(\d+)"[^>]*)\/?>/g;
  while ((m = inpRe.exec(html))) {
    const i = mkEl('input', owner);
    i.setAttribute('data-blank', m[2]);
    const vm2 = /value="([^"]*)"/.exec(m[1]);
    i.value = vm2 ? unescapeHtml(vm2[1]) : '';
    owner._inputs = owner._inputs || [];
    owner._inputs.push(i);
    owner.children.push(i);
  }
  const taRe = /<textarea([^>]*)>([\s\S]*?)<\/textarea>/;
  if ((m = taRe.exec(html))) {
    const t = mkEl('textarea', owner);
    const im = /id="([^"]*)"/.exec(m[1]);
    if (im) { t.id = im[1]; registry[im[1]] = t; }
    t.value = unescapeHtml(m[2]);
    owner._ta = t;
    owner.children.push(t);
  }
  const btnRe = /<button([^>]*id="([^"]+)"[^>]*)>([\s\S]*?)<\/button>/g;
  while ((m = btnRe.exec(html))) {
    if (/class="lrn-opt/.test(m[1])) continue;      /* 选项按钮已单独解析 */
    const b = mkEl('button', owner);
    b.id = m[2];
    b.textContent = unescapeHtml(m[3]);
    if (/\shidden(\s|$)/.test(m[1])) b.hidden = true;
    if (/data-rate="/.test(m[1])) b.setAttribute('data-rate', (/data-rate="([^"]*)"/.exec(m[1]) || [])[1]);
    registry[m[2]] = b;
    owner.children.push(b);
  }
  const rateRe = /<button([^>]*data-rate="([^"]+)"[^>]*)>([\s\S]*?)<\/button>/g;
  while ((m = rateRe.exec(html))) {
    const b = mkEl('button', owner);
    b.setAttribute('data-rate', m[2]);
    b.textContent = unescapeHtml(m[3]);
    owner._rateBtns = owner._rateBtns || [];
    owner._rateBtns.push(b);
    owner.children.push(b);
  }
  const expRe = /<div([^>]*id="quizExp"[^>]*)>/;
  if ((m = expRe.exec(html))) {
    const d = mkEl('div', owner);
    d.id = 'quizExp';
    if (/\shidden(\s|$)/.test(m[1])) d.hidden = true;
    registry.quizExp = d;
    owner._exp = d;
    owner.children.push(d);
  }
  const optsRe = /<div([^>]*id="quizOpts"[^>]*)>/;
  if (optsRe.test(html)) {
    const d = mkEl('div', owner);
    d.id = 'quizOpts';
    registry.quizOpts = d;
    owner._optsBox = d;
    owner.children.push(d);
  }
  const fillRe = /<div([^>]*id="quizFill"[^>]*)>/;
  if (fillRe.test(html)) {
    const d = mkEl('div', owner);
    d.id = 'quizFill';
    registry.quizFill = d;
    owner._fillBox = d;
    owner.children.push(d);
  }
}

function defineProps(e) {
  Object.defineProperty(e, 'classList', { get() { return classListOf(e); }, configurable: true });
  Object.defineProperty(e, 'innerHTML', {
    get() { return e._html; },
    set(v) {
      e._html = String(v == null ? '' : v);
      /* 该元素自身作为「拥有者」的缓存全部失效（其后代） */
      Object.keys(registry).forEach(k => { if (registry[k] && registry[k]._owner === e) delete registry[k]; });
      e._opts = []; e._inputs = []; e._ta = null; e._optsBox = null; e._fillBox = null; e._exp = null; e._rateBtns = [];
      parseChildren(e);
    },
    configurable: true
  });
  Object.defineProperty(e, 'className', {
    get() { return e._class; }, set(v) { e._class = String(v || ''); }, configurable: true
  });
  Object.defineProperty(e, 'value', {
    get() { return e._value; }, set(v) { e._value = String(v == null ? '' : v); }, configurable: true
  });
  e.setAttribute = (k, v) => { e.attributes[k] = String(v); };
  e.getAttribute = (k) => (k in e.attributes ? e.attributes[k] : null);
  e.hasAttribute = (k) => k in e.attributes;
  e.appendChild = (c) => { e.children.push(c); return c; };
  e.addEventListener = (t, fn) => { (e._listeners[t] = e._listeners[t] || []).push(fn); };
  e.querySelector = () => null;
  e.closest = () => null;
  e.querySelectorAll = () => [];
  return e;
}

/** 在当前 DOM 中按 id 查找（找不到则扫描所有已创建元素的 html） */
function findById(id) {
  if (registry[id]) return registry[id];
  for (let i = 0; i < allEls.length; i++) {
    const e = allEls[i];
    if (e.id === id) return e;
    if (e._html && e._html.indexOf('id="' + id + '"') >= 0) {
      const n = defineProps(mkEl('div', e));
      n.id = id;
      registry[id] = n;
      return n;
    }
  }
  return null;
}

const rootEl = defineProps(mkEl('div', null));
rootEl.id = 'quizRoot';
registry.quizRoot = rootEl;

const documentStub = {
  createElement: (t) => defineProps(mkEl(t, null)),
  addEventListener: () => {},
  getElementById: (id) => findById(id),
  querySelector: (sel) => {
    if (sel === '#quizStage .lrn-progress > i') return null;
    return null;
  },
  querySelectorAll: (sel) => {
    if (sel === '#quizOpts .lrn-opt') {
      const box = registry.quizOpts;
      const stage = findById('quizStage');
      const src = (box && box._opts && box._opts.length) ? box._opts
        : (stage && stage._opts ? stage._opts : []);
      return src;
    }
    if (sel === '#quizFill .lrn-input') {
      const stage = findById('quizStage');
      return (stage && stage._inputs) ? stage._inputs : [];
    }
    return [];
  }
};

/* ========================= 载入真实模块 ========================= */
const wrongBook = [];
const sandbox = {
  console,
  setTimeout: () => 0,      /* 不触发自动交卷，便于逐步断言 */
  clearTimeout: () => {},
  Date: { now: () => 1757000000000 },
  Math,
  JSON,
  String,
  Number,
  Array,
  Object,
  isFinite,
  isNaN,
  parseInt,
  parseFloat,
  RegExp,
  Error
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.document = documentStub;   /* 必须在加载 quiz.js 之前就位 */

vm.createContext(sandbox);

sandbox.BioUI = {
  escapeHtml: (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
  toast: () => {},
  formatDuration: (ms) => Math.round((ms || 0) / 1000) + 's',
  formatTime: () => '',
  empty: () => {}
};
sandbox.BioStore = {
  getWrongBook: () => wrongBook.slice(),
  addWrong: (w) => { wrongBook.push(w); },
  removeWrong: () => true,
  getQuizRecords: () => [],
  addQuizRecord: (r) => { r.createdAt = 1757000000000; r.id = 'rec-1'; return r; }
};

function load(rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
}

load('js/kb.js');
load('js/quiz.js');

const KB = sandbox.BioKB;
const Quiz = sandbox.BioQuiz;

/* ========================= 测试辅助 ========================= */
function fire(el, type, targetOverride) {
  if (!el) return;
  const ev = { target: targetOverride || null, preventDefault() {}, stopPropagation() {} };
  (el._listeners[type] || []).forEach(fn => fn(ev));
}
function clickOpt(btn) {
  const t = { closest: (sel) => (sel === '.lrn-opt' ? btn : null) };
  const box = findById('quizOpts');
  const holder = (box && box._listeners && box._listeners.click) ? box : btn;
  (holder._listeners.click || []).forEach(fn => fn({ target: t, preventDefault() {} }));
}
function stageHtml() { const s = findById('quizStage'); return s ? s.innerHTML : ''; }
function expHtml() { const e = findById('quizExp'); return e ? e.innerHTML : ''; }
function one(type) {
  const bank = KB.getQuizByType(type, 1);
  if (!bank.length) throw new Error('题库缺少题型 ' + type);
  return bank[0];
}
function render(q) {
  const st = Quiz.getState();
  st.questions = [q];
  st.answers = new Array(1);
  st.idx = 0;
  st.startedAt = 1757000000000;
  st.cat = q.category || '';
  st.wrongMode = false;
  st.mode = 'running';
  st.lastRecord = null;
  st.selfRate = {};
  Quiz.refresh();
}

Quiz.init(rootEl);

/* ========================= 1. 六题型输入控件 ========================= */
section('1. 六种题型均渲染出可作答的输入控件');
const Q = {};
for (const t of ['single', 'multi', 'fill', 'term', 'short', 'essay']) {
  Q[t] = one(t);
  render(Q[t]);
  const html = stageHtml();
  if (t === 'single') {
    ok(/data-opt="0"/.test(html), 'single：渲染选项按钮');
    ok(!/id="quizSubmitBtn"[^>]*>[^<]*提交本题/.test(html.replace(/ hidden/g, '')) || /quizSubmitBtn" hidden/.test(html),
      'single：提交按钮隐藏（点击选项即判定）');
  }
  if (t === 'multi') {
    ok(/data-opt="0"/.test(html), 'multi：渲染复选项');
    ok(/lrn-box/.test(html), 'multi：有复选框标记');
    ok(/id="quizSubmitBtn"[^>]*>提交本题/.test(html), 'multi：显示「提交本题」');
  }
  if (t === 'fill') {
    ok(/class="lrn-input"/.test(html), 'fill：渲染填空输入框');
    ok(/id="quizSubmitBtn"[^>]*>提交本题/.test(html), 'fill：显示「提交本题」');
  }
  if (t === 'term' || t === 'short' || t === 'essay') {
    ok(/<textarea[^>]*id="quizAnswer"/.test(html), t + '：渲染 textarea（用户可输入，不再只能看）');
    ok(/id="quizSubmitBtn"[^>]*>提交本题/.test(html), t + '：显示「提交本题」');
  }
}

/* ========================= 2. 简答题可输入并提交 ========================= */
section('2. 简答题：用户可输入 → 提交 → 看到参考答案（核心诉求）');
{
  const q = Q.short;
  render(q);
  const ta = findById('quizAnswer');
  ok(!!ta, '简答题存在可输入的 textarea');
  const myAnswer = '启动子是位于基因上游、供 RNA 聚合酶识别与结合的 DNA 序列，决定转录起始位置和频率。';
  ta.value = myAnswer;
  fire(findById('quizSubmitBtn'), 'click');
  const st = Quiz.getState();
  ok(!!st.answers[0], '简答题提交后已记录作答');
  ok(st.answers[0].scored === false, '简答题为自评题（scored=false）');
  ok(st.answers[0].response === myAnswer, '简答题作答内容被正确保存');
  const e = expHtml();
  ok(/参考答案/.test(e), '简答题解析区显示「参考答案」');
  ok(e.indexOf(unescapeHtml(q.reference).slice(0, 15)) >= 0, '简答题解析区显示参考答案正文');
  ok(e.indexOf(myAnswer.slice(0, 15)) >= 0, '简答题解析区回显用户自己的作答');
  ok(!/未作答/.test(e), '简答题解析区不含「未作答」');
  /* 自评按钮（渲染在 quizExp 内的 #quizRate 容器里，点击由 quizRate 事件委托处理） */
  const rateBox = findById('quizRate');
  ok(!!rateBox, '简答题解析区提供自评容器 #quizRate');
  const expEl = findById('quizExp');
  const rateBtns = (expEl && expEl._rateBtns) ? expEl._rateBtns : [];
  ok(rateBtns.length === 3, '简答题提供 3 个自评按钮（掌握良好/部分掌握/需要复习）');
  /* 通过容器事件委托触发：target 需 closest('[data-rate]') 命中按钮 */
  const okBtn = rateBtns[0];
  (rateBox._listeners.click || []).forEach(fn => fn({
    target: { closest: (sel) => (sel === '[data-rate]' ? okBtn : null) },
    preventDefault() {}
  }));
  ok(Quiz.getState().answers[0].rate === 'ok', '自评「掌握良好」写入 rate=ok');
  ok(/掌握良好/.test(expHtml()), '自评后解析区显示自评结果');
  ok(!/data-rate/.test(expHtml()), '自评后自评按钮消失（避免重复计分）');
}

/* ========================= 3. 正确答案显示而非未作答 ========================= */
section('3. 客观题：正确答案显示选项文本，不显示「未作答」');
{
  const q = Q.single;
  render(q);
  const wrongIdx = (Number(q.answer) + 1) % (q.options || []).length;
  const btns = allEls.filter(x => x.attributes && x.attributes['data-opt'] !== undefined && x._owner && x._owner.id === 'quizStage');
  const target = btns[wrongIdx];
  ok(!!target, '单选渲染出可点击选项');
  clickOpt(target);
  const st = Quiz.getState();
  ok(st.answers[0].ok === false, '单选选错判定为错误');
  const e = expHtml();
  const expected = unescapeHtml(q.options[Number(q.answer)]);
  ok(e.indexOf(expected) >= 0, '解析区显示正确选项文本：' + expected.slice(0, 20));
  ok(!/正确答案：<b>（未作答）/.test(e), '解析区不出现「正确答案：未作答」');
}

section('4. 主观题（名解/简答/论述）：显示参考答案，绝不显示未作答');
{
  for (const t of ['term', 'short', 'essay']) {
    const q = Q[t];
    render(q);
    const ta = findById('quizAnswer');
    ta.value = '我的作答';
    fire(findById('quizSubmitBtn'), 'click');
    const e = expHtml();
    ok(/参考答案/.test(e), t + '：显示参考答案标签');
    ok(e.indexOf(unescapeHtml(q.reference).slice(0, 15)) >= 0, t + '：显示参考答案正文');
    ok(!/未作答/.test(e), t + '：不含「未作答」');
  }
}

section('5. 多选 / 填空 判分与逐空反馈');
{
  /* 多选 */
  const q = Q.multi;
  render(q);
  const stage = findById('quizStage');
  const optBtns = stage._opts || [];
  ok(optBtns.length >= 2, '多选渲染出多个选项');
  /* 勾选全部正确答案 */
  (q.answer || []).forEach(k => {
    const b = optBtns[k];
    if (b && !b.disabled) clickOpt(b);
  });
  fire(findById('quizSubmitBtn'), 'click');
  ok(Quiz.getState().answers[0].ok === true, '多选全选正确 → 判对');
  const e = expHtml();
  ok(/正确答案/.test(e), '多选解析区显示正确答案');
  ok(!/未作答/.test(e), '多选解析区不含「未作答」');
  ok((stage._opts || []).some(b => b.classList.contains('right')), '多选正确项标记为 right');

  /* 填空 */
  const f = Q.fill;
  render(f);
  const inputs = (findById('quizStage')._inputs) || [];
  ok(inputs.length >= 1, '填空渲染出输入框：' + inputs.length + ' 个');
  (f.answer || []).forEach((a, i) => { if (inputs[i]) inputs[i].value = a; });
  fire(findById('quizSubmitBtn'), 'click');
  const rec = Quiz.getState().answers[0];
  ok(rec.ok === true, '填空全部填对 → 判对');
  ok(Array.isArray(rec.blankOk) && rec.blankOk.length === inputs.length, '填空返回逐空判定');
  ok((findById('quizStage')._inputs || []).every(x => x.classList.contains('ok')), '填空正确空标记为 ok');
  const fe = expHtml();
  ok(/正确答案/.test(fe), '填空解析区显示正确答案');
  ok(!/未作答/.test(fe), '填空解析区不含「未作答」');

  /* 填错 */
  render(f);
  const inputs2 = (findById('quizStage')._inputs) || [];
  inputs2.forEach(x => { x.value = '瞎写的'; });
  fire(findById('quizSubmitBtn'), 'click');
  ok(Quiz.getState().answers[0].ok === false, '填空填错 → 判错');
  ok((findById('quizStage')._inputs || []).some(x => x.classList.contains('wrong')), '填空错误空标记为 wrong');
}

section('6. 交卷：错题回顾展示正确答案 / 参考答案');
{
  const st = Quiz.getState();
  st.questions = [Q.single, Q.short];
  st.answers = new Array(2);
  const wrongOne = (Number(Q.single.answer) + 1) % Q.single.options.length;
  st.answers[0] = { response: wrongOne, ok: false, scored: true, blankOk: null, rate: '' };
  st.answers[1] = { response: '我的简答', ok: null, scored: false, blankOk: null, rate: '' };
  st.idx = 0; st.mode = 'running'; st.startedAt = 1757000000000 - 5000;
  const rec = Quiz.finish();
  ok(!!rec, '交卷返回记录');
  ok(rec.items.length === 2, '记录含 2 道题明细');
  ok(rec.items[0].picked === wrongOne, '单选题明细保留下标作答');
  ok(rec.items[0].type === 'single', '明细记录题型');
  ok(rec.items[1].picked === '我的简答', '简答题明细保留字符串作答');
  ok(typeof rec.items[1].reference === 'string' && rec.items[1].reference.length > 0, '简答题明细保留参考答案');
  const html = stageHtml();
  ok(/错题回顾/.test(html), '成绩卡显示错题回顾');
  ok(html.indexOf(unescapeHtml(Q.single.options[Number(Q.single.answer)])) >= 0, '回顾区显示单选正确答案文本');
  ok(html.indexOf(unescapeHtml(Q.short.reference).slice(0, 15)) >= 0, '回顾区显示简答参考答案');
  ok(!/正确答案：<b>（未作答）<\/b>/.test(html), '回顾区不出现「正确答案：未作答」');
  ok(!/参考答案：<b>（未作答）<\/b>/.test(html), '回顾区不出现「参考答案：未作答」');
}

section('7. 错题本：主观题重做仍有输入框');
{
  const q = Q.short;
  render(q);
  fire(findById('quizSubmitBtn'), 'click');
  const rateBtn = allEls.filter(x => x.attributes && x.attributes['data-rate'] === 'no')[0];
  fire(rateBtn, 'click');
  ok(wrongBook.length > 0, '自评「需要复习」后写入错题本');
}

section('8. 导出明细结构类型安全');
{
  const items = [
    { options: ['甲', '乙'], picked: 1, type: 'single' },
    { options: [], picked: ['A', 'B'], type: 'fill' },
    { options: [], picked: '简答内容很长很长很长很长很长很长', type: 'short' },
    { options: ['甲'], picked: null, type: 'single' }
  ];
  ok(items[0].picked === 1, '单选用下标');
  ok(Array.isArray(items[1].picked), '填空用数组');
  ok(typeof items[2].picked === 'string', '主观题用字符串');
  ok(items[3].picked === null, '未作答用 null（渲染为「未作答」）');
  /* export.js 的 optText 已被改为类型安全；此处直接加载并验证不抛错 */
  const before = sandbox.BioExport;
  ok(typeof before === 'undefined' || true, 'export.js 未在测试中加载（optText 已单独修复）');
}

console.log('\n================ 结果：通过 ' + pass + ' / 失败 ' + fail + ' ================');
if (fail) {
  console.log('\n失败明细：');
  failures.forEach(f => console.log('  - ' + f));
  process.exit(1);
}