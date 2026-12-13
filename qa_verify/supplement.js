const {makeSandbox,load}=require('/workspace/biotech-agents/tools/qa_stub.js');
let pass=0,fail=0;const bad=[];
function ok(c,m){if(c){pass++;console.log('  PASS  '+m);}else{fail++;bad.push(m);console.log('  FAIL  '+m);}}
function info(m){console.log('  INFO  '+m);}
const sb=makeSandbox(); load('js/kb.js',sb);
const E=sb.window.BioKB.ENTRIES,Q=sb.window.BioKB.QUIZ_BANK;
console.log('=== 补充1. ENTRIES 新增可选字段 ===');
const f=n=>E.filter(e=>e[n]!==undefined).length;
info('含 subject: '+f('subject')+' / chapter: '+f('chapter')+' / kaoyan: '+f('kaoyan'));
ok(f('subject')>0,'ENTRIES 含 subject 字段');
ok(f('chapter')>0,'ENTRIES 含 chapter 字段');
ok(f('kaoyan')>0,'ENTRIES 含 kaoyan 字段');
// 新增部分（>230）应带新字段
const neu=E.slice(230);
info('新增区间(230..end) 含 subject: '+neu.filter(e=>e.subject).length+'/'+neu.length);
info('新增区间含 chapter: '+neu.filter(e=>e.chapter).length+'/'+neu.length);
// level 必须 4 档
const lv={}; E.forEach(e=>{lv[e.level]=(lv[e.level]||0)+1;});
info('level 分布: '+JSON.stringify(lv));
ok(Object.keys(lv).every(k=>['基础','提高','进阶','考研'].includes(k)),'ENTRIES.level 仅 4 档');
console.log('=== 补充2. QUIZ_BANK subject 覆盖（7 科目） ===');
const subj={}; Q.forEach(q=>{if(q.subject)subj[q.subject]=(subj[q.subject]||0)+1;});
info('subject 分布: '+JSON.stringify(subj));
const key7 = ['生物化学', '分子生物学', '细胞生物学', '遗传学', '微生物学', '免疫学', '实验技术与方法'];
const found = key7.filter(k => Object.keys(subj).some(s => s === k || s.indexOf(k) >= 0));
info('命中 7 科目: ' + JSON.stringify(found));
ok(found.length === 7, '题库覆盖 7 科目（实际 ' + found.length + '/' + key7.length + '）');
console.log('=== 补充3. 题目 point/id 唯一性与 explain 完整性 ===');
const ids=new Set(),dup=[]; Q.forEach(q=>{if(ids.has(q.id))dup.push(q.id);ids.add(q.id);});
ok(dup.length===0,'QUIZ id 无重复');
const noExplain=Q.filter(q=>!q.explain||String(q.explain).length<5);
info('无解析(explain)题目数 = '+noExplain.length);
ok(noExplain.length===0,'每题均含解析（缺失 '+noExplain.length+'）');
const noAns=Q.filter(q=>q.answer===undefined||q.answer===null);
info('无 answer 题目数 = '+noAns.length+'（主观题应为 0，因无作答也可能有 reference）');
const noQ=Q.filter(q=>!q.q||String(q.q).length<3);
ok(noQ.length===0,'每题均含题干（缺失 '+noQ.length+'）');
console.log('\n=== 小结: PASS '+pass+' / FAIL '+fail+' ===');
bad.forEach(x=>console.log('  - '+x));
