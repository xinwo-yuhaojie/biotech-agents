/**
 * A. 版权合规扫描 —— 逐条核对每处风险词命中上下文
 * 正面表述（宣称本站提供/收录真题）必须为 0；仅允许否定式免责 / 官方渠道引导。
 */
const fs = require('fs');
const path = require('path');

const ROOT = '/workspace/biotech-agents';
// 生产文件（排除 tools/ 自检脚本）
const PROD = [
  'js/kb.js', 'js/quiz.js', 'js/kaoyan.js', 'js/images.js', 'js/mindmap.js',
  'js/keywords.js', 'js/videos.js', 'js/app.js', 'js/chat.js', 'js/ui.js',
  'js/store.js', 'js/notes.js', 'js/report.js', 'js/export.js', 'js/stream.js',
  'js/theme.js', 'js/mol3d.js',
  'index.html', 'css/style.css', 'css/tokens.css'
];

const RISK = ['真题', '回忆版', '历年试题', '原卷', '官方指定', '考试原题', '指定教材'];

// 判定为「安全」的语境：否定式 / 引导式 / 规则自述
const SAFE = /非历年真题|非真题|不是历年|不收录|不提供|不含任何|不复制|不改编|不得以任何形式|冒充|受版权保护|原创模拟题|请通过|官方渠道|严禁|禁止|而不|不得|不得出现|不可|不要|一律|建议通过|均不|不得宣称|不准|不把|不宣称|不使用|不以|不摘录|不附电子版|不给下载链接/;

// 外部主体（院校 / 教育部）自身公开 —— 属「请去官方渠道获取」的中性引导，非本站宣称
const EXTERNAL = /院校会公开|部分院校|目标院校|教育部考试中心|省级教育招生考试机构|院校官网|官方渠道/;

// 「危险」正面宣称：以本站为主语，断言提供 / 收录真题（且句中无上述任一免责语境）
const DANGER = /(本站|本题库|站点|我们|平台)\s*(提供|收录|含有|包含|内含|汇集|发布|上架|整理)\s*(了)?\s*(历年|历年)?\s*(真题|历年试题|原卷|考试原题)/;

let totalHits = 0, positive = 0, allSentences = [];

PROD.forEach(function (rel) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) { console.log('  [MISSING] ' + rel); return; }
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach(function (line, i) {
    let hit = false;
    RISK.forEach(function (w) { if (line.indexOf(w) >= 0) hit = true; });
    if (!hit) return;
    totalHits++;
    // 把该行按句读切分，取真正含风险词的句子
    const parts = line.split(/[。；;！!？?\n]/);
    parts.forEach(function (p) {
      let h2 = false;
      RISK.forEach(function (w) { if (p.indexOf(w) >= 0) h2 = true; });
      if (!h2) return;
      const s = p.trim().replace(/^[\s\/*#'"“”]+/, '');
      if (!s) return;
      const isDanger = DANGER.test(s);              // 正面宣称（一票否决）
      const isNegation = SAFE.test(s);              // 否定式 / 引导式
      const isExternal = EXTERNAL.test(s);          // 外部主体公开 + 官方渠道引导
      const safe = !isDanger && (isNegation || isExternal);
      if (isDanger) positive++;
      allSentences.push({
        file: rel, line: i + 1, safe: safe, danger: isDanger,
        why: isDanger ? '正面宣称' : (isNegation ? '否定式/引导' : (isExternal ? '外部主体引导' : '待人工复核')),
        text: s.slice(0, 170)
      });
    });
  });
});

console.log('=== A. 版权合规扫描（仅生产文件） ===');
console.log('扫描文件数: ' + PROD.length + ' | 含风险词行数: ' + totalHits + ' | 提取含风险词句子: ' + allSentences.length);
console.log('');
console.log('--- 逐条上下文核对 ---');
allSentences.forEach(function (x, n) {
  console.log('[' + x.why + '] ' + x.file + ':' + x.line);
  console.log('    ' + x.text);
});
console.log('');
const negDef = new Set(allSentences.filter(x => x.safe).map(x => x.text));
console.log('去重后安全句子数: ' + negDef.size);
console.log('疑似正面表述数量: ' + positive + (positive === 0 ? '  ✅ 通过' : '  ❌ 阻断'));
process.exit(0);
