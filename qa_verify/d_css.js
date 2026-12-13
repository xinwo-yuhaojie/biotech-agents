/**
 * 题14 —— 深色模式与配色：本轮新增 CSS（.ky-* / .qz-* / .bio-*）必须全部用 tokens.css 变量，零硬编码颜色
 */
const fs = require('fs');
const P = '/workspace/biotech-agents/css/style.css';
const TOK = '/workspace/biotech-agents/css/tokens.css';
const css = fs.readFileSync(P, 'utf8');
const tok = fs.readFileSync(TOK, 'utf8');

let pass = 0, fail = 0; const failures = [];
function ok(c, m) { if (c) { pass++; console.log('  PASS  ' + m); } else { fail++; failures.push(m); console.log('  FAIL  ' + m); } }
function info(m) { console.log('  INFO  ' + m); }

// 收集 tokens.css 里声明的变量名
const declared = new Set();
let m; const re = /(--[\w-]+)\s*:/g;
while ((m = re.exec(tok))) declared.add(m[1]);
info('tokens.css 声明变量数 = ' + declared.size);

// 提取 style.css 中本轮新增的规则块（class 前缀 ky- / qz- / 以及 bio-*）
const lines = css.split('\n');
const NEW_PREFIX = /(^|[,\s:\[])(\.ky-|\.qz-|\.bio-)/;
// 找到含新前缀选择器的行，收集其后直到 '}' 的块（含嵌套）
const colorProps = /(^|[-\w])(color|background|background-color|border-color|border-top-color|border-bottom-color|border-left-color|border-right-color|fill|stroke|outline-color|box-shadow|caret-color)\s*:/i;
// 硬编码颜色：#hex / rgb() / rgba() / hsl() / hsla() / 具名颜色词
const HARD = /(#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\()/;
const NAMED = /\b(black|white|red|green|blue|yellow|gray|grey|orange|purple|pink|cyan|magenta|brown|silver|gold|navy|teal|olive|maroon|lime|aqua|fuchsia)\b/i;

function extractBlocks(src) {
  // 返回 [{selector, startLine, endLine, body}]
  const out = [];
  const lines_ = src.split('\n');
  let cur = null, depth = 0;
  lines_.forEach((ln, i) => {
    if (cur === null) {
      if (NEW_PREFIX.test(ln) && ln.indexOf('{') >= 0) { cur = { start: i + 1, body: ln, line: i + 1 }; depth = (ln.match(/{/g) || []).length - (ln.match(/}/g) || []).length; }
    } else {
      cur.body += '\n' + ln;
      depth += (ln.match(/{/g) || []).length - (ln.match(/}/g) || []).length;
      if (depth <= 0) { out.push(cur); cur = null; depth = 0; }
    }
  });
  return out;
}

const blocks = extractBlocks(css);
info('含 .ky- / .qz- / .bio- 选择器的规则块 = ' + blocks.length);

let hardHits = [], namedHits = [];
blocks.forEach(b => {
  b.body.split('\n').forEach((ln, k) => {
    if (!colorProps.test(ln)) return;
    // 排除注释行
    if (/^\s*\/\*/.test(ln)) return;
    const idx = b.start + k;
    // 具名颜色需剔除变量内部的匹配（如 var(--green-soft) 里的 green）
    const stripped = ln.replace(/var\(\s*--[\w-]+[^)]*\)/g, 'VAR()');
    if (HARD.test(stripped)) hardHits.push({ line: idx, ln: ln.trim(), sel: b.line });
    else if (NAMED.test(stripped)) namedHits.push({ line: idx, ln: ln.trim(), sel: b.line });
  });
});
console.log('\n===== 本轮新增 CSS 硬编码色值检查 =====');
console.log('  硬编码 hex/rgb/hsl 命中 = ' + hardHits.length);
hardHits.slice(0, 20).forEach(h => console.log('      style.css:' + h.line + '  ' + h.ln + '   (块起始 ' + h.sel + ')'));
console.log('  疑似具名颜色词命中 = ' + namedHits.length);
namedHits.slice(0, 20).forEach(h => console.log('      style.css:' + h.line + '  ' + h.ln + '   (块起始 ' + h.sel + ')'));
ok(hardHits.length === 0, '新增 CSS 零硬编码色值（hex/rgb/hsl）');
// named 需人工复核（如 var(--xxx) 里可能含颜色词，或 transparent/currentColor）
const realNamed = namedHits.filter(h => !/transparent|currentColor|inherit|initial|unset|revert/i.test(h.ln));
console.log('  剔除 transparent/currentColor 后具名命中 = ' + realNamed.length);
realNamed.slice(0, 20).forEach(h => console.log('      style.css:' + h.line + '  ' + h.ln));
ok(realNamed.length === 0, '新增 CSS 零具名颜色');

// 反向：确认新增块确实大量使用了 var()
const varUse = blocks.reduce((a, b) => a + (b.body.match(/var\(--/g) || []).length, 0);
info('新增规则块中 var(--x) 使用次数 = ' + varUse);
ok(varUse > 0, '新增规则块大量引用 CSS 变量（' + varUse + ' 次）');

// 变量必须都在 tokens.css 声明过（防止引用不存在的变量 → 深色模式失效）
const usedVars = new Set();
let mm; const reVar = /var\((--[\w-]+)/g;
blocks.forEach(b => { while ((mm = reVar.exec(b.body))) usedVars.add(mm[1]); });
const undef = [...usedVars].filter(v => !declared.has(v));
info('新增块引用的 CSS 变量种类 = ' + usedVars.size + '；未在 tokens.css 声明的 = ' + undef.length);
if (undef.length) undef.slice(0, 30).forEach(v => console.log('      未声明变量: ' + v));
ok(undef.length === 0, '新增块引用的 CSS 变量全部在 tokens.css 中声明（缺失 ' + undef.length + ' 个）');

// 全量 style.css 的硬编码色（作为参考，历史部分可能允许）
const allHard = [];
lines.forEach((ln, i) => { if (colorProps.test(ln) && HARD.test(ln) && !/^\s*\/\*/.test(ln)) allHard.push((i + 1) + ': ' + ln.trim()); });
info('【参考】整个 style.css 硬编码色值行数 = ' + allHard.length);
allHard.slice(0, 15).forEach(x => console.log('      ' + x));

// 深色模式开关是否存在
const themeSrc = fs.readFileSync('/workspace/biotech-agents/js/theme.js', 'utf8');
ok(/dark|data-theme/i.test(themeSrc), 'theme.js 含深色模式开关逻辑');

console.log('\n===== 小结: PASS ' + pass + ' / FAIL ' + fail + ' =====');
failures.forEach(f => console.log('  - ' + f));
process.exit(0);
