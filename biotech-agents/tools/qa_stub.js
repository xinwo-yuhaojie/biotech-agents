/* QA stub: load browser IIFE modules in a Node vm sandbox with window defined */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function makeSandbox() {
  const listeners = {};
  const sandbox = {
    console: console,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval,
    Math: Math,
    Date: Date,
    JSON: JSON,
    localStorage: {
      _d: {},
      getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
      setItem(k, v) { this._d[k] = String(v); },
      removeItem(k) { delete this._d[k]; },
      clear() { this._d = {}; }
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;
  const doc = {
    addEventListener() {}, removeEventListener() {},
    createElement() { return mkEl(); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getElementById() { return null; },
    body: null,
    documentElement: { style: {}, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } }
  };
  sandbox.document = doc;
  sandbox.addEventListener = () => {};
  sandbox.navigator = { userAgent: 'node' };
  sandbox.location = { hash: '', href: '' };
  sandbox.fetch = () => Promise.reject(new Error('no net'));
  vm.createContext(sandbox);
  return sandbox;
}

function mkEl() {
  const el = {
    tagName: 'DIV', innerHTML: '', textContent: '', className: '', id: '',
    style: {}, dataset: {}, children: [], attrs: {},
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); }, contains(c) { return this._s.has(c); } },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    focus() {}, click() {}, remove() {}, insertAdjacentHTML() {}, scrollIntoView() {}
  };
  return el;
}

function load(file, sandbox, name) {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  try {
    vm.runInContext(code, sandbox, { filename: file, timeout: 20000 });
    return { ok: true };
  } catch (e) {
    return { ok: false, err: e, name: name };
  }
}

module.exports = { makeSandbox, load, mkEl, ROOT };
