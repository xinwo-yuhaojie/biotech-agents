const path=require('path'),vm=require('vm');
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
try{sb.BioChat.ask('PCR 原理');}catch(e){}

function T(code,label,ms){
  try{ vm.runInContext(code,sb,{filename:'probe',timeout:ms||4000}); 
       const v=vm.runInContext('__R',sb,{timeout:2000});
       console.log('  '+label+' → OK len='+(v===undefined?'?':(typeof v==='object'?JSON.stringify(v).length:String(v).length)));
       return v;
  }catch(e){ console.log('  '+label+' → TIMEOUT/ERR: '+e.message.split('\n')[0]); return null; }
}
console.log('--- 用沙箱全局 __R 传值 ---');
const items=T('__R = BioExport.sessionItems();','sessionItems()');
console.log('    items len = '+(items?items.length:'?'));
console.log('    first body = '+JSON.stringify(items&&items[0]?String(items[0].body).slice(0,200):null));
T('__R = BioExport.toTxt(BioExport.sessionItems(), {title:"会话", type:"sessions"});','toTxt(items,opts)');
T('__R = BioExport.toMarkdown(BioExport.sessionItems(), {title:"会话", type:"sessions"});','toMarkdown(items,opts)');
T('__R = BioExport.exportSessions("txt");','exportSessions("txt")');
process.exit(0);
