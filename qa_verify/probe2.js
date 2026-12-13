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
    Object.defineProperty(e, 'parentNode', {
      configurable: true,
      get() { if (!parent) parent = doc.createElement('div'); return parent; }, set(v) { parent = v; }
    });
    e.insertBefore = function (n, r) { const k = this.children || (this.children = []); const i = r ? k.indexOf(r) : -1; if (i >= 0) k.splice(i, 0, n); else k.push(n); return n; };
    if (!e.removeChild) e.removeChild = function (c) { this.children = (this.children || []).filter(x => x !== c); return c; };
    return e;
  }
  Object.keys(ctxs.byId).forEach(k => addMissing(ctxs.byId[k]));
  const oc = doc.createElement; doc.createElement = function (t) { return addMissing(oc.call(doc, t)); };
  addMissing(doc.body);
})();
scriptOrder(IDX).filter(s => !/^https?:/.test(s)).forEach(f => load(f, sb));
const realErr = console.error; console.error = () => {};

console.log('--- step: export all formats ---');
const t0 = Date.now();
try { sb.BioExport.exportNotes('md'); console.log('  exportNotes md OK'); } catch (e) { console.log('  exportNotes md ERR ' + e.message); }
console.log('  elapsed ' + (Date.now() - t0) + 'ms');
try { sb.BioExport.exportQuiz('json'); console.log('  exportQuiz json OK'); } catch (e) { console.log('  exportQuiz json ERR ' + e.message); }
try { sb.BioExport.exportSessions('txt'); console.log('  exportSessions txt OK'); } catch (e) { console.log('  exportSessions txt ERR ' + e.message); }
console.log('  total elapsed ' + (Date.now() - t0) + 'ms');

console.log('--- step: quiz start per category (each with wall-clock guard) ---');
const cats = (sb.BioKB.getCats() || []).map(c => (typeof c === 'string' ? c : c.id));
console.log('  cats = ' + JSON.stringify(cats));
cats.forEach(c => {
  const start = Date.now();
  let done = false, res = 'n/a';
  const timer = setTimeout(() => {
    if (!done) console.log('  [TIMEOUT>5s] cat=' + c + '  ← BioQuiz.start 疑似死循环/阻塞');
  }, 5000);
  try {
    sb.BioQuiz.start({ cat: c, type: '', difficulty: '', count: 5 });
    done = true;
    const s = sb.BioQuiz.getState();
    res = 'list=' + (s.list || []).length;
  } catch (e) { done = true; res = 'ERR ' + e.message; }
  clearTimeout(timer);
  console.log('  cat=' + c + ' → ' + res + ' (' + (Date.now() - start) + 'ms)');
});
console.log('--- done ---');
console.error = realErr;
process.exit(0);
