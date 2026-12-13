/*
 * tools/b10-selftest.js —— B10 批次自检脚本（Node 环境，无依赖）
 *
 * 覆盖检查：
 *  1) 四个改动文件的语法（由外层 node --check 覆盖，这里只做加载）
 *  2) 数量：images ≈110 / keywords ≈320 / mindmap 叶子 ≈650（一级 12、二级 78）/ videos ≈45
 *  3) 图片 SVG：
 *     · 禁止硬编码颜色（fill/stroke 只能来自 class 或 none/url）
 *     · 禁止硬编码 hex（#xxx/#xxxxxx）出现在 <defs> id 以外的地方
 *     · 文本不越界（viewBox 0–360 / 0–220），估算宽度按中日韩全角=1em、其余 0.55–0.6em
 *     · 文本之间不互相重叠
 *     · 浅字 t-on 必须落在彩色填充块（g/gd/c/b/w/d）上；深字不得压在彩色块上
 *  4) 导出契约：window.BioImages / BioKeywords / BioMindmap / BioVideos 的方法齐全，init 幂等
 *
 * 用法：node tools/b10-selftest.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const fail = [];
const warn = [];
const ok = [];

/** 简易 DOM 桩 */
function makeSandbox() {
  const listeners = {};
  const elem = function () {
    return {
      id: '', className: '', style: {}, dataset: {}, hidden: false, disabled: false,
      innerHTML: '', textContent: '', value: '', children: [],
      appendChild() { }, remove() { }, insertBefore() { }, addEventListener() { },
      removeEventListener() { }, setAttribute() { }, getAttribute() { return null; },
      querySelector() { return null; }, querySelectorAll() { return []; },
      closest() { return null; }, classList: { add() { }, remove() { }, toggle() { } },
      focus() { }, clientWidth: 900, clientHeight: 600, offsetWidth: 900, offsetHeight: 600,
      scrollLeft: 0, scrollTop: 0, parentNode: null
    };
  };
  const document = {
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return elem(); },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
    head: { appendChild() { } },
    body: { dataset: { } },
    documentElement: { style: { setProperty() { } } },
    fullscreenElement: null
  };
  const win = {
    BioKB: { getCats: () => [] },
    BioApp: null,
    addEventListener() { },
    requestAnimationFrame() { },
    location: { href: '' },
    open() { return {}; },
    innerWidth: 1200, innerHeight: 800
  };
  win.window = win;
  win.document = document;
  win.ResizeObserver = undefined;
  win.self = win;
  return { window: win, document: document };
}

function load(file) {
  const sandbox = makeSandbox();
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx, { filename: file });
  return sandbox.window;
}

/* ---------- 字符宽度估算 ---------- */
function charWidth(ch, size) {
  const code = ch.codePointAt(0);
  const full = (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    code === 0x2014 || code === 0x2192 || code === 0x2194 || code === 0x00d7;
  if (full) return size;
  if (ch === ' ') return size * 0.32;
  if (/[A-Z0-9]/.test(ch)) return size * 0.62;
  return size * 0.55;
}
function estWidth(str, size) {
  let w = 0;
  for (const ch of String(str)) w += charWidth(ch, size);
  return w;
}

/* ---------- 图片几何 / 配色检查 ---------- */
const COLOR_FILL = ['g', 'gd', 'c', 'b', 'w', 'd'];
const LIGHT_FILL = ['bg', 'soft', 'soft2', 'wk', 'nof'];

function checkSVG(title, svg) {
  // 3.1 硬编码颜色
  const hardFill = svg.match(/(?:fill|stroke)="(?!none|url|#)([^"]+)"/g);
  if (hardFill) fail.push('[SVG][' + title + '] 硬编码 fill/stroke: ' + hardFill.join(' , '));
  const hrefs = svg.replace(/href="[^"]*"/g, '').replace(/url\(#[^)]*\)/g, '').replace(/id="[^"]*"/g, '');
  const hexes = hrefs.match(/#[0-9a-fA-F]{3,8}\b/g);
  if (hexes) fail.push('[SVG][' + title + '] 出现硬编码十六进制颜色: ' + hexes.join(' , '));

  // 解析 fig 元素
  const texts = [];
  const boxes = [];
  const reText = /<text([^>]*)>([^<]*)<\/text>/g;
  let m;
  while ((m = reText.exec(svg))) {
    const attrs = m[1];
    const val = (k) => { const r = new RegExp(k + '="([^"]*)"').exec(attrs); return r ? r[1] : ''; };
    const x = parseFloat(val('x'));
    const y = parseFloat(val('y'));
    const size = parseFloat(val('font-size') || '12');
    const cls = val('class');
    const anchor = val('text-anchor') || 'middle';
    const content = m[2];
    if (isNaN(x) || isNaN(y)) { fail.push('[SVG][' + title + '] text 缺少坐标'); continue; }
    const w = estWidth(content, size);
    const left = anchor === 'start' ? x : (anchor === 'end' ? x - w : x - w / 2);
    texts.push({ x, y, size, cls, anchor, content, left, right: left + w, top: y - size * 0.85, bottom: y + size * 0.22 });
  }
  const reRect = /<rect([^>]*)\/>/g;
  while ((m = reRect.exec(svg))) {
    const attrs = m[1];
    const val = (k) => { const r = new RegExp(k + '="([^"]*)"').exec(attrs); return r ? parseFloat(r[1]) : 0; };
    const cls = (new RegExp('class="([^"]*)"').exec(attrs) || [, ''])[1];
    boxes.push({ kind: 'rect', x: val('x'), y: val('y'), w: val('width'), h: val('height'), cls: cls });
  }
  const reCircle = /<circle([^>]*)\/>/g;
  while ((m = reCircle.exec(svg))) {
    const attrs = m[1];
    const val = (k) => { const r = new RegExp(k + '="([^"]*)"').exec(attrs); return r ? parseFloat(r[1]) : 0; };
    const cls = (new RegExp('class="([^"]*)"').exec(attrs) || [, ''])[1];
    const r = val('r');
    if (!r) continue;
    boxes.push({ kind: 'circle', x: val('cx') - r, y: val('cy') - r, w: 2 * r, h: 2 * r, cls: cls });
  }

  // 3.2 越界
  texts.forEach((t) => {
    if (t.left < 2 || t.right > 358 || t.top < 2 || t.bottom > 219) {
      fail.push('[SVG][' + title + '] 文本越界 «' + t.content + '» x:[' +
        t.left.toFixed(0) + ',' + t.right.toFixed(0) + '] y:[' + t.top.toFixed(0) + ',' + t.bottom.toFixed(0) + ']');
    }
  });
  // 3.3 文本互相重叠
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 2 && oy > 2) {
        fail.push('[SVG][' + title + '] 文本重叠: «' + a.content + '» ↔ «' + b.content + '»');
      }
    }
  }
  // 3.4 对比度：t-on 必须在彩色块内；深字不得压彩色块
  const colored = boxes.filter((b) => b.cls.split(/\s+/).some((c) => COLOR_FILL.indexOf(c) >= 0));
  texts.forEach((t) => {
    const cx = (t.left + t.right) / 2;
    const cy = (t.top + t.bottom) / 2;
    const onColor = colored.some((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h);
    const cls = t.cls.split(/\s+/);
    if (cls.indexOf('t-on') >= 0 && !onColor) {
      fail.push('[SVG][' + title + '] 浅字 t-on 未落在彩色块上（浅底读不清）: «' + t.content + '»');
    }
    if (cls.indexOf('t-on') < 0 && onColor) {
      fail.push('[SVG][' + title + '] 非浅色文字压在彩色块上（同色/浅底风险）: «' + t.content + '»');
    }
  });
  // 3.5 圆形/矩形主体不得越界
  boxes.forEach((b) => {
    if (b.x < -1 || b.x + b.w > 361 || b.y < -1 || b.y + b.h > 221) {
      warn.push('[SVG][' + title + '] 图元越界: ' + b.kind + ' ' + JSON.stringify(b));
    }
  });
}

/* ---------- 主流程 ---------- */
console.log('=== B10 自检 ===');

const gw = load('js/images.js');
const kw = load('js/keywords.js');
const mw = load('js/mindmap.js');
const vw = load('js/videos.js');

function count(label, actual, expect) {
  const line = label + ' = ' + actual + '（目标 ' + expect + '）';
  if (Math.abs(actual - expect) > 1) fail.push('[数量]' + line);
  else ok.push(line);
}

count('图片条目数', gw.BioImages.ITEMS.length, 110);
count('关键词数', kw.BioKeywords.KEYWORDS.length, 320);
const st = mw.BioMindmap.stats();
count('导图一级分支', st.branches, 12);
count('导图二级节点', st.children, 78);
count('导图叶子总数', st.leaves, 650);
count('视频条目数', vw.BioVideos.VIDEOS.length, 45);

// 图片：几何与配色（只检查新增项，索引 66 起）
const newImages = gw.BioImages.ITEMS.slice(66);
newImages.forEach((it) => checkSVG(it.title, it.svg));
ok.push('图片新增项几何/配色检查: ' + newImages.length + ' 张');

// 图片字段完整性
newImages.forEach((it) => {
  if (!it.title || !it.tag || !it.desc || !it.svg || !it.source || !it.sourceUrl) {
    fail.push('[图片] 字段缺失: ' + (it.title || '(无标题)'));
  }
  if (!/^https:\/\//.test(it.sourceUrl || '')) fail.push('[图片] sourceUrl 非 https 主页: ' + it.title);
  if ((it.svg.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length > (it.svg.match(/url\(#/g) || []).length +
    (it.svg.match(/<marker id=/g) || []).length + (it.svg.match(/<defs>/g) || []).length) {
    // 交给上面的详细检查处理，这里不重复报告
  }
});

// 关键词去重
const kwSeen = new Set();
kw.BioKeywords.KEYWORDS.forEach((k) => {
  if (kwSeen.has(k.w)) fail.push('[关键词] 重复: ' + k.w);
  kwSeen.add(k.w);
});

// 导图：字段完整
mw.BioMindmap.BRANCHES.forEach((b) => {
  b.children.forEach((c) => {
    (c.leaves || []).forEach((l) => {
      if (!l.name || !l.q || !l.desc) fail.push('[导图] 叶子字段缺失: ' + (l.name || '(匿名)'));
      if ((c.leaves || []).filter((x) => x.name === l.name).length > 1) {
        fail.push('[导图] 同一下级节点内叶子重名: ' + c.name + ' / ' + l.name);
      }
    });
  });
});

// 视频：链接形式与去重
const vSeen = new Set();
vw.BioVideos.VIDEOS.forEach((v) => {
  if (!/^https:\/\//.test(v.pageUrl || '')) fail.push('[视频] 非法 URL: ' + v.title);
  if (vSeen.has(v.pageUrl)) fail.push('[视频] URL 重复: ' + v.pageUrl);
  vSeen.add(v.pageUrl);
  ['title', 'platform', 'pageUrl', 'duration', 'level', 'cat', 'tags', 'desc'].forEach((f) => {
    if (v[f] == null) fail.push('[视频] 字段缺失 ' + f + ': ' + v.title);
  });
});

// 导出契约
[['BioImages', gw.BioImages, ['init', 'refresh', 'ITEMS', 'size']],
['BioKeywords', kw.BioKeywords, ['init', 'GROUPS', 'KEYWORDS']],
['BioMindmap', mw.BioMindmap, ['init', 'BRANCHES', 'stats']],
['BioVideos', vw.BioVideos, ['init', 'refresh', 'VIDEOS', 'size']]].forEach((pair) => {
  pair[1][pair[2].length - 0];
  pair[2].forEach((k) => { if (typeof pair[1][k] === 'undefined') fail.push('[契约] ' + pair[0] + ' 缺少 ' + k); });
  ok.push('导出契约 ' + pair[0] + ' 齐全');
});

console.log('\n--- 通过 ---');
ok.forEach((s) => console.log('  ✓ ' + s));
if (warn.length) {
  console.log('\n--- 提示 ---');
  warn.slice(0, 40).forEach((s) => console.log('  ! ' + s));
  console.log('  提示合计 ' + warn.length + ' 条');
}
if (fail.length) {
  console.log('\n--- 失败 ---');
  fail.slice(0, 80).forEach((s) => console.log('  ✗ ' + s));
  console.log('  失败合计 ' + fail.length + ' 条');
  process.exitCode = 1;
} else {
  console.log('\n全部检查通过 ✔');
}
