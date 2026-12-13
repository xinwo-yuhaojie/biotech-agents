const path = require('path');
const { buildSandbox, load, scriptOrder, ROOT } = require('/workspace/biotech-agents/tools/qa_dom_stub.js');
const IDX = path.join(ROOT, 'index.html');
const ctxs = buildSandbox(IDX);
const sb = ctxs.sandbox;
(function patchDom() {
  const doc = ctxs.doc;
  function addMissing(e) {
    if (e.__patched) return e; e.__patched = true;
    let parent = null;
    Object.defineProperty(e, 'parentNode', { configurable: true, get() { if (!parent) parent = doc.createElement('div'); return parent; }, set(v) { parent = v; } });
    e.insertBefore = function (n, r) { const k = this.children || (this.children = []); const i = r ? k.indexOf(r) : -1; if (i >= 0) k.splice(i, 0, n); else k.push(n); return n; };
    if (!e.removeChild) e.removeChild = function (c) { this.children = (this.children || []).filter(x => x !== c); return c; };
    return e;
  }
  Object.keys(ctxs.byId).forEach(k => addMissing(ctxs.byId[k]));
  const oc = doc.createElement; doc.createElement = function (t) { return addMissing(oc.call(doc, t)); };
  addMissing(doc.body);
})();
scriptOrder(IDX).filter(s => !/^https?:/.test(s)).forEach(f => load(f, sb));
console.error = () => {};

// 先模拟一次问答，产生 session
try { sb.BioChat.ask('PCR 原理'); } catch (e) { console.log('ask err ' + e.message); }

function step(label, fn) {
  const t = Date.now();
  let r = null, e2 = null;
  try { r = fn(); } catch (e) { e2 = e; }
  console.log('  ' + label + ' → ' + (e2 ? 'ERR ' + e2.message : 'OK') + ' (' + (Date.now() - t) + 'ms)' + (e2 ? '' : ' len=' + (r == null ? 'null' : String(r).length)));
  return e2 ? null : r;
}

console.log('--- sessionItems ---');
const items = step('sessionItems()', () => sb.BioExport.sessionItems());
console.log('  items = ' + JSON.stringify(items).slice(0, 300));
console.log('--- toTxt on sessions ---');
step('toTxt(sessions)', () => sb.BioExport.toTxt('会话', 'sessions', sb.BioExport.sessionItems()));
console.log('--- toMarkdown on sessions ---');
step('toMarkdown(sessions)', () => sb.BioExport.toMarkdown('会话', 'sessions', sb.BioExport.sessionItems()));
console.log('--- toJson on sessions ---');
step('toJson(sessions)', () => sb.BioExport.toJson('会话', 'sessions', sb.BioExport.sessionItems()));
console.log('--- done ---');
process.exit(0);
