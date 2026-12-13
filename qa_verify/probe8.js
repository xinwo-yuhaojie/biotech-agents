const path=require('path'),vm=require('vm');
const {buildSandbox,load,scriptOrder,ROOT}=require('/workspace/biotech-agents/tools/qa_dom_stub.js');
const IDX=path.join(ROOT,'index.html');
const ctxs=buildSandbox(IDX); const sb=ctxs.sandbox;
(function(){const doc=ctxs.doc;
 function am(e){if(e.__patched)return e;e.__patched=true;let pa=null;
  Object.defineProperty(e,'parentNode',{configurable:true,get(){if(!pa)pa=doc.createElement('div');return pa;},set(v){pa=v;}});
  e.insertBefore=function(n,r){const k=this.children||(this.children=[]);const i=r?k.indexOf(r):-1;if(i>=0)k.splice(i,0,n);else k.push(n);return n;};
  if(!e.removeChild)e.removeChild=function(c){this.children=(this.children||[]).filter(x=>x!==c);return c;};return e;}
 Object.keys(ctxs.byId).forEach(k=>am(ctxs.byId[k]));
 const oc=doc.createElement; doc.createElement=function(t){return am(oc.call(doc,t));}; am(doc.body);})();
scriptOrder(IDX).filter(s=>!/^https?:/.test(s)).forEach(f=>load(f,sb));
console.error=()=>{};
try{sb.BioChat.ask('PCR 原理');}catch(e){}
try{sb.BioNotes.addNote('QA标题','QA正文',{source:'QA'});}catch(e){}

// 用 vm 执行（可打断同步死循环），逐步复现 d_regress 序列
function st(code,label){
  process.stdout.write('  '+label+' ... ');
  const t=Date.now();
  try{ vm.runInContext(code,sb,{timeout:6000}); console.log('OK ('+(Date.now()-t)+'ms)'); return true; }
  catch(e){ console.log('HANG/ERR: '+e.message.split('\n')[0]+' ('+(Date.now()-t)+'ms)'); return false; }
}
console.log('--- 复现 d_regress 序列 ---');
st('__R=BioExport.noteItems()','noteItems');
st('__R=BioExport.favItems()','favItems');
st('__R=BioExport.quizItems()','quizItems');
st('__R=BioExport.sessionItems()','sessionItems');
st('__R=BioExport.backupItems()','backupItems');
for(const f of ['md','txt','json']){
  st('__R=BioExport.exportNotes('+JSON.stringify(f)+')','exportNotes('+f+')');
  st('__R=BioExport.exportQuiz('+JSON.stringify(f)+')','exportQuiz('+f+')');
  st('__R=BioExport.exportSessions('+JSON.stringify(f)+')','exportSessions('+f+')');
}
console.log('--- 完成 ---');
process.exit(0);
