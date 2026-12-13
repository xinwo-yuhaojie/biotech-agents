/*
 * js/images.js —— 知识图片板块
 * 全局导出：window.BioImages（init / refresh）
 * ------------------------------------------------------------------
 * 66 张生物技术概念示意图，全部用内联 SVG 生成（自包含、可离线、无版权风险）。
 * 每张图附：标题 / 说明 / 分类 tag / 依据 source / 权威来源外链 sourceUrl。
 *
 * 主题适配：SVG 内部**不写死任何颜色**，只使用语义化 class（.bg .gd .s-c .t-gray …），
 *   颜色由本模块注入的一份 CSS 统一映射到 css/tokens.css 的变量（var(--card-alt)、
 *   var(--green-deep)、var(--ink) ……），因此浅色 / 深色模式自动跟随，不会失读。
 *
 * 交互：卡片点击放大 → 灯箱（上一张 / 下一张 / ← → 键翻页 / ＋－ 缩放 / Esc 关闭 /
 *   显示标题说明与权威来源外链）；图库支持「按分类筛选 + 关键词搜索」与空态提示。
 */
(function (root) {
  'use strict';

  /* ==================================================================
   * 一、调色板样式（唯一颜色来源：css/tokens.css 的 CSS 变量）
   * ================================================================== */
  var STYLE_ID = 'bioImagesPaletteStyle';
  var PALETTE_CSS = [
    '/* 由 js/images.js 注入：概念示意图配色，全部引用 tokens.css 变量 */',
    '.bio-svg { display: block; width: 100%; height: auto; }',
    '.bio-svg text { font-family: "PingFang SC","Microsoft YaHei","Helvetica Neue",Arial,sans-serif; }',
    '.bio-svg .bold { font-weight: 700; }',
    /* 填充 */
    '.bio-svg .bg { fill: var(--card-alt); }',
    '.bio-svg .soft { fill: var(--accent-weak); }',
    '.bio-svg .soft2 { fill: var(--surface-3); }',
    '.bio-svg .g { fill: var(--green); }',
    '.bio-svg .gd { fill: var(--green-deep); }',
    '.bio-svg .c { fill: var(--cyan); }',
    '.bio-svg .b { fill: var(--blue); }',
    '.bio-svg .w { fill: var(--warn); }',
    '.bio-svg .d { fill: var(--danger); }',
    '.bio-svg .wk { fill: var(--gray-weak); }',
    '.bio-svg .nof { fill: none; }',
    /* 描边 */
    '.bio-svg .s-g { stroke: var(--green); }',
    '.bio-svg .s-gd { stroke: var(--green-deep); }',
    '.bio-svg .s-c { stroke: var(--cyan); }',
    '.bio-svg .s-b { stroke: var(--blue); }',
    '.bio-svg .s-w { stroke: var(--warn); }',
    '.bio-svg .s-d { stroke: var(--danger); }',
    '.bio-svg .s-ln { stroke: var(--line-strong); }',
    '.bio-svg .s-wk { stroke: var(--gray-weak); }',
    /* 文字 */
    '.bio-svg .t-ink { fill: var(--ink); }',
    '.bio-svg .t-gray { fill: var(--gray); }',
    '.bio-svg .t-weak { fill: var(--gray-weak); }',
    '.bio-svg .t-on { fill: var(--on-accent); }',
    '.bio-svg .t-g { fill: var(--green); }',
    '.bio-svg .t-gd { fill: var(--green-deep); }',
    '.bio-svg .t-c { fill: var(--cyan-deep); }',
    '.bio-svg .t-b { fill: var(--blue); }',
    '.bio-svg .t-w { fill: var(--warn); }',
    '.bio-svg .t-d { fill: var(--danger); }',
    /* 筛选栏 / 空态（新增 DOM，同样只用变量） */
    '.bio-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-2);',
    '  margin: 0 0 var(--sp-4); padding: var(--sp-3);',
    '  background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--radius); }',
    '.bio-bar .bio-search { display: flex; align-items: center; gap: 6px; flex: 1 1 200px; min-width: 180px;',
    '  background: var(--surface-1); border: 1px solid var(--line); border-radius: var(--radius-pill); padding: 5px 12px; }',
    '.bio-bar .bio-search input { flex: 1 1 auto; min-width: 0; border: 0; outline: 0; background: transparent;',
    '  color: var(--ink); font-size: var(--fs-sm); font-family: inherit; }',
    '.bio-bar .bio-search input::placeholder { color: var(--gray-weak); }',
    '.bio-bar .bio-search .bio-clear { border: 0; background: transparent; color: var(--gray-weak);',
    '  cursor: pointer; font-size: var(--fs-base); line-height: 1; padding: 2px 4px; }',
    '.bio-bar .bio-chips { display: flex; flex-wrap: wrap; gap: var(--sp-2); }',
    '.bio-bar .bio-count { font-size: var(--fs-xs); color: var(--gray); margin-left: auto; }',
    '.bio-empty { display: none; padding: var(--sp-6) var(--sp-4); text-align: center;',
    '  background: var(--surface-2); border: 1px dashed var(--line-strong);',
    '  border-radius: var(--radius); color: var(--gray); }',
    '.bio-empty.show { display: block; }',
    '.bio-empty b { display: block; margin-bottom: 6px; font-size: var(--fs-md); color: var(--ink); }',
    '.bio-empty .bio-empty-act { margin-top: var(--sp-3); }',
    /* 灯箱补充样式 */
    '.lightbox-cap .img-meta { font-size: var(--fs-xs); color: var(--gray-weak); margin-top: 6px; }',
    '.lightbox-cap .img-source a { color: var(--link); }',
    '.lb-zoomflag { font-size: var(--fs-xs); color: var(--gray-weak); }'
  ].join('\n');

  /* ==================================================================
   * 二、SVG 小工具（减少重复、避免写错标签）
   * ================================================================== */

  /** SVG 开头（含主题背景） */
  var SVG_HEAD = '<svg viewBox="0 0 360 220" xmlns="http://www.w3.org/2000/svg" class="bio-svg">';
  /** SVG 结尾 */
  var SVG_TAIL = '</svg>';
  /** 画布底：跟随主题的表面色 */
  var CANVAS = '<rect width="360" height="220" class="bg"/>';

  /**
   * 包裹一段 SVG 内容为完整图形。
   * @param {string} inner SVG 内容
   * @returns {string} 完整 SVG 字符串
   */
  function S(inner) { return SVG_HEAD + CANVAS + inner + SVG_TAIL; }

  /**
   * 生成 <text>（默认居中）。
   * @param {number} x 横坐标
   * @param {number} y 基线纵坐标
   * @param {number} size 字号
   * @param {string} cls 样式类（t-gray / t-on / t-gd bold …）
   * @param {string} str 文本
   * @param {string=} anchor 对齐方式（start/middle/end），默认 middle
   * @returns {string} text 标签
   */
  function T(x, y, size, cls, str, anchor) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + size + '" class="' + cls + '"' +
      ' text-anchor="' + (anchor || 'middle') + '">' + str + '</text>';
  }

  /**
   * 生成箭头 marker（id 需在本图内唯一）。
   * @param {string} id marker id
   * @param {string} cls 颜色类（gd / c / b / d / w / ln）
   * @returns {string} defs 片段
   */
  function AR(id, cls) {
    return '<defs><marker id="' + id + '" markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto">' +
      '<path d="M0 0 L9 4 L0 8 z" class="' + cls + '"/></marker></defs>';
  }

  /* ==================================================================
   * 三、图库数据（40 张）
   * 字段：title 标题 / desc 说明 / tag 分类 / svg 内联 SVG / source 依据 / sourceUrl 来源
   * ================================================================== */
  var ITEMS = [
    /* ---------- 分子生物学 ---------- */
    {
      title: 'DNA 双螺旋', tag: '分子生物学',
      desc: '两条反向平行的多核苷酸链盘绕成双螺旋，亲水的糖-磷酸骨架在外，碱基在内按 A-T、G-C 氢键配对。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        '<path class="nof s-gd" stroke-width="5" stroke-linecap="round" d="M40 110 C60 37 80 37 100 110 C120 183 140 183 160 110 C180 37 200 37 220 110 C240 183 260 183 280 110 C300 37 320 37 340 110"/>' +
        '<path class="nof s-c" stroke-width="5" stroke-linecap="round" d="M40 110 C60 183 80 183 100 110 C120 37 140 37 160 110 C180 183 200 183 220 110 C240 37 260 37 280 110 C300 183 320 183 340 110"/>' +
        '<g class="nof s-wk" stroke-width="2">' +
        '<path d="M70 68 V98 M70 122 V152"/><path d="M130 68 V98 M130 122 V152"/>' +
        '<path d="M190 68 V98 M190 122 V152"/><path d="M250 68 V98 M250 122 V152"/>' +
        '<path d="M310 68 V98 M310 122 V152"/></g>' +
        T(70, 105, 12, 't-gd bold', 'A') + T(70, 127, 12, 't-c bold', 'T') +
        T(130, 105, 12, 't-c bold', 'A') + T(130, 127, 12, 't-gd bold', 'T') +
        T(190, 105, 12, 't-gd bold', 'G') + T(190, 127, 12, 't-c bold', 'C') +
        T(250, 105, 12, 't-c bold', 'C') + T(250, 127, 12, 't-gd bold', 'G') +
        T(310, 105, 12, 't-gd bold', 'A') + T(310, 127, 12, 't-c bold', 'T') +
        T(18, 105, 11, 't-gd bold', '5′') + T(18, 127, 11, 't-c bold', '3′') +
        T(352, 105, 11, 't-gd bold', '3′') + T(352, 127, 11, 't-c bold', '5′') +
        T(180, 196, 12, 't-gray', '两条链反向平行 · 内侧碱基 A-T / G-C 互补配对')
      )
    },
    {
      title: '中心法则', tag: '分子生物学',
      desc: '遗传信息主要流向：DNA →（转录）→ RNA →（翻译）→ 蛋白质；逆转录与 RNA 复制属于特殊情形。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('cf1', 'gd') + AR('cf2', 'w') +
        '<rect x="24" y="92" width="84" height="46" rx="12" class="gd"/>' + T(66, 121, 15, 't-on bold', 'DNA') +
        '<rect x="138" y="92" width="84" height="46" rx="12" class="c"/>' + T(180, 121, 15, 't-on bold', 'RNA') +
        '<rect x="252" y="92" width="84" height="46" rx="12" class="b"/>' + T(294, 121, 14, 't-on bold', '蛋白质') +
        '<g class="nof s-gd" stroke-width="4"><path d="M108 115 H130" marker-end="url(#cf1)"/>' +
        '<path d="M222 115 H244" marker-end="url(#cf1)"/></g>' +
        T(119, 82, 12, 't-gray', '转录') + T(233, 82, 12, 't-gray', '翻译') +
        '<path class="nof s-gd" stroke-width="3" d="M48 92 C 40 58, 92 58, 84 92" marker-end="url(#cf1)"/>' +
        T(66, 52, 11, 't-gd', '复制') +
        '<path class="nof s-w" stroke-width="3" stroke-dasharray="5 4" d="M180 138 V172 H66 V142" marker-end="url(#cf2)"/>' +
        T(123, 190, 11, 't-w', '逆转录（如逆转录病毒）') +
        T(180, 210, 11, 't-gray', '信息流向以 DNA→RNA→蛋白质为主，少数情形可逆')
      )
    },
    {
      title: 'DNA 复制叉', tag: '分子生物学',
      desc: '解旋酶打开双链后，前导链连续合成、后随链以冈崎片段不连续合成（半不连续复制），最后连接酶封口。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('rf1', 'g') +
        '<path class="nof s-gd" stroke-width="5" d="M212 104 H346"/>' +
        '<path class="nof s-c" stroke-width="5" d="M212 116 H346"/>' +
        '<path class="nof s-gd" stroke-width="5" d="M212 104 L58 56"/>' +
        '<path class="nof s-c" stroke-width="5" d="M212 116 L58 164"/>' +
        '<path class="nof s-g" stroke-width="5" d="M60 70 L196 108" marker-end="url(#rf1)"/>' +
        '<g class="nof s-g" stroke-width="5" stroke-linecap="round">' +
        '<path d="M196 109 L150 124"/><path d="M142 126 L96 140"/><path d="M88 143 L62 151"/></g>' +
        '<ellipse cx="228" cy="110" rx="30" ry="19" class="soft s-gd" stroke-width="2"/>' +
        T(228, 114, 10, 't-gd bold', '解旋酶') +
        T(300, 90, 11, 't-gray', '亲代双链（未解旋）') +
        T(46, 50, 11, 't-gd bold', '3′') + T(46, 172, 11, 't-c bold', '5′') +
        T(150, 106, 11, 't-g bold', '前导链（连续，朝复制叉延伸）') +
        T(150, 176, 11, 't-g bold', '后随链：冈崎片段（远离复制叉）') +
        T(180, 200, 11, 't-gray', '半保留复制：每个子代 DNA 保留一条母链')
      )
    },
    {
      title: '转录', tag: '分子生物学',
      desc: 'RNA 聚合酶识别启动子后局部解链，以一条链为模板按 5′→3′ 合成 RNA，遇终止子停止（U 代替 T）。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('tr1', 'g') + AR('tr2', 'gd') +
        '<path class="nof s-gd" stroke-width="5" d="M40 115 H150 C 175 95, 225 95, 250 115 H340"/>' +
        '<path class="nof s-c" stroke-width="5" d="M40 140 H150 C 175 165, 225 165, 250 140 H340"/>' +
        '<ellipse cx="200" cy="128" rx="46" ry="34" class="soft s-gd" stroke-width="3"/>' +
        T(200, 124, 11, 't-gd bold', 'RNA 聚合酶') + T(200, 140, 9, 't-gray', '（沿模板链移动）') +
        '<path class="nof s-g" stroke-width="4" d="M84 62 C 130 70, 158 88, 186 106" marker-end="url(#tr1)"/>' +
        T(70, 54, 11, 't-g bold', '5′') + T(196, 98, 10, 't-g bold', '3′') +
        T(150, 44, 11, 't-g bold', '新生 RNA（5′→3′ 延伸）') +
        '<rect x="40" y="108" width="26" height="14" rx="3" class="w"/>' +
        '<rect x="312" y="108" width="26" height="14" rx="3" class="d"/>' +
        T(53, 96, 10, 't-w bold', '启动子') + T(325, 96, 10, 't-d bold', '终止子') +
        T(100, 100, 10, 't-gd', '编码链 5′→3′') + T(100, 162, 10, 't-c', '模板链 3′→5′') +
        '<path class="nof s-gd" stroke-width="3" d="M280 72 H322" marker-end="url(#tr2)"/>' +
        T(301, 64, 10, 't-gd', '移动方向') +
        T(180, 196, 11, 't-gray', '真核转录产物还需加 5′ 帽、poly(A) 尾并剪接内含子')
      )
    },
    {
      title: '翻译', tag: '分子生物学',
      desc: '核糖体沿 mRNA 的 5′→3′ 移动，A 位接纳氨酰-tRNA，P 位肽酰-tRNA 成肽，E 位释放空载 tRNA。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<rect x="100" y="76" width="200" height="104" rx="30" class="soft s-gd" stroke-width="3"/>' +
        '<path class="nof s-b" stroke-width="4" d="M20 110 H345"/>' +
        T(128, 90, 11, 't-gd bold', 'E 位') + T(185, 90, 11, 't-gd bold', 'P 位') + T(250, 90, 11, 't-gd bold', 'A 位') +
        '<g class="nof s-wk" stroke-width="2" stroke-dasharray="4 4"><path d="M156 96 V176"/><path d="M218 96 V176"/></g>' +
        '<path class="nof s-b" stroke-width="4" d="M185 160 V118"/><circle cx="185" cy="110" r="13" class="b"/>' +
        T(185, 114, 8, 't-on bold', 'CGA') +
        '<path class="nof s-b" stroke-width="4" d="M250 160 V118"/><circle cx="250" cy="110" r="13" class="b"/>' +
        T(250, 114, 8, 't-on bold', 'AUG') +
        '<g class="nof s-b" stroke-width="5" stroke-linecap="round">' +
        '<path d="M185 162 L156 168 L128 164 L100 160 L72 156"/></g>' +
        '<g class="b"><circle cx="156" cy="168" r="5"/><circle cx="128" cy="164" r="5"/>' +
        '<circle cx="100" cy="160" r="5"/><circle cx="72" cy="156" r="5"/></g>' +
        T(48, 150, 10, 't-b bold', 'N 端') + T(212, 176, 9, 't-b', 'C 端（连 tRNA）') +
        T(60, 96, 10, 't-b bold', 'AUG') + T(326, 96, 10, 't-d bold', 'UAA') +
        T(14, 108, 10, 't-b bold', '5′', 'start') + T(352, 108, 10, 't-b bold', '3′', 'end') +
        T(60, 196, 10, 't-gray', '起始密码子') + T(326, 196, 10, 't-gray', '终止密码子') +
        T(185, 212, 10, 't-gray', '肽链自 N 端向 C 端延伸；反密码子与密码子反向互补')
      )
    },

    /* ---------- 基因工程 / CRISPR ---------- */
    {
      title: 'CRISPR-Cas9 编辑', tag: '基因工程/CRISPR',
      desc: 'sgRNA 的 20 nt 间隔序列与靶链互补；PAM（5′-NGG-3′）位于非靶链原间隔序列的 3′ 侧，Cas9 在 PAM 上游第 3 bp 处切开双链（平末端）。',
      source: '美国国家人类基因组研究所（NHGRI）· CRISPR 词条', sourceUrl: 'https://www.genome.gov/genetics-glossary/CRISPR',
      svg: S(
        '<rect x="60" y="82" width="160" height="18" rx="4" class="soft2 s-gd" stroke-width="2"/>' +
        '<rect x="228" y="82" width="40" height="18" rx="4" class="w"/>' +
        '<path class="nof s-gd" stroke-width="6" stroke-linecap="round" d="M40 91 H198"/>' +
        '<path class="nof s-gd" stroke-width="6" stroke-linecap="round" d="M210 91 H340"/>' +
        '<path class="nof s-c" stroke-width="6" stroke-linecap="round" d="M40 123 H198"/>' +
        '<path class="nof s-c" stroke-width="6" stroke-linecap="round" d="M210 123 H340"/>' +
        '<path class="nof s-d" stroke-width="2" stroke-dasharray="4 4" d="M204 72 V142"/>' +
        T(140, 72, 11, 't-gd bold', '原间隔序列（20 nt）') +
        T(248, 66, 11, 't-w bold', 'PAM 5′-NGG-3′') +
        '<g class="nof s-c" stroke-width="2" stroke-dasharray="3 3">' +
        '<path d="M80 129 V142"/><path d="M110 129 V142"/><path d="M140 129 V142"/>' +
        '<path d="M170 129 V142"/><path d="M198 129 V142"/></g>' +
        '<path class="nof s-b" stroke-width="4" d="M60 148 H220"/>' +
        '<path class="nof s-b" stroke-width="3" d="M220 148 q22 -22 40 -4 q18 18 40 -2"/>' +
        T(52, 152, 10, 't-b bold', '5′') + T(232, 152, 10, 't-b bold', '3′') +
        T(140, 170, 10, 't-b', 'sgRNA 间隔序列（与靶链互补）') +
        T(272, 168, 10, 't-b', '骨架 scaffold') +
        T(204, 190, 10, 't-d bold', '双链断裂（DSB，平末端）') +
        T(180, 210, 10, 't-gray', 'Cas9 切开后由细胞自身的修复途径决定编辑结果')
      )
    },
    {
      title: 'CRISPR 修复：NHEJ 与 HDR', tag: '基因工程/CRISPR',
      desc: '双链断裂后：非同源末端连接（NHEJ）易产生随机插入/缺失，常用于敲除；同源定向修复（HDR）借模板实现精确改写。',
      source: '美国国家人类基因组研究所（NHGRI）', sourceUrl: 'https://www.genome.gov/',
      svg: S(
        AR('cr1', 'd') + AR('cr2', 'g') +
        '<path class="nof s-gd" stroke-width="6" stroke-linecap="round" d="M40 62 H158"/>' +
        '<path class="nof s-gd" stroke-width="6" stroke-linecap="round" d="M202 62 H322"/>' +
        '<path class="nof s-c" stroke-width="6" stroke-linecap="round" d="M40 78 H158"/>' +
        '<path class="nof s-c" stroke-width="6" stroke-linecap="round" d="M202 78 H322"/>' +
        '<path class="nof s-d" stroke-width="2" stroke-dasharray="4 4" d="M180 50 V92"/>' +
        T(180, 40, 11, 't-d bold', '双链断裂（DSB）') +
        '<path class="nof s-d" stroke-width="3" d="M150 92 C 120 112, 100 116, 88 132" marker-end="url(#cr1)"/>' +
        '<path class="nof s-g" stroke-width="3" d="M212 92 C 244 112, 262 116, 276 132" marker-end="url(#cr2)"/>' +
        '<rect x="16" y="132" width="152" height="54" rx="12" class="soft s-d" stroke-width="2"/>' +
        T(92, 152, 12, 't-d bold', 'NHEJ 非同源末端连接') +
        T(92, 170, 10, 't-gray', '随机 indel → 移码 → 基因敲除') +
        T(92, 182, 9, 't-weak', '各期均活跃，效率高、易出错') +
        '<rect x="192" y="132" width="152" height="54" rx="12" class="soft s-g" stroke-width="2"/>' +
        T(268, 152, 12, 't-gd bold', 'HDR 同源定向修复') +
        T(268, 170, 10, 't-gray', '供体模板 → 精确敲入/点突变') +
        T(268, 182, 9, 't-weak', '主要在 S/G2，效率较低') +
        T(180, 210, 10, 't-gray', '选择何种修复途径，是实验设计的关键')
      )
    },
    {
      title: '限制酶与黏性末端', tag: '基因工程/CRISPR',
      desc: '以 EcoRI 为例：识别回文序列 5′-GAATTC-3′，在 G 与 A 之间切开（G^AATTC），两条链切点错开 4 个碱基，产生互补的 5′ 突出端。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '切割前：EcoRI 识别 5′-GAATTC-3′（回文序列）') +
        '<path class="nof s-gd" stroke-width="5" d="M40 62 H322"/><path class="nof s-c" stroke-width="5" d="M40 86 H322"/>' +
        '<g class="t-gd bold" font-size="12">' +
        T(60, 54, 12, 't-gray', 'N') + T(90, 54, 12, 't-gray', 'N') + T(120, 54, 12, 't-gd bold', 'G') +
        T(150, 54, 12, 't-gd bold', 'A') + T(180, 54, 12, 't-gd bold', 'A') + T(210, 54, 12, 't-gd bold', 'T') +
        T(240, 54, 12, 't-gd bold', 'T') + T(270, 54, 12, 't-gd bold', 'C') + T(300, 54, 12, 't-gray', 'N') +
        '</g>' +
        '<g>' +
        T(60, 102, 12, 't-gray', 'N') + T(90, 102, 12, 't-gray', 'N') + T(120, 102, 12, 't-c bold', 'C') +
        T(150, 102, 12, 't-c bold', 'T') + T(180, 102, 12, 't-c bold', 'T') + T(210, 102, 12, 't-c bold', 'A') +
        T(240, 102, 12, 't-c bold', 'A') + T(270, 102, 12, 't-c bold', 'G') + T(300, 102, 12, 't-gray', 'N') +
        '</g>' +
        '<g class="nof s-d" stroke-width="2" stroke-dasharray="5 4"><path d="M135 44 V106"/><path d="M255 44 V106"/></g>' +
        T(135, 118, 10, 't-d bold', '切点') + T(255, 118, 10, 't-d bold', '切点') +
        '<path class="nof s-gd" stroke-width="5" d="M40 158 H150"/><path class="nof s-c" stroke-width="5" d="M40 182 H200"/>' +
        '<path class="nof s-gd" stroke-width="5" d="M240 158 H342"/><path class="nof s-c" stroke-width="5" d="M290 182 H342"/>' +
        T(176, 206, 10, 't-w bold', '5′ 突出端 AATT') + T(266, 206, 10, 't-w bold', '5′ 突出端 AATT') +
        T(180, 216, 9, 't-gray', '同酶切出的黏性末端可互补退火，由 DNA 连接酶封口')
      )
    },
    {
      title: '质粒与基因克隆流程', tag: '基因工程/CRISPR',
      desc: '目的片段与载体经同种限制酶切割、DNA 连接酶拼接成重组质粒，转化宿主后用抗性标记/蓝白斑筛选，再酶切或测序鉴定。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('cl1', 'gd') +
        '<circle cx="62" cy="70" r="32" class="nof s-gd" stroke-width="5"/>' +
        '<rect x="48" y="60" width="28" height="20" rx="3" class="w"/>' +
        T(62, 120, 11, 't-gray', '质粒载体') +
        '<rect x="110" y="60" width="40" height="20" rx="3" class="b"/>' +
        T(130, 120, 11, 't-gray', '目的基因') +
        '<circle cx="212" cy="70" r="32" class="nof s-c" stroke-width="5"/>' +
        '<rect x="198" y="60" width="28" height="20" rx="3" class="b"/>' +
        T(212, 120, 11, 't-gray', '重组质粒') +
        '<path class="nof s-gd" stroke-width="3" d="M248 70 H280" marker-end="url(#cl1)"/>' +
        '<ellipse cx="314" cy="70" rx="32" ry="21" class="soft s-gd" stroke-width="3"/>' +
        T(314, 74, 11, 't-gd', '转化宿主') +
        T(180, 44, 11, 't-gray', '同种限制酶切 → 连接酶拼接') +
        '<g class="g"><circle cx="120" cy="176" r="8"/><circle cx="160" cy="184" r="8"/>' +
        '<circle cx="200" cy="174" r="8"/><circle cx="240" cy="184" r="8"/></g>' +
        T(180, 158, 11, 't-gray', '筛选（抗性标记 / 蓝白斑）→ 鉴定（酶切 / 测序）') +
        T(180, 206, 10, 't-gray', '载体需含：复制起点、选择标记、多克隆位点')
      )
    },

    /* ---------- 蛋白质与结构 ---------- */
    {
      title: '蛋白质四级结构', tag: '蛋白质与结构',
      desc: '一级（氨基酸序列）→ 二级（α 螺旋/β 折叠）→ 三级（整链折叠）→ 四级（多亚基聚合）。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        T(16, 30, 13, 't-gd bold', '一级', 'start') +
        '<path class="nof s-b" stroke-width="5" stroke-linecap="round" d="M70 24 H290"/>' +
        T(86, 40, 10, 't-b', 'N') + T(180, 40, 10, 't-b', '氨基酸序列（肽键相连）') + T(298, 40, 10, 't-b', 'C') +
        T(16, 80, 13, 't-gd bold', '二级', 'start') +
        '<path class="nof s-c" stroke-width="5" stroke-linecap="round" d="M70 74 q15 -22 30 0 t30 0 t30 0 t30 0"/>' +
        '<path class="nof s-c" stroke-width="5" stroke-linecap="round" d="M212 74 H288" marker-end="url(#pp1)"/>' +
        AR('pp1', 'c') +
        T(104, 96, 10, 't-c', 'α 螺旋') + T(252, 96, 10, 't-c', 'β 折叠') +
        T(16, 130, 13, 't-gd bold', '三级', 'start') +
        '<path class="soft s-gd" stroke-width="3" d="M78 112 q40 -38 90 -8 q40 24 80 -6 q30 -20 60 10 q-20 38 -70 28 q-50 -8 -90 12 q-40 12 -70 -12 z"/>' +
        T(180, 146, 11, 't-gd', '整条肽链的空间折叠') +
        T(16, 182, 13, 't-gd bold', '四级', 'start') +
        '<g class="b" opacity="0.85"><circle cx="95" cy="176" r="16"/><circle cx="135" cy="186" r="16"/>' +
        '<circle cx="180" cy="173" r="16"/><circle cx="225" cy="187" r="16"/></g>' +
        T(252, 182, 10, 't-b', '多亚基聚合（如血红蛋白）') +
        T(180, 212, 11, 't-gray', '结构层次递进：序列 → 局部折叠 → 整体构象 → 亚基组装')
      )
    },
    {
      title: '蛋白质二级结构：α 螺旋与 β 折叠', tag: '蛋白质与结构',
      desc: '主链上的氢键维持二级结构：α 螺旋内为 i→i+4 氢键，β 折叠为链间氢键，侧链不参与形成。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        T(95, 30, 13, 't-gd bold', 'α 螺旋') +
        '<path class="nof s-gd" stroke-width="6" stroke-linecap="round" d="M95 48 C 128 60, 128 82, 95 94 C 62 106, 62 128, 95 140 C 128 152, 128 172, 95 184"/>' +
        '<g class="nof s-c" stroke-width="2" stroke-dasharray="4 3">' +
        '<path d="M95 56 V86"/><path d="M95 98 V128"/><path d="M95 142 V172"/></g>' +
        T(150, 92, 10, 't-c', 'i → i+4 氢键') +
        T(95, 202, 10, 't-gray', '每圈约 3.6 个残基，螺距约 0.54 nm') +
        T(268, 30, 13, 't-gd bold', 'β 折叠') +
        '<path class="nof s-b" stroke-width="7" d="M204 78 H328" marker-end="url(#bs1)"/>' +
        '<path class="nof s-b" stroke-width="7" d="M328 108 H204" marker-end="url(#bs2)"/>' +
        '<path class="nof s-b" stroke-width="7" d="M204 138 H328" marker-end="url(#bs3)"/>' +
        AR('bs1', 'b') + AR('bs2', 'b') + AR('bs3', 'b') +
        '<g class="nof s-c" stroke-width="2" stroke-dasharray="4 3">' +
        '<path d="M232 86 V100"/><path d="M268 86 V100"/><path d="M304 86 V100"/>' +
        '<path d="M232 116 V130"/><path d="M268 116 V130"/><path d="M304 116 V130"/></g>' +
        T(268, 168, 10, 't-gray', '平行 / 反平行排列，链间氢键') +
        T(268, 186, 10, 't-gray', '箭头方向表示 N 端 → C 端') +
        T(180, 214, 10, 't-gray', '二级结构由主链氢键维持，侧链（R 基）不参与')
      )
    },
    {
      title: '病毒结构', tag: '蛋白质与结构',
      desc: '病毒由核酸核心（DNA 或 RNA）与蛋白质衣壳组成，部分病毒另具脂质包膜与刺突，必须依赖宿主细胞复制。',
      source: 'RCSB PDB（结构数据库）', sourceUrl: 'https://www.rcsb.org/',
      svg: S(
        '<circle cx="180" cy="104" r="74" class="nof s-gd" stroke-width="2" stroke-dasharray="3 3"/>' +
        '<circle cx="180" cy="104" r="66" class="soft2 s-c" stroke-width="3"/>' +
        '<circle cx="180" cy="104" r="38" class="b" opacity="0.9"/>' +
        T(180, 109, 13, 't-on bold', '核酸') +
        '<g class="gd">' +
        '<circle cx="180" cy="38" r="8"/><circle cx="246" cy="56" r="8"/><circle cx="286" cy="104" r="8"/>' +
        '<circle cx="246" cy="152" r="8"/><circle cx="180" cy="170" r="8"/><circle cx="114" cy="152" r="8"/>' +
        '<circle cx="74" cy="104" r="8"/><circle cx="114" cy="56" r="8"/></g>' +
        '<g class="nof s-gd" stroke-width="3">' +
        '<path d="M180 30 V16"/><path d="M286 96 V82"/><path d="M180 178 V192"/><path d="M74 96 V82"/></g>' +
        T(180, 28, 10, 't-gd bold', '刺突（包膜蛋白）') +
        T(180, 202, 10, 't-gd', '包膜（脂质双层）') +
        T(104, 60, 10, 't-c bold', '衣壳') +
        T(180, 214, 9, 't-gray', '核酸核心 + 衣壳 +（部分）包膜与刺突，须依赖宿主复制')
      )
    },

    /* ---------- 细胞生物学 ---------- */
    {
      title: '细胞结构', tag: '细胞生物学',
      desc: '真核细胞以膜系统分区：细胞核储存遗传信息，线粒体供能，内质网与核糖体负责蛋白合成与运输。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<ellipse cx="180" cy="104" rx="150" ry="80" class="soft s-gd" stroke-width="4"/>' +
        '<circle cx="112" cy="92" r="40" class="soft2 s-gd" stroke-width="3"/>' +
        '<circle cx="112" cy="92" r="15" class="gd"/>' +
        '<ellipse cx="243" cy="86" rx="38" ry="24" class="soft2 s-c" stroke-width="3"/>' +
        '<path class="nof s-c" stroke-width="3" d="M215 86 q14 -14 28 0 q14 14 28 0"/>' +
        '<path class="nof s-b" stroke-width="4" stroke-dasharray="2 6" d="M200 138 q40 -20 78 0 q20 12 40 4"/>' +
        '<g class="b"><circle cx="72" cy="150" r="6"/><circle cx="292" cy="148" r="6"/><circle cx="312" cy="120" r="6"/></g>' +
        T(112, 158, 11, 't-gray', '细胞核（含染色质）') +
        T(243, 130, 11, 't-gray', '线粒体') +
        T(244, 172, 11, 't-gray', '内质网') +
        T(82, 174, 11, 't-gray', '核糖体') +
        T(180, 200, 11, 't-gray', '真核细胞：膜系统分区，各细胞器分工协作')
      )
    },
    {
      title: '细胞膜流动镶嵌模型', tag: '细胞生物学',
      desc: '磷脂双分子层构成骨架（亲水头朝外、疏水尾朝内），膜蛋白镶嵌或贯穿其中，膜组分可侧向流动。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<g class="c">' +
        '<circle cx="46" cy="88" r="8"/><circle cx="86" cy="88" r="8"/><circle cx="126" cy="88" r="8"/>' +
        '<circle cx="166" cy="88" r="8"/><circle cx="206" cy="88" r="8"/><circle cx="246" cy="88" r="8"/>' +
        '<circle cx="286" cy="88" r="8"/><circle cx="326" cy="88" r="8"/>' +
        '<circle cx="46" cy="132" r="8"/><circle cx="86" cy="132" r="8"/><circle cx="126" cy="132" r="8"/>' +
        '<circle cx="166" cy="132" r="8"/><circle cx="206" cy="132" r="8"/><circle cx="246" cy="132" r="8"/>' +
        '<circle cx="286" cy="132" r="8"/><circle cx="326" cy="132" r="8"/></g>' +
        '<g class="nof s-c" stroke-width="4">' +
        '<path d="M46 96 V124"/><path d="M86 96 V124"/><path d="M126 96 V124"/><path d="M166 96 V124"/>' +
        '<path d="M206 96 V124"/><path d="M246 96 V124"/><path d="M286 96 V124"/><path d="M326 96 V124"/></g>' +
        '<rect x="96" y="56" width="40" height="108" rx="12" class="b" opacity="0.9"/>' +
        '<rect x="216" y="50" width="34" height="116" rx="12" class="gd" opacity="0.9"/>' +
        T(116, 188, 10, 't-b bold', '贯穿蛋白') + T(233, 190, 10, 't-gd bold', '通道蛋白') +
        T(180, 210, 10, 't-gray', '磷脂双分子层 + 膜蛋白：可流动、选择透过')
      )
    },
    {
      title: '线粒体', tag: '细胞生物学',
      desc: '双层膜细胞器，内膜折叠成嵴以扩大面积，是有氧呼吸第二、三阶段与 ATP 生成的主要场所（半自主，含自身 DNA）。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<ellipse cx="180" cy="100" rx="146" ry="74" class="soft s-gd" stroke-width="5"/>' +
        '<ellipse cx="180" cy="100" rx="124" ry="56" class="soft2 s-c" stroke-width="4"/>' +
        '<path class="nof s-c" stroke-width="5" d="M64 100 q24 -44 54 -18 q30 26 60 -4 q30 -30 60 0 q30 30 58 -4"/>' +
        '<path class="nof s-c" stroke-width="5" d="M64 100 q24 44 54 18 q30 -26 60 4 q30 30 60 0 q30 -30 58 4"/>' +
        T(180, 40, 11, 't-gd', '外膜平滑 · 内膜折叠成嵴') +
        T(180, 190, 11, 't-gray', '基质含 mtDNA 与核糖体：半自主细胞器') +
        T(180, 210, 10, 't-gray', '丙酮酸氧化、三羧酸循环与氧化磷酸化场所')
      )
    },
    {
      title: '光合作用', tag: '细胞生物学',
      desc: '在叶绿体中进行：类囊体膜上的光反应产生 ATP、NADPH 并放出 O₂；基质中的暗反应（卡尔文循环）固定 CO₂ 合成糖。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        AR('ps1', 'w') +
        '<circle cx="52" cy="46" r="20" class="w"/>' +
        '<g class="nof s-w" stroke-width="3"><path d="M52 18 V8"/><path d="M26 28 L18 20"/><path d="M78 28 L86 20"/></g>' +
        T(52, 84, 10, 't-w bold', '光能') +
        '<path class="nof s-w" stroke-width="3" d="M70 60 L110 88" marker-end="url(#ps1)"/>' +
        '<ellipse cx="198" cy="112" rx="124" ry="66" class="soft2 s-c" stroke-width="4"/>' +
        '<g class="nof s-c" stroke-width="3">' +
        '<path d="M104 110 q20 -18 40 0 q20 18 40 0 q20 -18 40 0"/>' +
        '<path d="M104 132 q20 -18 40 0 q20 18 40 0 q20 -18 40 0"/></g>' +
        T(198, 62, 11, 't-c', '类囊体（光反应：ATP / NADPH / O₂）') +
        T(198, 168, 11, 't-gray', '基质（暗反应：卡尔文循环固定 CO₂）') +
        T(198, 196, 11, 't-gray', '总反应：CO₂ + H₂O —光能/叶绿体→ 糖 + O₂')
      )
    },
    {
      title: '有丝分裂', tag: '细胞生物学',
      desc: '前期（染色体凝缩、纺锤体形成）→ 中期（排列在赤道板）→ 后期（姐妹染色单体分开移向两极）→ 末期（核膜重建、胞质分裂）。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        '<circle cx="52" cy="102" r="32" class="soft s-gd" stroke-width="3"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M38 92 q14 10 28 0 M38 112 q14 10 28 0"/>' +
        T(52, 154, 11, 't-gray', '前期') +
        '<circle cx="142" cy="102" r="32" class="soft s-gd" stroke-width="3"/>' +
        '<path class="nof s-gd" stroke-width="4" d="M110 102 H174"/>' +
        T(142, 154, 11, 't-gray', '中期') +
        '<circle cx="232" cy="102" r="32" class="soft s-gd" stroke-width="3"/>' +
        '<path class="nof s-gd" stroke-width="4" d="M212 90 h16 M212 114 h16"/>' +
        '<path class="nof s-gd" stroke-width="4" d="M252 90 h-16 M252 114 h-16"/>' +
        T(232, 154, 11, 't-gray', '后期') +
        '<circle cx="322" cy="86" r="21" class="soft s-gd" stroke-width="3"/>' +
        '<circle cx="322" cy="122" r="21" class="soft s-gd" stroke-width="3"/>' +
        T(322, 158, 10, 't-gray', '末期') +
        '<g class="nof s-wk" stroke-width="3"><path d="M84 102 H110"/><path d="M174 102 H200"/><path d="M264 102 H292"/></g>' +
        T(180, 190, 11, 't-gray', '染色体先复制再均分，子细胞染色体数与母细胞一致') +
        T(180, 210, 10, 't-gray', '中期染色体形态最清晰，常用于核型分析')
      )
    },
    {
      title: '神经元', tag: '细胞生物学',
      desc: '神经细胞由胞体、树突（接收信号）与轴突（传出冲动）构成，是神经系统结构与功能的基本单位。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        '<g class="nof s-gd" stroke-width="5" stroke-linecap="round">' +
        '<path d="M118 106 q-38 -38 -66 -48"/><path d="M118 106 q-38 10 -72 4"/><path d="M118 106 q-38 40 -62 54"/>' +
        '<path d="M148 106 H296"/><path d="M296 106 q14 -28 34 -36"/><path d="M296 106 q14 28 34 36"/>' +
        '<path d="M296 106 h40"/></g>' +
        '<circle cx="133" cy="106" r="27" class="soft s-gd" stroke-width="4"/>' +
        '<circle cx="133" cy="106" r="9" class="gd"/>' +
        T(133, 154, 11, 't-gray', '胞体') +
        T(56, 44, 11, 't-gray', '树突（接收）') +
        T(302, 158, 11, 't-gray', '轴突末梢（传出）') +
        T(222, 90, 10, 't-gd', '轴突（传导电信号）') +
        T(180, 190, 11, 't-gray', '信号方向：树突 → 胞体 → 轴突 → 下一个神经元') +
        T(180, 210, 10, 't-gray', '神经元之间多通过突触（化学信号）传递')
      )
    },
    {
      title: '细胞周期与检查点', tag: '细胞生物学',
      desc: '细胞周期依次为 G1（生长）→ S（DNA 复制）→ G2（准备）→ M（分裂）；检查点监控 DNA 完整性与染色体附着，异常时暂停周期。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<g class="nof" stroke-width="20" stroke-linecap="butt">' +
        '<path class="s-gd" d="M180 38 A 62 62 0 0 1 227 139"/>' +
        '<path class="s-c" d="M227 139 A 62 62 0 0 1 131 170"/>' +
        '<path class="s-b" d="M131 170 A 62 62 0 0 1 105 99"/>' +
        '<path class="s-w" d="M105 99 A 62 62 0 0 1 180 38"/></g>' +
        '<path class="gd" d="M172 24 L190 30 L172 36 z"/>' +
        T(236, 74, 13, 't-on bold', 'G1') + T(187, 180, 13, 't-on bold', 'S') +
        T(106, 139, 12, 't-on bold', 'G2') + T(128, 51, 13, 't-on bold', 'M') +
        T(180, 200, 10, 't-gray', '① G1/S 检查点：DNA 损伤与生长信号（限制点）') +
        T(180, 214, 10, 't-gray', '② G2/M 与 ③ 纺锤体检查点：复制完成情况与染色体附着')
      )
    },

    /* ---------- 酶与代谢 ---------- */
    {
      title: '酶-底物结合', tag: '酶与代谢',
      desc: '底物进入酶的活性中心，酶构象发生诱导契合，稳定过渡态、降低活化能；反应前后酶本身不被消耗。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<path class="soft s-gd" stroke-width="4" d="M40 60 q60 -30 120 10 q70 40 150 0 q30 -10 30 30 q0 60 -60 70 q-90 18 -150 -10 q-50 -22 -90 -40 q-30 -14 -10 -60 z"/>' +
        '<path class="nof s-gd" stroke-width="3" stroke-dasharray="4 4" d="M150 92 q30 -15 60 5"/>' +
        '<circle cx="180" cy="108" r="22" class="w"/>' +
        T(180, 113, 13, 't-on bold', 'S') +
        T(96, 40, 13, 't-gd bold', '酶（活性中心）') +
        T(180, 196, 11, 't-gray', '底物嵌入活性中心 → 诱导契合 → 降低活化能')
      )
    },
    {
      title: '米氏方程与酶动力学', tag: '酶与代谢',
      desc: 'v = Vmax·[S] / (Km + [S])。Km 为反应速度达到 ½ Vmax 时的底物浓度，通常越小表示酶与底物亲和力越高。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<path class="nof s-ln" stroke-width="3" d="M50 180 H336"/><path class="nof s-ln" stroke-width="3" d="M50 180 V30"/>' +
        '<path class="nof s-gd" stroke-width="4" d="M50 170 C 84 132, 98 118, 110 110 C 158 78, 250 62, 336 56"/>' +
        '<path class="nof s-d" stroke-width="2" stroke-dasharray="6 5" d="M50 50 H336"/>' +
        '<g class="nof s-d" stroke-width="2" stroke-dasharray="5 4"><path d="M110 180 V110"/><path d="M110 110 H50"/></g>' +
        T(336, 42, 11, 't-d bold', 'Vmax', 'end') +
        T(46, 114, 10, 't-gray', '½ Vmax', 'end') +
        T(110, 196, 11, 't-d bold', 'Km') +
        T(210, 34, 12, 't-ink bold', 'v = Vmax·[S] / (Km + [S])') +
        T(36, 44, 11, 't-gray', 'v', 'end') + T(336, 196, 11, 't-gray', '[S]', 'end') +
        T(180, 214, 10, 't-gray', '底物浓度足够高时趋于饱和，速度接近 Vmax')
      )
    },
    {
      title: '糖酵解', tag: '酶与代谢',
      desc: '在细胞质基质中进行、不需要氧：1 分子葡萄糖（6C）裂解为 2 分子丙酮酸（3C），消耗 2 ATP、生成 4 ATP，净得 2 ATP 与 2 NADH。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('gl1', 'gd') +
        '<path class="soft s-gd" stroke-width="4" d="M62 78 L94 96 V148 L62 166 L30 148 V96 Z"/>' +
        T(62, 118, 11, 't-gd bold', '葡萄糖') + T(62, 134, 10, 't-gray', '（6C）') +
        '<path class="nof s-gd" stroke-width="4" d="M100 122 H188" marker-end="url(#gl1)"/>' +
        '<path class="soft s-c" stroke-width="4" d="M252 92 L286 108 L252 124 Z"/>' +
        '<path class="soft s-c" stroke-width="4" d="M252 140 L286 156 L252 172 Z"/>' +
        T(316, 122, 11, 't-c bold', '丙酮酸 ×2') +
        T(316, 138, 10, 't-gray', '（3C）') +
        '<rect x="112" y="76" width="76" height="20" rx="10" class="soft s-d" stroke-width="2"/>' +
        T(150, 90, 10, 't-d bold', '消耗 2 ATP') +
        '<rect x="112" y="146" width="76" height="20" rx="10" class="soft s-g" stroke-width="2"/>' +
        T(150, 160, 10, 't-gd bold', '生成 4 ATP') +
        '<rect x="112" y="172" width="76" height="20" rx="10" class="soft s-b" stroke-width="2"/>' +
        T(150, 186, 10, 't-b bold', '生成 2 NADH') +
        T(180, 32, 12, 't-gd bold', '糖酵解（细胞质基质 · 无需 O₂）') +
        T(180, 210, 10, 't-gray', '净产：2 丙酮酸 + 2 ATP + 2 NADH')
      )
    },
    {
      title: '三羧酸循环（TCA）', tag: '酶与代谢',
      desc: '乙酰辅酶 A 进入循环被彻底氧化：释放 CO₂，生成 NADH、FADH₂ 与少量 GTP/ATP，为呼吸链提供还原当量。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('tc1', 'c') + AR('tc2', 'd') +
        '<circle cx="180" cy="112" r="68" class="nof s-gd" stroke-width="24" stroke-dasharray="18 10"/>' +
        T(180, 112, 14, 't-gd bold', 'TCA') + T(180, 130, 10, 't-gray', '循环') +
        '<path class="nof s-c" stroke-width="3" d="M98 62 L66 36" marker-end="url(#tc1)"/>' +
        '<path class="nof s-d" stroke-width="3" d="M262 62 L298 36" marker-end="url(#tc2)"/>' +
        T(70, 26, 10, 't-c', '乙酰-CoA 进入') + T(298, 26, 10, 't-d', 'CO₂ 释放') +
        '<g class="t-gd bold" font-size="12">' +
        T(56, 138, 12, 't-gd bold', 'NADH') + T(56, 158, 12, 't-gd bold', 'FADH₂') +
        T(304, 138, 12, 't-gd bold', 'GTP') + T(304, 158, 12, 't-gd bold', 'ATP') + '</g>' +
        T(180, 196, 11, 't-gray', '线粒体基质中进行：糖、脂、氨基酸的共同通路') +
        T(180, 214, 10, 't-gray', '每轮循环产生 3 NADH + 1 FADH₂ + 1 GTP + 2 CO₂')
      )
    },
    {
      title: '电子传递链与 ATP 合酶', tag: '酶与代谢',
      desc: '电子经复合体 Ⅰ→Ⅳ 传递并泵出质子形成跨膜梯度；质子经 ATP 合酶回流，驱动 ADP 磷酸化生成 ATP（化学渗透）。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('et1', 'd') +
        '<rect x="40" y="70" width="278" height="16" class="soft2 s-c" stroke-width="2"/>' +
        '<rect x="40" y="134" width="278" height="16" class="soft2 s-c" stroke-width="2"/>' +
        T(250, 62, 11, 't-c', '膜间隙（H⁺ 浓度高）') +
        T(180, 166, 11, 't-c', '基质（H⁺ 浓度低）') +
        '<rect x="60" y="74" width="34" height="56" rx="6" class="gd"/>' +
        '<rect x="112" y="74" width="34" height="56" rx="6" class="g"/>' +
        '<rect x="164" y="74" width="34" height="56" rx="6" class="c"/>' +
        '<rect x="216" y="74" width="34" height="56" rx="6" class="b"/>' +
        '<g class="nof s-d" stroke-width="3"><path d="M77 74 V52" marker-end="url(#et1)"/>' +
        '<path d="M181 74 V52" marker-end="url(#et1)"/><path d="M233 74 V52" marker-end="url(#et1)"/></g>' +
        '<g class="t-on bold" font-size="11">' +
        T(77, 104, 11, 't-on bold', 'Ⅰ') + T(129, 104, 11, 't-on bold', 'Ⅱ') +
        T(181, 104, 11, 't-on bold', 'Ⅲ') + T(233, 104, 11, 't-on bold', 'Ⅳ') + '</g>' +
        T(129, 60, 9, 't-weak', '不泵 H⁺') +
        '<rect x="286" y="66" width="32" height="72" rx="10" class="w"/>' +
        T(302, 108, 10, 't-on bold', 'ATP') + T(302, 124, 9, 't-on', '合酶') +
        T(180, 190, 11, 't-gray', 'H⁺ 顺电化学梯度回流 → 驱动 ATP 合成') +
        T(180, 210, 10, 't-gray', '复合体 Ⅱ 传递电子但不泵出质子')
      )
    },

    /* ---------- 生物信息学 ---------- */
    {
      title: '高通量测序流程', tag: '生物信息学',
      desc: '文库制备 → 上机测序（边合成边测序或纳米孔）→ 碱基识别 → 比对/组装 → 变异与表达分析。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('sq1', 'gd') +
        '<rect x="18" y="66" width="76" height="44" rx="12" class="b"/>' + T(56, 93, 11, 't-on bold', '文库制备') +
        '<rect x="112" y="66" width="76" height="44" rx="12" class="c"/>' + T(150, 93, 11, 't-on bold', '上机测序') +
        '<rect x="206" y="66" width="76" height="44" rx="12" class="gd"/>' + T(244, 93, 11, 't-on bold', '碱基识别') +
        '<rect x="300" y="66" width="48" height="44" rx="12" class="g"/>' + T(324, 93, 11, 't-on bold', '分析') +
        '<g class="nof s-gd" stroke-width="3"><path d="M94 88 H108" marker-end="url(#sq1)"/>' +
        '<path d="M188 88 H202" marker-end="url(#sq1)"/><path d="M282 88 H296" marker-end="url(#sq1)"/></g>' +
        '<g class="b"><circle cx="46" cy="140" r="6"/><circle cx="76" cy="150" r="6"/><circle cx="106" cy="138" r="6"/>' +
        '<circle cx="136" cy="152" r="6"/><circle cx="166" cy="140" r="6"/><circle cx="196" cy="150" r="6"/>' +
        '<circle cx="226" cy="138" r="6"/><circle cx="256" cy="152" r="6"/><circle cx="286" cy="140" r="6"/></g>' +
        '<g class="t-gd bold" font-size="12">' +
        T(46, 176, 12, 't-gd bold', 'A') + T(76, 176, 12, 't-gd bold', 'C') + T(106, 176, 12, 't-gd bold', 'G') +
        T(136, 176, 12, 't-gd bold', 'T') + T(166, 176, 12, 't-gd bold', 'A') + T(196, 176, 12, 't-gd bold', 'C') +
        T(226, 176, 12, 't-gd bold', 'G') + T(256, 176, 12, 't-gd bold', 'T') + T(286, 176, 12, 't-gd bold', 'A') + '</g>' +
        T(180, 200, 11, 't-gray', 'reads → 比对/组装 → 变异注释与表达定量')
      )
    },
    {
      title: '系统发育树', tag: '生物信息学',
      desc: '基于同源序列比对与替代模型推断进化关系；分支长度表示遗传差异或分歧时间，节点表示共同祖先。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<g class="nof s-gd" stroke-width="3" stroke-linecap="round">' +
        '<path d="M40 110 H90"/><path d="M90 110 V60 H150"/><path d="M90 110 V160 H150"/>' +
        '<path d="M150 60 V40 H250"/><path d="M150 60 V80 H250"/>' +
        '<path d="M150 160 V140 H250"/><path d="M150 160 V180 H250"/></g>' +
        '<circle cx="40" cy="110" r="6" class="gd"/>' +
        '<g class="t-gray" font-size="12">' +
        T(258, 44, 12, 't-gray', '物种 A', 'start') + T(258, 84, 12, 't-gray', '物种 B', 'start') +
        T(258, 144, 12, 't-gray', '物种 C', 'start') + T(258, 184, 12, 't-gray', '物种 D', 'start') + '</g>' +
        '<path class="nof s-wk" stroke-width="2" stroke-dasharray="4 4" d="M150 28 V192"/>' +
        T(150, 20, 10, 't-weak', '共同祖先节点') +
        T(180, 210, 11, 't-gray', '分支越靠近 → 亲缘关系越近')
      )
    },
    {
      title: '序列比对与 BLAST', tag: '生物信息学',
      desc: 'BLAST 用启发式算法在数据库中快速寻找局部相似序列；得分由替换矩阵的匹配/错配与空位罚分共同决定。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<g class="t-ink bold" font-size="13">' +
        T(60, 82, 13, 't-ink bold', 'A') + T(82, 82, 13, 't-ink bold', 'C') + T(104, 82, 13, 't-ink bold', 'G') +
        T(126, 82, 13, 't-ink bold', 'T') + T(148, 82, 13, 't-ink bold', 'A') + T(170, 82, 13, 't-ink bold', 'C') +
        T(192, 82, 13, 't-ink bold', 'G') + T(214, 82, 13, 't-ink bold', 'T') + T(236, 82, 13, 't-ink bold', 'A') +
        T(258, 82, 13, 't-ink bold', 'A') + T(280, 82, 13, 't-ink bold', 'G') + '</g>' +
        '<g class="t-gray" font-size="13">' +
        T(60, 110, 13, 't-gray', '|') + T(82, 110, 13, 't-gray', '|') + T(104, 110, 13, 't-gray', '|') +
        T(126, 110, 13, 't-d bold', '·') + T(148, 110, 13, 't-gray', '|') + T(170, 110, 13, 't-gray', '|') +
        T(192, 110, 13, 't-gray', '|') + T(214, 110, 13, 't-w bold', '–') + T(236, 110, 13, 't-d bold', '·') +
        T(258, 110, 13, 't-gray', '|') + T(280, 110, 13, 't-gray', '|') + '</g>' +
        '<g class="t-b bold" font-size="13">' +
        T(60, 138, 13, 't-b bold', 'A') + T(82, 138, 13, 't-b bold', 'C') + T(104, 138, 13, 't-b bold', 'G') +
        T(126, 138, 13, 't-b bold', 'A') + T(148, 138, 13, 't-b bold', 'A') + T(170, 138, 13, 't-b bold', 'C') +
        T(192, 138, 13, 't-b bold', 'G') + T(236, 138, 13, 't-b bold', 'T') + T(258, 138, 13, 't-b bold', 'A') +
        T(280, 138, 13, 't-b bold', 'G') + '</g>' +
        T(52, 86, 11, 't-gray', 'Query', 'end') + T(52, 142, 11, 't-b', 'Sbjct', 'end') +
        T(180, 168, 10, 't-gray', '｜ 一致　· 错配　– 空位（需罚分）') +
        T(180, 188, 10, 't-gray', '一致 8/11 · 错配 2 · 空位 1（示意例）') +
        T(180, 208, 10, 't-gray', '局部比对：只报告得分最高的相似区段')
      )
    },

    /* ---------- 免疫与疫苗 ---------- */
    {
      title: '抗原-抗体特异性结合', tag: '免疫与疫苗',
      desc: '抗体呈 Y 形：两臂的 Fab 可变区识别抗原表位，Fc 恒定区介导补体激活、吞噬等效应功能。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<circle cx="180" cy="50" r="24" class="w"/>' + T(180, 55, 12, 't-on bold', '抗原') +
        '<g class="nof s-b" stroke-width="8" stroke-linecap="round">' +
        '<path d="M152 76 L166 102"/><path d="M208 76 L194 102"/></g>' +
        '<g class="nof s-d" stroke-width="8" stroke-linecap="round">' +
        '<path d="M166 102 L180 130"/><path d="M194 102 L180 130"/><path d="M180 130 V186"/></g>' +
        T(108, 86, 11, 't-b bold', 'Fab（可变区）') + T(272, 86, 11, 't-b bold', 'Fab') +
        T(206, 180, 11, 't-d bold', 'Fc（恒定区）') +
        T(180, 40, 10, 't-on bold', '抗原表位') +
        T(180, 210, 10, 't-gray', '一臂一表位：可变区决定特异性，Fc 决定效应')
      )
    },
    {
      title: 'mRNA 疫苗原理', tag: '免疫与疫苗',
      desc: '脂质纳米颗粒递送 mRNA → 细胞翻译出抗原蛋白 → 抗原呈递激活 B/T 细胞 → 形成免疫记忆（mRNA 不进入细胞核）。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('mv1', 'gd') +
        '<circle cx="48" cy="74" r="24" class="soft2 s-c" stroke-width="3"/>' +
        '<path class="b" d="M38 74 q10 -12 20 0 q-10 12 -20 0"/>' +
        T(48, 114, 10, 't-gray', 'LNP 包裹 mRNA') +
        '<rect x="104" y="48" width="86" height="54" rx="14" class="soft s-gd" stroke-width="3"/>' +
        T(147, 78, 12, 't-gd', '细胞') +
        '<path class="w" d="M138 90 l10 16 l10 -16 z"/>' +
        T(160, 122, 10, 't-w', '翻译出抗原蛋白') +
        '<path class="nof s-gd" stroke-width="3" d="M72 74 H100" marker-end="url(#mv1)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M192 74 H222" marker-end="url(#mv1)"/>' +
        '<circle cx="272" cy="74" r="34" class="soft s-gd" stroke-width="3"/>' +
        T(272, 70, 11, 't-gd', '抗原呈递') + T(272, 86, 11, 't-gd', '激活 B/T 细胞') +
        T(272, 122, 10, 't-gray', '形成免疫记忆') +
        T(180, 156, 11, 't-gray', '递送 → 表达抗原 → 呈递 → 适应性免疫应答') +
        T(180, 178, 10, 't-gray', 'mRNA 在细胞质中翻译，不整合进宿主基因组') +
        T(180, 198, 10, 't-gray', '具体品种与接种程序以官方说明书为准')
      )
    },
    {
      title: '单克隆抗体制备', tag: '免疫与疫苗',
      desc: '抗原免疫小鼠 → 取脾 B 细胞与骨髓瘤细胞融合 → HAT 培养基筛出杂交瘤 → 筛阳性克隆 → 扩增收获单克隆抗体。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('mc1', 'gd') +
        '<g class="soft s-gd" stroke-width="2">' +
        '<rect x="16" y="56" width="96" height="44" rx="10"/><rect x="128" y="56" width="96" height="44" rx="10"/>' +
        '<rect x="240" y="56" width="96" height="44" rx="10"/><rect x="240" y="140" width="96" height="44" rx="10"/>' +
        '<rect x="128" y="140" width="96" height="44" rx="10"/><rect x="16" y="140" width="96" height="44" rx="10"/></g>' +
        T(64, 76, 10, 't-gd bold', '① 抗原免疫小鼠') + T(64, 92, 9, 't-gray', '诱发特异性 B 细胞') +
        T(176, 76, 10, 't-gd bold', '② 分离脾 B 细胞') + T(176, 92, 9, 't-gray', '能分泌抗体但不增殖') +
        T(288, 76, 10, 't-gd bold', '③ 与骨髓瘤细胞融合') + T(288, 92, 9, 't-gray', 'PEG / 电融合') +
        T(288, 160, 10, 't-gd bold', '④ HAT 筛选杂交瘤') + T(288, 176, 9, 't-gray', '未融合细胞被淘汰') +
        T(176, 160, 10, 't-gd bold', '⑤ 筛阳性克隆') + T(176, 176, 9, 't-gray', 'ELISA 检测特异性') +
        T(64, 160, 10, 't-gd bold', '⑥ 克隆化扩增') + T(64, 176, 9, 't-gray', '收获单克隆抗体') +
        '<g class="nof s-gd" stroke-width="3"><path d="M112 78 H124" marker-end="url(#mc1)"/>' +
        '<path d="M224 78 H236" marker-end="url(#mc1)"/><path d="M288 100 V136" marker-end="url(#mc1)"/>' +
        '<path d="M236 162 H224" marker-end="url(#mc1)"/><path d="M124 162 H112" marker-end="url(#mc1)"/></g>' +
        T(180, 204, 10, 't-gray', '杂交瘤兼具“分泌特异性抗体”与“无限增殖”两种能力')
      )
    },

    /* ---------- 微生物与发酵 ---------- */
    {
      title: '发酵罐（生物反应器）', tag: '微生物与发酵',
      desc: '罐体提供灭菌环境与营养，搅拌与无菌通气维持溶氧，温度、pH 与补料协同控制，使菌体稳定高产。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('fm1', 'c') +
        '<path class="soft s-gd" stroke-width="4" d="M110 58 h140 v100 q0 30 -30 30 h-80 q-30 0 -30 -30 z"/>' +
        '<rect x="100" y="46" width="160" height="14" rx="6" class="soft2 s-ln" stroke-width="2"/>' +
        '<rect x="160" y="18" width="40" height="28" rx="6" class="soft2 s-c" stroke-width="3"/>' +
        T(180, 38, 10, 't-c', '电机') +
        '<path class="nof s-gd" stroke-width="4" d="M180 46 V150"/>' +
        '<path class="nof s-gd" stroke-width="5" stroke-linecap="round" d="M158 140 H202 M162 120 H198"/>' +
        '<g class="c" opacity="0.8"><circle cx="130" cy="150" r="5"/><circle cx="145" cy="132" r="4"/>' +
        '<circle cx="215" cy="146" r="5"/><circle cx="232" cy="128" r="4"/></g>' +
        '<path class="nof s-c" stroke-width="3" d="M96 174 H74 V144" marker-end="url(#fm1)"/>' +
        T(46, 140, 10, 't-c', '无菌空气') +
        T(302, 100, 10, 't-gray', 'pH / 温度') + T(302, 118, 10, 't-gray', '溶氧在线监测') +
        T(180, 206, 11, 't-gray', '搅拌 + 通气 + 补料，维持最适生长环境')
      )
    },
    {
      title: '微生物生长曲线', tag: '微生物与发酵',
      desc: '分批培养中活菌数对数呈 S 形：延滞期 → 对数期 → 稳定期 → 衰亡期；取样时机取决于实验或生产目的。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<path class="nof s-ln" stroke-width="3" d="M52 180 H336"/><path class="nof s-ln" stroke-width="3" d="M52 180 V28"/>' +
        '<path class="nof s-gd" stroke-width="4" d="M52 172 C 82 168, 98 62, 142 54 C 192 46, 218 54, 238 58 C 268 64, 288 132, 336 150"/>' +
        '<g class="nof s-wk" stroke-width="2" stroke-dasharray="4 4"><path d="M142 180 V54"/><path d="M238 180 V58"/></g>' +
        '<g class="t-gray" font-size="11">' +
        T(72, 166, 11, 't-gray', '延滞期') + T(152, 42, 11, 't-gray', '对数期') +
        T(240, 46, 11, 't-gray', '稳定期') + T(300, 168, 11, 't-gray', '衰亡期') + '</g>' +
        '<text x="18" y="112" transform="rotate(-90 18 112)" font-size="10" class="t-gray" text-anchor="middle">lg N</text>' +
        T(320, 198, 10, 't-gray', '时间') +
        T(180, 214, 10, 't-gray', '连续培养可延长对数期/稳定期')
      )
    },
    {
      title: '革兰氏阳性/阴性细胞壁', tag: '微生物与发酵',
      desc: '革兰氏阳性菌肽聚糖层厚（约 20–80 nm）、无外膜，脱色后保留结晶紫呈紫色；阴性菌有含 LPS 的外膜、肽聚糖薄（约 2–3 nm），复染呈红色。',
      source: '教材示意（微生物学通用表述）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(100, 30, 12, 't-gd bold', '革兰氏阳性菌（G+）') +
        T(260, 30, 12, 't-gd bold', '革兰氏阴性菌（G−）') +
        '<rect x="40" y="52" width="120" height="34" rx="4" class="soft s-b" stroke-width="3"/>' +
        '<g class="nof s-b" stroke-width="2"><path d="M60 52 V86"/><path d="M90 52 V86"/><path d="M120 52 V86"/><path d="M140 52 V86"/></g>' +
        T(100, 104, 10, 't-b bold', '肽聚糖（厚，约 20–80 nm）') +
        '<rect x="40" y="120" width="120" height="12" rx="3" class="c"/>' +
        T(100, 150, 10, 't-c bold', '细胞膜') +
        T(100, 172, 10, 't-gray', '磷壁酸；无外膜') +
        '<rect x="200" y="48" width="120" height="12" rx="3" class="d"/>' +
        '<g class="d"><circle cx="216" cy="48" r="3"/><circle cx="248" cy="48" r="3"/><circle cx="280" cy="48" r="3"/><circle cx="304" cy="48" r="3"/></g>' +
        T(260, 76, 10, 't-d bold', '外膜（含 LPS 脂多糖）') +
        '<rect x="200" y="86" width="120" height="12" rx="3" class="soft s-b" stroke-width="2"/>' +
        T(260, 114, 10, 't-b bold', '肽聚糖（薄，约 2–3 nm）') +
        '<rect x="200" y="122" width="120" height="12" rx="3" class="c"/>' +
        T(260, 150, 10, 't-c bold', '内膜（细胞膜）') +
        T(260, 172, 10, 't-gray', '两膜之间为周质空间') +
        T(100, 194, 10, 't-b bold', '染色结果：紫色') +
        T(260, 194, 10, 't-d bold', '染色结果：红色') +
        T(180, 212, 10, 't-gray', '差异源于肽聚糖厚度与外膜有无')
      )
    },

    /* ---------- 合成生物学 ---------- */
    {
      title: '合成生物学 DBTL 循环', tag: '合成生物学',
      desc: '设计（Design）→ 构建（Build）→ 测试（Test）→ 学习（Learn），循环迭代使生物系统逐步逼近可预测的工程目标。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        AR('db1', 'gd') +
        '<rect x="40" y="34" width="96" height="40" rx="12" class="gd"/>' + T(88, 60, 14, 't-on bold', '设计') +
        '<rect x="224" y="34" width="96" height="40" rx="12" class="g"/>' + T(272, 60, 14, 't-on bold', '构建') +
        '<rect x="224" y="146" width="96" height="40" rx="12" class="c"/>' + T(272, 172, 14, 't-on bold', '测试') +
        '<rect x="40" y="146" width="96" height="40" rx="12" class="b"/>' + T(88, 172, 14, 't-on bold', '学习') +
        '<g class="nof s-gd" stroke-width="4"><path d="M136 54 H220" marker-end="url(#db1)"/>' +
        '<path d="M272 74 V142" marker-end="url(#db1)"/><path d="M224 166 H140" marker-end="url(#db1)"/>' +
        '<path d="M88 146 V78" marker-end="url(#db1)"/></g>' +
        T(180, 116, 13, 't-gd bold', '迭代优化') +
        T(180, 206, 11, 't-gray', '工程化思维：标准化 · 模块化 · 可预测')
      )
    },

    /* ---------- 实验技术与安全 ---------- */
    {
      title: 'PCR 三步循环', tag: '实验技术与安全',
      desc: '每轮循环：变性（约 95℃ 解链）→ 退火（约 50–65℃，视引物 Tm 而定）→ 延伸（约 72℃，Taq 酶合成新链），目标片段约翻倍。',
      source: '美国国家人类基因组研究所（NHGRI）', sourceUrl: 'https://www.genome.gov/',
      svg: S(
        AR('pc1', 'gd') +
        '<rect x="128" y="30" width="104" height="40" rx="12" class="gd"/>' +
        T(180, 46, 11, 't-on bold', '① 变性 约 95℃') + T(180, 62, 9, 't-on', '双链解开') +
        '<rect x="228" y="140" width="104" height="40" rx="12" class="c"/>' +
        T(280, 156, 11, 't-on bold', '② 退火 约 50–65℃') + T(280, 172, 9, 't-on', '引物结合模板') +
        '<rect x="28" y="140" width="104" height="40" rx="12" class="b"/>' +
        T(80, 156, 11, 't-on bold', '③ 延伸 约 72℃') + T(80, 172, 9, 't-on', 'Taq 酶合成新链') +
        '<circle cx="180" cy="104" r="34" class="soft s-gd" stroke-width="2"/>' +
        T(180, 100, 15, 't-gd bold', '×2ⁿ') + T(180, 118, 9, 't-gray', '指数扩增') +
        '<g class="nof s-gd" stroke-width="3">' +
        '<path d="M228 70 C 268 88, 296 100, 296 134" marker-end="url(#pc1)"/>' +
        '<path d="M228 160 H136" marker-end="url(#pc1)"/>' +
        '<path d="M80 138 C 74 96, 100 58, 124 52" marker-end="url(#pc1)"/></g>' +
        T(180, 200, 11, 't-gray', '每循环：变性 → 退火 → 延伸，目标片段约翻倍')
      )
    },
    {
      title: '琼脂糖凝胶电泳', tag: '实验技术与安全',
      desc: 'DNA 因磷酸骨架带负电而向正极迁移；片段越小迁移越快，与分子量标准（Marker）比对即可估算片段大小。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('ge1', 'd') +
        T(180, 22, 11, 't-gray', '加样孔（负极 －）：DNA 带负电，向正极迁移') +
        '<rect x="70" y="32" width="220" height="118" rx="8" class="soft s-gd" stroke-width="3"/>' +
        '<g class="soft2 s-ln" stroke-width="2">' +
        '<rect x="92" y="42" width="16" height="9" rx="2"/><rect x="132" y="42" width="16" height="9" rx="2"/>' +
        '<rect x="172" y="42" width="16" height="9" rx="2"/><rect x="212" y="42" width="16" height="9" rx="2"/>' +
        '<rect x="252" y="42" width="16" height="9" rx="2"/></g>' +
        '<g class="gd">' +
        '<rect x="96" y="58" width="8" height="5" rx="2"/><rect x="96" y="80" width="8" height="5" rx="2"/>' +
        '<rect x="96" y="106" width="8" height="5" rx="2"/><rect x="96" y="138" width="8" height="5" rx="2"/>' +
        '<rect x="136" y="84" width="8" height="5" rx="2"/><rect x="176" y="112" width="8" height="5" rx="2"/>' +
        '<rect x="216" y="136" width="8" height="5" rx="2"/></g>' +
        '<path class="nof s-d" stroke-width="3" d="M306 52 V140" marker-end="url(#ge1)"/>' +
        T(100, 166, 10, 't-gray', 'Marker') + T(140, 166, 10, 't-gray', '样品1') +
        T(180, 166, 10, 't-gray', '样品2') + T(220, 166, 10, 't-gray', '样品3') +
        T(180, 186, 11, 't-d bold', '＋ 正极') +
        T(180, 206, 10, 't-gray', '片段越小 → 迁移越远；与 Marker 比对估算大小')
      )
    },
    {
      title: 'Western Blot 流程', tag: '实验技术与安全',
      desc: '制样 → SDS-PAGE 电泳分离 → 转膜到 PVDF/NC 膜 → 封闭 → 一抗结合 → 酶标二抗 → 化学发光显影，用于检测特定蛋白。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('wb1', 'gd') +
        '<g class="soft s-gd" stroke-width="2">' +
        '<rect x="19" y="46" width="70" height="44" rx="10"/><rect x="103" y="46" width="70" height="44" rx="10"/>' +
        '<rect x="187" y="46" width="70" height="44" rx="10"/><rect x="271" y="46" width="70" height="44" rx="10"/>' +
        '<rect x="61" y="126" width="70" height="44" rx="10"/><rect x="145" y="126" width="70" height="44" rx="10"/>' +
        '<rect x="229" y="126" width="70" height="44" rx="10"/></g>' +
        T(54, 64, 10, 't-gd bold', '① 制样') + T(54, 80, 9, 't-gray', '裂解 + 变性') +
        T(138, 64, 10, 't-gd bold', '② 电泳') + T(138, 80, 9, 't-gray', 'SDS-PAGE 分离') +
        T(222, 64, 10, 't-gd bold', '③ 转膜') + T(222, 80, 9, 't-gray', 'PVDF / NC 膜') +
        T(306, 64, 10, 't-gd bold', '④ 封闭') + T(306, 80, 9, 't-gray', '脱脂奶 / BSA') +
        T(96, 144, 10, 't-gd bold', '⑤ 一抗') + T(96, 160, 9, 't-gray', '识别目标蛋白') +
        T(180, 144, 10, 't-gd bold', '⑥ 二抗') + T(180, 160, 9, 't-gray', 'HRP 标记') +
        T(264, 144, 10, 't-gd bold', '⑦ 显影') + T(264, 160, 9, 't-gray', 'ECL 化学发光') +
        '<g class="nof s-gd" stroke-width="3"><path d="M89 68 H99" marker-end="url(#wb1)"/>' +
        '<path d="M173 68 H183" marker-end="url(#wb1)"/><path d="M257 68 H267" marker-end="url(#wb1)"/></g>' +
        '<path class="nof s-gd" stroke-width="3" stroke-dasharray="5 4" d="M306 90 V112 H96 V122" marker-end="url(#wb1)"/>' +
        '<g class="nof s-gd" stroke-width="3"><path d="M131 148 H141" marker-end="url(#wb1)"/>' +
        '<path d="M215 148 H225" marker-end="url(#wb1)"/></g>' +
        T(180, 196, 10, 't-gray', '抗体特异性决定检测结果，需设内参与对照') +
        T(180, 212, 9, 't-gray', '条带位置看分子量，条带深浅反映相对含量')
      )
    },
    {
      title: '实时荧光定量 PCR（qPCR）', tag: '实验技术与安全',
      desc: '随循环数记录荧光信号：经历基线期、指数期后进入平台期；Ct 为荧光越过阈值时的循环数，起始模板越多 Ct 越小。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<path class="nof s-ln" stroke-width="3" d="M50 180 H336"/><path class="nof s-ln" stroke-width="3" d="M50 180 V30"/>' +
        '<path class="nof s-d" stroke-width="2" stroke-dasharray="6 5" d="M50 70 H336"/>' +
        T(240, 62, 10, 't-d bold', '阈值线', 'end') +
        '<path class="nof s-gd" stroke-width="4" d="M50 172 C 78 166, 118 158, 142 130 C 158 110, 168 62, 186 50 C 214 34, 292 38, 336 40"/>' +
        '<path class="nof s-c" stroke-width="4" d="M50 172 C 108 166, 168 158, 200 130 C 216 110, 226 62, 244 50 C 272 34, 296 38, 336 40"/>' +
        '<g class="nof s-wk" stroke-width="2" stroke-dasharray="4 4"><path d="M180 70 V180"/><path d="M238 70 V180"/></g>' +
        T(180, 194, 10, 't-gd bold', 'Ct 小') + T(238, 194, 10, 't-c bold', 'Ct 大') +
        T(150, 108, 10, 't-gd', '指数扩增期') + T(300, 58, 10, 't-weak', '平台期') +
        T(36, 44, 11, 't-gray', 'ΔRn', 'end') + T(336, 196, 10, 't-gray', '循环数', 'end') +
        T(180, 214, 10, 't-gray', '起始模板量越多 → 越早越过阈值 → Ct 越小')
      )
    },

    /* ---------- 伦理与生物安全 ---------- */
    {
      title: '实验室生物安全分级', tag: '伦理与生物安全',
      desc: '按操作对象的危害程度分为 BSL-1 至 BSL-4 四级，逐级提高设施、个人防护与管理要求（具体以所在机构规范为准）。',
      source: '世界卫生组织（WHO）· 实验室生物安全', sourceUrl: 'https://www.who.int/',
      svg: S(
        AR('bsl1', 'wk') +
        '<g class="t-on bold" font-size="13">' +
        '<rect x="30" y="58" width="66" height="60" rx="12" class="g"/><text x="63" y="94" font-size="13" class="t-on bold" text-anchor="middle">BSL-1</text>' +
        '<rect x="110" y="58" width="66" height="60" rx="12" class="c"/><text x="143" y="94" font-size="13" class="t-on bold" text-anchor="middle">BSL-2</text>' +
        '<rect x="190" y="58" width="66" height="60" rx="12" class="w"/><text x="223" y="94" font-size="13" class="t-on bold" text-anchor="middle">BSL-3</text>' +
        '<rect x="270" y="58" width="66" height="60" rx="12" class="d"/><text x="303" y="94" font-size="13" class="t-on bold" text-anchor="middle">BSL-4</text>' +
        '</g>' +
        '<path class="nof s-ln" stroke-width="4" d="M20 140 H340" marker-end="url(#bsl1)"/>' +
        T(180, 164, 11, 't-gray', '危害程度与防护要求逐级升高 →') +
        T(180, 188, 10, 't-gray', '分级依据：病原危害程度、传播途径与操作风险') +
        T(180, 208, 10, 't-gray', '具体分级与操作规范以所在机构安全手册为准')
      )
    },
    {
      title: '基因编辑伦理与治理', tag: '伦理与生物安全',
      desc: '基因编辑需遵循知情同意、风险-受益评估、公平可及与透明监管；生殖系编辑的临床应用在国际上暂缓，须以法规与伦理审查为准。',
      source: '美国国家科学院（NASEM）· 人类基因编辑共识研究', sourceUrl: 'https://www.nationalacademies.org/',
      svg: S(
        '<rect x="112" y="96" width="136" height="36" rx="12" class="gd"/>' +
        T(180, 119, 13, 't-on bold', '基因编辑伦理') +
        '<g class="nof s-gd" stroke-width="2">' +
        '<path d="M152 96 L100 68"/><path d="M208 96 L262 68"/>' +
        '<path d="M152 132 L100 160"/><path d="M208 132 L262 160"/></g>' +
        '<rect x="16" y="34" width="144" height="48" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(88, 54, 10, 't-gd bold', '知情同意与受试者权益') +
        T(88, 70, 9, 't-gray', '充分告知风险与替代方案') +
        '<rect x="200" y="34" width="144" height="48" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(272, 54, 10, 't-gd bold', '风险—受益评估') +
        T(272, 70, 9, 't-gray', '脱靶与长期随访须最小化') +
        '<rect x="16" y="138" width="144" height="48" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(88, 158, 10, 't-gd bold', '体细胞 vs 生殖系') +
        T(88, 174, 9, 't-gray', '生殖系编辑临床暂缓（国际共识）') +
        '<rect x="200" y="138" width="144" height="48" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(272, 158, 10, 't-gd bold', '公平可及与透明监管') +
        T(272, 174, 9, 't-gray', '公众参与、避免技术滥用') +
        T(180, 206, 10, 't-gray', '以所在国家法律法规与伦理委员会审查为准')
      )
    },
    /* ---------- 合成生物学（扩容） ---------- */
    {
      title: '基因线路（逻辑门）', tag: '合成生物学',
      desc: '以标准化元件（启动子、核糖体结合位点、编码序列、终止子）搭建基因线路；多个逻辑门组合可实现“与/或/非”等运算，并以报告基因输出。',
      source: 'iGEM 基金会（合成生物学）', sourceUrl: 'https://igem.org/',
      svg: S(
        AR('sx1', 'gd') + AR('sx2', 'gd') +
        '<rect x="20" y="44" width="70" height="32" rx="8" class="soft s-c" stroke-width="2"/>' + T(55, 64, 11, 't-c bold', '输入 A（诱导物）') +
        '<rect x="20" y="124" width="70" height="32" rx="8" class="soft s-c" stroke-width="2"/>' + T(55, 144, 11, 't-c bold', '输入 B（光）') +
        '<path class="nof s-gd" stroke-width="3" d="M150 60 H196 A40 40 0 0 1 196 140 H150 Z"/>' + T(168, 104, 12, 't-gd bold', 'AND') +
        '<rect x="258" y="84" width="84" height="32" rx="8" class="g"/>' + T(300, 104, 11, 't-on bold', 'GFP 报告') +
        '<g class="nof s-gd" stroke-width="3"><path d="M90 60 H148" marker-end="url(#sx1)"/><path d="M90 140 H148" marker-end="url(#sx1)"/><path d="M236 100 H256" marker-end="url(#sx2)"/></g>' +
        T(180, 184, 11, 't-gray', '仅当 A 与 B 同时成立，输出开启（逻辑门组合成复杂线路）') +
        T(180, 202, 11, 't-gray', '标准化元件拼接为可预测、可重用的基因线路')
      )
    },
    {
      title: '定向进化', tag: '合成生物学',
      desc: '在实验室中模拟自然选择：对目标基因构建随机突变文库，经高通量筛选/选择富集优良突变体，再进入下一轮，逐轮逼近目标性状。',
      source: 'iGEM 基金会（合成生物学）', sourceUrl: 'https://igem.org/',
      svg: S(
        AR('sx3', 'gd') +
        '<circle cx="180" cy="104" r="64" class="nof s-gd" stroke-width="3" stroke-dasharray="10 8"/>' +
        '<rect x="150" y="24" width="60" height="34" rx="10" class="b"/>' + T(180, 46, 11, 't-on bold', '突变文库') +
        '<rect x="240" y="84" width="60" height="34" rx="10" class="c"/>' + T(270, 106, 11, 't-on bold', '筛选/选择') +
        '<rect x="150" y="150" width="60" height="34" rx="10" class="g"/>' + T(180, 172, 11, 't-on bold', '富集优良') +
        '<rect x="60" y="84" width="60" height="34" rx="10" class="w"/>' + T(90, 106, 11, 't-on bold', '再一轮') +
        '<g class="nof s-gd" stroke-width="3">' +
        '<path d="M210 41 L255 84" marker-end="url(#sx3)"/>' +
        '<path d="M270 118 L210 150" marker-end="url(#sx3)"/>' +
        '<path d="M150 167 L90 118" marker-end="url(#sx3)"/>' +
        '<path d="M90 90 L150 41" marker-end="url(#sx3)"/></g>' +
        T(180, 206, 11, 't-gray', '随机突变 + 高通量筛选，逐轮逼近目标性状')
      )
    },
    {
      title: '代谢工程', tag: '合成生物学',
      desc: '对细胞代谢网络进行理性改造：过表达关键酶、敲低/敲除竞争支路、引入新通路，将碳流向目标产物以提高产量与得率。',
      source: 'iGEM 基金会（合成生物学）', sourceUrl: 'https://igem.org/',
      svg: S(
        AR('sx4', 'gd') + AR('sx5', 'g') +
        '<rect x="20" y="92" width="54" height="34" rx="10" class="soft s-gd" stroke-width="2"/>' + T(47, 113, 11, 't-gd bold', '底物') +
        '<rect x="100" y="92" width="54" height="34" rx="10" class="soft s-c" stroke-width="2"/>' + T(127, 109, 10, 't-c bold', '中间体') + T(127, 124, 9, 't-gray', '(支路)') +
        '<rect x="184" y="92" width="54" height="34" rx="10" class="soft s-c" stroke-width="2"/>' + T(211, 113, 11, 't-c bold', '前体') +
        '<rect x="268" y="58" width="54" height="34" rx="10" class="g"/>' + T(295, 79, 11, 't-on bold', '目标产物') +
        '<rect x="100" y="150" width="54" height="26" rx="8" class="soft2 s-wk" stroke-width="2"/>' + T(127, 168, 9, 't-weak', '副产物') +
        '<g class="nof s-gd" stroke-width="3"><path d="M74 109 H98" marker-end="url(#sx4)"/><path d="M154 109 H182" marker-end="url(#sx4)"/><path d="M238 109 L266 84" marker-end="url(#sx4)"/></g>' +
        '<path class="nof s-g" stroke-width="3" d="M238 98 L266 66" marker-end="url(#sx5)"/>' +
        '<path class="nof s-d" stroke-width="3" d="M127 126 V148"/>' + T(170, 170, 10, 't-d bold', '敲低/敲除竞争支路') +
        T(180, 200, 11, 't-gray', '改造：过表达关键酶、阻断竞争支路、引入新通路')
      )
    },
    {
      title: '标准生物部件（BioBrick）', tag: '合成生物学',
      desc: '用统一接口的标准化生物部件（启动子、RBS、编码序列、终止子等）像搭积木一样拼接成基因线路，并装入底盘细胞（如大肠杆菌、酵母）运行。',
      source: 'iGEM 基金会（合成生物学）', sourceUrl: 'https://igem.org/',
      svg: S(
        AR('sx6', 'gd') +
        '<ellipse cx="58" cy="110" rx="44" ry="64" class="soft s-gd" stroke-width="3"/>' + T(58, 22, 11, 't-gd bold', '底盘细胞') + T(58, 206, 9, 't-gray', '（大肠杆菌 / 酵母）') +
        '<rect x="120" y="92" width="40" height="34" rx="6" class="b"/>' + T(140, 113, 11, 't-on bold', 'P') +
        '<rect x="166" y="92" width="40" height="34" rx="6" class="c"/>' + T(186, 113, 11, 't-on bold', 'RBS') +
        '<rect x="212" y="92" width="40" height="34" rx="6" class="g"/>' + T(232, 113, 11, 't-on bold', 'CDS') +
        '<rect x="258" y="92" width="40" height="34" rx="6" class="w"/>' + T(278, 113, 11, 't-on bold', 'Ter') +
        '<g class="nof s-gd" stroke-width="3"><path d="M160 109 H164" marker-end="url(#sx6)"/><path d="M206 109 H210" marker-end="url(#sx6)"/><path d="M252 109 H256" marker-end="url(#sx6)"/><path d="M102 110 H118" marker-end="url(#sx6)"/></g>' +
        T(140, 150, 9, 't-b', '启动子') + T(186, 150, 9, 't-c', '核糖体结合位点') + T(232, 150, 9, 't-gd', '编码序列') + T(278, 150, 9, 't-w', '终止子') +
        '<path class="nof s-ln" stroke-width="2" stroke-dasharray="4 3" d="M120 70 H298 M120 70 V60 M298 70 V60"/>' + T(209, 54, 10, 't-gray', '标准生物部件按统一接口拼接') +
        T(180, 196, 11, 't-gray', '标准化、模块化部件组装成可预测的基因线路')
      )
    },

    /* ---------- 蛋白质与结构（扩容） ---------- */
    {
      title: '蛋白质三级结构', tag: '蛋白质与结构',
      desc: '在二级结构基础上，整条肽链进一步折叠盘绕成独特的三维构象；疏水作用、氢键、离子键与二硫键等共同稳定，决定功能位点。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        AR('pj1', 'b') +
        '<path class="soft s-gd" stroke-width="3" d="M70 110 q10 -54 70 -48 q60 6 78 44 q14 38 -28 60 q-50 26 -96 6 q-36 -18 -24 -62 z"/>' +
        '<path class="nof s-c" stroke-width="6" stroke-linecap="round" d="M96 78 q14 -16 28 0 t28 0"/>' +
        '<path class="nof s-b" stroke-width="7" d="M120 132 H172" marker-end="url(#pj1)"/>' +
        '<path class="nof s-w" stroke-width="3" stroke-dasharray="3 3" d="M150 70 V96"/>' + T(160, 82, 9, 't-w bold', '二硫键') +
        T(140, 112, 10, 't-gd bold', '疏水核心') +
        T(248, 66, 11, 't-gd bold', '三级结构') +
        T(248, 86, 10, 't-gray', '整条肽链进一步折叠', 'start') +
        T(248, 102, 10, 't-gray', '疏水作用 / 氢键 /', 'start') +
        T(248, 118, 10, 't-gray', '离子键 / 二硫键稳定', 'start') +
        T(180, 196, 11, 't-gray', '侧链相互作用决定最终三维构象与功能位点')
      )
    },
    {
      title: '蛋白质结构解析方法', tag: '蛋白质与结构',
      desc: '主要有三种：X 射线晶体学（晶体 + 衍射，分辨率高）、冷冻电镜（冷冻样品三维重构，适合大复合物）、核磁共振（溶液中、可见动态）。',
      source: 'RCSB PDB-101（结构数据库）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        T(180, 20, 12, 't-gd bold', '三大结构解析技术') +
        '<rect x="14" y="36" width="106" height="92" rx="10" class="soft2 s-ln" stroke-width="2"/>' + T(67, 52, 11, 't-gd bold', 'X 射线晶体学') +
        '<g class="nof s-c" stroke-width="2"><path d="M30 70 H104 M30 84 H104 M30 98 H104 M30 112 H104 M48 64 V116 M67 64 V116 M86 64 V116"/></g>' +
        T(67, 138, 9, 't-gray', '晶体 + 衍射') +
        '<rect x="127" y="36" width="106" height="92" rx="10" class="soft2 s-ln" stroke-width="2"/>' + T(180, 52, 11, 't-gd bold', '冷冻电镜') +
        '<g class="gd"><circle cx="158" cy="92" r="6"/><circle cx="180" cy="84" r="6"/><circle cx="200" cy="96" r="6"/><circle cx="216" cy="88" r="6"/><circle cx="170" cy="104" r="6"/><circle cx="196" cy="106" r="6"/></g>' +
        T(180, 138, 9, 't-gray', '冷冻样品 + 重构') +
        '<rect x="240" y="36" width="106" height="92" rx="10" class="soft2 s-ln" stroke-width="2"/>' + T(293, 52, 11, 't-gd bold', '核磁共振') +
        '<path class="nof s-b" stroke-width="3" d="M256 110 q12 -30 24 0 q12 30 24 0 q12 -30 24 0"/>' +
        T(293, 138, 9, 't-gray', '溶液中 + 波谱') +
        T(180, 176, 11, 't-gray', '晶体学分辨率高；冷冻电镜适合大复合物；NMR 看动态') +
        T(180, 196, 11, 't-gray', '结构存入 PDB（如 RCSB PDB）供全球共享')
      )
    },
    {
      title: '分子伴侣', tag: '蛋白质与结构',
      desc: '分子伴侣（如 Hsp60/GroEL）为未折叠多肽提供隔离腔，消耗 ATP 促进其自发、正确折叠，避免错误聚集，本身不参与最终结构。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('pj3', 'gd') +
        '<path class="nof s-d" stroke-width="3" stroke-dasharray="4 3" d="M30 110 q10 -20 20 0 q10 20 20 0 q10 -20 20 0"/>' + T(46, 142, 10, 't-d bold', '未折叠多肽') +
        '<ellipse cx="190" cy="100" rx="52" ry="60" class="soft s-gd" stroke-width="3"/>' +
        '<ellipse cx="190" cy="100" rx="52" ry="60" class="nof s-gd" stroke-width="2" stroke-dasharray="3 3"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M150 100 H230"/>' +
        T(190, 62, 11, 't-gd bold', '分子伴侣') + T(190, 80, 9, 't-gray', '（如 Hsp60/GroEL）') +
        '<path class="soft s-c" stroke-width="3" d="M284 86 q8 -22 30 -18 q22 4 22 24 q0 22 -24 24 q-28 2 -28 -30 z"/>' + T(304, 142, 10, 't-c bold', '正确折叠') +
        '<path class="nof s-gd" stroke-width="3" d="M96 110 H136" marker-end="url(#pj3)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M244 110 H272" marker-end="url(#pj3)"/>' +
        T(180, 196, 11, 't-gray', '提供隔离腔，避免错误聚集，促进自发正确折叠')
      )
    },
    {
      title: '翻译后修饰（PTM）', tag: '蛋白质与结构',
      desc: '新合成多肽常经磷酸化、糖基化、乙酰化、泛素化等修饰，改变活性、亚细胞定位与稳定性；同一蛋白可因不同修饰呈现多种功能状态。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        T(14, 56, 12, 't-gd bold', '翻译后修饰（PTM）', 'start') +
        '<path class="soft s-gd" stroke-width="3" d="M40 120 q60 -40 120 -10 q60 30 160 -6 q20 -8 20 14 q0 24 -40 28 q-90 8 -160 -8 q-50 -12 -100 4 q-20 6 -20 -10 z"/>' +
        '<circle cx="120" cy="118" r="9" class="w"/>' + T(120, 122, 11, 't-on bold', 'P') +
        '<path class="nof s-w" stroke-width="2" d="M120 100 V86"/>' + T(120, 80, 9, 't-w bold', '磷酸化') +
        '<circle cx="240" cy="116" r="9" class="c"/>' + T(240, 120, 10, 't-on bold', '糖') +
        '<g class="nof s-c" stroke-width="2"><path d="M240 107 V92"/><path d="M240 92 L228 80"/><path d="M240 92 L252 80"/></g>' +
        '<g class="c"><circle cx="228" cy="78" r="4"/><circle cx="252" cy="78" r="4"/></g>' +
        T(240, 72, 9, 't-c bold', '糖基化') +
        T(180, 178, 11, 't-gray', '常见 PTM：磷酸化、糖基化、乙酰化、泛素化…') +
        T(180, 198, 11, 't-gray', '调节活性、定位与稳定性；同一蛋白可有多重状态')
      )
    },

    /* ---------- 生物信息学（扩容） ---------- */
    {
      title: '基因组组装流程', tag: '生物信息学',
      desc: '高通量测序得到大量短 reads，先拼接成重叠群（contig），再借 paired-end/光学图谱连成 scaffold，最终锚定到染色体；N50 用于评估组装连续性。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('bf1', 'gd') +
        '<g class="b"><rect x="14" y="60" width="26" height="7" rx="2"/><rect x="46" y="72" width="30" height="7" rx="2"/><rect x="20" y="86" width="28" height="7" rx="2"/><rect x="54" y="98" width="24" height="7" rx="2"/><rect x="30" y="110" width="30" height="7" rx="2"/></g>' +
        T(40, 134, 10, 't-b', '测序 reads') +
        '<rect x="100" y="74" width="60" height="22" rx="6" class="soft s-c" stroke-width="2"/>' + T(130, 90, 10, 't-c bold', 'Contig') +
        '<rect x="100" y="106" width="48" height="22" rx="6" class="soft s-c" stroke-width="2"/>' + T(124, 122, 10, 't-c bold', 'Contig') +
        '<rect x="176" y="74" width="40" height="22" rx="6" class="soft s-gd" stroke-width="2"/>' + T(196, 90, 10, 't-gd bold', 'Scaffold') +
        '<path class="nof s-wk" stroke-width="3" stroke-dasharray="4 3" d="M216 85 H236"/>' + T(226, 76, 8, 't-weak', 'N') +
        '<rect x="240" y="74" width="40" height="22" rx="6" class="soft s-gd" stroke-width="2"/>' +
        '<rect x="292" y="60" width="56" height="92" rx="28" class="g"/>' + T(320, 96, 11, 't-on bold', '染色体') + T(320, 112, 9, 't-on', '组装') +
        '<g class="nof s-gd" stroke-width="3"><path d="M70 84 H98" marker-end="url(#bf1)"/><path d="M160 85 H174" marker-end="url(#bf1)"/><path d="M280 85 H290" marker-end="url(#bf1)"/></g>' +
        T(180, 178, 11, 't-gray', '短 reads 拼成 contig，借 paired-end/光学图谱连成 scaffold') +
        T(180, 198, 11, 't-gray', 'N50 评估连续性：半数序列落在长度 ≥ N50 的 contig 内')
      )
    },
    {
      title: '蛋白质结构预测（AlphaFold）', tag: '生物信息学',
      desc: 'AlphaFold 等深度学习模型直接从氨基酸序列预测三维结构，多数达实验级精度，并给出每个残基的置信度（pLDDT），极大加速结构解析。',
      source: 'EMBL-EBI（AlphaFold DB）', sourceUrl: 'https://www.ebi.ac.uk/',
      svg: S(
        AR('bf2', 'gd') +
        '<rect x="16" y="92" width="70" height="34" rx="10" class="soft s-b" stroke-width="2"/>' + T(51, 113, 11, 't-b bold', '氨基酸序列') +
        '<rect x="120" y="86" width="84" height="46" rx="12" class="gd"/>' + T(162, 108, 12, 't-on bold', 'AlphaFold') + T(162, 124, 9, 't-on', '深度学习') +
        '<path class="soft s-c" stroke-width="3" d="M246 84 q20 -30 46 -10 q26 20 40 -4 q10 -14 28 2 q-10 26 -44 22 q-34 -4 -58 8 q-22 10 -32 -12 z"/>' +
        T(290, 140, 10, 't-c bold', '预测结构') + T(290, 158, 9, 't-gray', '含置信度 pLDDT') +
        '<g class="nof s-gd" stroke-width="3"><path d="M86 109 H118" marker-end="url(#bf2)"/><path d="M204 109 H244" marker-end="url(#bf2)"/></g>' +
        T(180, 182, 11, 't-gray', '由序列直接预测结构，多数达实验级精度') +
        T(180, 202, 11, 't-gray', '输出 pLDDT 置信度，辅助判断可靠性')
      )
    },
    {
      title: '单细胞 RNA-seq', tag: '生物信息学',
      desc: '将混合细胞逐个分离建库测序，解析组织内细胞异质性与稀有细胞类型；标准流程为质控、比对、归一化、降维聚类与差异表达分析。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('bf3', 'gd') +
        '<g class="gd"><circle cx="40" cy="100" r="9"/><circle cx="62" cy="86" r="9"/><circle cx="60" cy="116" r="9"/><circle cx="30" cy="120" r="9"/></g>' +
        T(46, 150, 10, 't-gd bold', '混合细胞群') +
        '<circle cx="130" cy="100" r="40" class="soft2 s-c" stroke-width="2"/>' + T(130, 100, 10, 't-c bold', '液滴分选') +
        '<g class="c"><circle cx="210" cy="70" r="7"/><circle cx="224" cy="92" r="7"/><circle cx="208" cy="112" r="7"/><circle cx="226" cy="130" r="7"/></g>' +
        T(210, 152, 10, 't-c bold', '单细胞') +
        '<g class="b"><circle cx="290" cy="76" r="5"/><circle cx="300" cy="86" r="5"/><circle cx="282" cy="90" r="5"/></g>' +
        '<g class="g"><circle cx="306" cy="110" r="5"/><circle cx="296" cy="120" r="5"/><circle cx="314" cy="122" r="5"/></g>' +
        '<g class="w"><circle cx="284" cy="128" r="5"/><circle cx="294" cy="138" r="5"/></g>' +
        T(298, 154, 10, 't-gray', '类型聚类') +
        '<g class="nof s-gd" stroke-width="3"><path d="M84 100 H88" marker-end="url(#bf3)"/><path d="M170 100 H202" marker-end="url(#bf3)"/><path d="M234 100 H262" marker-end="url(#bf3)"/></g>' +
        T(180, 184, 11, 't-gray', '逐细胞测序，揭示组织异质性与稀有细胞类型') +
        T(180, 204, 11, 't-gray', '流程：质控→比对→归一化→降维聚类→差异表达')
      )
    },
    {
      title: '基因注释流程', tag: '生物信息学',
      desc: '对基因组序列进行基因预测（从头预测 + 同源比对）与功能注释（比对数据库赋予名称、通路、结构域），结果存入公共数据库供复用。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('bf4', 'gd') +
        '<rect x="14" y="92" width="64" height="34" rx="10" class="soft s-gd" stroke-width="2"/>' + T(46, 113, 11, 't-gd bold', '基因组序列') +
        '<rect x="110" y="60" width="78" height="32" rx="10" class="soft s-c" stroke-width="2"/>' + T(149, 80, 10, 't-c bold', '从头预测') +
        '<rect x="110" y="126" width="78" height="32" rx="10" class="soft s-b" stroke-width="2"/>' + T(149, 146, 10, 't-b bold', '同源比对') +
        '<rect x="216" y="92" width="64" height="34" rx="10" class="soft s-gd" stroke-width="2"/>' + T(248, 108, 9, 't-gd bold', '基因模型') + T(248, 122, 9, 't-gray', '(整合)') +
        '<rect x="300" y="92" width="52" height="34" rx="10" class="g"/>' + T(326, 108, 10, 't-on bold', '功能注释') + T(326, 122, 9, 't-on', 'GO/KEGG') +
        '<g class="nof s-gd" stroke-width="3"><path d="M78 100 V76 H108" marker-end="url(#bf4)"/><path d="M78 110 V142 H108" marker-end="url(#bf4)"/><path d="M188 92 H214" marker-end="url(#bf4)"/><path d="M280 109 H298" marker-end="url(#bf4)"/></g>' +
        T(180, 180, 11, 't-gray', '找基因位置与结构，再比对数据库赋予功能') +
        T(180, 200, 11, 't-gray', '注释结果存入公共数据库供后续复用与校正')
      )
    },

    /* ---------- 免疫与疫苗（扩容） ---------- */
    {
      title: '先天免疫与适应性免疫', tag: '免疫与疫苗',
      desc: '先天免疫出生即有、反应快、无特异性与记忆（屏障、吞噬细胞、补体、炎症）；适应性免疫后天获得、高度特异且有记忆（T/B 细胞），二者协同防御。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 20, 12, 't-gd bold', '两类免疫应答') +
        '<rect x="20" y="36" width="150" height="150" rx="12" class="soft2 s-c" stroke-width="2"/>' + T(95, 56, 12, 't-c bold', '先天免疫') +
        T(30, 80, 10, 't-gray', '· 出生即有、无特异性', 'start') +
        T(30, 98, 10, 't-gray', '· 反应快（分钟~小时）', 'start') +
        T(30, 116, 10, 't-gray', '· 无免疫记忆', 'start') +
        T(30, 134, 10, 't-gray', '· 屏障 / 吞噬细胞 /', 'start') +
        T(30, 150, 10, 't-gray', '  补体 / 炎症反应', 'start') +
        T(30, 166, 10, 't-gray', '· 第一道防线', 'start') +
        '<rect x="190" y="36" width="150" height="150" rx="12" class="soft2 s-b" stroke-width="2"/>' + T(265, 56, 12, 't-b bold', '适应性免疫') +
        T(200, 80, 10, 't-gray', '· 后天获得、高度特异', 'start') +
        T(200, 98, 10, 't-gray', '· 反应慢（天级别）', 'start') +
        T(200, 116, 10, 't-gray', '· 有免疫记忆', 'start') +
        T(200, 134, 10, 't-gray', '· T 细胞（细胞免疫）', 'start') +
        T(200, 150, 10, 't-gray', '· B 细胞→抗体', 'start') +
        T(200, 166, 10, 't-gray', '  （体液免疫）', 'start') +
        T(180, 200, 11, 't-gray', '先天免疫先行并启动，适应性免疫精准清除并形成记忆')
      )
    },
    {
      title: 'T 细胞与 B 细胞', tag: '免疫与疫苗',
      desc: 'T、B 细胞均源于骨髓：T 细胞在胸腺成熟，执行细胞免疫（直接杀伤、辅助/调节）；B 细胞在骨髓成熟，分化为浆细胞分泌抗体（体液免疫）。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<circle cx="92" cy="100" r="46" class="soft s-b" stroke-width="3"/>' +
        '<circle cx="92" cy="100" r="14" class="b"/>' + T(92, 104, 9, 't-on bold', 'TCR') +
        T(92, 40, 12, 't-b bold', 'T 细胞') +
        T(40, 152, 9, 't-gray', '· 细胞免疫', 'start') +
        T(40, 166, 9, 't-gray', '· 直接杀伤感染细胞', 'start') +
        T(40, 180, 9, 't-gray', '· 辅助 / 调节免疫', 'start') +
        T(40, 194, 9, 't-gray', '· 需 APC 呈递抗原', 'start') +
        '<circle cx="268" cy="100" r="46" class="soft s-c" stroke-width="3"/>' +
        '<g class="c"><circle cx="268" cy="100" r="14"/><circle cx="250" cy="80" r="4"/><circle cx="286" cy="80" r="4"/><circle cx="250" cy="120" r="4"/><circle cx="286" cy="120" r="4"/></g>' +
        T(268, 40, 12, 't-c bold', 'B 细胞') +
        T(216, 152, 9, 't-gray', '· 体液免疫', 'start') +
        T(216, 166, 9, 't-gray', '· 分泌抗体', 'start') +
        T(216, 180, 9, 't-gray', '· 分化为浆细胞 / 记忆', 'start') +
        T(216, 194, 9, 't-gray', '· 可识别天然抗原', 'start') +
        '<path class="nof s-gd" stroke-width="3" stroke-dasharray="5 4" d="M150 80 C180 60, 200 60, 222 80"/>' + T(180, 52, 10, 't-gd', '抗原呈递相连') +
        T(180, 210, 11, 't-gray', '均源于骨髓；T 在胸腺、B 在骨髓成熟，共构适应性免疫')
      )
    },
    {
      title: '疫苗类型', tag: '免疫与疫苗',
      desc: '常见技术路线：灭活疫苗（死病原保留免疫原性）、减毒活疫苗（毒性减弱、免疫持久）、mRNA 疫苗（递送 mRNA 自体翻译抗原）、亚单位/重组疫苗（仅用关键抗原片段）。',
      source: '世界卫生组织（WHO）', sourceUrl: 'https://www.who.int/',
      svg: S(
        T(180, 18, 12, 't-gd bold', '主要疫苗类型') +
        '<rect x="12" y="36" width="80" height="96" rx="10" class="soft2 s-gd" stroke-width="2"/>' + T(52, 58, 11, 't-gd bold', '灭活疫苗') +
        T(52, 80, 9, 't-gray', '死病原，保留') + T(52, 94, 9, 't-gray', '免疫原性') + T(52, 112, 9, 't-weak', '流感/脊灰') +
        '<rect x="100" y="36" width="80" height="96" rx="10" class="soft2 s-c" stroke-width="2"/>' + T(140, 58, 11, 't-c bold', '减毒活疫苗') +
        T(140, 80, 9, 't-gray', '毒性减弱仍') + T(140, 94, 9, 't-gray', '存活，持久') + T(140, 112, 9, 't-weak', '麻疹/水痘') +
        '<rect x="188" y="36" width="80" height="96" rx="10" class="soft2 s-b" stroke-width="2"/>' + T(228, 58, 11, 't-b bold', 'mRNA 疫苗') +
        T(228, 80, 9, 't-gray', '递送 mRNA，') + T(228, 94, 9, 't-gray', '自体翻译抗原') + T(228, 112, 9, 't-weak', '新冠 mRNA') +
        '<rect x="276" y="36" width="72" height="96" rx="10" class="soft2 s-w" stroke-width="2"/>' + T(312, 58, 11, 't-w bold', '亚单位') +
        T(312, 80, 9, 't-gray', '仅用关键') + T(312, 94, 9, 't-gray', '抗原片段') + T(312, 112, 9, 't-weak', '乙肝表面') +
        T(180, 156, 11, 't-gray', '在安全性、免疫持久性与制备速度上各有取舍') +
        T(180, 176, 11, 't-gray', '具体接种方案以官方免疫程序为准')
      )
    },
    {
      title: '抗体结构（IgG 四肽链）', tag: '免疫与疫苗',
      desc: 'IgG 由 2 条重链与 2 条轻链经二硫键连接成 Y 形：两臂的 Fab 可变区识别抗原表位，Fc 恒定区介导补体激活、吞噬等效应功能。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<g class="nof s-b" stroke-width="8" stroke-linecap="round"><path d="M180 40 V96"/><path d="M180 96 L120 150"/><path d="M180 96 L240 150"/></g>' +
        '<path class="nof s-c" stroke-width="3" stroke-dasharray="2 3" d="M180 96 L138 138"/>' +
        '<path class="nof s-c" stroke-width="3" stroke-dasharray="2 3" d="M180 96 L222 138"/>' +
        '<g class="nof s-wk" stroke-width="2"><path d="M180 70 V82"/><path d="M150 130 V150"/><path d="M210 130 V150"/></g>' +
        T(180, 30, 11, 't-b bold', 'IgG（四肽链）') +
        T(96, 152, 10, 't-c bold', '轻链') + T(264, 152, 10, 't-c bold', '轻链') +
        T(180, 196, 10, 't-gray', '2 条重链 + 2 条轻链，靠二硫键连接') +
        T(180, 212, 10, 't-gray', '两臂 Fab 结合抗原，Fc 介导效应功能')
      )
    },

    /* ---------- 微生物与发酵（扩容） ---------- */
    {
      title: '细菌基本结构', tag: '微生物与发酵',
      desc: '原核细胞无成形细胞核与膜细胞器：由肽聚糖细胞壁、细胞膜、细胞质、拟核（环状 DNA）组成；部分具鞭毛、菌毛或质粒（可接合转移）。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<rect x="70" y="64" width="180" height="80" rx="40" class="soft s-gd" stroke-width="3"/>' +
        '<rect x="62" y="56" width="196" height="96" rx="48" class="nof s-b" stroke-width="3" stroke-dasharray="4 3"/>' +
        '<rect x="78" y="72" width="164" height="64" rx="32" class="nof s-c" stroke-width="2"/>' +
        '<path class="nof s-gd" stroke-width="2" d="M120 104 q10 -16 24 0 q10 16 24 0 q10 -16 24 0"/>' + T(150, 120, 9, 't-gd bold', '拟核 DNA') +
        '<ellipse cx="210" cy="108" rx="12" ry="8" class="nof s-w" stroke-width="2"/>' + T(210, 130, 8, 't-w bold', '质粒') +
        '<path class="nof s-wk" stroke-width="3" d="M262 104 q30 -10 40 8 q10 18 -10 18"/>' + T(304, 88, 9, 't-weak', '鞭毛') +
        '<g class="nof s-wk" stroke-width="2"><path d="M120 56 V44"/><path d="M150 56 V44"/></g>' + T(135, 38, 9, 't-weak', '菌毛') +
        T(150, 170, 10, 't-gray', '原核：无成形细胞核与膜细胞器') +
        T(150, 186, 10, 't-gray', '细胞壁（肽聚糖）+ 细胞膜 + 细胞质 + 拟核') +
        T(150, 202, 10, 't-gray', '部分具鞭毛 / 菌毛 / 质粒（可接合转移）')
      )
    },
    {
      title: '抗生素作用机制', tag: '微生物与发酵',
      desc: '抗生素多靶向微生物特有结构：抑制细胞壁合成（β-内酰胺类）、抑制蛋白合成（四环素/大环内酯）、抑制 DNA 复制或叶酸合成（喹诺酮/磺胺）。',
      source: '美国 CDC（抗生素耐药性）', sourceUrl: 'https://www.cdc.gov/',
      svg: S(
        AR('mw1', 'd') +
        '<rect x="40" y="60" width="120" height="84" rx="40" class="soft s-gd" stroke-width="3"/>' +
        '<rect x="32" y="52" width="136" height="100" rx="48" class="nof s-b" stroke-width="2" stroke-dasharray="4 3"/>' +
        '<circle cx="100" cy="102" r="14" class="nof s-c" stroke-width="2"/>' + T(100, 106, 9, 't-c bold', '核糖体') +
        T(184, 68, 10, 't-gray', '① 抑制细胞壁合成', 'start') +
        T(184, 90, 10, 't-gray', '（β-内酰胺类）', 'start') +
        T(184, 112, 10, 't-gray', '② 抑制蛋白合成', 'start') +
        T(184, 130, 10, 't-gray', '（四环素/大环内酯）', 'start') +
        T(184, 152, 10, 't-gray', '③ 抑制 DNA/叶酸', 'start') +
        T(184, 170, 10, 't-gray', '（喹诺酮/磺胺）', 'start') +
        '<g class="nof s-d" stroke-width="2"><path d="M182 64 V102" marker-end="url(#mw1)"/><path d="M182 126 V102" marker-end="url(#mw1)"/><path d="M182 156 V110" marker-end="url(#mw1)"/></g>' +
        T(100, 178, 10, 't-gray', '多靶向微生物特有结构，对人细胞相对安全') +
        T(100, 196, 10, 't-gray', '滥用会筛选耐药菌——须遵医嘱、按疗程使用')
      )
    },
    {
      title: '酵母菌', tag: '微生物与发酵',
      desc: '酵母菌是单细胞真核真菌，常通过出芽进行无性繁殖；兼性厌氧，广泛用于酿酒、发面、单细胞蛋白及重组蛋白表达等工业发酵。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        '<circle cx="116" cy="106" r="50" class="soft s-gd" stroke-width="3"/>' +
        '<circle cx="116" cy="106" r="18" class="nof s-c" stroke-width="2"/>' + T(116, 110, 9, 't-c bold', '核') +
        '<circle cx="190" cy="80" r="28" class="soft s-gd" stroke-width="3"/>' +
        '<circle cx="190" cy="80" r="9" class="nof s-c" stroke-width="2"/>' +
        '<path class="soft s-gd" stroke-width="3" d="M156 92 q14 -8 22 -6 q-2 16 -22 8 z"/>' +
        T(116, 172, 10, 't-gray', '真菌：真核、单细胞，出芽生殖') +
        T(116, 188, 10, 't-gray', '兼性厌氧；用于酿酒、发面、') +
        T(116, 204, 10, 't-gray', '单细胞蛋白与重组蛋白表达')
      )
    },
    {
      title: '厌氧发酵', tag: '微生物与发酵',
      desc: '在无氧条件下，酵母或乳酸菌等通过发酵获取能量，将糖类转化为乙醇+CO₂ 或乳酸等产物；产能少但无需氧气，广泛用于酿酒、制酸奶与沼气。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('mw4', 'gd') +
        '<rect x="16" y="92" width="60" height="34" rx="10" class="soft s-gd" stroke-width="2"/>' + T(46, 113, 11, 't-gd bold', '糖类底物') +
        '<rect x="96" y="40" width="84" height="24" rx="12" class="w"/>' + T(138, 57, 11, 't-on bold', '无氧条件') +
        '<ellipse cx="186" cy="109" rx="44" ry="40" class="soft2 s-c" stroke-width="2"/>' + T(186, 106, 10, 't-c bold', '厌氧微生物') + T(186, 122, 9, 't-gray', '（酵母/乳酸菌）') +
        '<rect x="256" y="60" width="86" height="30" rx="10" class="g"/>' + T(299, 80, 10, 't-on bold', '乙醇 + CO₂') +
        '<rect x="256" y="116" width="86" height="30" rx="10" class="b"/>' + T(299, 136, 10, 't-on bold', '乳酸') +
        '<g class="nof s-gd" stroke-width="3"><path d="M76 109 H136" marker-end="url(#mw4)"/><path d="M230 109 H254" marker-end="url(#mw4)"/></g>' +
        '<path class="nof s-gd" stroke-width="3" d="M186 69 V62" marker-end="url(#mw4)"/>' +
        T(180, 178, 11, 't-gray', '无氧时微生物经发酵获能，产物多样（酒、酸奶、沼气）') +
        T(180, 198, 11, 't-gray', '与有氧呼吸比，每分子糖产能少但无需氧气')
      )
    },

    /* ---------- 伦理与生物安全（扩容） ---------- */
    {
      title: '实验动物 3R 原则', tag: '伦理与生物安全',
      desc: '3R 是国际公认的减少动物实验痛苦与用量的伦理框架：替代（Replacement，用体外/计算替代活体）、减少（Reduction，优化设计减量）、优化（Refinement，减轻痛苦）。',
      source: 'NASEM（美国国家科学院）', sourceUrl: 'https://www.nationalacademies.org/',
      svg: S(
        T(180, 20, 12, 't-gd bold', '实验动物 3R 原则') +
        '<rect x="14" y="40" width="104" height="120" rx="12" class="soft2 s-gd" stroke-width="2"/>' + T(66, 62, 18, 't-ink bold', 'R') + T(66, 86, 12, 't-gd bold', '替代') +
        T(22, 108, 9, 't-gray', 'Replacement', 'start') + T(22, 124, 9, 't-gray', '用体外/计算', 'start') + T(22, 138, 9, 't-gray', '或非脊椎动物', 'start') + T(22, 152, 9, 't-gray', '替代活体', 'start') +
        '<rect x="128" y="40" width="104" height="120" rx="12" class="soft2 s-c" stroke-width="2"/>' + T(180, 62, 18, 't-ink bold', 'R') + T(180, 86, 12, 't-c bold', '减少') +
        T(136, 108, 9, 't-gray', 'Reduction', 'start') + T(136, 124, 9, 't-gray', '优化统计与', 'start') + T(136, 138, 9, 't-gray', '实验设计，', 'start') + T(136, 152, 9, 't-gray', '减少用量', 'start') +
        '<rect x="242" y="40" width="104" height="120" rx="12" class="soft2 s-b" stroke-width="2"/>' + T(294, 62, 18, 't-ink bold', 'R') + T(294, 86, 12, 't-b bold', '优化') +
        T(250, 108, 9, 't-gray', 'Refinement', 'start') + T(250, 124, 9, 't-gray', '减轻疼痛与', 'start') + T(250, 138, 9, 't-gray', '应激，改善', 'start') + T(250, 152, 9, 't-gray', '福利', 'start') +
        T(180, 184, 11, 't-gray', '3R 是减少动物实验痛苦与用量的国际伦理框架') +
        T(180, 204, 11, 't-gray', '任何动物实验须经伦理委员会审批并最小化伤害')
      )
    },
    {
      title: '生物安全柜与防护', tag: '伦理与生物安全',
      desc: '生物安全柜依靠 HEPA 过滤的层流气流，同时保护操作人员与实验样品；配合手套、防护服、护目镜等个人防护装备使用。',
      source: '世界卫生组织（WHO）', sourceUrl: 'https://www.who.int/',
      svg: S(
        AR('th1', 'c') +
        '<rect x="60" y="70" width="240" height="100" rx="8" class="soft2 s-gd" stroke-width="3"/>' +
        '<rect x="72" y="84" width="216" height="60" rx="4" class="nof s-c" stroke-width="2" stroke-dasharray="4 3"/>' + T(180, 118, 11, 't-c bold', '层流洁净工作台 / 生物安全柜') +
        '<path class="nof s-gd" stroke-width="3" d="M60 70 V170 M300 70 V170"/>' +
        '<g class="nof s-c" stroke-width="2"><path d="M120 90 V150" marker-end="url(#th1)"/><path d="M180 90 V150" marker-end="url(#th1)"/><path d="M240 90 V150" marker-end="url(#th1)"/></g>' +
        '<path class="nof s-wk" stroke-width="4" d="M40 120 H60"/><path class="nof s-wk" stroke-width="4" d="M300 120 H320"/>' + T(12, 134, 9, 't-weak', '操作者（手套）', 'start') +
        T(180, 196, 11, 't-gray', '生物安全柜靠 HEPA 过滤层流保护样品与人员') +
        T(180, 212, 11, 't-gray', '配合手套、防护服、护目镜等个人防护装备使用')
      )
    },
    {
      title: '基因驱动与生态风险', tag: '伦理与生物安全',
      desc: '基因驱动使特定等位基因以高于孟德尔分离的比例在种群中快速传播；若释放到野外，可能不可逆地改变甚至消灭野生种群，须审慎评估。',
      source: 'NASEM（美国国家科学院）', sourceUrl: 'https://www.nationalacademies.org/',
      svg: S(
        AR('th2', 'd') +
        '<g class="w"><circle cx="40" cy="70" r="8"/><circle cx="70" cy="60" r="8"/><circle cx="100" cy="74" r="8"/><circle cx="58" cy="92" r="8"/><circle cx="92" cy="96" r="8"/></g>' +
        T(70, 128, 11, 't-w bold', '野生种群') +
        '<path class="nof s-d" stroke-width="3" d="M118 76 H146" marker-end="url(#th2)"/>' +
        '<g class="g"><circle cx="170" cy="64" r="8"/><circle cx="204" cy="58" r="8"/><circle cx="232" cy="74" r="8"/><circle cx="188" cy="86" r="8"/><circle cx="220" cy="92" r="8"/><circle cx="254" cy="66" r="8"/></g>' +
        T(212, 128, 11, 't-g bold', '驱动扩散后种群') +
        '<rect x="40" y="150" width="280" height="40" rx="10" class="soft s-d" stroke-width="2"/>' +
        T(180, 168, 11, 't-d bold', '风险：可不可逆地改变甚至消灭野生种群') +
        T(180, 184, 10, 't-gray', '须受控实验、地理隔离与审慎的释放评估')
      )
    },

    /* ---------- 分子生物学 / 细胞生物学（扩容） ---------- */
    {
      title: '表观遗传', tag: '分子生物学',
      desc: 'DNA 甲基化、组蛋白修饰等可在不改变碱基序列的前提下改变基因“开关”与表达水平，具有可逆性并可受发育、营养、环境等因素影响，部分可遗传。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        '<path class="nof s-gd" stroke-width="5" d="M30 70 C60 50 90 50 120 70 C150 90 180 90 210 70 C240 50 270 50 300 70 C320 80 330 86 340 92"/>' +
        '<path class="nof s-c" stroke-width="5" d="M30 100 C60 120 90 120 120 100 C150 80 180 80 210 100 C240 120 270 120 300 100 C320 90 330 84 340 78"/>' +
        '<g class="w"><circle cx="60" cy="64" r="5"/><circle cx="150" cy="88" r="5"/><circle cx="270" cy="94" r="5"/></g>' +
        T(60, 52, 9, 't-w bold', 'CH₃') + T(150, 104, 9, 't-w bold', 'CH₃') + T(270, 110, 9, 't-w bold', 'CH₃') +
        '<rect x="120" y="118" width="120" height="20" rx="6" class="soft2 s-b" stroke-width="2"/>' + T(180, 133, 11, 't-b bold', '组蛋白（可乙酰化）') +
        T(180, 170, 11, 't-gray', 'DNA 甲基化、组蛋白修饰改变基因“开关”') +
        T(180, 188, 11, 't-gray', '不改变序列，却可调控表达、并可遗传') +
        T(180, 206, 11, 't-gray', '受发育、营养、环境影响，具可逆性')
      )
    },
    {
      title: 'RNA 干扰（RNAi）', tag: '分子生物学',
      desc: '双链 RNA 被 Dicer 切割成 siRNA，载入 RISC 复合体后引导其特异性识别并降解互补的靶 mRNA，从而实现基因表达的沉默与调控。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('ri1', 'gd') +
        '<path class="nof s-gd" stroke-width="4" d="M20 80 H110"/><path class="nof s-c" stroke-width="4" d="M20 100 H110"/>' + T(65, 68, 10, 't-gd bold', '双链 RNA') +
        '<circle cx="150" cy="90" r="22" class="soft s-gd" stroke-width="2"/>' + T(150, 94, 10, 't-gd bold', 'Dicer') +
        '<path class="nof s-w" stroke-width="4" d="M186 78 H250"/><path class="nof s-c" stroke-width="4" d="M186 98 H250"/>' + T(218, 68, 10, 't-w bold', 'siRNA') +
        '<rect x="268" y="64" width="64" height="46" rx="12" class="b"/>' + T(300, 86, 11, 't-on bold', 'RISC') + T(300, 100, 9, 't-on', '复合体') +
        '<path class="nof s-d" stroke-width="4" d="M40 168 H300"/>' + T(170, 158, 10, 't-d bold', '靶 mRNA（被降解）') +
        '<g class="nof s-gd" stroke-width="3"><path d="M110 90 H126" marker-end="url(#ri1)"/><path d="M172 90 H184" marker-end="url(#ri1)"/><path d="M232 90 H266" marker-end="url(#ri1)"/></g>' +
        '<path class="nof s-d" stroke-width="3" d="M300 110 V150" marker-end="url(#ri1)"/>' +
        T(180, 200, 11, 't-gray', '小 RNA 引导 RISC 特异性沉默互补 mRNA')
      )
    },
    {
      title: '细胞凋亡', tag: '细胞生物学',
      desc: '凋亡是程序性、主动的“细胞自杀”：由 Caspase 级联激活驱动，特征为细胞皱缩、起泡、DNA 断裂，由吞噬细胞清除且不引发炎症，对发育与稳态至关重要。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        AR('ap1', 'd') +
        '<circle cx="70" cy="104" r="40" class="soft s-gd" stroke-width="3"/>' + T(70, 162, 10, 't-gray', '正常细胞') +
        '<circle cx="280" cy="104" r="30" class="soft2 s-w" stroke-width="3"/>' +
        '<g class="nof s-w" stroke-width="3" stroke-linecap="round"><path d="M256 84 l-8 -10"/><path d="M280 74 l0 -12"/><path d="M304 84 l8 -10"/><path d="M252 104 l-12 0"/><path d="M308 104 l12 0"/></g>' +
        '<g class="nof s-d" stroke-width="2"><path d="M270 98 l8 -6"/><path d="M282 102 l8 -4"/><path d="M274 112 l6 6"/></g>' +
        T(280, 160, 10, 't-w bold', '凋亡细胞') +
        '<path class="nof s-d" stroke-width="3" d="M118 104 H246" marker-end="url(#ap1)"/>' +
        T(182, 70, 10, 't-d bold', 'Caspase 级联激活') +
        T(180, 186, 11, 't-gray', '凋亡是程序性、主动的“细胞自杀”，不引发炎症') +
        T(180, 204, 11, 't-gray', '特征：皱缩、起泡、DNA 断裂、被吞噬清除')
      )
    },

    /* ================= B10 扩容：考研高频考点图示（44 张） ================= */
    /* ---------- 分子生物学：经典遗传学（考研高频） ---------- */
    {
      title: '孟德尔分离定律', tag: '分子生物学',
      desc: '一对相对性状的杂交实验：等位基因在减数分裂时随同源染色体分开而分离，配子只含其中一个；F₁ 自交后 F₂ 出现性状分离，表现型比约 3:1。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        AR('x01', 'gd') +
        T(180, 22, 11, 't-gray', '一对相对性状的杂交实验') +
        '<rect x="16" y="36" width="88" height="30" rx="8" class="gd"/>' + T(60, 55, 11, 't-on bold', '高茎 DD') +
        '<rect x="132" y="36" width="88" height="30" rx="8" class="c"/>' + T(176, 55, 11, 't-on bold', '矮茎 dd') +
        T(118, 55, 14, 't-gray bold', '×') +
        T(60, 30, 10, 't-gray', '亲本 P') + T(300, 30, 10, 't-gray', '全为高茎（F₁）') +
        '<path class="nof s-gd" stroke-width="3" d="M220 51 H252" marker-end="url(#x01)"/>' +
        '<rect x="254" y="36" width="92" height="30" rx="8" class="b"/>' + T(300, 55, 11, 't-on bold', 'F₁ Dd') +
        '<path class="nof s-gd" stroke-width="3" d="M300 66 V86 H180 V98" marker-end="url(#x01)"/>' +
        T(252, 80, 10, 't-gd', '自交') +
        '<rect x="96" y="98" width="120" height="72" class="nof s-wk" stroke-width="2"/>' +
        '<path class="nof s-wk" stroke-width="2" d="M156 98 V170 M96 134 H216"/>' +
        T(126, 118, 11, 't-gd bold', 'DD') + T(186, 118, 11, 't-b bold', 'Dd') +
        T(126, 156, 11, 't-b bold', 'Dd') + T(186, 156, 11, 't-c bold', 'dd') +
        T(90, 120, 11, 't-gray bold', 'D', 'end') + T(90, 158, 11, 't-gray bold', 'd', 'end') +
        T(126, 92, 11, 't-gray bold', 'D') + T(186, 92, 11, 't-gray bold', 'd') +
        '<rect x="234" y="112" width="112" height="62" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(290, 132, 11, 't-gd bold', '表现型 高 : 矮') + T(290, 156, 16, 't-gd bold', '3 : 1') +
        T(156, 186, 10, 't-gray', 'F₂ 基因型 DD : Dd : dd = 1 : 2 : 1') +
        T(180, 206, 10, 't-gray', '实质：等位基因随同源染色体分开而分离')
      )
    },
    {
      title: '孟德尔自由组合定律', tag: '分子生物学',
      desc: '两对相对性状的杂交：位于非同源染色体上的非等位基因，在减数分裂时随非同源染色体的自由组合而组合，F₂ 出现 9:3:3:1 的性状分离比。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        AR('x02', 'gd') +
        T(180, 22, 11, 't-gray', '两对相对性状：非同源染色体上的基因自由组合') +
        '<rect x="16" y="34" width="100" height="28" rx="8" class="gd"/>' + T(66, 53, 11, 't-on bold', '黄圆 YYRR') +
        '<rect x="140" y="34" width="100" height="28" rx="8" class="c"/>' + T(190, 53, 11, 't-on bold', '绿皱 yyrr') +
        T(128, 53, 13, 't-gray bold', '×') +
        '<path class="nof s-gd" stroke-width="3" d="M180 62 V80" marker-end="url(#x02)"/>' +
        T(196, 74, 10, 't-gray', '杂交', 'start') +
        '<rect x="114" y="80" width="132" height="28" rx="8" class="b"/>' + T(180, 99, 11, 't-on bold', 'F₁ YyRr 全黄圆') +
        T(180, 120, 10, 't-gray', 'F₁ 产生的配子（各占 1/4）') +
        '<rect x="32" y="128" width="76" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(70, 145, 12, 't-b bold', 'YR') +
        '<rect x="112" y="128" width="76" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(150, 145, 12, 't-b bold', 'Yr') +
        '<rect x="192" y="128" width="76" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(230, 145, 12, 't-b bold', 'yR') +
        '<rect x="272" y="128" width="76" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(310, 145, 12, 't-b bold', 'yr') +
        '<rect x="20" y="166" width="68" height="34" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(54, 181, 10, 't-ink bold', '黄圆') + T(54, 194, 13, 't-gd bold', '9') +
        '<rect x="104" y="166" width="68" height="34" rx="8" class="soft s-w" stroke-width="2"/>' +
        T(138, 181, 10, 't-ink bold', '黄皱') + T(138, 194, 13, 't-w bold', '3') +
        '<rect x="188" y="166" width="68" height="34" rx="8" class="soft s-w" stroke-width="2"/>' +
        T(222, 181, 10, 't-ink bold', '绿圆') + T(222, 194, 13, 't-w bold', '3') +
        '<rect x="272" y="166" width="68" height="34" rx="8" class="soft s-c" stroke-width="2"/>' +
        T(306, 181, 10, 't-ink bold', '绿皱') + T(306, 194, 13, 't-c bold', '1') +
        T(180, 214, 10, 't-gray', '实质：非同源染色体上的非等位基因自由组合')
      )
    },
    {
      title: '连锁、互换与交换值', tag: '分子生物学',
      desc: '同一条染色体上的基因表现为连锁遗传；减数分裂前期Ⅰ同源染色体的非姐妹染色单体发生交叉互换，产生少量重组型配子，重组型配子占总配子的比例即交换值（重组率）。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        T(180, 22, 11, 't-gray', '连锁遗传与交叉互换：重组率反映基因间距离') +
        '<rect x="24" y="40" width="196" height="22" rx="11" class="gd"/>' + T(122, 55, 11, 't-on bold', 'A ─────── B') +
        '<rect x="24" y="70" width="196" height="22" rx="11" class="c"/>' + T(122, 85, 11, 't-on bold', 'a ─────── b') +
        T(240, 55, 10, 't-gray', '亲本型 AB') + T(240, 85, 10, 't-gray', '亲本型 ab') +
        T(180, 108, 10, 't-d', '非姐妹染色单体交叉互换（减数分裂前期Ⅰ）') +
        '<rect x="24" y="122" width="106" height="22" rx="11" class="gd"/>' +
        '<rect x="130" y="122" width="90" height="22" rx="11" class="c"/>' +
        T(70, 137, 11, 't-on bold', 'A') + T(186, 137, 11, 't-on bold', 'b') +
        '<rect x="24" y="152" width="106" height="22" rx="11" class="c"/>' +
        '<rect x="130" y="152" width="90" height="22" rx="11" class="gd"/>' +
        T(70, 167, 11, 't-on bold', 'a') + T(186, 167, 11, 't-on bold', 'B') +
        T(240, 137, 10, 't-gray', '重组型 Ab') + T(240, 167, 10, 't-gray', '重组型 aB') +
        '<rect x="60" y="184" width="240" height="26" rx="8" class="soft s-b" stroke-width="2"/>' +
        T(180, 201, 11, 't-b bold', '交换值 = 重组型配子数 ÷ 总配子数 × 100%')
      )
    },
    {
      title: '伴性遗传', tag: '分子生物学',
      desc: '位于性染色体上的基因随性染色体传递：以伴 X 隐性遗传为例，男性只有一条 X，单个隐性致病基因即患病，因此男性患者远多于女性，并表现出「母→子→女」的交叉遗传特点。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '伴 X 隐性遗传：交叉遗传，男患者多于女性') +
        '<rect x="86" y="58" width="136" height="62" class="nof s-wk" stroke-width="2"/>' +
        '<path class="nof s-wk" stroke-width="2" d="M154 58 V120 M86 89 H222"/>' +
        '<rect x="155" y="90" width="67" height="30" class="d"/>' +
        T(120, 53, 10, 't-gray bold', 'XB') + T(188, 53, 10, 't-gray bold', 'Y') +
        T(82, 77, 10, 't-gray bold', 'XB', 'end') + T(82, 108, 10, 't-gray bold', 'Xb', 'end') +
        T(120, 78, 10, 't-gd bold', '女 正常') + T(188, 78, 10, 't-gd bold', '男 正常') +
        T(120, 109, 10, 't-b bold', '女 携带者') + T(188, 109, 10, 't-on bold', '男 患病') +
        '<rect x="236" y="56" width="110" height="66" rx="10" class="soft s-b" stroke-width="2"/>' +
        T(291, 76, 11, 't-b bold', '主要特点') +
        T(246, 94, 9, 't-gray', '① 男患者多于女性', 'start') +
        T(246, 110, 9, 't-gray', '② 交叉遗传', 'start') +
        T(180, 142, 10, 't-gray', '父：正常 XB Y，儿子的 X 染色体一定来自母亲') +
        '<rect x="24" y="156" width="312" height="26" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(180, 173, 10, 't-d', '典型实例：红绿色盲、血友病 A') +
        T(180, 200, 10, 't-gray', '女患者的父亲与儿子必患病；男正常不携带致病基因') +
        T(180, 216, 9, 't-gray', '判定思路：先找「无中生有」→ 隐性，再看患者性别比例')
      )
    },
    {
      title: 'Hardy-Weinberg 遗传平衡', tag: '分子生物学',
      desc: '在随机交配、无选择/突变/迁移、种群足够大的理想条件下，基因频率与基因型频率世代保持不变：A、a 频率为 p、q（p+q=1），则基因型频率为 p²（AA）、2pq（Aa）、q²（aa）。',
      source: '美国国家人类基因组研究所（NHGRI）', sourceUrl: 'https://www.genome.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '理想种群中的基因频率恒定：p² + 2pq + q² = 1') +
        T(180, 52, 16, 't-gd bold', 'p + q = 1　　(p + q)² = 1') +
        '<rect x="26" y="76" width="100" height="60" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(76, 96, 12, 't-gd bold', '基因型 AA') + T(76, 116, 12, 't-gd bold', '频率 p²') + T(76, 131, 9, 't-gray', '0.7² = 0.49') +
        '<rect x="132" y="76" width="100" height="60" rx="10" class="soft s-b" stroke-width="2"/>' +
        T(182, 96, 12, 't-b bold', '基因型 Aa') + T(182, 116, 12, 't-b bold', '频率 2pq') + T(182, 131, 9, 't-gray', '0.42 = 携带者') +
        '<rect x="238" y="76" width="100" height="60" rx="10" class="soft s-c" stroke-width="2"/>' +
        T(288, 96, 12, 't-c bold', '基因型 aa') + T(288, 116, 12, 't-c bold', '频率 q²') + T(288, 131, 9, 't-gray', '0.3² = 0.09') +
        '<rect x="20" y="152" width="320" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 170, 10, 't-b bold', '条件：随机交配 · 无选择突变迁移 · 种群足够大') +
        T(180, 198, 10, 't-gray', '可由发病率 q² 反推 q，估算携带者频率 2pq') +
        T(180, 214, 9, 't-gray', '若偏离平衡，说明存在选择、近交或群体结构等因素')
      )
    },
    {
      title: 'lac 操纵子', tag: '分子生物学',
      desc: '原核诱导型调控的经典模型（Jacob & Monod）：结构基因 lacZ/lacY/lacA 共用启动子与操纵区；无乳糖时阻遏蛋白结合操纵区阻断转录，乳糖（别乳糖）作为诱导物结合阻遏蛋白使其脱离，转录开启。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x05', 'c') +
        T(180, 22, 11, 't-gray', 'lac 操纵子：原核基因的诱导型开关模型') +
        T(180, 42, 10, 't-gray', '无乳糖：阻遏蛋白结合操纵区，RNA 聚合酶无法前进') +
        '<rect x="16" y="50" width="56" height="24" rx="6" class="w"/>' + T(44, 66, 10, 't-on bold', '启动子') +
        '<rect x="76" y="50" width="52" height="24" rx="6" class="d"/>' + T(102, 66, 10, 't-on bold', '操纵区') +
        '<rect x="132" y="50" width="56" height="24" rx="6" class="gd"/>' + T(160, 66, 11, 't-on bold', 'lacZ') +
        '<rect x="192" y="50" width="56" height="24" rx="6" class="gd"/>' + T(220, 66, 11, 't-on bold', 'lacY') +
        '<rect x="252" y="50" width="56" height="24" rx="6" class="gd"/>' + T(280, 66, 11, 't-on bold', 'lacA') +
        '<path class="nof s-c" stroke-width="2" d="M102 74 V86"/>' +
        '<rect x="76" y="86" width="96" height="26" rx="8" class="b"/>' + T(124, 104, 10, 't-on bold', '阻遏蛋白 LacI') +
        '<path class="nof s-c" stroke-width="2" stroke-dasharray="4 3" d="M212 99 H178" marker-end="url(#x05)"/>' +
        '<rect x="212" y="86" width="96" height="26" rx="8" class="c"/>' + T(260, 104, 9, 't-on bold', '别乳糖（诱导物）') +
        '<rect x="16" y="126" width="328" height="26" rx="8" class="soft s-b" stroke-width="2"/>' +
        T(180, 143, 10, 't-b bold', '有乳糖时：诱导物结合阻遏蛋白 → 构象改变并脱离操纵区') +
        '<rect x="16" y="158" width="328" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(180, 175, 10, 't-gd', '结构基因 lacZ / lacY / lacA 一同转录（多顺反子 mRNA）') +
        T(180, 202, 10, 't-gray', 'lacZ 编码 β-半乳糖苷酶，lacY 编码通透酶，lacA 编码乙酰转移酶') +
        T(180, 216, 9, 't-gray', '负调控（阻遏）与正调控（CAP-cAMP，葡萄糖效应）共同决定表达强度')
      )
    },
    {
      title: '真核基因结构与 RNA 剪接', tag: '分子生物学',
      desc: '真核基因为断裂基因：编码序列（外显子）被非编码序列（内含子）隔开。转录产生 mRNA 前体后，剪接体切除内含子并把外显子连接成成熟 mRNA，再经加帽与加尾出核；可变剪接使同一基因产生多种蛋白质。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        T(180, 22, 11, 't-gray', '真核断裂基因：转录后剪接形成成熟 mRNA') +
        '<rect x="16" y="50" width="46" height="22" rx="4" class="w"/>' + T(39, 65, 9, 't-on bold', '启动子') +
        '<rect x="66" y="50" width="46" height="22" rx="4" class="gd"/>' + T(89, 65, 9, 't-on bold', '外显子1') +
        '<rect x="116" y="50" width="38" height="22" rx="4" class="wk"/>' + T(135, 65, 9, 't-ink bold', '内含子') +
        '<rect x="158" y="50" width="46" height="22" rx="4" class="gd"/>' + T(181, 65, 9, 't-on bold', '外显子2') +
        '<rect x="208" y="50" width="38" height="22" rx="4" class="wk"/>' + T(227, 65, 9, 't-ink bold', '内含子') +
        '<rect x="250" y="50" width="46" height="22" rx="4" class="gd"/>' + T(273, 65, 9, 't-on bold', '外显子3') +
        '<rect x="300" y="50" width="44" height="22" rx="4" class="d"/>' + T(322, 65, 9, 't-on bold', '终止子') +
        '<path class="nof s-d" stroke-width="2" stroke-dasharray="4 3" d="M70 96 C 70 74, 100 74, 100 96"/>' +
        '<path class="nof s-d" stroke-width="2" stroke-dasharray="4 3" d="M162 96 C 162 74, 192 74, 192 96"/>' +
        T(85, 79, 9, 't-d bold', '剪接') + T(177, 79, 9, 't-d bold', '剪接') +
        '<rect x="16" y="96" width="46" height="22" rx="4" class="gd"/>' + T(39, 111, 9, 't-on bold', '外显子1') +
        '<rect x="66" y="96" width="38" height="22" rx="4" class="wk"/>' + T(85, 111, 9, 't-ink bold', '内含子') +
        '<rect x="108" y="96" width="46" height="22" rx="4" class="gd"/>' + T(131, 111, 9, 't-on bold', '外显子2') +
        '<rect x="158" y="96" width="38" height="22" rx="4" class="wk"/>' + T(177, 111, 9, 't-ink bold', '内含子') +
        '<rect x="200" y="96" width="46" height="22" rx="4" class="gd"/>' + T(223, 111, 9, 't-on bold', '外显子3') +
        T(310, 111, 10, 't-gray', 'mRNA 前体', 'end') +
        '<circle cx="34" cy="153" r="9" class="b"/>' +
        '<rect x="48" y="142" width="46" height="22" rx="4" class="gd"/>' + T(71, 157, 9, 't-on bold', '外显子1') +
        '<rect x="98" y="142" width="46" height="22" rx="4" class="gd"/>' + T(121, 157, 9, 't-on bold', '外显子2') +
        '<rect x="148" y="142" width="46" height="22" rx="4" class="gd"/>' + T(171, 157, 9, 't-on bold', '外显子3') +
        '<rect x="200" y="142" width="96" height="22" rx="11" class="b"/>' + T(248, 157, 9, 't-on bold', 'poly(A) 尾') +
        T(34, 176, 9, 't-b bold', '5′ 帽') + T(348, 138, 10, 't-gray', '成熟 mRNA', 'end') +
        '<rect x="16" y="186" width="328" height="24" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 202, 10, 't-b', '可变剪接：同一基因的不同组合 → 多种蛋白质')
      )
    },

    /* ---------- 基因工程 / CRISPR（4 张） ---------- */
    {
      title: '碱基编辑与先导编辑', tag: '基因工程/CRISPR',
      desc: '碱基编辑器把失活的 Cas9 与脱氨酶融合，在不造成双链断裂的情况下实现单碱基转换（CBE：C·G→T·A；ABE：A·T→G·C）；先导编辑用 Cas9 切口酶加逆转录酶与 pegRNA，可实现小片段的精准替换。',
      source: '美国国家人类基因组研究所（NHGRI）· CRISPR 词条', sourceUrl: 'https://www.genome.gov/genetics-glossary/CRISPR',
      svg: S(
        AR('x08', 'd') + AR('x09', 'b') + AR('x10', 'g') +
        T(180, 22, 11, 't-gray', '三代编辑工具：减少过度依赖双链断裂的精准改写') +
        '<rect x="16" y="40" width="96" height="26" rx="8" class="d"/>' + T(64, 58, 10, 't-on bold', 'Cas9 核酸酶') +
        '<path class="nof s-d" stroke-width="3" d="M112 53 H148" marker-end="url(#x08)"/>' +
        '<rect x="150" y="40" width="178" height="26" rx="8" class="soft s-d" stroke-width="2"/>' +
        T(239, 58, 10, 't-d bold', '双链断裂 → 依赖 HDR 修复') +
        '<rect x="16" y="80" width="96" height="26" rx="8" class="b"/>' + T(64, 98, 9, 't-on bold', '碱基编辑器 CBE / ABE') +
        '<path class="nof s-b" stroke-width="3" d="M112 93 H148" marker-end="url(#x09)"/>' +
        '<rect x="150" y="80" width="178" height="26" rx="8" class="soft s-b" stroke-width="2"/>' +
        T(239, 98, 10, 't-b bold', '单碱基化学转换，不切开双链') +
        '<rect x="16" y="120" width="96" height="26" rx="8" class="g"/>' + T(64, 138, 10, 't-on bold', '先导编辑器 PE') +
        '<path class="nof s-g" stroke-width="3" d="M112 133 H148" marker-end="url(#x10)"/>' +
        '<rect x="150" y="120" width="178" height="26" rx="8" class="soft s-g" stroke-width="2"/>' +
        T(239, 138, 10, 't-gd bold', 'pegRNA 引导，可替换小片段序列') +
        '<rect x="16" y="164" width="160" height="30" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(96, 178, 10, 't-gd bold', 'CBE：C·G → T·A') + T(96, 190, 9, 't-gray', 'ABE：A·T → G·C') +
        '<rect x="184" y="164" width="160" height="30" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(264, 178, 10, 't-b bold', 'PE：可纠正常见致病突变') + T(264, 190, 9, 't-gray', '副产物与脱靶相对更少') +
        T(180, 212, 9, 't-gray', '共同点：由 sgRNA/pegRNA 定点，Cas 蛋白负责定位与切割')
      )
    },
    {
      title: 'Southern 与 Northern 印迹', tag: '基因工程/CRISPR',
      desc: '核酸杂交检测特定序列：样品先电泳分离，转移到固相膜上固定，再用标记的互补探针杂交并显影定位。检测 DNA 称 Southern blot，检测 RNA 称 Northern blot，检测蛋白质称 Western blot。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '印迹杂交：电泳分离 → 转膜 → 探针杂交 → 显影定位') +
        T(96, 46, 10, 't-gray bold', '① 电泳') + T(166, 46, 10, 't-gray bold', '② 转膜') +
        T(236, 46, 10, 't-gray bold', '③ 杂交') + T(310, 46, 10, 't-gray bold', '④ 显影') +
        '<rect x="14" y="56" width="56" height="26" rx="6" class="gd"/>' + T(42, 73, 9, 't-on bold', 'Southern') +
        '<rect x="68" y="56" width="56" height="26" rx="6" class="wk"/>' + T(96, 73, 9, 't-ink bold', '限制酶切') +
        '<rect x="138" y="56" width="56" height="26" rx="6" class="wk"/>' + T(166, 73, 9, 't-ink bold', '碱变性转移') +
        '<rect x="208" y="56" width="56" height="26" rx="6" class="wk"/>' + T(236, 73, 9, 't-ink bold', 'DNA 探针') +
        '<rect x="282" y="56" width="56" height="26" rx="6" class="wk"/>' + T(310, 73, 9, 't-ink bold', '放射自显影') +
        '<rect x="14" y="96" width="56" height="26" rx="6" class="c"/>' + T(42, 113, 9, 't-on bold', 'Northern') +
        '<rect x="68" y="96" width="56" height="26" rx="6" class="wk"/>' + T(96, 113, 9, 't-ink bold', 'RNA 变性') +
        '<rect x="138" y="96" width="56" height="26" rx="6" class="wk"/>' + T(166, 113, 9, 't-ink bold', '虹吸转膜') +
        '<rect x="208" y="96" width="56" height="26" rx="6" class="wk"/>' + T(236, 113, 9, 't-ink bold', '互补探针') +
        '<rect x="282" y="96" width="56" height="26" rx="6" class="wk"/>' + T(310, 113, 9, 't-ink bold', '信号检测') +
        '<rect x="14" y="136" width="56" height="26" rx="6" class="b"/>' + T(42, 153, 9, 't-on bold', 'Western') +
        '<rect x="68" y="136" width="56" height="26" rx="6" class="wk"/>' + T(96, 153, 9, 't-ink bold', 'SDS-PAGE') +
        '<rect x="138" y="136" width="56" height="26" rx="6" class="wk"/>' + T(166, 153, 9, 't-ink bold', '电转移到膜') +
        '<rect x="208" y="136" width="56" height="26" rx="6" class="wk"/>' + T(236, 153, 9, 't-ink bold', '抗体孵育') +
        '<rect x="282" y="136" width="56" height="26" rx="6" class="wk"/>' + T(310, 153, 9, 't-ink bold', '化学发光') +
        '<rect x="14" y="174" width="332" height="32" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(180, 188, 10, 't-gd bold', '三者逻辑相同，检测对象依次为 DNA、RNA、蛋白质') +
        T(180, 201, 9, 't-gray', 'Southern 还可结合限制酶图谱用于基因重排与拷贝数分析')
      )
    },
    {
      title: '蓝白斑筛选', tag: '基因工程/CRISPR',
      desc: '基于 lacZα 的插入失活：空载体表达完整的 α 肽，与宿主缺陷型 ω 片段互补形成有活性的 β-半乳糖苷酶，分解 X-gal 生成蓝色产物；外源片段插入多克隆位点使 lacZα 失活，菌落呈白色，据此挑选重组子。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x12', 'gd') +
        T(180, 22, 11, 't-gray', '利用 lacZα 插入失活区分重组子与非重组子') +
        '<rect x="16" y="38" width="328" height="28" rx="8" class="soft s-b" stroke-width="2"/>' +
        T(180, 57, 10, 't-b bold', '① 空载体：lacZα 完整 → α 互补 → 分解 X-gal → 蓝色菌落') +
        '<rect x="16" y="72" width="328" height="28" rx="8" class="soft2 s-wk" stroke-width="2"/>' +
        T(180, 91, 10, 't-ink bold', '② 重组质粒：片段插入 MCS → lacZα 失活 → 白色菌落') +
        '<circle cx="96" cy="148" r="40" class="soft2 s-b" stroke-width="2"/>' +
        '<g class="b"><circle cx="78" cy="132" r="6"/><circle cx="110" cy="126" r="6"/><circle cx="124" cy="150" r="6"/>' +
        '<circle cx="86" cy="162" r="6"/><circle cx="104" cy="156" r="6"/></g>' +
        '<path class="nof s-gd" stroke-width="3" d="M140 148 H214" marker-end="url(#x12)"/>' +
        '<circle cx="266" cy="148" r="40" class="soft2 s-b" stroke-width="2"/>' +
        '<g class="bg s-wk" stroke-width="1"><circle cx="248" cy="132" r="6"/><circle cx="280" cy="126" r="6"/>' +
        '<circle cx="294" cy="150" r="6"/><circle cx="256" cy="162" r="6"/><circle cx="274" cy="156" r="6"/></g>' +
        T(96, 202, 10, 't-b bold', '蓝色菌落 · 空载体') + T(266, 202, 10, 't-gray', '白色菌落 · 重组子') +
        T(180, 215, 9, 't-gray', '需再经菌落 PCR / 酶切 / 测序确认插入与方向')
      )
    },
    {
      title: '农杆菌 Ti 质粒转化植物', tag: '基因工程/CRISPR',
      desc: '农杆菌识别植物伤口释放的酚类信号后激活 vir 区，将 Ti 质粒上左右边界（LB/RB）之间的 T-DNA 切出并转入植物细胞，最终整合到染色体中表达；vir 区本身留在菌体内。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x11', 'g') +
        T(180, 22, 11, 't-gray', '农杆菌介导转化：T-DNA 整合进入植物基因组') +
        '<rect x="12" y="76" width="76" height="46" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(50, 96, 9, 't-gd bold', '① 伤口信号') + T(50, 110, 9, 't-gray', '诱导 vir 表达') +
        '<path class="nof s-g" stroke-width="3" d="M88 99 H98" marker-end="url(#x11)"/>' +
        '<rect x="100" y="76" width="76" height="46" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(138, 96, 9, 't-gd bold', '② T-DNA 切出') + T(138, 110, 9, 't-gray', '形成 T 链复合体') +
        '<path class="nof s-g" stroke-width="3" d="M176 99 H186" marker-end="url(#x11)"/>' +
        '<rect x="188" y="76" width="76" height="46" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(226, 96, 9, 't-gd bold', '③ 整合染色体') + T(226, 110, 9, 't-gray', '进入细胞核') +
        '<path class="nof s-g" stroke-width="3" d="M264 99 H274" marker-end="url(#x11)"/>' +
        '<rect x="276" y="76" width="72" height="46" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(312, 96, 9, 't-gd bold', '④ 表达') + T(312, 110, 9, 't-gray', '获得转基因植株') +
        '<rect x="16" y="136" width="328" height="26" rx="8" class="soft2 s-w" stroke-width="2"/>' +
        T(180, 153, 10, 't-w bold', 'LB / RB 之间的片段被转移，vir 区与致癌基因不转移') +
        T(180, 182, 10, 't-gray', '应用：转基因作物、植物基因编辑递送、瞬时表达（叶片注射）') +
        T(180, 200, 10, 't-gray', '二元载体系统：T-DNA 区与 vir 辅助质粒分开，便于操作') +
        T(180, 216, 9, 't-gray', '常与组织培养再生配合，获得稳定遗传的转基因株系')
      )
    },

    /* ---------- 蛋白质与结构（4 张） ---------- */
    {
      title: '血红蛋白别构效应', tag: '蛋白质与结构',
      desc: '血红蛋白由四个亚基组成，结合第一个氧后引发构象由 T 态向 R 态转变，其余亚基亲和力随之升高，呈正协同性，因此氧解离曲线呈 S 形；H⁺、CO₂、2,3-BPG 促使其释放氧。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        AR('x14', 'gd') +
        T(180, 22, 11, 't-gray', '别构效应：亚基间的协同结合（T 态 ↔ R 态）') +
        '<path class="nof s-ln" stroke-width="2" d="M40 60 V160 H190"/>' +
        '<path class="nof s-d" stroke-width="4" d="M40 158 C 74 154, 84 132, 106 110 C 128 88, 140 70, 190 66"/>' +
        '<path class="nof s-b" stroke-width="3" stroke-dasharray="5 4" d="M40 88 C 66 74, 84 70, 190 66"/>' +
        T(115, 176, 9, 't-gray', '血氧分压 PO₂ →') + T(46, 52, 9, 't-gray', '↑ 氧饱和度', 'start') +
        '<rect x="214" y="56" width="130" height="42" rx="10" class="soft s-d" stroke-width="2"/>' +
        T(279, 74, 10, 't-d bold', 'T 态：低亲和力') + T(279, 90, 9, 't-gray', '未结合氧，易释放') +
        '<path class="nof s-gd" stroke-width="3" d="M279 98 V110" marker-end="url(#x14)"/>' +
        '<rect x="214" y="112" width="130" height="42" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(279, 130, 10, 't-gd bold', 'R 态：高亲和力') + T(279, 146, 9, 't-gray', '结合氧后结构松弛') +
        '<g class="nof s-gd" stroke-width="2"><circle cx="240" cy="88" r="7"/><circle cx="258" cy="88" r="7"/>' +
        '<circle cx="300" cy="88" r="7"/><circle cx="318" cy="88" r="7"/></g>' +
        '<g class="d"><circle cx="240" cy="146" r="7"/><circle cx="258" cy="146" r="7"/>' +
        '<circle cx="300" cy="146" r="7"/><circle cx="318" cy="146" r="7"/></g>' +
        '<rect x="24" y="184" width="150" height="26" rx="8" class="soft s-d" stroke-width="2"/>' +
        T(99, 201, 9, 't-ink bold', 'Hb 协同结合 · S 形曲线') +
        '<rect x="186" y="184" width="150" height="26" rx="8" class="soft s-b" stroke-width="2"/>' +
        T(261, 201, 9, 't-ink bold', 'Mb 高亲和力 · 双曲线')
      )
    },
    {
      title: '核小体与染色质组装', tag: '蛋白质与结构',
      desc: '组蛋白八聚体（H2A、H2B、H3、H4 各两个）构成核心，约 147 bp DNA 缠绕组蛋白约 1.65 圈形成核小体；H1 锁住进出口 DNA，串珠状纤维再逐级折叠为染色质与染色体。',
      source: 'RCSB PDB-101（分子结构教学资源）', sourceUrl: 'https://pdb101.rcsb.org/',
      svg: S(
        AR('x15', 'gd') +
        T(180, 22, 11, 't-gray', 'DNA 的多级压缩：双链 → 核小体 → 染色质') +
        '<path class="nof s-gd" stroke-width="3" d="M28 74 C 38 64, 48 84, 58 74 C 68 64, 76 84, 84 74"/>' +
        '<path class="nof s-c" stroke-width="3" d="M28 86 C 38 96, 48 76, 58 86 C 68 96, 76 76, 84 86"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M86 80 H100" marker-end="url(#x15)"/>' +
        '<circle cx="138" cy="80" r="16" class="gd"/>' + T(138, 83, 8, 't-on bold', '八聚体') +
        '<path class="nof s-c" stroke-width="3" d="M120 96 A 16 16 0 1 1 156 96"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M176 80 H190" marker-end="url(#x15)"/>' +
        '<g class="gd"><circle cx="204" cy="80" r="9"/><circle cx="228" cy="80" r="9"/><circle cx="252" cy="80" r="9"/></g>' +
        '<path class="nof s-gd" stroke-width="3" d="M190 80 H196"/>' +
        '<path class="nof s-gd" stroke-width="5" stroke-linecap="round" d="M292 62 L340 98 M340 62 L292 98"/>' +
        T(48, 122, 9, 't-gray', 'DNA 双链') + T(138, 122, 9, 't-gray', '核小体核心') +
        T(228, 122, 9, 't-gray', '串珠状纤维') + T(316, 122, 9, 't-gray', '凝聚染色体') +
        '<rect x="14" y="134" width="332" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 151, 10, 't-b', '约 2 m 长的 DNA 经多级折叠，压缩进微米级的细胞核') +
        '<rect x="14" y="168" width="160" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(94, 185, 9, 't-gd bold', 'H1 连接组蛋白锁定进出 DNA') +
        '<rect x="182" y="168" width="164" height="26" rx="8" class="soft s-w" stroke-width="2"/>' +
        T(264, 185, 9, 't-w bold', '组蛋白尾部乙酰化 → 结构松散') +
        T(180, 210, 9, 't-gray', '常染色质松散活跃转录，异染色质致密而沉默')
      )
    },
    {
      title: '端粒与端粒酶', tag: '蛋白质与结构',
      desc: '线性染色体末端因引物移除而无法完全复制，每轮复制丢失一段端粒重复序列（人：TTAGGG）ₙ；端粒酶以自带 RNA 为模板逆转录延长端粒，生殖细胞与干细胞中活性高，体细胞随分裂缩短导致复制性衰老。',
      source: '美国国家人类基因组研究所（NHGRI）', sourceUrl: 'https://www.genome.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '端粒：解决线性染色体末端的复制难题') +
        T(120, 40, 9, 't-gray', '染色体 DNA 末端') +
        '<rect x="20" y="46" width="218" height="20" rx="10" class="gd"/>' +
        T(129, 61, 9, 't-on bold', 'TTAGGG × n（端粒重复序列）') +
        '<rect x="20" y="86" width="190" height="20" rx="10" class="d"/>' +
        T(115, 101, 9, 't-on bold', '每复制一轮，端粒缩短一点') +
        '<rect x="212" y="86" width="26" height="20" rx="10" class="nof s-d" stroke-width="2" stroke-dasharray="4 3"/>' +
        T(225, 122, 8, 't-d bold', '丢失') +
        '<rect x="20" y="132" width="200" height="20" rx="10" class="c"/>' +
        T(120, 147, 9, 't-on bold', '端粒酶以自带 RNA 为模板延长') +
        '<ellipse cx="286" cy="142" rx="46" ry="22" class="soft s-b" stroke-width="2"/>' +
        T(286, 140, 9, 't-b bold', '端粒酶') + T(286, 152, 8, 't-gray', '具逆转录酶活性') +
        '<rect x="14" y="172" width="160" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(94, 189, 9, 't-gd bold', '生殖细胞 / 干细胞：活性高') +
        '<rect x="182" y="172" width="164" height="26" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(264, 189, 9, 't-d bold', '癌细胞：端粒酶再度激活') +
        T(180, 208, 9, 't-gray', '体细胞端粒缩短 → 复制性衰老（海弗利克极限）')
      )
    },
    {
      title: '分子对接与虚拟筛选', tag: '蛋白质与结构',
      desc: '分子对接用构象搜索计算小分子配体在受体结合口袋中的可行姿态，并由打分函数估算结合亲和力；对大规模化合物库做虚拟筛选，可低成本富集候选分子，再用生化实验验证。',
      source: 'RCSB PDB（蛋白质结构数据库）', sourceUrl: 'https://www.rcsb.org/',
      svg: S(
        T(180, 22, 11, 't-gray', '分子对接：把配体放进受体口袋并估算结合强弱') +
        '<rect x="20" y="52" width="122" height="98" rx="18" class="soft s-gd" stroke-width="2"/>' +
        '<circle cx="142" cy="101" r="28" class="bg"/>' +
        '<path class="d" d="M134 85 L150 77 L166 85 L166 101 L150 109 L134 101 Z"/>' +
        T(78, 78, 10, 't-gd bold', '受体蛋白') + T(78, 94, 9, 't-gray', '结合口袋（活性位点）') +
        T(78, 110, 9, 't-gray', '互补的形状与相互作用') +
        T(150, 164, 9, 't-d bold', '配体（小分子）') +
        '<rect x="196" y="56" width="150" height="26" rx="8" class="wk"/>' + T(271, 73, 9, 't-ink bold', '化合物库 10⁵ ~ 10⁶') +
        '<path class="nof s-gd" stroke-width="3" d="M271 82 V88" marker-end="url(#x16)"/>' +
        '<rect x="206" y="90" width="130" height="26" rx="8" class="soft s-b" stroke-width="2"/>' +
        T(271, 107, 9, 't-b bold', '对接构象 + 打分函数') +
        '<path class="nof s-gd" stroke-width="3" d="M271 116 V122" marker-end="url(#x16)"/>' +
        '<rect x="216" y="124" width="110" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(271, 141, 9, 't-gd bold', '虚拟筛选命中分子') +
        '<path class="nof s-gd" stroke-width="3" d="M271 150 V156" marker-end="url(#x16)"/>' +
        '<rect x="226" y="158" width="90" height="26" rx="8" class="soft2 s-w" stroke-width="2"/>' +
        T(271, 175, 9, 't-w bold', '实验活性验证') +
        '<rect x="14" y="192" width="332" height="22" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 207, 9, 't-b', '打分函数估算结合自由能，富集后的命中仍需实验确认')
      )
    },

    /* ---------- 细胞生物学（5 张） ---------- */
    {
      title: '减数分裂', tag: '细胞生物学',
      desc: '减数分裂包含连续两次分裂：减Ⅰ同源染色体联会并分离，染色体数由 2n 减半为 n；减Ⅱ姐妹染色单体分离。结果一个初级性母细胞产生染色体数目减半的配子。',
      source: '可汗学院（中文）· 高中生物', sourceUrl: 'https://zh.khanacademy.org/science/hs-bio',
      svg: S(
        AR('x17', 'gd') +
        T(180, 22, 11, 't-gray', '减数分裂：染色体数目减半的连续两次分裂') +
        T(60, 44, 10, 't-gray bold', '减Ⅰ 前期') + T(180, 44, 10, 't-gray bold', '减Ⅰ 后期') + T(300, 44, 10, 't-gray bold', '减Ⅱ 后期') +
        '<path class="nof s-gd" stroke-width="5" stroke-linecap="round" d="M36 66 L60 98 M60 66 L36 98"/>' +
        '<path class="nof s-c" stroke-width="5" stroke-linecap="round" d="M64 66 L88 98 M88 66 L64 98"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M100 82 H138" marker-end="url(#x17)"/>' +
        T(119, 74, 9, 't-gd', '同源染色体分离') +
        '<path class="nof s-gd" stroke-width="5" stroke-linecap="round" d="M168 66 L192 98 M192 66 L168 98"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M212 82 H260" marker-end="url(#x17)"/>' +
        T(236, 74, 9, 't-gd', '姐妹染色单体分开') +
        '<path class="nof s-gd" stroke-width="5" stroke-linecap="round" d="M300 66 V98"/>' +
        '<rect x="26" y="112" width="96" height="30" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(74, 127, 9, 't-gd bold', '染色体 2n') + T(74, 138, 8, 't-gray', '每条含 2 单体') +
        '<rect x="132" y="112" width="96" height="30" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 127, 9, 't-b bold', '染色体 n') + T(180, 138, 8, 't-gray', '仍含 2 单体') +
        '<rect x="238" y="112" width="96" height="30" rx="8" class="soft2 s-c" stroke-width="2"/>' +
        T(286, 127, 9, 't-c bold', '染色体 n') + T(286, 138, 8, 't-gray', '单体 → 染色体') +
        '<rect x="14" y="152" width="160" height="26" rx="8" class="soft s-w" stroke-width="2"/>' +
        T(94, 169, 9, 't-w bold', '前期Ⅰ 联会、发生交叉互换') +
        '<rect x="182" y="152" width="164" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(264, 169, 9, 't-gd bold', '孟德尔定律的细胞学基础') +
        T(180, 196, 10, 't-gray', '1 个初级性母细胞 → 4 个配子细胞（卵母细胞另有极体）') +
        T(180, 212, 9, 't-gray', '受精使染色体数目恢复，保证物种染色体数恒定')
      )
    },
    {
      title: '物质跨膜运输', tag: '细胞生物学',
      desc: '被动运输顺浓度梯度进行：自由扩散直接穿膜，协助扩散需通道或载体蛋白；主动运输可逆浓度梯度转运，依赖载体蛋白并消耗 ATP；大分子物质则以胞吞、胞吐的膜泡方式进出细胞。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('x18', 'g') + AR('x19', 'd') + AR('x20', 'b') +
        T(180, 22, 11, 't-gray', '四类跨膜方式：是否顺浓度、是否需载体、是否耗能') +
        '<rect x="14" y="86" width="332" height="26" rx="4" class="soft s-gd" stroke-width="2"/>' +
        '<g class="wk"><circle cx="30" cy="93" r="4"/><circle cx="52" cy="93" r="4"/><circle cx="74" cy="93" r="4"/>' +
        '<circle cx="96" cy="93" r="4"/><circle cx="118" cy="93" r="4"/><circle cx="176" cy="93" r="4"/>' +
        '<circle cx="198" cy="93" r="4"/><circle cx="220" cy="93" r="4"/><circle cx="262" cy="93" r="4"/>' +
        '<circle cx="284" cy="93" r="4"/><circle cx="306" cy="93" r="4"/><circle cx="328" cy="93" r="4"/></g>' +
        '<rect x="136" y="78" width="26" height="42" rx="8" class="b"/>' +
        '<rect x="222" y="78" width="26" height="42" rx="8" class="d"/>' +
        '<path class="nof s-g" stroke-width="3" d="M62 60 V122" marker-end="url(#x18)"/>' +
        '<path class="nof s-g" stroke-width="3" d="M149 60 V122" marker-end="url(#x18)"/>' +
        '<path class="nof s-d" stroke-width="3" d="M235 122 V60" marker-end="url(#x19)"/>' +
        '<circle cx="320" cy="64" r="16" class="nof s-b" stroke-width="3"/>' +
        '<circle cx="320" cy="120" r="16" class="nof s-b" stroke-width="3"/>' +
        '<path class="nof s-b" stroke-width="3" d="M320 82 V116" marker-end="url(#x20)"/>' +
        '<g class="gd"><circle cx="50" cy="54" r="4"/><circle cx="70" cy="48" r="4"/><circle cx="60" cy="66" r="4"/></g>' +
        '<g class="gd"><circle cx="138" cy="50" r="4"/><circle cx="160" cy="48" r="4"/><circle cx="150" cy="62" r="4"/></g>' +
        '<g class="gd"><circle cx="246" cy="56" r="4"/><circle cx="266" cy="66" r="4"/></g>' +
        '<rect x="252" y="128" width="48" height="20" rx="10" class="w"/>' + T(276, 143, 9, 't-on bold', 'ATP') +
        T(62, 156, 9, 't-gray', '自由扩散') + T(149, 156, 9, 't-gray', '协助扩散') +
        T(235, 156, 9, 't-gray', '主动运输') + T(320, 156, 9, 't-gray', '胞吞 / 胞吐') +
        T(62, 172, 8, 't-weak', '顺浓度不需载体') + T(149, 172, 8, 't-weak', '需蛋白不耗能') +
        T(235, 172, 8, 't-weak', '逆浓度需耗能') + T(320, 172, 8, 't-weak', '膜泡批量运输') +
        '<rect x="14" y="188" width="332" height="24" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 203, 9, 't-b', '被动运输顺浓度不耗能；主动运输逆浓度需载体并消耗能量')
      )
    },
    {
      title: 'GPCR-cAMP 信号通路', tag: '细胞生物学',
      desc: '配体结合 GPCR 使其构象改变并活化 G 蛋白，Gα 结合 GTP 后激活腺苷酸环化酶产生第二信使 cAMP，cAMP 激活 PKA，由 PKA 磷酸化靶蛋白引发级联放大的生理效应。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('x21', 'gd') +
        T(180, 22, 11, 't-gray', 'GPCR → G 蛋白 → cAMP → PKA：第二信使级联') +
        '<rect x="14" y="40" width="332" height="18" rx="4" class="soft s-gd" stroke-width="2"/>' +
        T(112, 34, 9, 't-gray', '细胞膜（磷脂双分子层）') +
        '<circle cx="44" cy="26" r="9" class="w"/>' +
        '<path class="nof s-w" stroke-width="3" d="M52 32 L64 40" marker-end="url(#x21)"/>' +
        '<rect x="66" y="28" width="30" height="42" rx="10" class="b"/>' +
        T(81, 80, 9, 't-b bold', 'GPCR') + T(44, 14, 8, 't-w bold', '配体') +
        '<rect x="14" y="96" width="68" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(48, 113, 9, 't-b bold', 'Gα-GTP') +
        '<path class="nof s-gd" stroke-width="3" d="M82 109 H90" marker-end="url(#x21)"/>' +
        '<rect x="92" y="96" width="76" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(130, 113, 9, 't-b bold', '腺苷酸环化酶 AC') +
        '<path class="nof s-gd" stroke-width="3" d="M168 109 H176" marker-end="url(#x21)"/>' +
        '<rect x="178" y="96" width="58" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(207, 113, 10, 't-b bold', 'cAMP') +
        '<path class="nof s-gd" stroke-width="3" d="M236 109 H244" marker-end="url(#x21)"/>' +
        '<rect x="246" y="96" width="58" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(275, 113, 10, 't-b bold', 'PKA') +
        '<path class="nof s-gd" stroke-width="3" d="M304 109 H314" marker-end="url(#x21)"/>' +
        T(332, 113, 9, 't-gray', '生理效应', 'end') +
        '<path class="nof s-gd" stroke-width="3" d="M81 70 V94" marker-end="url(#x21)"/>' +
        '<rect x="14" y="134" width="160" height="26" rx="8" class="soft s-w" stroke-width="2"/>' +
        T(94, 151, 9, 't-w bold', 'cAMP 是经典第二信使') +
        '<rect x="182" y="134" width="164" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(264, 151, 9, 't-gd bold', 'PKA 磷酸化多种靶蛋白') +
        '<rect x="14" y="170" width="332" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 187, 9, 't-b', '终止：Gα 水解 GTP，cAMP 被磷酸二酯酶降解') +
        T(180, 210, 10, 't-gray', '级联逐级放大：一个受体可激活多个 G 蛋白')
      )
    },
    {
      title: 'RTK-MAPK 磷酸化级联', tag: '细胞生物学',
      desc: '配体结合受体酪氨酸激酶使其二聚化并自磷酸化，经 Grb2/SOS 激活 Ras，再依次磷酸化 Raf、MEK、ERK；ERK 入核调控转录因子，影响增殖与分化，该通路异常激活与多种肿瘤相关。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('x22', 'w') + AR('x23', 'g') +
        T(180, 22, 11, 't-gray', 'RTK → Ras → Raf → MEK → ERK：逐级磷酸化放大') +
        '<rect x="14" y="44" width="196" height="16" rx="4" class="soft s-gd" stroke-width="2"/>' +
        '<circle cx="42" cy="30" r="9" class="w"/>' + T(42, 18, 8, 't-w bold', '配体') +
        '<path class="nof s-w" stroke-width="3" d="M50 36 L66 42" marker-end="url(#x22)"/>' +
        '<rect x="70" y="32" width="28" height="40" rx="9" class="b"/>' + T(84, 80, 9, 't-b bold', 'RTK') +
        T(104, 46, 9, 't-d bold', 'P') + T(104, 60, 9, 't-d bold', 'P') +
        '<path class="nof s-g" stroke-width="3" d="M84 72 V94" marker-end="url(#x23)"/>' +
        '<rect x="14" y="96" width="88" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(58, 113, 9, 't-b bold', 'Grb2 / SOS') +
        '<path class="nof s-g" stroke-width="3" d="M102 109 H120" marker-end="url(#x23)"/>' +
        '<rect x="122" y="96" width="76" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(160, 113, 9, 't-b bold', 'Ras-GTP') +
        '<path class="nof s-g" stroke-width="3" d="M160 122 V138" marker-end="url(#x23)"/>' +
        '<rect x="14" y="140" width="58" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' + T(43, 157, 9, 't-gd bold', 'Raf') +
        '<path class="nof s-g" stroke-width="3" d="M72 153 H88" marker-end="url(#x23)"/>' +
        '<rect x="90" y="140" width="62" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' + T(121, 157, 9, 't-gd bold', 'MEK') +
        '<path class="nof s-g" stroke-width="3" d="M152 153 H168" marker-end="url(#x23)"/>' +
        '<rect x="170" y="140" width="62" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' + T(201, 157, 9, 't-gd bold', 'ERK') +
        '<path class="nof s-g" stroke-width="3" d="M232 153 H244" marker-end="url(#x23)"/>' +
        '<rect x="246" y="140" width="100" height="26" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(296, 157, 9, 't-w bold', '入核：增殖 / 分化') +
        '<rect x="14" y="176" width="332" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 193, 9, 't-b', 'Ras-Raf-MEK-ERK 级联：逐级磷酸化，把信号层层放大') +
        T(180, 212, 9, 't-gray', '该通路过度激活与多种肿瘤相关，是重要的药物靶点')
      )
    },
    {
      title: '溶酶体与自噬', tag: '细胞生物学',
      desc: '自噬时细胞形成双层膜的隔离膜包裹受损细胞器或错误折叠蛋白，闭合成自噬体后与溶酶体融合为自噬溶酶体，由其中的酸性水解酶降解内容物，产物被细胞回收利用。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('x24', 'gd') +
        T(180, 22, 11, 't-gray', '自噬流程：包裹 → 融合 → 降解 → 再利用') +
        '<circle cx="62" cy="96" r="30" class="soft s-b" stroke-width="2"/>' +
        '<ellipse cx="62" cy="94" rx="14" ry="9" class="d"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M94 96 H116" marker-end="url(#x24)"/>' +
        '<circle cx="148" cy="96" r="30" class="nof s-gd" stroke-width="4"/>' +
        '<circle cx="148" cy="96" r="23" class="nof s-gd" stroke-width="2"/>' +
        '<ellipse cx="148" cy="96" rx="10" ry="7" class="wk"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M180 96 H202" marker-end="url(#x24)"/>' +
        '<circle cx="234" cy="96" r="30" class="soft s-gd" stroke-width="2"/>' +
        '<g class="gd"><circle cx="226" cy="90" r="3"/><circle cx="236" cy="86" r="3"/><circle cx="244" cy="94" r="3"/>' +
        '<circle cx="226" cy="102" r="3"/><circle cx="238" cy="104" r="3"/></g>' +
        '<path class="nof s-gd" stroke-width="3" d="M266 96 H288" marker-end="url(#x24)"/>' +
        '<circle cx="310" cy="96" r="30" class="soft2 s-b" stroke-width="2"/>' +
        '<g class="b"><circle cx="298" cy="88" r="4"/><circle cx="312" cy="84" r="4"/><circle cx="320" cy="96" r="4"/>' +
        '<circle cx="304" cy="104" r="4"/><circle cx="316" cy="106" r="4"/></g>' +
        T(62, 142, 9, 't-gray', '待降解底物') + T(148, 142, 9, 't-gray', '自噬体（双层膜）') +
        T(234, 142, 9, 't-gray', '溶酶体：水解酶') + T(310, 142, 9, 't-gray', '降解产物再利用') +
        '<rect x="14" y="158" width="160" height="26" rx="8" class="soft s-d" stroke-width="2"/>' +
        T(94, 175, 9, 't-d bold', '溶酶体含多种酸性水解酶') +
        '<rect x="182" y="158" width="164" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(264, 175, 9, 't-gd bold', '自噬受阻与多种疾病相关') +
        '<rect x="14" y="192" width="332" height="24" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 207, 9, 't-b', '饥饿时回收养分，清除受损线粒体与错误折叠蛋白')
      )
    },

    /* ---------- 酶与代谢（6 张） ---------- */
    {
      title: '糖异生', tag: '酶与代谢',
      desc: '以乳酸、甘油、生糖氨基酸等非糖前体合成葡萄糖的过程，主要在肝脏进行。它借用糖酵解的逆反应，并以丙酮酸羧化酶、果糖-1,6-二磷酸酶等绕过糖酵解的三个不可逆步骤，需消耗 ATP 与 GTP。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('x25', 'g') +
        T(180, 22, 11, 't-gray', '糖异生：由非糖前体合成葡萄糖（主要在肝脏）') +
        '<rect x="14" y="40" width="100" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(64, 58, 10, 't-b bold', '乳酸') +
        '<rect x="124" y="40" width="100" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(174, 58, 10, 't-b bold', '甘油') +
        '<rect x="234" y="40" width="100" height="26" rx="13" class="soft2 s-b" stroke-width="2"/>' + T(284, 58, 10, 't-b bold', '生糖氨基酸') +
        '<path class="nof s-gd" stroke-width="3" d="M64 66 V86" marker-end="url(#x25)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M174 66 V86" marker-end="url(#x25)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M284 66 V86" marker-end="url(#x25)"/>' +
        '<rect x="60" y="88" width="240" height="46" rx="10" class="gd"/>' +
        T(180, 108, 11, 't-on bold', '糖异生途径（肝、肾皮质）') +
        T(180, 125, 9, 't-on', '关键酶：丙酮酸羧化酶、果糖-1,6-二磷酸酶') +
        '<path class="nof s-g" stroke-width="3" d="M180 134 V146" marker-end="url(#x25)"/>' +
        '<rect x="110" y="148" width="140" height="28" rx="14" class="g"/>' + T(180, 167, 11, 't-on bold', '葡萄糖（补充血糖）') +
        '<rect x="14" y="184" width="160" height="26" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(94, 201, 9, 't-d bold', '绕过糖酵解 3 个不可逆步骤') +
        '<rect x="182" y="184" width="164" height="26" rx="8" class="soft2 s-w" stroke-width="2"/>' +
        T(264, 201, 9, 't-w bold', '耗能：4 ATP + 2 GTP + 2 NADH')
      )
    },
    {
      title: '磷酸戊糖途径', tag: '酶与代谢',
      desc: '葡萄糖-6-磷酸的旁路代谢：氧化阶段生成 2 分子 NADPH 与核糖-5-磷酸并放出 CO₂，非氧化阶段实现糖之间的相互转变。NADPH 用于抗氧化与脂肪酸合成，核糖-5-磷酸用于核苷酸合成。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x26', 'gd') +
        T(180, 22, 11, 't-gray', '磷酸戊糖途径：NADPH 与核糖-5-磷酸的来源') +
        '<rect x="14" y="56" width="110" height="30" rx="15" class="soft2 s-gd" stroke-width="2"/>' +
        T(69, 75, 10, 't-gd bold', '葡萄糖-6-磷酸') +
        '<path class="nof s-gd" stroke-width="3" d="M124 66 C 138 66, 140 49, 148 49" marker-end="url(#x26)"/>' +
        '<path class="nof s-b" stroke-width="3" d="M124 76 C 138 76, 140 89, 148 89" marker-end="url(#x26)"/>' +
        '<rect x="152" y="34" width="194" height="30" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(249, 53, 10, 't-gd bold', '氧化阶段：2 NADPH + CO₂ 释放') +
        '<rect x="152" y="74" width="194" height="30" rx="8" class="soft s-b" stroke-width="2"/>' +
        T(249, 93, 10, 't-b bold', '非氧化阶段：糖的相互转变') +
        '<rect x="14" y="114" width="104" height="28" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(66, 133, 9, 't-w bold', '核糖-5-磷酸') +
        '<rect x="128" y="114" width="104" height="28" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(180, 133, 9, 't-w bold', 'NADPH') +
        '<rect x="242" y="114" width="104" height="28" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(294, 133, 9, 't-w bold', '果糖-6-磷酸') +
        '<rect x="14" y="154" width="332" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(180, 171, 10, 't-gd', '用途：核苷酸合成、抗氧化（还原型谷胱甘肽）、脂肪酸合成') +
        '<rect x="14" y="188" width="332" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 205, 9, 't-b', '蚕豆病：G6PD 缺乏致 NADPH 不足，红细胞易被氧化损伤')
      )
    },
    {
      title: '尿素循环', tag: '酶与代谢',
      desc: '在肝细胞中把有毒的氨转变为尿素排出：氨基甲酰磷酸与鸟氨酸生成瓜氨酸，经精氨酸代琥珀酸、精氨酸后水解释放尿素并再生鸟氨酸。前两步在线粒体，其余在胞质中进行。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x27', 'gd') +
        T(180, 22, 11, 't-gray', '尿素循环：把有毒的氨转变为尿素排出体外') +
        '<circle cx="180" cy="112" r="72" class="nof s-gd" stroke-width="2" stroke-dasharray="6 5"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M190 40 H170" marker-end="url(#x27)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M252 102 V122" marker-end="url(#x27)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M170 184 H190" marker-end="url(#x27)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M108 122 V102" marker-end="url(#x27)"/>' +
        '<rect x="136" y="41" width="88" height="30" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(180, 61, 9, 't-gd bold', '氨基甲酰磷酸') +
        '<rect x="252" y="97" width="88" height="30" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(296, 117, 9, 't-b bold', '瓜氨酸') +
        '<rect x="136" y="153" width="88" height="30" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(180, 173, 9, 't-w bold', '精氨酸') +
        '<rect x="20" y="97" width="88" height="30" rx="8" class="soft2 s-c" stroke-width="2"/>' + T(64, 117, 9, 't-c bold', '鸟氨酸') +
        '<circle cx="180" cy="112" r="34" class="soft s-gd" stroke-width="2"/>' +
        T(180, 108, 10, 't-gd bold', '尿素循环') + T(180, 124, 9, 't-gray', '肝细胞') +
        '<rect x="14" y="192" width="332" height="24" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 208, 9, 't-b', '前两步在线粒体，其余在胞质；消耗 3 个 ATP（4 个高能键）')
      )
    },
    {
      title: '脂肪酸 β-氧化', tag: '酶与代谢',
      desc: '脂肪酸在线粒体基质中每轮经脱氢、水化、再脱氢、硫解四步反应，从羧基端切下 1 分子乙酰-CoA，同时生成 NADH 与 FADH₂，产物随后进入三羧酸循环彻底氧化产能。',
      source: '可汗学院（中文）· 细胞与分子生物学', sourceUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      svg: S(
        AR('x28', 'gd') +
        T(180, 22, 11, 't-gray', '脂肪酸 β-氧化：每轮切下 2 个碳并产生还原力') +
        '<rect x="14" y="44" width="216" height="26" rx="13" class="soft2 s-gd" stroke-width="2"/>' +
        T(122, 62, 10, 't-gd bold', '脂酰-CoA（如软脂酸 C16）') +
        '<path class="nof s-gd" stroke-width="3" d="M60 70 V88" marker-end="url(#x28)"/>' +
        T(180, 82, 9, 't-gray', '每循环一轮脱去一个乙酰-CoA') +
        '<rect x="14" y="92" width="68" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' + T(48, 110, 9, 't-gd bold', '① 脱氢 FAD') +
        '<path class="nof s-gd" stroke-width="3" d="M82 105 H94" marker-end="url(#x28)"/>' +
        '<rect x="96" y="92" width="68" height="26" rx="8" class="soft s-b" stroke-width="2"/>' + T(130, 110, 9, 't-b bold', '② 水化') +
        '<path class="nof s-gd" stroke-width="3" d="M164 105 H176" marker-end="url(#x28)"/>' +
        '<rect x="178" y="92" width="68" height="26" rx="8" class="soft s-w" stroke-width="2"/>' + T(212, 110, 9, 't-w bold', '③ 脱氢 NAD⁺') +
        '<path class="nof s-gd" stroke-width="3" d="M246 105 H258" marker-end="url(#x28)"/>' +
        '<rect x="260" y="92" width="68" height="26" rx="8" class="soft s-c" stroke-width="2"/>' + T(294, 110, 9, 't-c bold', '④ 硫解') +
        '<path class="nof s-gd" stroke-width="3" d="M180 118 V132" marker-end="url(#x28)"/>' +
        '<rect x="14" y="134" width="102" height="28" rx="8" class="soft s-w" stroke-width="2"/>' + T(65, 153, 9, 't-w bold', '乙酰-CoA') +
        '<rect x="126" y="134" width="102" height="28" rx="8" class="soft s-b" stroke-width="2"/>' + T(177, 153, 9, 't-b bold', 'NADH') +
        '<rect x="238" y="134" width="108" height="28" rx="8" class="soft s-c" stroke-width="2"/>' + T(292, 153, 9, 't-c bold', 'FADH₂') +
        '<rect x="14" y="172" width="332" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(180, 189, 10, 't-gd', '产物进入三羧酸循环与氧化磷酸化，产能远高于糖') +
        T(180, 210, 9, 't-gray', '长链脂肪酸需经肉碱穿梭进入线粒体基质')
      )
    },
    {
      title: '酮体生成与利用', tag: '酶与代谢',
      desc: '饥饿或糖供应不足时，肝脏把乙酰-CoA 转变为乙酰乙酸、β-羟丁酸与丙酮三种酮体；酮体水溶性好，可被心、骨骼肌和脑等肝外组织重新转为乙酰-CoA 供能，长期堆积则引起酮症酸中毒。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x29', 'g') +
        T(180, 22, 11, 't-gray', '酮体：肝脏生成、肝外组织利用的水溶性燃料') +
        '<rect x="14" y="44" width="150" height="52" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(89, 64, 10, 't-gd bold', '肝脏：生成酮体') + T(89, 82, 9, 't-gray', '由乙酰-CoA 缩合而成') +
        '<path class="nof s-g" stroke-width="3" d="M164 70 H192" marker-end="url(#x29)"/>' +
        '<rect x="196" y="44" width="150" height="52" rx="10" class="soft s-b" stroke-width="2"/>' +
        T(271, 64, 10, 't-b bold', '肝外组织：利用') + T(271, 82, 9, 't-gray', '心、脑与骨骼肌供能') +
        '<rect x="14" y="106" width="104" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(66, 125, 9, 't-gd bold', '乙酰乙酸') +
        '<rect x="128" y="106" width="104" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(180, 125, 9, 't-gd bold', 'β-羟丁酸') +
        '<rect x="242" y="106" width="104" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(294, 125, 9, 't-gd bold', '丙酮（少量）') +
        '<rect x="14" y="144" width="332" height="26" rx="8" class="soft s-w" stroke-width="2"/>' +
        T(180, 161, 10, 't-w', '酮体 → 乙酰-CoA → 三羧酸循环 → ATP（饥饿时脑的替代能源）') +
        '<rect x="14" y="178" width="332" height="26" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(180, 195, 9, 't-d', '长期饥饿或糖尿病失控时酮体堆积 → 酮症酸中毒') +
        T(180, 213, 9, 't-gray', '肝脏自身缺乏利用酮体的关键酶，故只生成不利用')
      )
    },
    {
      title: '酶抑制类型与双倒数作图', tag: '酶与代谢',
      desc: '竞争性抑制剂与底物争夺活性中心，Km 增大而 Vmax 不变；非（反）竞争性抑制剂结合于其他部位，Vmax 下降而变化各不相同。Lineweaver-Burk 双倒数作图把米氏方程线性化，便于从斜率与截距判断抑制类型。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '双倒数作图（Lineweaver-Burk）判别抑制类型') +
        T(30, 44, 9, 't-gray', '1 / V', 'start') + T(300, 164, 9, 't-gray', '1 / [S] →') +
        '<path class="nof s-ln" stroke-width="2" d="M40 150 H340 M170 36 V156"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M60 150 H340" stroke-dasharray="0"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M60 150 L340 46"/>' +
        '<path class="nof s-b" stroke-width="3" d="M110 150 L271 40"/>' +
        '<path class="nof s-d" stroke-width="3" d="M60 150 L233 40"/>' +
        '<g class="gd"><circle cx="170" cy="109" r="4"/></g>' +
        T(76, 164, 8, 't-weak', '−1/Km') + T(126, 164, 8, 't-weak', '−1/Km′') +
        '<rect x="14" y="176" width="104" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(66, 190, 9, 't-gd bold', '无抑制剂') + T(66, 200, 8, 't-gray', 'Km 与 Vmax 不变') +
        '<rect x="128" y="176" width="104" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 190, 9, 't-b bold', '竞争性抑制') + T(180, 200, 8, 't-gray', 'Km↑，Vmax 不变') +
        '<rect x="242" y="176" width="104" height="28" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(294, 190, 9, 't-d bold', '非竞争性抑制') + T(294, 200, 8, 't-gray', 'Km 不变，Vmax↓')
      )
    },

    /* ---------- 免疫与疫苗（6 张） ---------- */
    {
      title: '抗原提呈：MHC Ⅰ 与 MHC Ⅱ', tag: '免疫与疫苗',
      desc: '内源性抗原经蛋白酶体降解后由 TAP 送入内质网，装载到 MHC Ⅰ 类分子上提呈给 CD8⁺ T 细胞；外源性抗原在吞噬溶酶体中被降解后装载到 MHC Ⅱ 类分子上，提呈给 CD4⁺ T 细胞。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x30', 'gd') + AR('x31', 'b') +
        T(180, 22, 11, 't-gray', '两条提呈途径：MHC Ⅰ → CD8⁺；MHC Ⅱ → CD4⁺') +
        '<rect x="14" y="50" width="150" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(89, 68, 9, 't-gd bold', '① 细胞内合成抗原') +
        '<path class="nof s-gd" stroke-width="3" d="M89 76 V86" marker-end="url(#x30)"/>' +
        '<rect x="14" y="88" width="150" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(89, 106, 9, 't-gd bold', '② 蛋白酶体降解') +
        '<path class="nof s-gd" stroke-width="3" d="M89 114 V124" marker-end="url(#x30)"/>' +
        '<rect x="14" y="126" width="150" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(89, 144, 9, 't-gd bold', '③ TAP 送入内质网') +
        '<path class="nof s-gd" stroke-width="3" d="M89 152 V162" marker-end="url(#x30)"/>' +
        '<rect x="14" y="164" width="150" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' + T(89, 182, 9, 't-gd bold', '④ MHC Ⅰ → CD8⁺ T') +
        '<rect x="196" y="50" width="150" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(271, 68, 9, 't-b bold', '① 胞外抗原被吞噬') +
        '<path class="nof s-b" stroke-width="3" d="M271 76 V86" marker-end="url(#x31)"/>' +
        '<rect x="196" y="88" width="150" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(271, 106, 9, 't-b bold', '② 吞噬溶酶体中降解') +
        '<path class="nof s-b" stroke-width="3" d="M271 114 V124" marker-end="url(#x31)"/>' +
        '<rect x="196" y="126" width="150" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(271, 144, 9, 't-b bold', '③ 与 MHC Ⅱ 结合') +
        '<path class="nof s-b" stroke-width="3" d="M271 152 V162" marker-end="url(#x31)"/>' +
        '<rect x="196" y="164" width="150" height="26" rx="8" class="soft s-b" stroke-width="2"/>' + T(271, 182, 9, 't-b bold', '④ MHC Ⅱ → CD4⁺ T') +
        T(180, 208, 9, 't-gray', '交叉提呈：树突细胞也可把外源抗原交给 MHC Ⅰ 途径')
      )
    },
    {
      title: 'T 细胞活化双信号', tag: '免疫与疫苗',
      desc: 'T 细胞活化需要三方面的信号：TCR 识别 MHC-肽复合物提供特异性第一信号；CD28 与 APC 上 B7 分子结合提供第二（共刺激）信号；细胞因子构成第三信号。缺少共刺激时 T 细胞可进入无能或耐受状态。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x32', 'd') + AR('x33', 'b') +
        T(180, 22, 11, 't-gray', '三个信号决定 T 细胞是活化还是耐受') +
        '<rect x="14" y="52" width="120" height="112" rx="18" class="soft s-gd" stroke-width="2"/>' +
        T(74, 74, 10, 't-gd bold', '抗原提呈细胞 APC') +
        '<rect x="30" y="90" width="54" height="22" rx="6" class="gd"/>' + T(57, 105, 9, 't-on bold', 'MHC-肽') +
        '<circle cx="98" cy="101" r="6" class="d"/>' +
        '<rect x="30" y="122" width="54" height="22" rx="6" class="b"/>' + T(57, 137, 9, 't-on bold', 'B7') +
        '<rect x="206" y="52" width="134" height="112" rx="18" class="soft s-b" stroke-width="2"/>' +
        T(273, 74, 10, 't-b bold', 'T 细胞') +
        '<rect x="222" y="90" width="54" height="22" rx="6" class="c"/>' + T(249, 105, 9, 't-on bold', 'TCR') +
        '<rect x="222" y="122" width="54" height="22" rx="6" class="c"/>' + T(249, 137, 9, 't-on bold', 'CD28') +
        '<path class="nof s-d" stroke-width="3" d="M92 101 H216" marker-end="url(#x32)"/>' +
        '<path class="nof s-b" stroke-width="3" d="M92 133 H216" marker-end="url(#x33)"/>' +
        T(154, 92, 9, 't-d bold', '信号 1') + T(154, 124, 9, 't-b bold', '信号 2') +
        '<rect x="14" y="172" width="104" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(66, 190, 9, 't-gd bold', '① 抗原识别') +
        '<rect x="128" y="172" width="104" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(180, 190, 9, 't-b bold', '② 共刺激') +
        '<rect x="242" y="172" width="108" height="28" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(296, 190, 9, 't-w bold', '③ 细胞因子') +
        T(180, 212, 9, 't-gray', '缺少信号 2：T 细胞无能或耐受（免疫耐受的机制之一）')
      )
    },
    {
      title: '补体三条激活途径', tag: '免疫与疫苗',
      desc: '经典途径由抗原-抗体复合物启动，旁路途径由病原体表面自发激活，凝集素途径由 MBL 结合病原体表面糖基启动；三条途径汇合于 C3 转化酶，最终形成膜攻击复合物 MAC，并有调理吞噬与趋化炎症等作用。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x34', 'gd') +
        T(180, 22, 11, 't-gray', '三条途径汇合于 C3，终端形成膜攻击复合物') +
        '<rect x="14" y="40" width="150" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(89, 58, 9, 't-gd bold', '经典：抗原-抗体复合物') +
        '<rect x="14" y="80" width="150" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(89, 98, 9, 't-b bold', '旁路：病原体表面自发') +
        '<rect x="14" y="120" width="150" height="26" rx="8" class="soft2 s-c" stroke-width="2"/>' + T(89, 138, 9, 't-c bold', '凝集素：MBL 结合甘露糖') +
        '<path class="nof s-gd" stroke-width="3" d="M164 53 H192" marker-end="url(#x34)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M164 93 H192" marker-end="url(#x34)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M164 133 H192" marker-end="url(#x34)"/>' +
        '<rect x="194" y="40" width="152" height="130" rx="12" class="soft s-gd" stroke-width="2"/>' +
        T(270, 60, 9, 't-gd bold', '共同：C3 转化酶 → C5 转化酶') +
        T(270, 80, 9, 't-gray', 'C3b 沉积 → 调理吞噬') +
        T(270, 100, 9, 't-gray', 'C3a / C5a → 趋化与炎症') +
        T(270, 120, 9, 't-gray', 'C5b-9 → 膜攻击复合物 MAC') +
        T(270, 140, 9, 't-gray', '结果：溶菌或溶解靶细胞') +
        '<rect x="14" y="180" width="332" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 198, 9, 't-b', '补体协助抗体清除病原体，激活过度则可造成组织损伤')
      )
    },
    {
      title: '抗体类别与主要功能', tag: '免疫与疫苗',
      desc: '五类免疫球蛋白的重链恒定区不同，因而分布与功能各异：IgG 含量最高并能通过胎盘，IgM 为五聚体且是初次应答中最早出现的抗体，分泌型 IgA 位于黏膜表面，IgE 参与抗寄生虫与Ⅰ型超敏反应，IgD 主要作为 B 细胞受体。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '五类免疫球蛋白：分布、出现时间与功能各不相同') +
        '<rect x="14" y="40" width="70" height="26" rx="8" class="gd"/>' + T(49, 58, 11, 't-on bold', 'IgG') +
        '<rect x="90" y="40" width="256" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(218, 58, 9, 't-gray', '含量最多，唯一能通过胎盘，二次应答主力') +
        '<rect x="14" y="72" width="70" height="26" rx="8" class="c"/>' + T(49, 90, 11, 't-on bold', 'IgM') +
        '<rect x="90" y="72" width="256" height="26" rx="8" class="soft2 s-c" stroke-width="2"/>' + T(218, 90, 9, 't-gray', '五聚体，分子量大，初次应答最早出现') +
        '<rect x="14" y="104" width="70" height="26" rx="8" class="b"/>' + T(49, 122, 11, 't-on bold', 'IgA') +
        '<rect x="90" y="104" width="256" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(218, 122, 9, 't-gray', '分泌型为二聚体，存在于乳汁、唾液与黏膜') +
        '<rect x="14" y="136" width="70" height="26" rx="8" class="w"/>' + T(49, 154, 11, 't-on bold', 'IgE') +
        '<rect x="90" y="136" width="256" height="26" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(218, 154, 9, 't-gray', '介导 Ⅰ 型超敏反应与抗寄生虫免疫') +
        '<rect x="14" y="168" width="70" height="26" rx="8" class="wk"/>' + T(49, 186, 11, 't-ink bold', 'IgD') +
        '<rect x="90" y="168" width="256" height="26" rx="8" class="soft2 s-wk" stroke-width="2"/>' + T(218, 186, 9, 't-gray', '主要作为 B 细胞表面的抗原受体存在') +
        T(180, 210, 9, 't-gray', '初次应答先 IgM 后 IgG；二次应答以高亲和力 IgG 为主')
      )
    },
    {
      title: '超敏反应四型', tag: '免疫与疫苗',
      desc: '按发生机制分为四型：Ⅰ 型由 IgE 与肥大细胞介导、发作最快；Ⅱ 型由针对细胞表面抗原的抗体引起；Ⅲ 型由免疫复合物沉积造成；Ⅳ 型由 T 细胞介导，属迟发型，常在接触抗原后 24–72 小时出现。',
      source: '世界卫生组织（WHO）', sourceUrl: 'https://www.who.int/',
      svg: S(
        T(180, 22, 11, 't-gray', '超敏反应：按免疫机制分为 Ⅰ~Ⅳ 四型') +
        '<rect x="14" y="40" width="104" height="32" rx="8" class="gd"/>' + T(66, 61, 11, 't-on bold', 'Ⅰ 速发型') +
        '<rect x="126" y="40" width="220" height="32" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(236, 61, 9, 't-gray', 'IgE 介导：肥大细胞脱颗粒，如荨麻疹、哮喘、休克') +
        '<rect x="14" y="80" width="104" height="32" rx="8" class="c"/>' + T(66, 101, 11, 't-on bold', 'Ⅱ 细胞毒型') +
        '<rect x="126" y="80" width="220" height="32" rx="8" class="soft2 s-c" stroke-width="2"/>' + T(236, 101, 9, 't-gray', 'IgG/IgM 结合细胞抗原，如输血反应、新生儿溶血症') +
        '<rect x="14" y="120" width="104" height="32" rx="8" class="b"/>' + T(66, 141, 11, 't-on bold', 'Ⅲ 复合物型') +
        '<rect x="126" y="120" width="220" height="32" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(236, 141, 9, 't-gray', '抗原抗体复合物沉积，如血清病、类风湿关节炎') +
        '<rect x="14" y="160" width="104" height="32" rx="8" class="w"/>' + T(66, 181, 11, 't-on bold', 'Ⅳ 迟发型') +
        '<rect x="126" y="160" width="220" height="32" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(236, 181, 9, 't-gray', 'T 细胞介导，如结核菌素试验、接触性皮炎') +
        T(180, 208, 9, 't-gray', 'Ⅰ 型发作最快（数分钟），Ⅳ 型延迟 24~72 小时发作')
      )
    },
    {
      title: 'CTL 杀伤靶细胞', tag: '免疫与疫苗',
      desc: '细胞毒性 T 细胞通过 TCR 识别靶细胞表面的 MHC Ⅰ-抗原肽，形成免疫突触后释放穿孔素与颗粒酶：穿孔素在靶细胞膜上打孔协助颗粒酶进入，颗粒酶激活 caspase 级联诱导靶细胞凋亡，CTL 随后脱离继续杀伤下一个目标。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x35', 'gd') +
        T(180, 22, 11, 't-gray', 'CTL 通过穿孔素 / 颗粒酶诱导靶细胞凋亡') +
        '<rect x="14" y="52" width="128" height="112" rx="18" class="soft s-gd" stroke-width="2"/>' +
        T(78, 74, 10, 't-gd bold', '细胞毒性 T 细胞 CTL') +
        '<rect x="36" y="88" width="80" height="22" rx="11" class="gd"/>' + T(76, 103, 9, 't-on bold', '穿孔素') +
        '<rect x="36" y="120" width="80" height="22" rx="11" class="gd"/>' + T(76, 135, 9, 't-on bold', '颗粒酶') +
        '<rect x="218" y="52" width="128" height="112" rx="18" class="soft s-d" stroke-width="2"/>' +
        T(282, 74, 10, 't-d bold', '靶细胞（病毒感染 / 肿瘤）') +
        '<rect x="240" y="88" width="84" height="22" rx="6" class="d"/>' + T(282, 103, 9, 't-on bold', 'MHC Ⅰ-肽') +
        '<rect x="240" y="120" width="84" height="22" rx="11" class="wk"/>' + T(282, 135, 9, 't-ink bold', '凋亡 / 裂解') +
        '<path class="nof s-gd" stroke-width="3" d="M142 84 H212" marker-end="url(#x35)"/>' +
        '<path class="nof s-gd" stroke-width="3" d="M142 116 H212" marker-end="url(#x35)"/>' +
        T(177, 76, 9, 't-gd bold', '① 识别') + T(177, 108, 9, 't-gd bold', '② 攻击') +
        '<rect x="14" y="172" width="160" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(94, 190, 9, 't-gd bold', '穿孔素打孔助颗粒酶进入') +
        '<rect x="182" y="172" width="164" height="28" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(264, 190, 9, 't-d bold', '颗粒酶激活 caspase 引发凋亡') +
        T(180, 212, 9, 't-gray', 'CTL 可连续杀伤多个靶细胞，自身不受损伤')
      )
    },

    /* ---------- 微生物与发酵（5 张） ---------- */
    {
      title: '革兰氏染色原理', tag: '微生物与发酵',
      desc: '四步依次为结晶紫初染、碘液媒染、酒精脱色与番红复染。革兰阳性菌细胞壁厚、肽聚糖多，脱水后把结晶紫-碘复合物滞留在细胞内保持紫色；革兰阴性菌壁薄且有外膜，易被酒精脱色而被番红染成红色。',
      source: '疾病控制与预防中心（CDC）', sourceUrl: 'https://www.cdc.gov/',
      svg: S(
        AR('x41', 'gd') +
        T(180, 22, 11, 't-gray', '革兰氏染色四步：初染 → 媒染 → 脱色 → 复染') +
        '<rect x="24" y="40" width="72" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(60, 58, 9, 't-b bold', '① 结晶紫') +
        '<path class="nof s-gd" stroke-width="3" d="M96 53 H102" marker-end="url(#x41)"/>' +
        '<rect x="104" y="40" width="72" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(140, 58, 9, 't-b bold', '② 碘液媒染') +
        '<path class="nof s-gd" stroke-width="3" d="M176 53 H182" marker-end="url(#x41)"/>' +
        '<rect x="184" y="40" width="72" height="26" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(220, 58, 9, 't-w bold', '③ 酒精脱色') +
        '<path class="nof s-gd" stroke-width="3" d="M256 53 H262" marker-end="url(#x41)"/>' +
        '<rect x="264" y="40" width="72" height="26" rx="8" class="soft2 s-d" stroke-width="2"/>' + T(300, 58, 9, 't-d bold', '④ 番红复染') +
        '<rect x="24" y="78" width="146" height="44" rx="10" class="soft s-b" stroke-width="2"/>' +
        T(97, 98, 10, 't-b bold', 'G⁺：保持紫色') + T(97, 114, 9, 't-gray', '细胞壁厚、肽聚糖层多') +
        '<rect x="190" y="78" width="146" height="44" rx="10" class="soft s-d" stroke-width="2"/>' +
        T(263, 98, 10, 't-d bold', 'G⁻：被染成红色') + T(263, 114, 9, 't-gray', '壁薄、有外膜与 LPS') +
        '<rect x="14" y="132" width="332" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 149, 10, 't-b', '关键是酒精脱色：阳性菌脱水使结晶紫-碘复合物滞留') +
        '<rect x="14" y="166" width="332" height="26" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(180, 183, 9, 't-d', '阴性菌外膜被溶解、壁薄留不住染料，最终被番红复染显红') +
        T(180, 203, 9, 't-gray', '意义：初步鉴定细菌类别，并指导经验性抗菌治疗')
      )
    },
    {
      title: '细菌的特殊结构', tag: '微生物与发酵',
      desc: '细菌的基本结构包括细胞壁、细胞膜、细胞质与拟核；部分细菌还具有特殊结构：荚膜抗干燥与抗吞噬，鞭毛负责运动，菌毛参与黏附与接合，质粒携带抗性基因，芽孢是抗逆的休眠体。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '基本结构之外：荚膜、鞭毛、菌毛、质粒与芽孢') +
        '<rect x="36" y="52" width="190" height="116" rx="50" class="nof s-w" stroke-width="4" stroke-dasharray="8 5"/>' +
        '<rect x="46" y="62" width="170" height="96" rx="40" class="soft s-gd" stroke-width="3"/>' +
        '<path class="nof s-c" stroke-width="3" d="M92 96 C 104 84, 112 120, 126 108 C 138 98, 146 118, 158 106"/>' +
        '<circle cx="104" cy="134" r="9" class="nof s-c" stroke-width="2"/>' +
        '<g class="gd"><circle cx="170" cy="130" r="3"/><circle cx="182" cy="122" r="3"/><circle cx="164" cy="142" r="3"/></g>' +
        '<path class="nof s-gd" stroke-width="3" d="M46 130 C 26 122, 22 142, 10 132"/>' +
        '<g class="nof s-b" stroke-width="2"><path d="M78 62 V50"/><path d="M104 60 V48"/><path d="M130 60 V48"/>' +
        '<path d="M156 62 V50"/><path d="M186 100 V88"/></g>' +
        '<g class="nof s-wk" stroke-width="1.5"><path d="M240 60 H228"/><path d="M240 86 H216"/><path d="M240 112 H216"/>' +
        '<path d="M240 138 H216"/><path d="M240 164 H216"/></g>' +
        '<rect x="240" y="48" width="106" height="24" rx="8" class="soft2 s-w" stroke-width="2"/>' + T(293, 63, 9, 't-w bold', '荚膜：抗干燥、抗吞噬') +
        '<rect x="240" y="74" width="106" height="24" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(293, 89, 9, 't-gd bold', '鞭毛：运动器官') +
        '<rect x="240" y="100" width="106" height="24" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(293, 115, 9, 't-b bold', '菌毛：黏附与接合') +
        '<rect x="240" y="126" width="106" height="24" rx="8" class="soft2 s-c" stroke-width="2"/>' + T(293, 141, 9, 't-c bold', '质粒：常带抗性基因') +
        '<rect x="240" y="152" width="106" height="24" rx="8" class="soft2 s-d" stroke-width="2"/>' + T(293, 167, 9, 't-d bold', '芽孢：抗逆休眠体') +
        '<rect x="14" y="184" width="332" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 201, 9, 't-b', '芽孢耐热耐干燥，故灭菌以杀死芽孢作为合格指标')
      )
    },
    {
      title: '噬菌体：裂解与溶原', tag: '微生物与发酵',
      desc: '噬菌体把核酸注入宿主后有两种命运：裂解循环随即大量复制并组装使细菌裂解释放子代；溶原循环则把自身 DNA 整合进宿主染色体成为前噬菌体，随宿主复制传递，遇损伤信号可被诱导进入裂解。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x36', 'gd') +
        T(180, 22, 11, 't-gray', '噬菌体的两种增殖方式：裂解循环与溶原循环') +
        '<path class="b" d="M64 34 L92 34 L92 50 L78 60 L64 50 Z"/>' +
        '<path class="nof s-b" stroke-width="3" d="M78 60 V76"/>' + T(106, 40, 8, 't-b bold', '噬菌体', 'start') +
        '<path class="nof s-c" stroke-width="2" stroke-dasharray="4 3" d="M78 76 V94" marker-end="url(#x36)"/>' +
        '<circle cx="80" cy="104" r="44" class="soft s-gd" stroke-width="2"/>' +
        '<path class="nof s-c" stroke-width="3" d="M58 96 C 68 86, 76 116, 88 104 C 96 96, 102 110, 112 102"/>' +
        '<g class="nof s-gd" stroke-width="2" stroke-dasharray="4 4"><path d="M124 67 H134"/><path d="M124 113 H134"/><path d="M124 159 H134"/></g>' +
        '<rect x="140" y="48" width="212" height="38" rx="10" class="soft s-d" stroke-width="2"/>' +
        T(246, 66, 9, 't-d bold', '① 裂解循环：复制组装后裂解细菌释放子代') +
        '<rect x="140" y="94" width="212" height="38" rx="10" class="soft s-b" stroke-width="2"/>' +
        T(246, 112, 9, 't-b bold', '② 溶原循环：整合为前噬菌体并随宿主复制') +
        '<rect x="140" y="140" width="212" height="38" rx="10" class="soft2 s-w" stroke-width="2"/>' +
        T(246, 158, 9, 't-w bold', '③ 诱导：损伤信号触发前噬菌体转入裂解') +
        '<rect x="14" y="186" width="332" height="26" rx="8" class="soft2 s-c" stroke-width="2"/>' +
        T(180, 203, 9, 't-c', '溶原转换：前噬菌体可带来毒力基因，使宿主获得新性状')
      )
    },
    {
      title: '接合、转化、转导', tag: '微生物与发酵',
      desc: '水平基因转移的三种方式：接合通过菌毛在细胞接触时传递质粒；转化是感受态细胞直接摄取环境中的游离 DNA；转导由噬菌体误包装并携带供体 DNA 进入受体细胞。三者是耐药基因扩散的主要途径。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x37', 'd') +
        T(180, 22, 11, 't-gray', '水平基因转移三途径：接触传递 / 摄取 DNA / 噬菌体介导') +
        '<ellipse cx="34" cy="96" rx="26" ry="17" class="soft s-gd" stroke-width="2"/>' +
        '<ellipse cx="96" cy="96" rx="26" ry="17" class="soft s-b" stroke-width="2"/>' +
        '<circle cx="34" cy="96" r="7" class="nof s-gd" stroke-width="2"/>' +
        '<path class="nof s-gd" stroke-width="2" d="M60 96 H70"/>' +
        '<path class="nof s-d" stroke-width="2" d="M40 86 C 56 72, 74 72, 88 86" marker-end="url(#x37)"/>' +
        '<path class="nof s-c" stroke-width="3" d="M124 66 C 136 58, 152 74, 164 64"/>' +
        '<ellipse cx="184" cy="96" rx="30" ry="18" class="soft s-gd" stroke-width="2"/>' +
        '<path class="nof s-d" stroke-width="2" d="M156 70 L176 88" marker-end="url(#x37)"/>' +
        '<ellipse cx="256" cy="96" rx="22" ry="15" class="soft s-gd" stroke-width="2"/>' +
        '<ellipse cx="328" cy="96" rx="22" ry="15" class="soft s-b" stroke-width="2"/>' +
        '<path class="b" d="M288 60 L304 60 L304 74 L296 80 L288 74 Z"/>' +
        '<path class="nof s-d" stroke-width="2" d="M280 92 C 296 76, 312 76, 312 90" marker-end="url(#x37)"/>' +
        T(65, 134, 9, 't-gray bold', '接合') + T(184, 134, 9, 't-gray bold', '转化') + T(292, 134, 9, 't-gray bold', '转导') +
        T(65, 148, 8, 't-weak', '需细胞接触') + T(184, 148, 8, 't-weak', '需感受态') + T(292, 148, 8, 't-weak', '需噬菌体') +
        '<rect x="14" y="164" width="160" height="26" rx="8" class="soft2 s-d" stroke-width="2"/>' +
        T(94, 181, 9, 't-d bold', '水平转移：不经繁殖传递基因') +
        '<rect x="182" y="164" width="164" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(264, 181, 9, 't-gd bold', '是耐药性快速扩散的重要原因') +
        T(180, 204, 9, 't-gray', '此外还有转座子、整合子参与耐药基因的水平传播')
      )
    },
    {
      title: '环境因子对微生物生长的影响', tag: '微生物与发酵',
      desc: '微生物生长受温度、pH、氧气与渗透压等影响：每种生物都有最低、最适与最高三个温度基点；多数细菌适宜接近中性的 pH；按对氧的需求可分为专性需氧、兼性厌氧、微需氧、耐氧厌氧与专性厌氧五类。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '生长三基点：最低、最适与最高温度') +
        '<path class="nof s-ln" stroke-width="2" d="M24 44 V100 H336"/>' +
        '<path class="nof s-b" stroke-width="4" d="M30 98 C 62 94, 88 48, 150 46 C 214 44, 246 76, 300 98"/>' +
        T(150, 38, 9, 't-gray', '最适温度') +
        T(60, 96, 8, 't-weak', '最低') + T(300, 96, 8, 't-weak', '最高') +
        '<rect x="14" y="112" width="64" height="28" rx="8" class="gd"/>' + T(46, 131, 10, 't-on bold', '② pH') +
        '<rect x="86" y="112" width="260" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(216, 131, 9, 't-gray', '多数细菌适宜 pH 6.5~7.5，真菌偏酸') +
        '<rect x="14" y="148" width="64" height="28" rx="8" class="c"/>' + T(46, 167, 10, 't-on bold', '③ 氧气') +
        '<rect x="86" y="148" width="260" height="28" rx="8" class="soft2 s-c" stroke-width="2"/>' +
        T(216, 167, 9, 't-gray', '专性需氧、兼性厌氧、微需氧、耐氧、专性厌氧') +
        '<rect x="14" y="184" width="64" height="28" rx="8" class="w"/>' + T(46, 203, 10, 't-on bold', '④ 渗透') +
        '<rect x="86" y="184" width="260" height="28" rx="8" class="soft2 s-w" stroke-width="2"/>' +
        T(216, 203, 9, 't-gray', '高盐高糖抑制生长，故常用于食品保藏')
      )
    },

    /* ---------- 生物信息学（4 张） ---------- */
    {
      title: 'RNA-seq 与差异表达火山图', tag: '生物信息学',
      desc: 'RNA-seq 把转录组测序得到的读段比对到参考序列并定量表达量，再比较不同条件下的差异。火山图横轴为差异倍数的对数值、纵轴为显著性，可直观筛出显著上调、显著下调与无显著差异的基因。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '火山图：同时看差异倍数与统计显著性') +
        '<path class="nof s-ln" stroke-width="2" d="M24 44 V152 H336"/>' +
        '<path class="nof s-wk" stroke-width="2" stroke-dasharray="5 4" d="M170 44 V152 M24 70 H336 M64 70 V152 M286 70 V152"/>' +
        '<g class="wk"><circle cx="150" cy="148" r="3"/><circle cx="162" cy="142" r="3"/><circle cx="176" cy="146" r="3"/>' +
        '<circle cx="188" cy="138" r="3"/><circle cx="196" cy="147" r="3"/><circle cx="130" cy="145" r="3"/>' +
        '<circle cx="118" cy="139" r="3"/><circle cx="140" cy="132" r="3"/><circle cx="206" cy="144" r="3"/>' +
        '<circle cx="212" cy="133" r="3"/><circle cx="108" cy="147" r="3"/><circle cx="224" cy="140" r="3"/></g>' +
        '<g class="d"><circle cx="308" cy="58" r="3.5"/><circle cx="318" cy="52" r="3.5"/><circle cx="326" cy="62" r="3.5"/>' +
        '<circle cx="300" cy="48" r="3.5"/><circle cx="314" cy="42" r="3.5"/><circle cx="296" cy="64" r="3.5"/></g>' +
        '<g class="b"><circle cx="42" cy="58" r="3.5"/><circle cx="34" cy="50" r="3.5"/><circle cx="52" cy="64" r="3.5"/>' +
        '<circle cx="46" cy="44" r="3.5"/><circle cx="30" cy="62" r="3.5"/><circle cx="60" cy="54" r="3.5"/></g>' +
        T(20, 40, 9, 't-gray', '−log₁₀ p', 'start') + T(316, 166, 9, 't-gray', 'log₂ 差异倍数 →') +
        T(78, 40, 9, 't-b bold', '显著下调') + T(292, 40, 9, 't-d bold', '显著上调') +
        '<rect x="14" y="174" width="104" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(66, 192, 9, 't-b bold', '① reads 比对') +
        '<rect x="128" y="174" width="104" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(180, 192, 9, 't-b bold', '② 表达量标准化') +
        '<rect x="242" y="174" width="104" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' + T(294, 192, 9, 't-b bold', '③ 差异显著性') +
        T(180, 212, 9, 't-gray', '常用阈值：|log₂FC| ≥ 1 且 FDR 小于 0.05')
      )
    },
    {
      title: '测序深度与覆盖度', tag: '生物信息学',
      desc: '测序深度指平均每个碱基被测到的次数，近似等于 reads 总数乘以读长再除以基因组大小；覆盖度指基因组中被 reads 覆盖到的碱基比例。深度不足会增加变异漏检，深度过高则收益递减。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '测序数据量的两个核心概念：深度与覆盖度') +
        '<path class="nof s-gd" stroke-width="4" d="M20 66 H340"/>' +
        '<g class="gd"><rect x="20" y="78" width="52" height="10" rx="5"/><rect x="74" y="78" width="46" height="10" rx="5"/>' +
        '<rect x="124" y="78" width="56" height="10" rx="5"/><rect x="186" y="78" width="50" height="10" rx="5"/>' +
        '<rect x="240" y="78" width="54" height="10" rx="5"/><rect x="298" y="78" width="42" height="10" rx="5"/>' +
        '<rect x="34" y="92" width="46" height="10" rx="5"/><rect x="88" y="92" width="52" height="10" rx="5"/>' +
        '<rect x="148" y="92" width="48" height="10" rx="5"/><rect x="206" y="92" width="56" height="10" rx="5"/>' +
        '<rect x="268" y="92" width="52" height="10" rx="5"/><rect x="40" y="106" width="54" height="10" rx="5"/>' +
        '<rect x="102" y="106" width="50" height="10" rx="5"/><rect x="164" y="106" width="56" height="10" rx="5"/>' +
        '<rect x="230" y="106" width="52" height="10" rx="5"/></g>' +
        '<g class="c"><rect x="20" y="78" width="52" height="10" rx="5" fill-opacity="0"/><rect x="74" y="106" width="44" height="10" rx="5"/>' +
        '<rect x="126" y="106" width="46" height="10" rx="5"/><rect x="286" y="106" width="54" height="10" rx="5"/></g>' +
        '<path class="nof s-w" stroke-width="2" d="M74 74 V120 M170 74 V120"/>' +
        T(122, 130, 9, 't-w bold', '读长') + T(52, 58, 9, 't-gray', '参考序列', 'start') +
        T(14, 142, 8, 't-weak', '↑ 堆积越多，变异检出越可靠', 'start') +
        '<rect x="14" y="152" width="332" height="30" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 172, 10, 't-b bold', '深度 ≈ reads 数 × 读长 ÷ 基因组大小（常用 30×~50×）') +
        '<rect x="14" y="192" width="160" height="26" rx="8" class="soft s-gd" stroke-width="2"/>' +
        T(94, 209, 9, 't-gd bold', '覆盖度：被覆盖碱基的比例') +
        '<rect x="186" y="192" width="160" height="26" rx="8" class="soft s-w" stroke-width="2"/>' +
        T(266, 209, 9, 't-w bold', '深度不足易造成变异漏检')
      )
    },
    {
      title: 'GWAS 与曼哈顿图', tag: '生物信息学',
      desc: '全基因组关联研究用高密度 SNP 分型在大量病例与对照中比较等位基因频率，曼哈顿图按染色体位置展示每个位点关联的显著性，越过全基因组阈值（约 5×10⁻⁸）者视为显著关联信号。',
      source: '美国国家人类基因组研究所（NHGRI）', sourceUrl: 'https://www.genome.gov/',
      svg: S(
        AR('x38', 'd') +
        T(180, 22, 11, 't-gray', '曼哈顿图：按染色体位置显示关联显著性') +
        '<path class="nof s-ln" stroke-width="2" d="M24 44 V152 H336"/>' +
        '<g class="gd"><circle cx="42" cy="146" r="3"/><circle cx="50" cy="138" r="3"/><circle cx="58" cy="144" r="3"/>' +
        '<circle cx="66" cy="132" r="3"/><circle cx="74" cy="140" r="3"/><circle cx="102" cy="145" r="3"/>' +
        '<circle cx="110" cy="134" r="3"/><circle cx="118" cy="141" r="3"/><circle cx="162" cy="146" r="3"/>' +
        '<circle cx="170" cy="136" r="3"/><circle cx="178" cy="143" r="3"/><circle cx="222" cy="145" r="3"/>' +
        '<circle cx="230" cy="132" r="3"/><circle cx="238" cy="139" r="3"/><circle cx="282" cy="146" r="3"/>' +
        '<circle cx="290" cy="137" r="3"/><circle cx="298" cy="144" r="3"/></g>' +
        '<g class="c"><circle cx="82" cy="144" r="3"/><circle cx="90" cy="133" r="3"/><circle cx="98" cy="141" r="3"/>' +
        '<circle cx="126" cy="146" r="3"/><circle cx="134" cy="137" r="3"/><circle cx="142" cy="144" r="3"/>' +
        '<circle cx="186" cy="145" r="3"/><circle cx="194" cy="135" r="3"/><circle cx="202" cy="143" r="3"/>' +
        '<circle cx="246" cy="146" r="3"/><circle cx="254" cy="138" r="3"/><circle cx="262" cy="144" r="3"/>' +
        '<circle cx="306" cy="145" r="3"/><circle cx="314" cy="136" r="3"/><circle cx="322" cy="143" r="3"/></g>' +
        '<g class="d"><circle cx="150" cy="48" r="4"/><circle cx="156" cy="60" r="4"/><circle cx="162" cy="40" r="4"/>' +
        '<circle cx="168" cy="54" r="4"/><circle cx="174" cy="62" r="4"/></g>' +
        '<path class="nof s-d" stroke-width="2" stroke-dasharray="6 4" d="M24 72 H336"/>' +
        T(158, 32, 9, 't-d bold', '显著位点') + T(150, 86, 8, 't-d', '全基因组显著性阈值') +
        T(20, 40, 9, 't-gray', '−log₁₀ p', 'start') +
        T(180, 166, 9, 't-gray', '全基因组位置（按染色体排列）→') +
        '<rect x="14" y="176" width="160" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(94, 194, 9, 't-b bold', '病例-对照 SNP 频率比较') +
        '<rect x="186" y="176" width="160" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(266, 194, 9, 't-gd bold', '需要大样本与控制群体结构')
      )
    },
    {
      title: '16S 扩增子测序与多样性', tag: '生物信息学',
      desc: '提取环境样品总 DNA 后 PCR 扩增 16S rRNA 基因可变区并高通量测序，聚类为 OTU/ASV 并与数据库比对注释物种，进而计算 α 多样性（样本内丰富度与均匀度）与 β 多样性（样本间群落差异）。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x42', 'gd') +
        T(180, 22, 11, 't-gray', '扩增子测序流程：样品 → 测序 → 群落组成分析') +
        '<rect x="18" y="44" width="72" height="30" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(54, 63, 9, 't-gd bold', '环境样品') +
        '<path class="nof s-gd" stroke-width="3" d="M90 59 H100" marker-end="url(#x42)"/>' +
        '<rect x="102" y="44" width="72" height="30" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(138, 63, 8, 't-gd bold', 'PCR 扩增 V3-V4') +
        '<path class="nof s-gd" stroke-width="3" d="M174 59 H184" marker-end="url(#x42)"/>' +
        '<rect x="186" y="44" width="72" height="30" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(222, 63, 9, 't-gd bold', '高通量测序') +
        '<path class="nof s-gd" stroke-width="3" d="M258 59 H268" marker-end="url(#x42)"/>' +
        '<rect x="270" y="44" width="72" height="30" rx="8" class="soft2 s-gd" stroke-width="2"/>' + T(306, 63, 8, 't-gd bold', 'OTU / ASV 聚类') +
        '<rect x="18" y="84" width="156" height="52" rx="10" class="soft s-gd" stroke-width="2"/>' +
        T(96, 104, 9, 't-gd bold', 'α 多样性：样本内丰富度与均匀度') +
        T(96, 122, 8, 't-gray', 'Shannon、Simpson、Chao1 指数') +
        '<rect x="186" y="84" width="156" height="52" rx="10" class="soft s-b" stroke-width="2"/>' +
        T(264, 104, 9, 't-b bold', 'β 多样性：比较样本间差异') +
        T(264, 122, 8, 't-gray', 'PCoA、NMDS、层级聚类分析') +
        '<rect x="18" y="146" width="324" height="26" rx="8" class="soft2 s-c" stroke-width="2"/>' +
        T(180, 163, 9, 't-c', '物种注释：与 SILVA、Greengenes 等数据库比对') +
        '<rect x="18" y="180" width="324" height="26" rx="8" class="soft2 s-w" stroke-width="2"/>' +
        T(180, 197, 9, 't-w', '局限：分辨率多到属水平，PCR 偏好会带来定量偏倚')
      )
    },

    /* ---------- 实验技术与安全（3 张） ---------- */
    {
      title: '流式细胞术', tag: '实验技术与安全',
      desc: '细胞被鞘液排成单列高速通过激光照射区，前向散射反映细胞大小、侧向散射反映内部颗粒度，荧光通道反映标记分子的强度；既可高速多参数定量分析，也可按设定门控分选目标细胞。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x39', 'd') +
        T(180, 22, 11, 't-gray', '鞘流 + 激光 + 散射/荧光检测 ') +
        '<rect x="46" y="44" width="20" height="126" rx="10" class="soft2 s-gd" stroke-width="2"/>' +
        '<g class="gd"><circle cx="56" cy="60" r="7"/><circle cx="56" cy="92" r="7"/><circle cx="56" cy="124" r="7"/><circle cx="56" cy="156" r="7"/></g>' +
        '<path class="nof s-d" stroke-width="4" d="M14 96 H44" marker-end="url(#x39)"/>' + T(28, 86, 8, 't-d bold', '激光') +
        '<rect x="72" y="76" width="18" height="40" rx="6" class="b"/>' + T(81, 130, 8, 't-b bold', '检测器') +
        '<rect x="120" y="44" width="100" height="100" class="soft2 s-wk" stroke-width="2"/>' +
        '<g class="gd"><circle cx="160" cy="118" r="3.5"/><circle cx="168" cy="112" r="3.5"/><circle cx="176" cy="120" r="3.5"/>' +
        '<circle cx="184" cy="110" r="3.5"/><circle cx="164" cy="128" r="3.5"/><circle cx="180" cy="130" r="3.5"/></g>' +
        '<g class="b"><circle cx="146" cy="74" r="3.5"/><circle cx="154" cy="66" r="3.5"/><circle cx="162" cy="78" r="3.5"/>' +
        '<circle cx="152" cy="86" r="3.5"/></g>' +
        T(170, 156, 9, 't-gray', 'FSC →') + T(114, 40, 9, 't-gray', '← SSC') +
        '<rect x="236" y="44" width="110" height="100" class="soft2 s-wk" stroke-width="2"/>' +
        '<g class="gd"><rect x="250" y="112" width="12" height="32" rx="3"/><rect x="266" y="96" width="12" height="48" rx="3"/>' +
        '<rect x="282" y="72" width="12" height="72" rx="3"/><rect x="298" y="88" width="12" height="56" rx="3"/>' +
        '<rect x="314" y="112" width="12" height="32" rx="3"/></g>' +
        T(291, 156, 9, 't-gray', '荧光强度 →') + T(291, 40, 9, 't-gray', '细胞计数') +
        '<rect x="14" y="176" width="160" height="28" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(94, 194, 9, 't-gd bold', '每秒可分析上万个细胞') +
        '<rect x="186" y="176" width="160" height="28" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(266, 194, 9, 't-b bold', '可按荧光门控分选细胞') +
        T(180, 212, 8, 't-weak', '常见应用：细胞周期、凋亡、免疫表型分群')
      )
    },
    {
      title: '荧光显微与共聚焦', tag: '实验技术与安全',
      desc: '宽场荧光显微镜会同时收集焦平面以外的荧光，图像偏模糊；共聚焦显微镜用照明针孔与探测针孔排除离焦光，只采集焦平面的信号，可提高轴向分辨率并对较厚样品做连续光学切片。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        T(180, 22, 11, 't-gray', '排除离焦荧光：宽场成像与共聚焦成像对比') +
        '<rect x="14" y="40" width="160" height="124" rx="12" class="soft2 s-w" stroke-width="2"/>' +
        '<circle cx="60" cy="82" r="16" class="wk"/>' + '<circle cx="60" cy="82" r="8" class="w"/>' +
        '<circle cx="106" cy="112" r="16" class="wk"/>' + '<circle cx="106" cy="112" r="8" class="w"/>' +
        '<circle cx="126" cy="68" r="14" class="wk"/>' + '<circle cx="126" cy="68" r="7" class="w"/>' +
        '<circle cx="72" cy="134" r="14" class="wk"/>' + '<circle cx="72" cy="134" r="7" class="w"/>' +
        T(94, 155, 9, 't-w bold', '宽场：整层荧光都被收集') +
        '<rect x="186" y="40" width="160" height="124" rx="12" class="soft2 s-d" stroke-width="2"/>' +
        '<rect x="248" y="58" width="40" height="9" rx="2" class="d"/>' + T(268, 52, 8, 't-d bold', '探测针孔') +
        '<circle cx="240" cy="112" r="9" class="w"/>' + '<circle cx="284" cy="128" r="9" class="w"/>' +
        '<circle cx="300" cy="98" r="8" class="w"/>' +
        T(266, 155, 9, 't-d bold', '共聚焦：只取焦平面的信号') +
        '<rect x="14" y="172" width="160" height="26" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(94, 189, 9, 't-b bold', '轴向分辨率提高，可做光学切片') +
        '<rect x="186" y="172" width="160" height="26" rx="8" class="soft2 s-gd" stroke-width="2"/>' +
        T(266, 189, 9, 't-gd bold', '配合 GFP 标记做活细胞成像') +
        T(180, 210, 9, 't-gray', '超分辨技术可突破衍射极限：SIM / STORM / PALM')
      )
    },
    {
      title: '梯度稀释与涂布分离', tag: '实验技术与安全',
      desc: '把菌悬液按十倍梯度依次稀释到合适浓度后涂布平板，培养后计数单菌落：菌落过密无法分辨，过少则统计误差大，通常选择菌落数在 30~300 之间的平板，再结合稀释倍数换算原样品的活菌浓度。',
      source: 'NCBI（美国国家生物技术信息中心）', sourceUrl: 'https://www.ncbi.nlm.nih.gov/',
      svg: S(
        AR('x40', 'g') +
        T(180, 22, 11, 't-gray', '十倍梯度稀释 → 涂布平板 → 计数换算浓度') +
        '<rect x="16" y="48" width="40" height="52" rx="6" class="soft2 s-gd" stroke-width="2"/>' +
        '<rect x="20" y="60" width="32" height="38" rx="4" class="gd"/>' +
        '<rect x="68" y="48" width="40" height="52" rx="6" class="soft2 s-gd" stroke-width="2"/>' +
        '<rect x="72" y="66" width="32" height="32" rx="4" class="gd"/>' +
        '<rect x="120" y="48" width="40" height="52" rx="6" class="soft2 s-gd" stroke-width="2"/>' +
        '<rect x="124" y="72" width="32" height="26" rx="4" class="gd"/>' +
        '<rect x="172" y="48" width="40" height="52" rx="6" class="soft2 s-gd" stroke-width="2"/>' +
        '<rect x="176" y="78" width="32" height="20" rx="4" class="gd"/>' +
        '<rect x="224" y="48" width="40" height="52" rx="6" class="soft2 s-gd" stroke-width="2"/>' +
        '<rect x="228" y="84" width="32" height="14" rx="4" class="gd"/>' +
        '<rect x="276" y="48" width="40" height="52" rx="6" class="soft2 s-gd" stroke-width="2"/>' +
        '<rect x="280" y="90" width="32" height="8" rx="4" class="gd"/>' +
        T(36, 112, 8, 't-gray', '10⁻¹') + T(88, 112, 8, 't-gray', '10⁻²') + T(140, 112, 8, 't-gray', '10⁻³') +
        T(192, 112, 8, 't-gray', '10⁻⁴') + T(244, 112, 8, 't-gray', '10⁻⁵') + T(296, 112, 8, 't-gray', '10⁻⁶') +
        '<path class="nof s-g" stroke-width="3" d="M296 100 V120" marker-end="url(#x40)"/>' +
        '<circle cx="70" cy="146" r="30" class="soft2 s-b" stroke-width="2"/>' +
        '<g class="b"><circle cx="56" cy="132" r="3"/><circle cx="72" cy="128" r="3"/><circle cx="86" cy="136" r="3"/>' +
        '<circle cx="62" cy="146" r="3"/><circle cx="80" cy="148" r="3"/><circle cx="90" cy="154" r="3"/>' +
        '<circle cx="52" cy="156" r="3"/><circle cx="68" cy="160" r="3"/><circle cx="84" cy="166" r="3"/></g>' +
        '<circle cx="180" cy="146" r="30" class="soft2 s-gd" stroke-width="2"/>' +
        '<g class="gd"><circle cx="168" cy="134" r="3.5"/><circle cx="188" cy="130" r="3.5"/><circle cx="176" cy="148" r="3.5"/>' +
        '<circle cx="196" cy="152" r="3.5"/><circle cx="164" cy="158" r="3.5"/><circle cx="182" cy="162" r="3.5"/>' +
        '<circle cx="200" cy="142" r="3.5"/><circle cx="158" cy="146" r="3.5"/></g>' +
        '<circle cx="290" cy="146" r="30" class="soft2 s-wk" stroke-width="2"/>' +
        '<g class="wk"><circle cx="280" cy="138" r="3.5"/><circle cx="298" cy="152" r="3.5"/></g>' +
        T(70, 186, 9, 't-b bold', '太密：难以分辨') + T(180, 186, 9, 't-gd bold', '30~300：可计数') +
        T(290, 186, 9, 't-gray', '太少：误差大') +
        '<rect x="14" y="196" width="332" height="22" rx="8" class="soft2 s-b" stroke-width="2"/>' +
        T(180, 211, 9, 't-b', '菌落数 × 稀释倍数 ÷ 涂布体积 = 活菌浓度 CFU/mL')
      )
    }
  ];

  /* ==================================================================
   * 四、状态与工具函数
   * ================================================================== */
  var ALL = '全部';
  var viewList = ITEMS.slice();   // 当前筛选结果（保存 ITEMS 元素引用）
  var currentPos = 0;             // 灯箱当前位置（viewList 下标）
  var zoom = 1;                   // 灯箱缩放倍数
  var curTag = ALL;               // 当前分类
  var curKey = '';                // 当前关键词
  var barEl = null;               // 筛选栏
  var emptyEl = null;             // 空态

  /**
   * 按 id 取元素。
   * @param {string} id 元素 id
   * @returns {HTMLElement|null} 元素
   */
  function el(id) { return document.getElementById(id); }

  /**
   * HTML 转义。
   * @param {string} s 原文
   * @returns {string} 转义后文本
   */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /**
   * 全部分类（保持数据中出现顺序）。
   * @returns {string[]} 分类列表
   */
  function tags() {
    var seen = {};
    var out = [];
    ITEMS.forEach(function (it) {
      if (!seen[it.tag]) { seen[it.tag] = 1; out.push(it.tag); }
    });
    return out;
  }

  /**
   * 按分类 + 关键词过滤。
   * @returns {Array} 命中的图片条目
   */
  function filtered() {
    var k = curKey.trim().toLowerCase();
    return ITEMS.filter(function (it) {
      if (curTag !== ALL && it.tag !== curTag) return false;
      if (!k) return true;
      var hay = (it.title + ' ' + it.desc + ' ' + it.tag + ' ' + it.source).toLowerCase();
      return hay.indexOf(k) >= 0;
    });
  }

  /** 注入调色板样式（只注入一次） */
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = PALETTE_CSS;
    document.head.appendChild(st);
  }

  /* ==================================================================
   * 五、筛选栏 / 空态（动态插入，不改 index.html）
   * ================================================================== */
  function buildBar(grid) {
    var bar = document.createElement('div');
    bar.className = 'bio-bar';
    bar.id = 'bioImgBar';

    var search = document.createElement('div');
    search.className = 'bio-search';
    var input = document.createElement('input');
    input.type = 'search';
    input.id = 'imgSearch';
    input.placeholder = '搜索图名 / 关键词，如 DNA、酶、测序';
    input.setAttribute('aria-label', '搜索知识图片');
    var clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'bio-clear';
    clear.title = '清空搜索';
    clear.textContent = '×';
    search.appendChild(input);
    search.appendChild(clear);

    var chips = document.createElement('div');
    chips.className = 'bio-chips';
    chips.id = 'imgTagChips';
    [ALL].concat(tags()).forEach(function (tg) {
      var c = document.createElement('button');
      c.type = 'button';
      c.className = 'chip' + (tg === curTag ? ' active' : '');
      c.setAttribute('data-tag', tg);
      c.textContent = tg;
      chips.appendChild(c);
    });

    var count = document.createElement('span');
    count.className = 'bio-count';
    count.id = 'imgCount';

    bar.appendChild(search);
    bar.appendChild(chips);
    bar.appendChild(count);

    input.addEventListener('input', function () {
      curKey = input.value || '';
      render();
    });
    clear.addEventListener('click', function () {
      input.value = ''; curKey = ''; render(); input.focus();
    });
    chips.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.chip') : null;
      if (!btn) return;
      curTag = btn.getAttribute('data-tag') || ALL;
      Array.prototype.forEach.call(chips.querySelectorAll('.chip'), function (b) {
        b.classList.toggle('active', b === btn);
      });
      render();
    });

    grid.parentNode.insertBefore(bar, grid);
    barEl = bar;
    return bar;
  }

  function buildEmpty(grid) {
    var box = document.createElement('div');
    box.className = 'bio-empty';
    box.id = 'imgEmpty';
    grid.parentNode.insertBefore(box, grid.nextSibling);
    emptyEl = box;
    return box;
  }

  /**
   * 显示空态提示。
   * @param {string} key 关键词
   * @param {string} tag 分类
   * @returns {void}
   */
  function showEmpty(key, tag) {
    if (!emptyEl) return;
    var tip = key ? '没有与「' + esc(key) + '」匹配的示意图' : '该分类下暂无示意图';
    emptyEl.innerHTML =
      '<div>🔍</div><b>' + tip + '</b>' +
      '<div>试试更换关键词，或切换到「' + ALL + '」分类浏览全部 ' + ITEMS.length + ' 张图。</div>' +
      '<div class="bio-empty-act"><button class="btn btn-soft" type="button" id="imgResetBtn">清空筛选条件</button></div>';
    emptyEl.classList.add('show');
    var btn = el('imgResetBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        curKey = ''; curTag = ALL;
        var input = el('imgSearch');
        if (input) input.value = '';
        if (barEl) {
          Array.prototype.forEach.call(barEl.querySelectorAll('.chip'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-tag') === ALL);
          });
        }
        render();
      });
    }
  }

  /* ==================================================================
   * 六、渲染
   * ================================================================== */
  /** 渲染卡片列表（含空态与计数） */
  function render() {
    var grid = el('imgGrid');
    if (!grid) return;
    viewList = filtered();

    grid.innerHTML = viewList.map(function (it, i) {
      return '<div class="card img-card" data-idx="' + i + '" tabindex="0" role="button"' +
        ' aria-label="' + esc(it.title) + '，点击放大">' +
        '<div class="img-thumb">' + it.svg + '</div>' +
        '<div class="img-body"><h3>' + esc(it.title) + '</h3><p>' + esc(it.desc) + '</p>' +
        '<span class="img-tag">' + esc(it.tag) + ' · 点击放大</span></div></div>';
    }).join('');

    Array.prototype.forEach.call(grid.querySelectorAll('.img-card'), function (card) {
      var idx = parseInt(card.getAttribute('data-idx'), 10) || 0;
      var open = function () { openLightbox(idx); };
      card.addEventListener('click', open);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });

    var cnt = el('imgCount');
    if (cnt) cnt.textContent = '共 ' + viewList.length + ' / ' + ITEMS.length + ' 张';

    if (!viewList.length) {
      showEmpty(curKey, curTag);
      grid.style.display = 'none';
    } else {
      if (emptyEl) emptyEl.classList.remove('show');
      grid.style.display = '';
    }
  }

  /* ==================================================================
   * 七、灯箱：翻页 / 缩放 / 键盘 / 来源外链
   * ================================================================== */
  /** 应用当前缩放倍数到灯箱内的 SVG */
  function applyZoom() {
    var body = el('lightboxBody');
    if (!body) return;
    var svg = body.firstElementChild;
    if (!svg) return;
    svg.style.transform = 'scale(' + zoom + ')';
    svg.style.transformOrigin = 'center center';
    svg.style.transition = 'transform .15s ease';
    var flag = el('lbZoomFlag');
    if (flag) flag.textContent = '缩放 ' + Math.round(zoom * 100) + '%';
  }

  /** 渲染灯箱内容（标题 / 说明 / 分类 / 来源 / 操作按钮） */
  function renderLightbox() {
    var box = el('lightbox');
    var body = el('lightboxBody');
    var cap = el('lightboxCap');
    if (!box || !body || !cap) return;
    var item = viewList[currentPos];
    if (!item) return;

    body.innerHTML = item.svg;
    cap.innerHTML =
      '<h3>' + esc(item.title) + '</h3>' +
      '<p>' + esc(item.desc) + '</p>' +
      '<div class="img-actions" style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 8px">' +
      '<button class="btn btn-soft" id="lbPrev" type="button">← 上一张</button>' +
      '<button class="btn btn-soft" id="lbZoomOut" type="button">－ 缩小</button>' +
      '<button class="btn btn-soft" id="lbZoomReset" type="button">复位</button>' +
      '<button class="btn btn-soft" id="lbZoomIn" type="button">＋ 放大</button>' +
      '<button class="btn btn-soft" id="lbNext" type="button">下一张 →</button>' +
      '</div>' +
      '<span class="img-tag">' + esc(item.tag) + ' · 第 ' + (currentPos + 1) + ' / ' + viewList.length + ' 张</span>' +
      '<span class="lb-zoomflag" id="lbZoomFlag" style="margin-left:8px"></span>' +
      '<div class="img-meta">键盘：← → 翻页　＋ / － 缩放　0 复位　Esc 关闭　（示意图为教学示意，非实验数据）</div>' +
      '<div class="img-source">🔗 参考依据：' + esc(item.source) +
      '　<a href="' + esc(item.sourceUrl) + '" target="_blank" rel="noopener">查看权威参考 ↗</a></div>';

    applyZoom();

    var prev = el('lbPrev'), next = el('lbNext');
    var zIn = el('lbZoomIn'), zOut = el('lbZoomOut'), zReset = el('lbZoomReset');
    if (prev) prev.addEventListener('click', function () { step(-1); });
    if (next) next.addEventListener('click', function () { step(1); });
    if (zIn) zIn.addEventListener('click', function () { setZoom(zoom + 0.25); });
    if (zOut) zOut.addEventListener('click', function () { setZoom(zoom - 0.25); });
    if (zReset) zReset.addEventListener('click', function () { setZoom(1); });
    if (prev) prev.disabled = viewList.length < 2;
    if (next) next.disabled = viewList.length < 2;
  }

  /**
   * 设置缩放并限制范围。
   * @param {number} z 目标倍数
   * @returns {void}
   */
  function setZoom(z) {
    zoom = Math.max(0.5, Math.min(3, z));
    applyZoom();
  }

  /**
   * 在筛选结果内翻页。
   * @param {number} delta 位移（±1）
   * @returns {void}
   */
  function step(delta) {
    if (!viewList.length) return;
    currentPos = (currentPos + delta + viewList.length) % viewList.length;
    zoom = 1;
    renderLightbox();
  }

  /**
   * 打开灯箱。
   * @param {number} pos 在筛选结果中的下标
   * @returns {void}
   */
  function openLightbox(pos) {
    currentPos = pos;
    zoom = 1;
    var box = el('lightbox');
    if (!box) return;
    renderLightbox();
    box.hidden = false;
  }

  /** 关闭灯箱 */
  function closeLightbox() {
    var box = el('lightbox');
    if (box) box.hidden = true;
  }

  /* ==================================================================
   * 八、初始化
   * ================================================================== */
  /**
   * 初始化图片板块（幂等：重复调用不会重复插入筛选栏）。
   * @returns {void}
   */
  function init() {
    var grid = el('imgGrid');
    if (!grid) return;
    ensureStyle();
    if (!el('bioImgBar')) buildBar(grid);
    if (!el('imgEmpty')) buildEmpty(grid);
    render();

    var close = el('lightboxClose');
    if (close && !close.dataset.bound) {
      close.dataset.bound = '1';
      close.addEventListener('click', closeLightbox);
    }
    var box = el('lightbox');
    if (box && !box.dataset.bound) {
      box.dataset.bound = '1';
      box.addEventListener('click', function (e) { if (e.target === box) closeLightbox(); });
    }
    if (!document.body.dataset.imgKeyBound) {
      document.body.dataset.imgKeyBound = '1';
      document.addEventListener('keydown', function (e) {
        if (!box || box.hidden) return;
        if (e.key === 'Escape') { closeLightbox(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
        else if (e.key === '+' || e.key === '=') { setZoom(zoom + 0.25); }
        else if (e.key === '-' || e.key === '_') { setZoom(zoom - 0.25); }
        else if (e.key === '0') { setZoom(1); }
      });
    }
  }

  /**
   * 供路由重复进入时调用：重新渲染（数据为静态，直接复用 render）。
   * @returns {void}
   */
  function refresh() { render(); }

  root.BioImages = {
    init: init,
    refresh: refresh,
    ITEMS: ITEMS,
    /** 当前筛选结果数量，便于自测 */
    size: function () { return viewList.length; }
  };
})(window);
