/**
 * 题11 v2 —— 增强版图片质检
 *   a) 文字落在深色/强色填充块上却未用 t-on
 *   b) 浅底上误用 t-on
 *   c) 越界出 viewBox 0 0 360 220（含 text-anchor 影响）
 * 另含【负向对照】自检：确认检测器本身有效（不会静默输出 0）
 */
const fs = require('fs');
const { makeSandbox, load } = require('/workspace/biotech-agents/tools/qa_stub.js');

const SB = makeSandbox();
load('js/images.js', SB, 'images');
const ITEMS = SB.window.BioImages.ITEMS;

const DARK_FILL = { g: 1, gd: 1, c: 1, b: 1, w: 1, d: 1 };

/* ---------- 路径采样（支持 M / L / A / C / Q 绝对指令，用于判定“是否落在粗描边线条上”） ---------- */
function samplePath(d, step) {
  step = step || 3;
  const toks = (d || '').match(/[MLACQZmlacqz]|-?\d+(?:\.\d+)?/g) || [];
  const pts = [];
  let i = 0, cx = 0, cy = 0, sx = 0, sy = 0, cmd = null;
  const n = () => parseFloat(toks[i++]);
  const line = (x0, y0, x1, y1) => { const L = Math.hypot(x1 - x0, y1 - y0) || 1; const k = Math.max(1, Math.ceil(L / step)); for (let t = 0; t <= k; t++) pts.push([x0 + (x1 - x0) * t / k, y0 + (y1 - y0) * t / k]); };
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i])) cmd = toks[i++];
    if (!cmd) continue;
    const c = cmd.toUpperCase();
    if (c === 'Z') continue;
    if (c === 'M') { cx = n(); cy = n(); sx = cx; sy = cy; pts.push([cx, cy]); cmd = 'L'; continue; }
    if (c === 'L') { const x = n(), y = n(); line(cx, cy, x, y); cx = x; cy = y; continue; }
    if (c === 'C') {
      const x1 = n(), y1 = n(), x2 = n(), y2 = n(), x = n(), y = n();
      const N = 24; // bezier 采样
      for (let t = 0; t <= N; t++) { const u = t / N, v = 1 - u;
        pts.push([v*v*v*cx + 3*v*v*u*x1 + 3*v*u*u*x2 + u*u*u*x, v*v*v*cy + 3*v*v*u*y1 + 3*v*u*u*y2 + u*u*u*y]); }
      cx = x; cy = y; continue;
    }
    if (c === 'Q') {
      const x1 = n(), y1 = n(), x = n(), y = n();
      const N = 20;
      for (let t = 0; t <= N; t++) { const u = t / N, v = 1 - u;
        pts.push([v*v*cx + 2*v*u*x1 + u*u*x, v*v*cy + 2*v*u*y1 + u*u*y]); }
      cx = x; cy = y; continue;
    }
    if (c === 'A') {
      const rx = n(), ry = n(), rot = n(), laf = n(), sf = n(), x = n(), y = n();
      // 端点 → 中心参数化
      const dx2 = (cx - x) / 2, dy2 = (cy - y) / 2;
      const phi = rot * Math.PI / 180;
      const cosp = Math.cos(phi), sinp = Math.sin(phi);
      const x1p = cosp * dx2 + sinp * dy2, y1p = -sinp * dx2 + cosp * dy2;
      let rxs = rx * rx, rys = ry * ry;
      const x1p2 = x1p * x1p, y1p2 = y1p * y1p;
      let lam = x1p2 / rxs + y1p2 / rys;
      if (lam > 1) { const s = Math.sqrt(lam); rx = s * rx; ry = s * ry; rxs = rx*rx; rys = ry*ry; lam = 1; }
      const coef = Math.sqrt(Math.max(0, (rxs * rys - rxs * y1p2 - rys * x1p2) / (rxs * y1p2 + rys * x1p2)));
      let cxp = coef * (rx * y1p / ry), cyp = -coef * (ry * x1p / rx);
      if (laf === sf) { cxp = -cxp; cyp = -cyp; }
      const cxr = cosp * cxp - sinp * cyp + (cx + x) / 2;
      const cyr = sinp * cxp + cosp * cyp + (cy + y) / 2;
      const ang = (ux, uy, vx, vy) => { const d = Math.hypot(ux, uy) * Math.hypot(vx, vy); if (!d) return 0;
        const cth = Math.max(-1, Math.min(1, (ux*vx + uy*vy) / d));
        const s = ((ux*vy - uy*vx) < 0 ? -1 : 1) * Math.acos(cth); return s; };
      const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
      let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
      if (!sf && dth > 0) dth -= 2 * Math.PI;
      if (sf && dth < 0) dth += 2 * Math.PI;
      const N = 60;
      for (let t = 0; t <= N; t++) {
        const th = th1 + dth * t / N;
        const px = rx * Math.cos(th), py = ry * Math.sin(th);
        pts.push([cosp * px - sinp * py + cxr, sinp * px + cosp * py + cyr]);
      }
      cx = x; cy = y; continue;
    }
    i++; // 未知指令跳过一个 token
  }
  return pts;
}

/**
 * 预处理：把祖先 <g> 上的 stroke-width / class 继承给内部缺该属性的图元，
 * 否则 <g stroke-width="20"> 包裹的 path 会丢失线宽信息。
 */
function inheritGroupAttrs(svg) {
  let out = svg;
  const gre = /<g\b([^>]*)>([\s\S]*?)<\/g>/g;
  let guard = 0;
  while (guard++ < 12) {
    const before = out;
    out = out.replace(gre, function (all, at, inner) {
      const pick = n => { const r = new RegExp(n + '="([^"]*)"').exec(at); return r ? r[1] : null; };
      const gsw = pick('stroke-width');
      if (!gsw) return '<g' + at + '>' + inner + '</g>';
      const fixed = inner.replace(/<(path|rect|circle|ellipse|line|polyline|polygon)\b([^>]*?)(\/?)>/g,
        function (m, tag, attrs, slash) {
          if (/stroke-width="/.test(attrs)) return m;
          return '<' + tag + attrs + ' stroke-width="' + gsw + '"' + slash + '>';
        });
      return '<g' + at + '>' + fixed + '</g>';
    });
    if (out === before) break;
  }
  return out;
}

function boxFromPoints(pts) {
  if (!pts || !pts.length) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

function parse(rawSvg) {
  const svg = inheritGroupAttrs(rawSvg);
  const texts = [];
  const tre = /<text\b([^>]*)>([\s\S]*?)<\/text>/g;
  let m;
  const attr = (at, n) => { const r = new RegExp(n + '="([^"]*)"').exec(at); return r ? r[1] : null; };
  while ((m = tre.exec(svg))) {
    const at = m[1];
    texts.push({
      x: parseFloat(attr(at, 'x')), y: parseFloat(attr(at, 'y')),
      size: parseFloat(attr(at, 'font-size')) || 12,
      cls: attr(at, 'class') || '', anchor: attr(at, 'text-anchor') || 'start',
      text: m[2].replace(/<[^>]+>/g, '')
    });
  }
  const shapes = [];
  const strokes = [];
  const sre = /<(rect|circle|ellipse|polygon|polyline|path)\b([^>]*)\/?>/g;
  while ((m = sre.exec(svg))) {
    const tag = m[1], at = m[2];
    const cls = attr(at, 'class') || '';
    const fillCls = (cls.split(/\s+/).filter(c => /^(bg|soft|soft2|g|gd|c|b|w|d|wk|nof)$/.test(c))[0]) || null;
    const hasNoFill = /\bnof\b/.test(cls);
    let box = null;
    if (tag === 'rect') {
      box = { x: parseFloat(attr(at, 'x') || 0), y: parseFloat(attr(at, 'y') || 0), w: parseFloat(attr(at, 'width') || 0), h: parseFloat(attr(at, 'height') || 0) };
    } else if (tag === 'circle') {
      const r = parseFloat(attr(at, 'r') || 0);
      box = { x: parseFloat(attr(at, 'cx') || 0) - r, y: parseFloat(attr(at, 'cy') || 0) - r, w: 2 * r, h: 2 * r };
    } else if (tag === 'ellipse') {
      const rx = parseFloat(attr(at, 'rx') || 0), ry = parseFloat(attr(at, 'ry') || 0);
      box = { x: parseFloat(attr(at, 'cx') || 0) - rx, y: parseFloat(attr(at, 'cy') || 0) - ry, w: 2 * rx, h: 2 * ry };
    } else if (tag === 'polygon' || tag === 'polyline') {
      const pts = (attr(at, 'points') || '').trim().split(/\s+/).map(p => p.split(',').map(Number));
      const xs = pts.map(p => p[0]).filter(isFinite), ys = pts.map(p => p[1]).filter(isFinite);
      if (xs.length) box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    } else if (tag === 'path' && !hasNoFill) {
      box = boxFromPoints(samplePath(attr(at, 'd')));
    }
    // 记录「深色粗描边线条」，用于判定文字是否压在线上（如 <g stroke-width="20"> 的圆弧）
    const scls = ((cls.split(/\s+/).filter(c => /^s-(gd|g|c|b|w|d)$/.test(c))[0]) || '').replace('s-', '');
    const sw = parseFloat(attr(at, 'stroke-width') || 0);
    if (DARK_FILL[scls] && sw >= 10) {
      strokes.push({ tag: tag, cls: scls, width: sw, points: samplePath(attr(at, 'd')) });
    }
    shapes.push({ tag, cls, fillCls, box });
  }
  return { texts, shapes, strokes };
}

function tw(t, size) { let w = 0; for (const ch of String(t)) w += /[\u4e00-\u9fa5\u3000-\u303f，。、；：？！（）]/.test(ch) ? size : size * 0.55; return w; }
function textBox(tx) {
  const w = tw(tx.text, tx.size);
  let x0 = tx.anchor === 'middle' ? tx.x - w / 2 : (tx.anchor === 'end' ? tx.x - w : tx.x);
  return { x: x0, y: tx.y - tx.size * 0.8, w: w, h: tx.size * 1.02 };
}

function check(items, label) {
  const issues = [];
  let nText = 0, darkShapes = 0;
  items.forEach((it, idx) => {
    const { texts, shapes, strokes } = parse(it.svg);
    darkShapes += shapes.filter(s => DARK_FILL[s.fillCls]).length;
    const name = '#' + idx + ' ' + it.title;
    texts.forEach(tx => {
      nText++;
      const b = textBox(tx);
      const eps = 0.6;
      // (c) 越界
      if (b.x < -eps || b.x + b.w > 360 + eps || b.y < -eps || b.y + b.h > 220 + eps) {
        issues.push({ type: '越界', img: name, text: tx.text.slice(0, 26), cls: tx.cls, anchor: tx.anchor,
          detail: 'x=' + tx.x + ' y=' + tx.y + ' sz=' + tx.size + ' → [' + b.x.toFixed(1) + ',' + b.y.toFixed(1) + ' w=' + b.w.toFixed(1) + ' h=' + b.h.toFixed(1) + ']' });
      }
      const isOn = /\bt-on\b/.test(tx.cls);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const onDark = shapes.filter(s => DARK_FILL[s.fillCls] && s.box && s.box.w > 0 && s.box.h > 0 &&
        cx >= s.box.x && cx <= s.box.x + s.box.w && cy >= s.box.y && cy <= s.box.y + s.box.h);
      // 「压在深色粗描边线条上」也算深色背景（如 20px 宽圆弧上的标签）
      const onStroke = strokes.filter(st => st.points.some(p => Math.hypot(p[0] - cx, p[1] - cy) <= st.width / 2 + 1.5));
      const isOnDarkBg = onDark.length > 0 || onStroke.length > 0;
      // (a) 深底未用 t-on（要求覆盖文字中心且块“可容字”，避免小描边圆点误判）
      if (isOnDarkBg && !isOn) {
        issues.push({ type: '深底未用t-on', img: name, text: tx.text.slice(0, 26), cls: tx.cls, anchor: tx.anchor,
          detail: '落在 ' + (onDark.map(h => h.tag + '.' + h.fillCls).concat(onStroke.map(h => h.tag + '.s-' + h.cls + '(sw' + h.width + ')'))).join(',') + ' 上 @' + cx.toFixed(0) + ',' + cy.toFixed(0) });
      }
      // (b) 浅底误用 t-on
      if (isOn && !isOnDarkBg) {
        issues.push({ type: '浅底误用t-on', img: name, text: tx.text.slice(0, 26), cls: tx.cls, anchor: tx.anchor,
          detail: 't-on 但中心不在任何深色填充块/粗描边上 @' + cx.toFixed(0) + ',' + cy.toFixed(0) });
      }
    });
  });
  return { issues, nText, darkShapes };
}

console.log('===== 负向对照（证明检测器有效） =====');
 const fake = [
  { title: 'CTRL-越界', svg: '<svg viewBox="0 0 360 220"><text x="5" y="30" font-size="12" class="t-gray" text-anchor="middle">这段文字很长很长一定会越界出左边缘测试</text></svg>' },
  { title: 'CTRL-深底未用t-on', svg: '<svg viewBox="0 0 360 220"><rect x="50" y="50" width="200" height="80" class="gd"/><text x="150" y="95" font-size="12" class="t-gray" text-anchor="middle">应为t-on</text></svg>' },
  { title: 'CTRL-浅底误用t-on', svg: '<svg viewBox="0 0 360 220"><rect width="360" height="220" class="bg"/><text x="180" y="110" font-size="12" class="t-on" text-anchor="middle">浅底t-on</text></svg>' },
  // 方向①：粗描边上用 t-on —— 应当【不报警】
  { title: 'CTRL-粗描边+t-on(应OK)', svg: '<svg viewBox="0 0 360 220"><g class="nof" stroke-width="20"><path class="s-gd" d="M100 100 L200 100"/></g><text x="150" y="105" font-size="12" class="t-on bold" text-anchor="middle">OK</text></svg>' },
  // 方向②：粗描边上未用 t-on —— 应当【报警】
  { title: 'CTRL-粗描边缺t-on(应报警)', svg: '<svg viewBox="0 0 360 220"><g class="nof" stroke-width="20"><path class="s-gd" d="M100 100 L200 100"/></g><text x="150" y="105" font-size="12" class="t-gray bold" text-anchor="middle">BAD</text></svg>' },
  // 方向③：粗圆弧上未用 t-on —— 应当【报警】
  { title: 'CTRL-粗圆弧缺t-on(应报警)', svg: '<svg viewBox="0 0 360 220"><g class="nof" stroke-width="20"><path class="s-c" d="M180 38 A 62 62 0 0 1 227 139"/></g><text x="236" y="74" font-size="13" class="t-gray bold" text-anchor="middle">G1</text></svg>' }
];
const ctrl = check(fake, 'control');
const ctrlA = ctrl.issues.filter(i => /缺t-on|深底未用/.test(i.type)).length;
const ctrlB = ctrl.issues.filter(i => /浅底误用/.test(i.type)).length;
const strokeFalseAlarm = ctrl.issues.filter(i => i.img.indexOf('应OK') >= 0).length;
console.log('  深底未用t-on 检出 ' + ctrlA + ' 条（应 ≥3：rect/直线/圆弧各 1）');
console.log('  浅底误用t-on 检出 ' + ctrlB + ' 条（应 ≥1）');
console.log('  「粗描边+t-on」误报 ' + strokeFalseAlarm + ' 条（应 = 0）');
const teethOk = ctrlA >= 3 && ctrlB >= 1 && strokeFalseAlarm === 0;
console.log(teethOk ? '  ✅ 检测器有效（有牙齿）' : '  ❌ 检测器失效，后续 0 结果不可信');

console.log('\n===== 正式检查：' + ITEMS.length + ' 张图片 =====');
const r = check(ITEMS, 'real');
console.log('文本节点 = ' + r.nText + ' | 深色填充块 = ' + r.darkShapes);
const byType = {};
r.issues.forEach(i => { byType[i.type] = (byType[i.type] || 0) + 1; });
console.log('问题总数 = ' + r.issues.length + ' | 分类 = ' + JSON.stringify(byType));
if (r.issues.length) {
  console.log('---- 问题清单 ----');
  r.issues.slice(0, 40).forEach(i => console.log('  [' + i.type + '] ' + i.img + ' | "' + i.text + '" | cls=' + i.cls + ' | ' + i.detail));
} else console.log('  ✅ 0 问题');
process.exit(0);
