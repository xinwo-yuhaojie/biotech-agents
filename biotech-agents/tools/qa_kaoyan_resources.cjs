/* QA 冒烟：考研专区升级（资源第4 tab + 渠道分类 + 数据扩充）
 * 轻量 DOM 桩，真实触发 init / tab 切换 / 分类筛选 / 搜索，验证渲染不抛错。
 */
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  PASS ' + m); } else { fail++; console.log('  FAIL ' + m); } }

// ---- 最小 DOM 桩 ----
function makeEl(tag) {
  const el = {
    tag, _html: '', children: [], _l: {}, className: '', id: '',
    parentNode: null, value: '', style: {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    appendChild(c) { this.children.push(c); },
    addEventListener(type, fn) { this._l[type] = fn; },
    querySelector(sel) { this._qs = this._qs || {}; return this._qs[sel] || (this._qs[sel] = makeBody(sel)); }, // 按选择器缓存，保证取到同一 body 桩
    querySelectorAll() { return []; },
    getAttribute() { return null; },
    focus() {}, setSelectionRange() {},
    ownerDocument: { activeElement: null }
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return this._html; },
    set(v) { this._html = String(v); }
  });
  return el;
}
// body 桩（捕获重绘后的渲染输出）
function makeBody() {
  const b = makeEl('div');
  return b;
}

const idCache = {};
global.window = global;
global.document = {
  getElementById(id) { return idCache[id] || (idCache[id] = makeEl('div')); },
  createElement(tag) { return makeEl(tag); }
};

// ---- 加载模块 ----
require(path.resolve(__dirname, '..', 'js', 'kaoyan.js'));
const K = global.window.BioKaoyan;
ok(!!K && typeof K.init === 'function', 'BioKaoyan 模块加载成功');

// ---- init ----
const host = makeEl('div');
idCache['kaoyanRoot'] = host; // 让 init 的 target 解析为 host
let threw = null;
try { K.init(host); } catch (e) { threw = e; }
ok(!threw, 'init() 不抛错' + (threw ? ' → ' + threw.message : ''));

const wrap = host.children[0];
ok(!!wrap, 'ky-wrap 已挂载');
const skeleton = wrap.innerHTML;
ok(/开放课程与学术资源/.test(skeleton), '骨架含第4个 tab「开放课程与学术资源」');
ok(/data-ky-value="resources"/.test(skeleton), '第4 tab 按钮 data-ky-value=resources 存在');
ok(/个开放课程与学术资源/.test(skeleton), '顶部统计含资源计数');
ok(/教材书目|权威教材/.test(skeleton), '骨架默认渲染教材书目');

// ---- size 数值 ----
const sz = K.size();
console.log('  size() =', JSON.stringify(sz));
ok(sz.books === 142, 'size().books === 142（实际 ' + sz.books + '）');
ok(sz.points === 595, 'size().points === 595（实际 ' + sz.points + '）');
ok(sz.channels === 79, 'size().channels === 79（实际 ' + sz.channels + '）');
ok(sz.resources === 85, 'size().resources === 85（实际 ' + sz.resources + '）');
ok(sz.channelCats === 8, 'size().channelCats === 8（实际 ' + sz.channelCats + '）');

// ---- 导出契约 ----
ok(Array.isArray(K.RESOURCES) && K.RESOURCES.length === 85, '导出 RESOURCES（85）');
ok(Array.isArray(K.CHANNEL_CATS) && K.CHANNEL_CATS.length === 8, '导出 CHANNEL_CATS（8）');
ok(Array.isArray(K.RESOURCE_TYPES) && K.RESOURCE_TYPES.length === 5, '导出 RESOURCE_TYPES（5）');
ok(typeof K.filterResources === 'function', '导出 filterResources');
ok(typeof K.groupChannelsByCat === 'function', '导出 groupChannelsByCat');

// ---- 纯函数逻辑 ----
ok(K.filterResources('学术数据库', '').length === 24, 'filterResources(学术数据库) = 24（实际 ' + K.filterResources('学术数据库', '').length + '）');
ok(K.filterResources(ALL(), 'pubmed').length === 2, 'filterResources 关键词 pubmed → 命中 PubMed 与 PubMed Central 共 2');
const groups = K.groupChannelsByCat(K.OFFICIAL_CHANNELS || K.CHANNELS);
ok(groups.length === 8 && groups.every(g => g.items.length > 0), 'groupChannelsByCat 返回 8 个非空分组');
function ALL() { return '__all__'; }

// ---- 模拟点击：切到资源 tab ----
function click(role, value) {
  const ev = { target: { getAttribute(n) { return n === 'data-ky-role' ? role : (n === 'data-ky-value' ? value : null); }, parentNode: null } };
  wrap._l.click(ev);
}
const body = wrap.querySelector('.ky-body');
click('tab', 'resources');
const resHtml = body.innerHTML;
ok(/ky-res-grid/.test(resHtml), '资源 tab 渲染出 .ky-res-grid');
ok(/ky-res-visit|请自行检索平台主页/.test(resHtml), '资源卡片含访问按钮/灰字提示');
ok(/国内MOOC/.test(resHtml) && /学术数据库/.test(resHtml), '资源卡片含类型标签');
ok((resHtml.match(/class="ky-res"/g) || []).length === 85, '资源默认渲染卡片数 = 85（实际 ' + (resHtml.match(/class="ky-res"/g) || []).length + '）');

// 资源类型筛选：按卡片数量验证
const cRes = () => (body.innerHTML.match(/class="ky-res"/g) || []).length;
click('ky-rtype', '学术数据库');
const resHtml2 = body.innerHTML;
ok(cRes() === K.filterResources('学术数据库', '').length, '资源类型筛选（学术数据库）卡片数 = ' + K.filterResources('学术数据库', '').length + '（实际 ' + cRes() + '）');

// 资源搜索
function input(role, val) {
  const ev = { target: { getAttribute(n) { return n === 'data-ky-role' ? role : null; }, value: val } };
  wrap._l.input(ev);
}
input('reskw', 'PubMed');
const resHtml3 = body.innerHTML;
ok(cRes() === 2, '资源搜索 PubMed → 卡片数 2（实际 ' + cRes() + '）');

// 切回渠道 + 分类筛选
click('tab', 'channels');
const chHtml = body.innerHTML;
ok(/ky-chan-cat-grp/.test(chHtml), '渠道区按 category 分组渲染');
ok(/ky-ccat/.test(chHtml), '渠道区含 category 筛选 chip');
const cGrp = () => (body.innerHTML.match(/ky-chan-cat-grp/g) || []).length;
ok(cGrp() === 8, '渠道默认全部分组数 = 8（实际 ' + cGrp() + '）');
click('ky-ccat', '出版机构');
const chHtml2 = body.innerHTML;
ok(cGrp() === 1 && /出版机构/.test(chHtml2), '渠道分类筛选（出版机构）→ 仅 1 个分组且为出版机构（实际 ' + cGrp() + '）');

// ---- 结论 ----
console.log('\n==== 考研专区升级 QA：PASS ' + pass + ' / FAIL ' + fail + ' ====');
process.exit(fail ? 1 : 0);
