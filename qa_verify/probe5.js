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

// 用 vm 的真实执行超时来打断同步死循环，并打印中断点堆栈
function runWithTimeout(code,label,ms){
  ms=ms||4000;
  try{
    const r=vm.runInContext(code,sb,{filename:'probe:'+label,timeout:ms});
    console.log('  '+label+' → OK '+(r==null?'null':String(r).length));
    return r;
  }catch(e){
    console.log('  '+label+' → '+e.message.split('\n')[0]);
    const st=(e.stack||'').split('\n').filter(l=>/js\//.test(l)||/probe:/.test(l)).slice(0,8);
    st.forEach(l=>console.log('       '+l.trim()));
    return null;
  }
}
console.log('--- 逐段定位 exportSessions(txt) ---');
runWithTimeout('BioExport.sessionItems().length','sessionItems()');
runWithTimeout('JSON.stringify(BioExport.sessionItems()).length','sessionItems→JSON');
runWithTimeout('BioExport.toTxt(BioExport.sessionItems(), {title:"会话", type:"sessions"}).length','toTxt(正确签名)');
runWithTimeout('BioExport.exportSessions("md").length','exportSessions(md)');
runWithTimeout('BioExport.exportSessions("json").length','exportSessions(json)');
runWithTimeout('BioExport.exportSessions("txt").length','exportSessions(txt)');
process.exit(0);
