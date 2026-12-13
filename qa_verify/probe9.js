const path=require('path'),vm=require('vm');
const {buildSandbox,load,scriptOrder,ROOT}=require('/workspace/biotech-agents/tools/qa_dom_stub.js');
const IDX=path.join(ROOT,'index.html');
const ctxs=buildSandbox(IDX); const sb=ctxs.sandbox;
(function(){const doc=ctxs.doc;
 function am(e){if(e.__patched)return e;e.__patched=true;let pa=null;
  Object.defineProperty(e,'parentNode',{configurable:true,get(){if(!pa)pa=doc.createElement('div');return pa;},set(v){pa=v;}});
  // 关键：真实 DOM 的 firstChild 是活引用，缺失会导致 ui.js:213 的 while 死循环
  Object.defineProperty(e,'firstChild',{configurable:true,get(){return (this.children&&this.children.length)?this.children[0]:null;},set(v){}});
  e.insertBefore=function(n,r){const k=this.children||(this.children=[]);const i=r?k.indexOf(r):-1;if(i>=0)k.splice(i,0,n);else k.push(n);return n;};
  e.removeChild=function(c){this.children=(this.children||[]).filter(x=>x!==c);return c;};
  return e;}
 Object.keys(ctxs.byId).forEach(k=>am(ctxs.byId[k]));
 const oc=doc.createElement; doc.createElement=function(t){return am(oc.call(doc,t));}; am(doc.body);})();
scriptOrder(IDX).filter(s=>!/^https?:/.test(s)).forEach(f=>load(f,sb));
console.error=()=>{};
try{sb.BioChat.ask('PCR 原理');}catch(e){}
try{sb.BioNotes.addNote('QA标题','QA正文',{source:'QA'});}catch(e){}
function st(code,label){
  process.stdout.write('  '+label+' ... ');
  const t=Date.now();
  try{ vm.runInContext(code,sb,{timeout:6000}); console.log('OK ('+(Date.now()-t)+'ms)'); }
  catch(e){ console.log('HANG/ERR: '+e.message.split('\n')[0]+' ('+(Date.now()-t)+'ms)'); }
}
console.log('--- 补齐 firstChild 后重试 ---');
st('__R=BioExport.noteItems()','noteItems');
for(const f of ['md','txt','json']){
  st('__R=BioExport.exportNotes('+JSON.stringify(f)+')','exportNotes('+f+')');
  st('__R=BioExport.exportQuiz('+JSON.stringify(f)+')','exportQuiz('+f+')');
  st('__R=BioExport.exportSessions('+JSON.stringify(f)+')','exportSessions('+f+')');
}
console.log('--- 完成 ---');
process.exit(0);
