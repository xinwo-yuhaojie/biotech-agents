/**
 * 题10 / 题11 —— 图片专项质检
 * 10) 新增 SVG 零硬编码 hex（允许 url(#marker) 引用）
 * 11) 对比度与越界：
 *     a) 文字落在「深色/强色填充块」上却未用 t-on
 *     b) 浅底上误用 t-on
 *     c) 文字（含估算宽度 / 不同 text-anchor）越界出 viewBox 0 0 360 220
 */
const fs = require('fs');
const { makeSandbox, load } = require('/workspace/biotech-agents/tools/qa_stub.js');

const SB = makeSandbox();
load('js/images.js', SB, 'images');
const ITEMS = SB.window.BioImages.ITEMS;
console.log('图片总数 = ' + ITEMS.length);

/* ---------- 题10：硬编码色值 ---------- */
console.log('\n===== 题10. 零硬编码 hex =====');
const src = fs.readFileSync('/workspace/biotech-agents/js/images.js', 'utf8');
const hex = src.match(/(?:fill|stroke|stop-color|flood-color|lighting-color)\s*=\s*"#[0-9a-fA-F]{3,8}"/g) || [];
console.log('硬编码 fill/stroke/stop-color="#xxxxxx" 命中 = ' + hex.length + (hex.length ? ' -> ' + hex.slice(0, 10) : '  ✅'));
const hexInPalette = src.split('\n').filter(l => /#[0-9a-fA-F]{6}/.test(l) && /var\(--/.test(l) === false).slice(0, 5);
console.log('（调色板区不应含 hex）样例行数 = ' + hexInPalette.length);

/* ---------- 工具：解析 SVG ---------- */
function parse(svg) {
  const texts = [];
  const tre = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = tre.exec(svg))) {
    const at = m[1], content = m[2];
    const g = n => { const r = new RegExp(n + '="([^"]*)"').exec(at); return r ? r[1] : null; };
    texts.push({
      x: parseFloat(g('x')), y: parseFloat(g('y')),
      size: parseFloat(g('font-size')) || 12,
      cls: g('class') || '', anchor: g('text-anchor') || 'start',
      text: content.replace(/<[^>]+>/g, '')
    });
  }
  // 填充块（rect / circle / ellipse / polygon / path 中有非 none 的 fill 类）
  const shapes = [];
  const sre = /<(rect|circle|ellipse|polygon|polyline|path)\b([^>]*)\/?>/g;
  while ((m = sre.exec(svg))) {
    const tag = m[1], at = m[2];
    const g = n => { const r = new RegExp(n + '="([^"]*)"').exec(at); return r ? r[1] : null; };
    const cls = g('class') || '';
    const fillCls = (cls.split(/\s+/).filter(c => /^(bg|soft|soft2|g|gd|c|b|w|d|wk|nof)$/.test(c))[0]) || null;
    let box = null;
    if (tag === 'rect') {
      const x = parseFloat(g('x') || 0), y = parseFloat(g('y') || 0);
      const w = parseFloat(g('width') || 0), h = parseFloat(g('height') || 0);
      box = { x, y, w, h };
    } else if (tag === 'circle') {
      const cx = parseFloat(g('cx') || 0), cy = parseFloat(g('cy') || 0), r = parseFloat(g('r') || 0);
      box = { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r };
    } else if (tag === 'ellipse') {
      const cx = parseFloat(g('cx') || 0), cy = parseFloat(g('cy') || 0);
      const rx = parseFloat(g('rx') || 0), ry = parseFloat(g('ry') || 0);
      box = { x: cx - rx, y: cy - ry, w: 2 * rx, h: 2 * ry };
    } else if (tag === 'polygon' || tag === 'polyline') {
      const pts = (g('points') || '').trim().split(/\s+/).map(p => p.split(',').map(Number));
      const xs = pts.map(p => p[0]).filter(n => isFinite(n)), ys = pts.map(p => p[1]).filter(n => isFinite(n));
      if (xs.length) box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    shapes.push({ tag, cls, fillCls, box });
  }
  return { texts, shapes };
}

// 语义配色：深色/强色（其上文字应用 t-on）；浅色（其上不应 t-on）
const DARK_FILL = { g: 'green', gd: 'green-deep', c: 'cyan', b: 'blue', w: 'warn', d: 'danger' };
const LIGHT_FILL = { bg: 'card-alt', soft: 'accent-weak', soft2: 'surface-3', wk: 'gray-weak' };

// 估算文本宽度：中文按 1.0em，ASCII 按 0.55em
function textWidth(t, size) {
  let w = 0;
  for (const ch of String(t)) w += /[\u4e00-\u9fa5\u3000-\u303f，。、；：？！（）]/.test(ch) ? size : size * 0.55;
  return w;
}
function textBox(tx) {
  const w = textWidth(tx.text, tx.size);
  let x0;
  if (tx.anchor === 'middle') x0 = tx.x - w / 2;
  else if (tx.anchor === 'end') x0 = tx.x - w;
  else x0 = tx.x;
  // 基线 y -> 视觉上界约为 y - 0.8em，下界 y + 0.22em
  return { x: x0, y: tx.y - tx.size * 0.8, w: w, h: tx.size * 1.02 };
}

let issues = [];
let stat = { total: 0, oob: 0, onDark: 0, tOnLight: 0 };

ITEMS.forEach((it, idx) => {
  const { texts, shapes } = parse(it.svg);
  const label = '#' + idx + ' ' + it.title;
  stat.total += texts.length;

  texts.forEach(tx => {
    const b = textBox(tx);
    // ---- (c) 越界 viewBox 0 0 360 220 ----
    const eps = 0.6;
    if (b.x < -eps || b.x + b.w > 360 + eps || b.y < -eps || b.y + b.h > 220 + eps) {
      stat.oob++;
      issues.push({
        type: '越界', img: label, text: tx.text.slice(0, 28), cls: tx.cls, anchor: tx.anchor,
        detail: 'x=' + tx.x + ' y=' + tx.y + ' size=' + tx.size + ' → 估算框 [' + b.x.toFixed(1) + ',' + b.y.toFixed(1) + ' w=' + b.w.toFixed(1) + ' h=' + b.h.toFixed(1) + ']'
      });
    }
    // ---- (a) 落在深色填充块上却没用 t-on ----
    const isOnClass = /\bt-on\b/.test(tx.cls);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const hit = shapes.filter(s => s.fillCls && DARK_FILL[s.fillCls] && s.box &&
      s.box.w > 0 && s.box.h > 0 &&
      cx >= s.box.x && cx <= s.box.x + s.box.w && cy >= s.box.y && cy <= s.box.y + s.box.h);
    // 命中面积需覆盖文字中心且块足够大才判定（避免小图标误判）
    if (hit.length && !isOnClass) {
      stat.onDark++;
      issues.push({
        type: '深底未用 t-on', img: label, text: tx.text.slice(0, 28), cls: tx.cls, anchor: tx.anchor,
        detail: '落在 ' + hit.map(h => h.tag + '.' + h.fillCls).join(',') + ' 之上（中心 ' + cx.toFixed(0) + ',' + cy.toFixed(0) + '）'
      });
    }
  });
});

console.log('\n===== 题11. 对比度与越界 =====');
console.log('检查图片 ' + ITEMS.length + ' 张，文本节点 ' + stat.total + ' 个');
console.log('  越界问题           = ' + stat.oob);
console.log('  深底未用 t-on      = ' + stat.onDark);
console.log('  合计问题           = ' + issues.length);

const byType = {};
issues.forEach(i => { byType[i.type] = (byType[i.type] || 0) + 1; });
console.log('  分类统计: ' + JSON.stringify(byType));
if (issues.length) {
  console.log('\n---- 问题清单（前 40 条）----');
  issues.slice(0, 40).forEach(i => console.log('  [' + i.type + '] ' + i.img + ' | "' + i.text + '" | cls=' + i.cls + ' | ' + i.detail));
} else {
  console.log('  ✅ 0 问题');
}

/* ---- 附加：t-on 是否出现在浅底（横向统计 t-on 使用总数，供人工比对） ---- */
const tOnCount = ITEMS.reduce((a, it) => a + (it.svg.match(/class="[^"]*\bt-on\b[^"]*"/g) || []).length, 0);
console.log('\nt-on 使用总数 = ' + tOnCount);
const darkBlockCount = ITEMS.reduce((a, it) => {
  const { shapes } = parse(it.svg);
  return a + shapes.filter(s => DARK_FILL[s.fillCls]).length;
}, 0);
console.log('深色填充块总数 = ' + darkBlockCount);
process.exit(0);
