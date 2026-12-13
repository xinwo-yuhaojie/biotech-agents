/*
 * js/videos.js —— 视频学习板块（真实公开资源导航）
 * 全局导出：window.BioVideos（init / refresh / VIDEOS）
 * ------------------------------------------------------------------
 * 30 条真实公开视频资源：B站（中文优先）为主，辅以中国大学 MOOC、网易公开课、
 *   可汗学院中文站、TED 与 Coursera。全部条目均为「外链导航」：
 *   点击卡片 → 新窗口跳转源站观看（不做站内内嵌播放，卡片上有明确提示）。
 *
 * 可达性核验（逐条实测，见交付说明）：
 *   · B站条目：调用官方接口 api.bilibili.com/x/web-interface/view 核验视频存在性与时长；
 *   · 可汗学院 / 中国大学 MOOC / 网易公开课 / TED / Coursera：curl 实测 HTTP 200 并核对页面标题。
 *   核验不通过的条目一律不收录（本文件内不含任何未核验链接）。
 *
 * 主题适配：缩略图为占位 SVG，颜色全部走 css/tokens.css 的 CSS 变量
 *   （--green-deep / --cyan-deep / --blue / --stage-line / --on-stage …）。
 */
(function (root) {
  'use strict';

  /* ==================================================================
   * 一、配色与卡片样式（动态注入，不改动 css/ 目录）
   * ================================================================== */
  var STYLE_ID = 'bioVideosStyle';
  var STYLE_CSS = [
    '/* 由 js/videos.js 注入：视频卡片配色，全部引用 tokens.css 变量 */',
    '.vthumb .vt-s1 { stop-color: var(--green-deep); }',
    '.vthumb .vt-s2 { stop-color: var(--cyan-deep); }',
    '.vthumb .vt-s3 { stop-color: var(--blue); }',
    '.vthumb .vt-line { fill: none; stroke: var(--stage-line); }',
    '.vthumb .vt-text { fill: var(--on-stage); font-family: "PingFang SC","Microsoft YaHei",Arial,sans-serif; font-weight: 700; }',
    '.video-card .v-meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }',
    '.video-card .v-pf { font-size: var(--fs-xs); font-weight: 700; padding: 2px 8px;',
    '  border-radius: var(--radius-pill); border: 1px solid var(--line); }',
    '.video-card .v-pf.pf0 { background: var(--accent-weak); color: var(--accent-ink); }',
    '.video-card .v-pf.pf1 { background: var(--info-weak); color: var(--info-ink); }',
    '.video-card .v-pf.pf2 { background: var(--ok-weak); color: var(--ok-ink); }',
    '.video-card .v-pf.pf3 { background: var(--warn-weak); color: var(--warn-ink); }',
    '.video-card .v-pf.pf4 { background: var(--danger-weak); color: var(--danger-ink); }',
    '.video-card .v-pf.pf5 { background: var(--surface-3); color: var(--ink-soft); }',
    '.video-card .v-pf.pf6 { background: var(--surface-1); border: 1px solid var(--cyan-deep); color: var(--cyan-deep); }',
    '.video-card .v-cat, .video-card .v-level { font-size: var(--fs-xs); color: var(--gray);',
    '  background: var(--surface-3); border: 1px solid var(--line);',
    '  border-radius: var(--radius-pill); padding: 2px 8px; }',
    '.video-card .v-desc { font-size: var(--fs-sm); color: var(--gray); margin-top: var(--sp-2);',
    '  line-height: var(--lh-snug); }',
    '.video-card .v-replace { display: block; margin-top: var(--sp-2); font-size: var(--fs-xs);',
    '  color: var(--cyan-deep); }',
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
    '.bio-bar .bio-label { font-size: var(--fs-xs); color: var(--gray); }',
    '.bio-bar .bio-count { font-size: var(--fs-xs); color: var(--gray); margin-left: auto; }',
    '.bio-empty { display: none; padding: var(--sp-6) var(--sp-4); text-align: center;',
    '  background: var(--surface-2); border: 1px dashed var(--line-strong);',
    '  border-radius: var(--radius); color: var(--gray); }',
    '.bio-empty.show { display: block; }',
    '.bio-empty b { display: block; margin-bottom: 6px; font-size: var(--fs-md); color: var(--ink); }',
    '.bio-empty .bio-empty-act { margin-top: var(--sp-3); }'
  ].join('\n');

  /* ==================================================================
   * 二、视频数据（30 条，均已实测可达）
   * 字段：id / title 标题 / platform 平台 / pageUrl 源站地址 / duration 时长 /
   *      level 难度 / cat 分类 / tags 关键词 / desc 简介
   * ================================================================== */
  var VIDEOS = [
    /* ---------------- B站（中文，23 条） ---------------- */
    {
      id: 'bili-dna-helix',
      title: 'DNA双螺旋：生命密码的结构之美（科学技术史·第三十八集）',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1DesLzrE4U',
      duration: '3:03', level: '入门', cat: '分子生物学',
      tags: ['DNA', '结构', '科学史'],
      desc: '以科学史视角讲述 DNA 双螺旋结构的发现过程与结构之美。'
    },
    {
      id: 'bili-central-dogma',
      title: '4分钟无痛记住中心法则',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1Ba4y1N7Ko',
      duration: '3:58', level: '入门', cat: '分子生物学',
      tags: ['中心法则', '转录', '翻译'],
      desc: '用短时记忆法梳理 DNA → RNA → 蛋白质的遗传信息流向。'
    },
    {
      id: 'bili-dna-replication',
      title: '10分钟终结DNA复制难点：一个复制叉模型拆解半不连续复制、冈崎片段、前导链与后随链',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV18zNx6gEaA',
      duration: '9:58', level: '入门', cat: '分子生物学',
      tags: ['DNA复制', '复制叉', '冈崎片段'],
      desc: '以复制叉模型讲清半不连续复制：前导链连续合成，后随链以冈崎片段分段合成。'
    },
    {
      id: 'bili-crispr',
      title: 'CRISPR: 基因编辑原理及应用',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV15x411Z7kf',
      duration: '11:53', level: '入门', cat: '基因工程/CRISPR',
      tags: ['CRISPR', 'Cas9', '基因编辑'],
      desc: '系统讲解 CRISPR-Cas9 的作用机制、实验流程与典型应用。'
    },
    {
      id: 'bili-restriction-enzyme',
      title: '“分子的手术刀”——限制性核酸内切酶',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1wg411L7Wm',
      duration: '16:06', level: '入门', cat: '基因工程/CRISPR',
      tags: ['限制酶', '黏性末端', '基因工程'],
      desc: '讲解限制酶的识别序列、切割方式与黏性末端的形成，是基因克隆的基础。'
    },
    {
      id: 'bili-pcr',
      title: '【三分钟理解】PCR - 聚合酶链式反应',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1nh4y1f7ht',
      duration: '3:27', level: '入门', cat: '实验技术与安全',
      tags: ['PCR', '扩增'],
      desc: '动画演示 PCR 的变性—退火—延伸三步循环与指数扩增原理。'
    },
    {
      id: 'bili-qpcr',
      title: '【生物二轮复习微专题】实时荧光定量 PCR：Taqman 探针法、核酸检测原理',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1rz421f72S',
      duration: '7:36', level: '进阶', cat: '实验技术与安全',
      tags: ['qPCR', 'Ct值', '核酸检测'],
      desc: '结合高考与实际应用，讲清荧光定量 PCR 的原理、Ct 值与核酸检测思路。'
    },
    {
      id: 'bili-protein-4structure',
      title: '【生物化学】分分钟记住蛋白质的四级结构（肽键肽链 / α螺旋β折叠 / 结构域亚基）',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV18K4y1J7fM',
      duration: '5:24', level: '入门', cat: '蛋白质与结构',
      tags: ['蛋白质', '四级结构', '结构'],
      desc: '从肽键到四级结构，逐层拆解蛋白质结构层次与常考易混点。'
    },
    {
      id: 'bili-cryo-em',
      title: '轰击+速冻：为了看清蛋白质的秘密，科学家们费了多大力气？',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1ne4y1G7kr',
      duration: '11:22', level: '入门', cat: '蛋白质与结构',
      tags: ['冷冻电镜', '结构生物学'],
      desc: '通俗讲解冷冻电镜为何能解析蛋白质结构及其技术演进。'
    },
    {
      id: 'bili-mitosis-3d',
      title: '【3D演示】细胞周期和有丝分裂（原版+字幕版，附显微镜下影像）',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1Nx411S7c9',
      duration: '13:16', level: '入门', cat: '细胞生物学',
      tags: ['有丝分裂', '细胞周期', '3D'],
      desc: '三维动画结合显微实拍，完整呈现有丝分裂各时期染色体行为。'
    },
    {
      id: 'bili-mitochondria',
      title: '【细胞生物学】7分钟带你学会线粒体与叶绿体',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1xa4y1i73q',
      duration: '7:05', level: '入门', cat: '细胞生物学',
      tags: ['线粒体', '叶绿体', '细胞器'],
      desc: '对比讲解线粒体与叶绿体的结构特点与能量转换功能。'
    },
    {
      id: 'bili-michaelis',
      title: '生物化学-01-酶-米氏方程的推导',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1jv411k7YT',
      duration: '7:46', level: '进阶', cat: '酶与代谢',
      tags: ['酶', '米氏方程', '动力学'],
      desc: '从稳态近似出发推导米氏方程，理解 Km 与 Vmax 的含义。'
    },
    {
      id: 'bili-glycolysis',
      title: '生物化学-02-糖代谢-糖酵解',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1bK4y1777X',
      duration: '23:34', level: '进阶', cat: '酶与代谢',
      tags: ['糖酵解', '代谢', 'ATP'],
      desc: '逐步梳理糖酵解的反应步骤、能量收支与调控节点。'
    },
    {
      id: 'bili-tca',
      title: '【生化五分钟】5分钟记住糖的有氧氧化／三羧酸循环详解',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1Y24y1T71t',
      duration: '10:32', level: '入门', cat: '酶与代谢',
      tags: ['三羧酸循环', '有氧氧化'],
      desc: '梳理糖有氧氧化与三羧酸循环的步骤、产物与能量收支。'
    },
    {
      id: 'bili-biosafety-p4',
      title: '生物安全等级最高的 P4 实验室如何运行？',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV18741147it',
      duration: '6:11', level: '入门', cat: '伦理与生物安全',
      tags: ['生物安全', 'BSL-4', '实验室'],
      desc: '介绍最高等级生物安全实验室的压差、气锁、防护服与废弃物处理等设计要求。'
    },
    {
      id: 'bili-vaccine',
      title: '疫苗是如何起作用的？DNA疫苗是什么？',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV13p4y1C7zJ',
      duration: '4:36', level: '入门', cat: '免疫与疫苗',
      tags: ['疫苗', '免疫', '核酸疫苗'],
      desc: '介绍疫苗诱导免疫应答的原理与核酸疫苗等新技术路线。'
    },
    {
      id: 'bili-antigen-antibody',
      title: '【中考生物】精讲难点：免疫和抗原抗体',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1Dh4y1976f',
      duration: '6:56', level: '入门', cat: '免疫与疫苗',
      tags: ['抗原', '抗体', '免疫'],
      desc: '讲解抗原、抗体、特异性免疫与免疫记忆等基础考点。'
    },
    {
      id: 'bili-monoclonal',
      title: '单克隆抗体和动物体细胞核移植技术来喽~【选必三】',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1tT411Y7c5',
      duration: '25:34', level: '入门', cat: '免疫与疫苗',
      tags: ['单克隆抗体', '杂交瘤', '细胞工程'],
      desc: '讲解单克隆抗体制备流程（免疫—融合—筛选—克隆化）与核移植技术。'
    },
    {
      id: 'bili-fermentation',
      title: '【选必三】传统发酵技术、微生物培养、发酵工程一网打尽',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1H2421T7Wc',
      duration: '69:10（长视频）', level: '进阶', cat: '微生物与发酵',
      tags: ['发酵工程', '微生物培养'],
      desc: '系统复习传统发酵、微生物培养与发酵工程的核心知识。'
    },
    {
      id: 'bili-gram-stain',
      title: '细菌的革兰氏染色',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1ne4y1D7N3',
      duration: '8:24', level: '入门', cat: '微生物与发酵',
      tags: ['革兰氏染色', '细菌', '实验'],
      desc: '演示革兰氏染色操作，并解释阳性与阴性菌细胞壁差异导致的显色区别。'
    },
    {
      id: 'bili-synbio',
      title: '【合成生物学课程】2 小时带你入门合成生物学',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1uM4m1X7D6',
      duration: '76:49（课程）', level: '进阶', cat: '合成生物学',
      tags: ['合成生物学', '元件', '底盘细胞'],
      desc: '面向初学者的合成生物学导论：元件、线路、底盘细胞与设计思路。'
    },
    {
      id: 'bili-bioinfo-course',
      title: '【推荐课程】山东大学生物信息学（高清原版课程带全套课件）',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV13t411372E',
      duration: '758:17（课程合集）', level: '进阶', cat: '生物信息学',
      tags: ['生物信息学', '课程', '组学'],
      desc: '高校生物信息学完整课程，适合系统学习序列分析与组学基础。'
    },
    {
      id: 'bili-blast',
      title: '如何用 NCBI 中的 BLAST 进行目标序列与数据库序列的序列比对',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1Rv411V7aD',
      duration: '8:01', level: '入门', cat: '生物信息学',
      tags: ['BLAST', 'NCBI', '序列比对'],
      desc: '手把手演示在 NCBI 上使用 BLAST 做序列比对并解读结果。'
    },

    /* ---------------- 可汗学院（中文，2 条） ---------------- */
    {
      id: 'khan-hs-bio',
      title: '可汗学院（中文）· 高中生物：生命科学系统课程',
      platform: '可汗学院',
      pageUrl: 'https://zh.khanacademy.org/science/hs-bio',
      duration: '系列课程', level: '入门', cat: '综合课程',
      tags: ['综合', '课程', '高中生物'],
      desc: '中文版可汗学院高中生物课程，含细胞、遗传、进化等章节视频与练习。'
    },
    {
      id: 'khan-molecular-bio',
      title: '可汗学院（中文）· 细胞与分子生物学专题',
      platform: '可汗学院',
      pageUrl: 'https://zh.khanacademy.org/science/biology/cellular-molecular-biology',
      duration: '系列课程', level: '进阶', cat: '分子生物学',
      tags: ['分子生物学', '细胞', '课程'],
      desc: '聚焦细胞与分子层面的机制讲解，含动画视频与配套练习。'
    },

    /* ---------------- 中国大学 MOOC（2 条） ---------------- */
    {
      id: 'mooc-biochem-hust',
      title: '中国大学 MOOC · 生物化学与分子生物学（华中科技大学）',
      platform: '中国大学MOOC',
      pageUrl: 'https://www.icourse163.org/course/HUST-1003444003',
      duration: '系列课程', level: '进阶', cat: '综合课程',
      tags: ['生物化学', '分子生物学', '慕课'],
      desc: '医学基础课：生物分子的结构与功能、代谢与调节、遗传信息传递。'
    },
    {
      id: 'mooc-microbiology-xmu',
      title: '中国大学 MOOC · 微生物学（厦门大学）',
      platform: '中国大学MOOC',
      pageUrl: 'https://www.icourse163.org/course/XMU-1001773005',
      duration: '系列课程', level: '进阶', cat: '微生物与发酵',
      tags: ['微生物学', '慕课', '课程'],
      desc: '生命科学核心课程，覆盖微生物的形态、生理、遗传与生态应用。'
    },

    /* ---------------- 网易公开课（1 条） ---------------- */
    {
      id: 'netease-molecular-biology',
      title: '网易公开课 · 分子生物学：基因和基因组',
      platform: '网易公开课',
      pageUrl: 'https://open.163.com/newview/movie/courseintro?newurl=YHKCA7J5V',
      duration: '课程（2 集）', level: '入门', cat: '综合课程',
      tags: ['分子生物学', '基因组', '公开课'],
      desc: '网易公开课翻译引进的分子生物学短课程，讲解基因与基因组的概念。'
    },

    /* ---------------- TED（1 条） ---------------- */
    {
      id: 'ted-crispr-doudna',
      title: 'TED · How CRISPR lets us edit our DNA（Jennifer Doudna，支持中文字幕）',
      platform: 'TED',
      pageUrl: 'https://www.ted.com/talks/jennifer_doudna_how_crispr_lets_us_edit_our_dna',
      duration: '演讲（时长见源站）', level: '入门', cat: '基因工程/CRISPR',
      tags: ['CRISPR', '基因编辑', '英文演讲'],
      desc: 'CRISPR 技术先驱的科普演讲，讲清基因编辑的原理、潜力与边界。'
    },

    /* ---------------- Coursera（1 条） ---------------- */
    {
      id: 'coursera-bioinformatics',
      title: 'Coursera · Introduction to Bioinformatics（生物信息学导论）',
      platform: 'Coursera',
      pageUrl: 'https://www.coursera.org/learn/bits-introduction-to-bioinformatics',
      duration: '系列课程', level: '进阶', cat: '生物信息学',
      tags: ['生物信息学', '英文课程', '数据分析'],
      desc: '面向初学者的生物信息学导论课程，介绍生物数据分析的基本方法与应用场景。'
    },

    /* ---------------- B10 新增（8 条，B站：均已用官方接口核验 BV 存在性与时长） ---------------- */
    {
      id: 'bili-independent-assortment',
      title: '【一生】遗传难点专题「自由组合定律」系统课',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1jr4y1k715',
      duration: '28:25', level: '入门', cat: '分子生物学',
      tags: ['自由组合定律', '遗传学', '孟德尔'],
      desc: '系统讲解两对相对性状的杂交实验与自由组合定律，含典型例题与解题思路。'
    },
    {
      id: 'bili-complement-pathways',
      title: '【免疫三分钟】补体的激活途径：经典 / MBL / 旁路三条途径',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV12Q4y1k7J8',
      duration: '4:16', level: '入门', cat: '免疫与疫苗',
      tags: ['补体', '先天免疫', '三条途径'],
      desc: '三分钟梳理补体三条激活途径的触发条件与异同，并给出便于记忆的对比方法。'
    },
    {
      id: 'bili-mhc-presentation',
      title: 'MHC 抗原提呈（讲解动画）',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1BYaJ6NENH',
      duration: '4:37', level: '入门', cat: '免疫与疫苗',
      tags: ['MHC', '抗原提呈', 'T细胞'],
      desc: '用动画演示 MHC Ⅰ 与 MHC Ⅱ 两类分子加工、装载并提呈抗原肽的差异。'
    },
    {
      id: 'bili-signal-transduction',
      title: '10 分钟搞懂细胞的信号转导',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1j44y1G75g',
      duration: '14:22', level: '入门', cat: '细胞生物学',
      tags: ['信号转导', '受体', '第二信使'],
      desc: '梳理细胞信号转导的主要通路类型、关键分子（受体、第二信使、激酶）与常见考点。'
    },
    {
      id: 'bili-urea-cycle',
      title: '生物化学-09-氨基酸代谢-尿素循环',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1kv411b7Xd',
      duration: '15:23', level: '进阶', cat: '酶与代谢',
      tags: ['尿素循环', '氨基酸代谢', '鸟氨酸'],
      desc: '生化系列课程的一节，讲解尿素循环的反应步骤、细胞定位与生理意义。'
    },
    {
      id: 'bili-beta-oxidation',
      title: '生物化学-05-脂类代谢-饱和偶数碳原子脂肪酸的分解代谢',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1gv411b7Gw',
      duration: '14:05', level: '进阶', cat: '酶与代谢',
      tags: ['脂肪酸β氧化', '脂代谢', '乙酰CoA'],
      desc: '逐步讲解饱和偶数碳脂肪酸的 β-氧化过程、能量收支及其与三羧酸循环的衔接。'
    },
    {
      id: 'bili-flow-cytometry',
      title: '5 分钟掌握——流式细胞术原理',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1An4y1d7fh',
      duration: '4:22', level: '入门', cat: '实验技术与安全',
      tags: ['流式细胞术', '荧光', '散射光'],
      desc: '快速讲清流式细胞仪的鞘流聚焦、激光激发与散射/荧光信号检测原理。'
    },
    {
      id: 'bili-genome-assembly',
      title: '二代测序基因组组装',
      platform: 'B站',
      pageUrl: 'https://www.bilibili.com/video/BV1Y94y1Q7h7',
      duration: '32:59', level: '进阶', cat: '生物信息学',
      tags: ['基因组组装', '二代测序', '生物信息学'],
      desc: '生物信息学课程中的基因组组装章节，讲解基于高通量测序数据的组装思路。'
    },

    /* ---------------- B10 新增（4 条，iBiology：curl 实测 HTTP 200 并核对页面标题） ---------------- */
    {
      id: 'ibio-hardy-weinberg',
      title: 'iBiology · Hardy-Weinberg Equilibrium（群体遗传平衡）',
      platform: 'iBiology',
      pageUrl: 'https://www.ibiology.org/evolution/hardy-weinberg-equilibrium/',
      duration: '讲座（时长见源站）', level: '进阶', cat: '分子生物学',
      tags: ['Hardy-Weinberg', '群体遗传', '英文讲座'],
      desc: '把达尔文进化与孟德尔遗传联系起来的经典讲座，讲解群体遗传平衡的前提与意义。'
    },
    {
      id: 'ibio-crispr-cas9',
      title: 'iBiology · Genome Engineering with CRISPR-Cas9',
      platform: 'iBiology',
      pageUrl: 'https://www.ibiology.org/genetics-and-gene-regulation/crispr-cas9/',
      duration: '讲座（时长见源站）', level: '进阶', cat: '基因工程/CRISPR',
      tags: ['CRISPR', 'Cas9', '英文讲座'],
      desc: '关于 CRISPR-Cas9 基因编辑技术诞生的深度讲座，回顾机制发现与技术演进过程。'
    },
    {
      id: 'ibio-cell-cycle',
      title: 'iBiology · Discovering the Cell Cycle Regulators（发现细胞周期调控因子）',
      platform: 'iBiology',
      pageUrl: 'https://www.ibiology.org/genetics-and-gene-regulation/cell-cycle/',
      duration: '讲座（时长见源站）', level: '进阶', cat: '细胞生物学',
      tags: ['细胞周期', 'CDK', 'cyclin'],
      desc: '由细胞周期调控机制的研究者讲述 cyclin-CDK 复合物与检验点调控的发现历程。'
    },
    {
      id: 'ibio-motor-proteins',
      title: 'iBiology · Molecular Motor Proteins（分子马达蛋白）',
      platform: 'iBiology',
      pageUrl: 'https://www.ibiology.org/cell-biology/motor-proteins/',
      duration: '讲座（时长见源站）', level: '进阶', cat: '细胞生物学',
      tags: ['分子马达', '驱动蛋白', '细胞骨架'],
      desc: '讲解驱动蛋白、动力蛋白等分子马达沿微管、微丝定向运输货物的分子机制。'
    },

    /* ---------------- B10 新增（3 条，Coursera：curl 实测 HTTP 200 并核对页面标题） ---------------- */
    {
      id: 'coursera-dna-decoded',
      title: 'Coursera · DNA Decoded（解码 DNA）',
      platform: 'Coursera',
      pageUrl: 'https://www.coursera.org/learn/dna-decoded',
      duration: '系列课程', level: '入门', cat: '分子生物学',
      tags: ['DNA', '基因组', '英文课程'],
      desc: '面向入门者的英文课程，介绍 DNA 结构、遗传信息传递与基因组学基本概念。'
    },
    {
      id: 'coursera-genomic-data-science',
      title: 'Coursera · Genomic Data Science 专项课程',
      platform: 'Coursera',
      pageUrl: 'https://www.coursera.org/specializations/genomic-data-science',
      duration: '专项系列课程', level: '进阶', cat: '生物信息学',
      tags: ['基因组学', '数据分析', '英文课程'],
      desc: '以 Python 与统计为基础讲基因组数据分析算法的专项课程，适合有编程基础者。'
    },
    {
      id: 'coursera-systems-biology',
      title: 'Coursera · Systems Biology and Biotechnology 专项课程',
      platform: 'Coursera',
      pageUrl: 'https://www.coursera.org/specializations/systems-biology',
      duration: '专项系列课程', level: '进阶', cat: '合成生物学',
      tags: ['系统生物学', '网络建模', '英文课程'],
      desc: '从网络建模视角理解细胞代谢与调控，并介绍其在生物技术与合成生物学中的应用。'
    }
  ];

  /* ==================================================================
   * 三、平台 → 徽章配色下标（对应 CSS 里的 .pf0 ~ .pf5）
   * ================================================================== */
  var PLATFORM_INDEX = {
    'B站': 0,
    '可汗学院': 1,
    '中国大学MOOC': 2,
    '网易公开课': 3,
    'TED': 4,
    'Coursera': 5,
    'iBiology': 6
  };

  /* ==================================================================
   * 四、状态
   * ================================================================== */
  var ALL = '全部';
  var viewList = VIDEOS.slice();   // 当前筛选结果
  var curCat = ALL;                // 当前分类
  var curPlat = ALL;               // 当前平台
  var curKey = '';                 // 当前关键词
  var modal = null, modalContent = null, closeBtn = null;
  var barEl = null, emptyEl = null;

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

  /** 注入样式（仅一次） */
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = STYLE_CSS;
    document.head.appendChild(st);
  }

  /**
   * 取去重后的分类列表。
   * @returns {string[]} 分类
   */
  function cats() {
    var seen = {}, out = [];
    VIDEOS.forEach(function (v) { if (!seen[v.cat]) { seen[v.cat] = 1; out.push(v.cat); } });
    return out;
  }

  /**
   * 取去重后的平台列表。
   * @returns {string[]} 平台
   */
  function plats() {
    var seen = {}, out = [];
    VIDEOS.forEach(function (v) { if (!seen[v.platform]) { seen[v.platform] = 1; out.push(v.platform); } });
    return out;
  }

  /** 按分类 + 平台 + 关键词过滤 */
  function filtered() {
    var k = curKey.trim().toLowerCase();
    return VIDEOS.filter(function (v) {
      if (curCat !== ALL && v.cat !== curCat) return false;
      if (curPlat !== ALL && v.platform !== curPlat) return false;
      if (!k) return true;
      var hay = (v.title + ' ' + v.desc + ' ' + v.cat + ' ' + v.platform + ' ' + v.tags.join(' ')).toLowerCase();
      return hay.indexOf(k) >= 0;
    });
  }

  /* ==================================================================
   * 五、缩略图（占位 SVG，颜色走 CSS 变量）
   * ================================================================== */
  /**
   * 生成占位缩略图。
   * @param {string} title 视频标题
   * @param {number} idx 索引（用于生成唯一渐变 id）
   * @returns {string} SVG 字符串
   */
  function thumbSVG(title, idx) {
    var safe = esc(title);
    var short = safe.length > 20 ? safe.slice(0, 20) + '…' : safe;
    var gid = 'vtg' + idx;
    return '<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" class="vthumb" preserveAspectRatio="xMidYMid slice">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" class="vt-s1"/><stop offset="0.5" class="vt-s2"/><stop offset="1" class="vt-s3"/>' +
      '</linearGradient></defs>' +
      '<rect width="320" height="180" fill="url(#' + gid + ')"/>' +
      '<g class="vt-line" stroke-width="1"><path d="M0 60 H320 M0 120 H320 M80 0 V180 M200 0 V180"/></g>' +
      '<text x="160" y="100" font-size="13" class="vt-text" text-anchor="middle">' + short + '</text>' +
      '</svg>';
  }

  /* ==================================================================
   * 六、外链跳转
   * ================================================================== */
  /**
   * 新窗口打开源站；被浏览器拦截时回落为当前窗口跳转。
   * @param {string} url 源站地址
   * @returns {void}
   */
  function openExternal(url) {
    if (!url) return;
    var win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) window.location.href = url;
  }

  /* ==================================================================
   * 七、筛选栏 / 空态
   * ================================================================== */
  function buildBar(grid) {
    var bar = document.createElement('div');
    bar.className = 'bio-bar';
    bar.id = 'bioVideoBar';

    var search = document.createElement('div');
    search.className = 'bio-search';
    var input = document.createElement('input');
    input.type = 'search';
    input.id = 'videoSearch';
    input.placeholder = '搜索标题 / 关键词，如 CRISPR、酶、测序';
    input.setAttribute('aria-label', '搜索视频');
    var clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'bio-clear';
    clear.title = '清空搜索';
    clear.textContent = '×';
    search.appendChild(input);
    search.appendChild(clear);

    var catLabel = document.createElement('span');
    catLabel.className = 'bio-label';
    catLabel.textContent = '分类';
    var catChips = document.createElement('div');
    catChips.className = 'bio-chips';
    catChips.id = 'videoCatChips';
    [ALL].concat(cats()).forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (c === curCat ? ' active' : '');
      b.setAttribute('data-cat', c);
      b.textContent = c;
      catChips.appendChild(b);
    });

    var platLabel = document.createElement('span');
    platLabel.className = 'bio-label';
    platLabel.textContent = '平台';
    var platChips = document.createElement('div');
    platChips.className = 'bio-chips';
    platChips.id = 'videoPlatChips';
    [ALL].concat(plats()).forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (p === curPlat ? ' active' : '');
      b.setAttribute('data-plat', p);
      b.textContent = p;
      platChips.appendChild(b);
    });

    var count = document.createElement('span');
    count.className = 'bio-count';
    count.id = 'videoCount';

    bar.appendChild(search);
    bar.appendChild(catLabel);
    bar.appendChild(catChips);
    bar.appendChild(platLabel);
    bar.appendChild(platChips);
    bar.appendChild(count);

    input.addEventListener('input', function () { curKey = input.value || ''; render(); });
    clear.addEventListener('click', function () { input.value = ''; curKey = ''; render(); input.focus(); });

    function onChip(e) {
      var btn = e.target.closest ? e.target.closest('.chip') : null;
      if (!btn) return;
      var cat = btn.getAttribute('data-cat');
      var plat = btn.getAttribute('data-plat');
      if (cat) {
        curCat = cat;
        Array.prototype.forEach.call(catChips.querySelectorAll('.chip'), function (b) {
          b.classList.toggle('active', b === btn);
        });
      }
      if (plat) {
        curPlat = plat;
        Array.prototype.forEach.call(platChips.querySelectorAll('.chip'), function (b) {
          b.classList.toggle('active', b === btn);
        });
      }
      render();
    }
    catChips.addEventListener('click', onChip);
    platChips.addEventListener('click', onChip);

    grid.parentNode.insertBefore(bar, grid);
    barEl = bar;
    return bar;
  }

  function buildEmpty(grid) {
    var box = document.createElement('div');
    box.className = 'bio-empty';
    box.id = 'videoEmpty';
    grid.parentNode.insertBefore(box, grid.nextSibling);
    emptyEl = box;
    return box;
  }

  /** 显示空态提示 */
  function showEmpty() {
    if (!emptyEl) return;
    var tip = curKey ? '没有与「' + esc(curKey) + '」匹配的视频'
      : '当前筛选条件下暂无视频';
    emptyEl.innerHTML =
      '<div>🔍</div><b>' + tip + '</b>' +
      '<div>可以换个关键词，或把分类与平台切回「' + ALL + '」查看全部 ' + VIDEOS.length + ' 条资源。</div>' +
      '<div class="bio-empty-act"><button class="btn btn-soft" type="button" id="videoResetBtn">清空筛选条件</button></div>';
    emptyEl.classList.add('show');
    var btn = el('videoResetBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        curKey = ''; curCat = ALL; curPlat = ALL;
        var input = el('videoSearch');
        if (input) input.value = '';
        if (barEl) {
          Array.prototype.forEach.call(barEl.querySelectorAll('#videoCatChips .chip'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-cat') === ALL);
          });
          Array.prototype.forEach.call(barEl.querySelectorAll('#videoPlatChips .chip'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-plat') === ALL);
          });
        }
        render();
      });
    }
  }

  /* ==================================================================
   * 八、渲染
   * ================================================================== */
  /** 渲染视频卡片（含空态与计数） */
  function render() {
    var grid = el('videoGrid');
    if (!grid) return;
    viewList = filtered();

    grid.innerHTML = viewList.map(function (v, i) {
      var pf = PLATFORM_INDEX[v.platform] == null ? 5 : PLATFORM_INDEX[v.platform];
      return '<div class="card video-card" data-idx="' + i + '" data-page-url="' + esc(v.pageUrl) + '"' +
        ' tabindex="0" role="link" aria-label="' + esc(v.title) + '（' + esc(v.platform) + '），新窗口打开源站观看">' +
        '<div class="v-thumb">' + thumbSVG(v.title, i) +
        '<div class="play-badge"></div>' +
        '<span class="v-dur">' + esc(v.duration) + '</span></div>' +
        '<div class="v-body"><h3>' + esc(v.title) + '</h3>' +
        '<div class="v-meta">' +
        '<span class="v-pf pf' + pf + '">' + esc(v.platform) + '</span>' +
        '<span class="v-cat">' + esc(v.cat) + '</span>' +
        '<span class="v-level">' + esc(v.level) + '</span>' +
        '</div>' +
        '<p class="v-desc">' + esc(v.desc) + '</p>' +
        '<span class="v-replace">↗ 将在新窗口打开源站观看</span></div></div>';
    }).join('');

    Array.prototype.forEach.call(grid.querySelectorAll('.video-card'), function (card) {
      var url = card.getAttribute('data-page-url') || '';
      var open = function () { openExternal(url); };
      card.addEventListener('click', open);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });

    var cnt = el('videoCount');
    if (cnt) cnt.textContent = '共 ' + viewList.length + ' / ' + VIDEOS.length + ' 条';

    if (!viewList.length) {
      showEmpty();
      grid.style.display = 'none';
    } else {
      if (emptyEl) emptyEl.classList.remove('show');
      grid.style.display = '';
    }
  }

  /** 关闭（遗留）视频弹层：本版全部外跳，弹层不再主动使用 */
  function closeVideo() { if (modal) modal.hidden = true; }

  /* ==================================================================
   * 九、初始化
   * ================================================================== */
  /**
   * 初始化视频板块（幂等）。
   * @returns {void}
   */
  function init() {
    var grid = el('videoGrid');
    if (!grid) return;
    ensureStyle();
    if (!el('bioVideoBar')) buildBar(grid);
    if (!el('videoEmpty')) buildEmpty(grid);
    render();

    modal = el('videoModal');
    modalContent = el('videoModalContent');
    closeBtn = el('videoModalClose');
    if (closeBtn && !closeBtn.dataset.bound) {
      closeBtn.dataset.bound = '1';
      closeBtn.addEventListener('click', closeVideo);
    }
    if (modal && !modal.dataset.bound) {
      modal.dataset.bound = '1';
      modal.addEventListener('click', function (e) { if (e.target === modal) closeVideo(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeVideo(); });
    }
  }

  /**
   * 供路由重复进入时调用：重新渲染。
   * @returns {void}
   */
  function refresh() { render(); }

  root.BioVideos = {
    init: init,
    refresh: refresh,
    VIDEOS: VIDEOS,
    /** 当前筛选结果数量，便于自测 */
    size: function () { return viewList.length; }
  };
})(window);
