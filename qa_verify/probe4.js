const path=require('path');
const {buildSandbox,load,scriptOrder,ROOT}=require('/workspace/biotech-agents/tools/qa_dom_stub.js');
const IDX=path.join(ROOT,'index.html');
const ctxs=buildSandbox(IDX); const sb=ctxs.sandbox;
(function p(){const doc=ctxs.doc;
 function am(e){if(e.__patched)return e;e.__patched=true;let pa=null;
  Object.defineProperty(e,'parentNode',{configurable:true,get(){if(!pa)pa=doc.createElement('div');return pa;},set(v){pa=v;}});
  e.insertBefore=function(n,r){const k=this.children||(this.children=[]);const i=r?k.indexOf(r):-1;if(i>=0)k.splice(i,0,n);else k.push(n);return n;};
  if(!e.removeChild)e.removeChild=function(c){this.children=(this.children||[]).filter(x=>x!==c);return c;};return e;}
 Object.keys(ctxs.byId).forEach(k=>am(ctxs.byId[k]));
 const oc=doc.createElement; doc.createElement=function(t){return am(oc.call(doc,t));}; am(doc.body);})();
scriptOrder(IDX).filter(s=>!/^https?:/.test(s)).forEach(f=>load(f,sb));
console.error=()=>{};
try{sb.BioChat.ask('PCR');}catch(e){}
const tests=[['exportSessions','md'],['exportSessions','json'],['exportSessions','txt']];
(async()=>{
for(const [fn,kind] of tests){
  const t=Date.now();
  const r=await new Promise(res=>{
    const timer=setTimeout(()=>res('TIMEOUT>6s'),6000);
    try{const v=sb.BioExport[fn](kind); clearTimeout(timer); res('OK '+(v==null?'null':String(v).length)+' chars');}
    catch(e){clearTimeout(timer); res('ERR '+e.message);}
  });
  console.log('  '+fn+'('+kind+') → '+r+' ('+(Date.now()-t)+'ms)');
}
process.exit(0);
})();
