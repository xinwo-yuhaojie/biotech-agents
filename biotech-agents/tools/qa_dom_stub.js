/* QA stub: 极简 DOM（从 index.html 抽取 id / subtab / subpanel / nav-link），够跑 app.js 路由与 quiz.js 渲染 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

/** 全局 id 注册表（模拟文档内 id 唯一性：任意元素上 querySelector('#id') 都能命中同一节点） */
let REG = null;

/** 全局记录所有 innerHTML 赋值，便于断言渲染产物 */
const htmlLog = [];

function El(tag, id) {
  const self = {
    tagName: (tag || 'div').toUpperCase(),
    id: id || '',
    _html: '',
    className: '',
    style: {},
    dataset: {},
    attrs: {},
    children: [],
    handlers: {},
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, on) { if (on === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else { on ? this._s.add(c) : this._s.delete(c); } },
      contains(c) { return this._s.has(c); }
    }
  };
  self.setAttribute = (k, v) => { self.attrs[k] = String(v); if (k === 'class') self.className = String(v); };
  self.getAttribute = k => (k in self.attrs ? self.attrs[k] : null);
  self.removeAttribute = k => { delete self.attrs[k]; };
  self.appendChild = c => { self.children.push(c); return c; };
  self.removeChild = c => { self.children = self.children.filter(x => x !== c); return c; };
  self.remove = () => {};
  self.addEventListener = (t, fn) => { (self.handlers[t] = self.handlers[t] || []).push(fn); };
  self.removeEventListener = () => {};
  self.dispatch = (t, ev) => { (self.handlers[t] || []).forEach(f => f(ev || {})); };
  self.focus = () => {}; self.click = () => self.dispatch('click', { target: self, preventDefault() {} });
  self.scrollIntoView = () => {};
  self.insertAdjacentHTML = () => {};
  self.closest = () => null;
  self.matches = () => false;
  self.getBoundingClientRect = () => ({ top: 0, left: 0, width: 800, height: 600, right: 800, bottom: 600 });
  // querySelector：对 '#id' 自动补建子元素（模块靠它拿骨架内的 #quizBar / #quizStage 等）
  self.querySelector = sel => {
    const m = String(sel || '').match(/^#([\w-]+)$/);
    if (m) {
      const k = m[1];
      if (REG && REG[k]) return REG[k];
      if (!self._kids) self._kids = {};
      if (!self._kids[k]) self._kids[k] = El('div', k);
      return self._kids[k];
    }
    const c = String(sel || '').match(/^\.([\w-]+)$/);
    if (c) {
      if (!self._kidsCls) self._kidsCls = {};
      if (!self._kidsCls[c[1]]) self._kidsCls[c[1]] = El('div');
      return self._kidsCls[c[1]];
    }
    return null;
  };
  self.querySelectorAll = sel => {
    const c = String(sel || '').match(/\.([\w-]+)$/);
    if (c) return self._cls ? [self._cls[c[1]]].filter(Boolean) : [];
    return [];
  };
  Object.defineProperty(self, 'innerHTML', {
    get() { return self._html; },
    set(v) {
      self._html = String(v);
      htmlLog.push({ id: self.id, html: self._html });
      // 模拟真实 DOM：innerHTML 写入后其中的 id 变为文档内可查询节点
      if (REG) {
        const re = /\bid="([\w-]+)"/g; let mm;
        while ((mm = re.exec(self._html))) {
          if (!REG[mm[1]]) REG[mm[1]] = El('div', mm[1]);
        }
      }
    }
  });
  Object.defineProperty(self, 'textContent', {
    get() { return self._text || ''; },
    set(v) { self._text = String(v); }
  });
  return self;
}

function buildSandbox(indexHtmlPath) {
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const ids = new Set();
  let m; const reId = /\bid="([\w-]+)"/g;
  while ((m = reId.exec(html))) ids.add(m[1]);

  const byId = {};
  ids.forEach(i => { byId[i] = El('div', i); });
  REG = byId;

  // subtabs: <a class="subtab ..." href="#learning/xxx" data-sub="xxx">
  const subtabs = [];
  const reTab = /<a[^>]*class="subtab[^"]*"[^>]*data-sub="([\w-]+)"[^>]*>/g;
  while ((m = reTab.exec(html))) {
    const e = El('a'); e.attrs['data-sub'] = m[1]; subtabs.push(e);
  }
  // subpanels: <div class="subpanel ..." id="learning-xxx" data-sub="xxx">
  const subpanels = [];
  const rePanel = /<div[^>]*class="subpanel[^"]*"[^>]*id="([\w-]+)"[^>]*data-sub="([\w-]+)"[^>]*>/g;
  while ((m = rePanel.exec(html))) {
    const e = El('div', m[1]); e.attrs['data-sub'] = m[2]; subpanels.push(e);
    if (byId[m[1]]) { byId[m[1]].attrs['data-sub'] = m[2]; }
  }
  // nav links
  const navs = [];
  const reNav = /<a[^>]*data-view="([\w-]+)"[^>]*>/g;
  while ((m = reNav.exec(html))) { const e = El('a'); e.attrs['data-view'] = m[1]; navs.push(e); }

  const doc = {
    _byId: byId, _subtabs: subtabs, _subpanels: subpanels, _navs: navs,
    getElementById(id) { return byId[id] || null; },
    querySelector(sel) {
      const m2 = String(sel || '').match(/^#([\w-]+)$/);
      if (m2) return byId[m2[1]] || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.nav-links a') return navs;
      if (sel === '#learningTabs .subtab') return subtabs;
      if (sel === '#view-learning .subpanel') return subpanels;
      return [];
    },
    createElement(t) { const e = El(t); e.ownerDocument = doc; return e; },
    createTextNode(t) { return { text: t }; },
    addEventListener() {}, removeEventListener() {},
    body: El('body'), documentElement: El('html'),
    head: El('head'), title: '', readyState: 'complete',
    activeElement: null,
    dispatch() {}
  };
  Object.keys(byId).forEach(k => { byId[k].ownerDocument = doc; });
  ids.forEach(i => { byId[i].ownerDocument = doc; });

  const hashState = { value: '' };
  const winHandlers = {};
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, Math, Date, JSON,
    encodeURIComponent, decodeURIComponent, isNaN, parseInt, parseFloat, RegExp, Error, Promise,
    Intl, Array, Object, String, Number, Boolean, Map, Set, Symbol,
    document: doc,
    localStorage: {
      _d: {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
      setItem(k, v) { this._d[k] = String(v); },
      removeItem(k) { delete this._d[k]; }, clear() { this._d = {}; }
    },
    navigator: { userAgent: 'node-stub', clipboard: { writeText() { return Promise.resolve(); } } },
    alert() {}, confirm() { return true; }, prompt() { return ''; },
    scrollTo() {}, scrollBy() {},
    fetch: () => Promise.reject(new Error('no net')),
    addEventListener(t, fn) { (winHandlers[t] = winHandlers[t] || []).push(fn); },
    removeEventListener() {},
    dispatchWin(t, ev) { (winHandlers[t] || []).forEach(f => f(ev || {})); },
    _winHandlers: winHandlers,
    requestAnimationFrame(fn) { try { fn(0); } catch (e) {} return 0; },
    cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    _hashState: hashState,
    getComputedStyle: () => ({ getPropertyValue: () => '' })
  };
  Object.defineProperty(sandbox, 'location', {
    get() { return { get hash() { return hashState.value; }, set hash(v) { hashState.value = String(v); sandbox.dispatchWin('hashchange', {}); }, href: '', protocol: 'https:', host: 'x' }; }
  });
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
  sandbox.top = sandbox; sandbox.parent = sandbox;
  vm.createContext(sandbox);
  return { sandbox, doc, byId, subtabs, subpanels, navs, hashState };
}

function load(file, sandbox) {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  try { vm.runInContext(code, sandbox, { filename: file, timeout: 30000 }); return { ok: true }; }
  catch (e) { return { ok: false, err: e }; }
}

/** 从 index.html 抽取 <script src> 顺序 */
function scriptOrder(indexHtmlPath) {
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const out = []; const re = /<script\s+src="([^"]+)"/g; let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out;
}

module.exports = { buildSandbox, load, scriptOrder, htmlLog, El, ROOT };
