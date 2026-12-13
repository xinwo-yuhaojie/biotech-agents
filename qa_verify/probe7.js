const path=require('path'),vm=require('vm');
const {buildSandbox,load,scriptOrder,ROOT}=require('/workspace/biotech-agents/tools/qa_dom_stub.js');
const IDX=path.join(ROOT,'index.html');
function setup(patch){
  const ctxs=buildSandbox(IDX); const sb=ctxs.sandbox;
  if(patch){
   (function(){const doc=ctxs.doc;
    function am(e){if(e.__patched)return e;e.__patched=true;let pa=null;
     Object.defineProperty(e,'parentNode',{configurable:true,get(){if(!pa)pa=doc.createElement('div');return pa;},set(v){pa=v;}});
     e.insertBefore=function(n,r){const k=this.children||(this.children=[]);const i=r?k.indexOf(r):-1;if(i>=0)k.splice(i,0,n);else k.push(n);return n;};
     if(!e.removeChild)e.removeChild=function(c){this.children=(this.children||[]).filter(x=>x!==c);return c;};return e;}
    Object.keys(ctxs.byId).forEach(k=>am(ctxs.byId[k]));
    const oc=doc.createElement; doc.createElement=function(t){return am(oc.call(doc,t));}; am(doc.body);})();
  }
  scriptOrder(IDX).filter(s=>!/^https?:/.test(s)).forEach(f=>load(f,sb));
  return sb;
}
function seq(sb,list,label){
  console.log('\n--- '+label+' ---');
  list.forEach(([fn,kind])=>{
    const t=Date.now();
    try{ vm.runInContext('__R = BioExport.'+fn+'('+JSON.stringify(kind)+');',sb,{timeout:5000});
         const v=vm.runInContext('__R',sb,{timeout:2000});
         console.log('  '+fn+'('+kind+') → OK len='+String(v).length+' ('+(Date.now()-t)+'ms)');
    }catch(e){ console.log('  '+fn+'('+kind+') → '+e.message.split('\n')[0]+' ('+(Date.now()-t)+'ms)'); return; }
  });
}
console.error=()=>{};
const A=setup(true); try{A.BioChat.ask('PCR 原理');}catch(e){}
seq(A,[['exportSessions','md'],['exportSessions','txt']],'patched: md → txt');
const B=setup(true); try{B.BioChat.ask('PCR 原理');}catch(e){}
seq(B,[['exportSessions','json'],['exportSessions','txt']],'patched: json → txt');
const C=setup(true); try{C.BioChat.ask('PCR 原理');}catch(e){}
seq(C,[['exportSessions','txt'],['exportSessions','md']],'patched: txt → md');
const D=setup(false); try{D.BioChat.ask('PCR 原理');}catch(e){}
seq(D,[['exportSessions','md'],['exportSessions','txt']],'UNpatched: md → txt');
process.exit(0);
