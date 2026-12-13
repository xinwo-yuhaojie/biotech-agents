/* ============================================================
 * js/kaoyan.js —— 考研专区（数据层 + UI 呈现）
 * ------------------------------------------------------------
 * 全局导出：window.BioKaoyan
 *
 * 契约（对齐《PRD-考研与专业内容升级.md》§3 / §4.2 / §5.3）：
 *   · init(container)  首次进入 learning/kaoyan 时由 js/app.js 懒初始化调用（幂等）
 *   · refresh()        切回子标签时重绘
 *   · size()           统计数据规模
 *   · BOOKS   （PRD 名 TEXTBOOKS）官方教材 / 权威参考书目（公开出版事实信息）
 *   · POINTS  （PRD 名 SYLLABUS） 考纲考点体系（原创归纳表述）
 *   · CHANNELS（PRD 名 OFFICIAL_CHANNELS）官方渠道指引
 *   · DISCLAIMERS（PRD 名 DISCLAIMER）D1 / D2 / D3 三段免责文案
 *
 * 版权红线（一票否决）：
 *   1) 不收录、不复制任何历史年度的考试原题（统考 / 自命题均不可）；
 *   2) 不把原创题包装成官方考试原题或历史年度试题等形式；
 *   3) 书目只收录公开事实信息（书名/作者/出版社/版次），不摘录教材正文、
 *      不宣称“指定教材”或“权威部门指定”；
 *   4) 考点均为依据公开考查范围的原创归纳表述，不复制考纲原文；
 *   5) 字段未核实的统一写“待核实”，UI 灰标展示。
 *
 * 依赖：BioUI（可选，仅用于 escapeHtml）、BioApp（go / openChatWith，运行时延迟取用）。
 * 本模块数据不进 BioKB.ENTRIES，不参与 retrieve()，避免污染问答检索质量。
 * ============================================================ */
(function (root) {
  'use strict';

  /** 科目筛选的「全部」取值 */
  var ALL = '__all__';

  /* ---------------------------------------------------------
   * 零、小工具
   * --------------------------------------------------------- */

  /**
   * HTML 转义（优先复用 BioUI.escapeHtml）。
   * @param {*} s 输入值
   * @returns {string} 转义后的字符串
   */
  function esc(s) {
    var U = root.BioUI;
    if (U && typeof U.escapeHtml === 'function') return U.escapeHtml(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 数字左侧补零到 4 位（用于考点 id）。
   * @param {number} n 序号
   * @returns {string} 补零后的字符串
   */
  function pad4(n) {
    var s = String(n);
    while (s.length < 4) s = '0' + s;
    return s;
  }

  /**
   * 数组去重（保持首次出现顺序）。
   * @param {Array} arr 输入数组
   * @returns {Array} 去重后的新数组
   */
  function uniq(arr) {
    var out = [];
    var seen = {};
    for (var i = 0; i < arr.length; i++) {
      var v = arr[i];
      if (seen[v]) continue;
      seen[v] = 1;
      out.push(v);
    }
    return out;
  }

  /**
   * 判断某字段值是否含“待核实”（用于 UI 灰标）。
   * @param {*} v 字段值
   * @returns {boolean} 含“待核实”返回 true
   */
  function isPending(v) {
    return String(v == null ? '' : v).indexOf('待核实') >= 0;
  }

  /**
   * 构造一个考点对象（不含 id / kaoyan，由 normalizePoints 统一补全）。
   * @param {string} subject 考研科目
   * @param {string} chapter 章节模块
   * @param {string} point 考点名称
   * @param {string} key 一句话核心要点
   * @returns {Object} 考点对象
   */
  function P(subject, chapter, point, key) {
    return { subject: subject, chapter: chapter, point: point, key: key };
  }

  /* ---------------------------------------------------------
   * 一、BOOKS —— 官方教材 / 权威参考书目（公开出版事实信息）
   * ---------------------------------------------------------
   * 字段：{ id, subject, title, author, publisher, edition, level, tag, note, verify }
   *   level : '本科教材' | '考研参考' | '进阶专著'
   *   verify: true 表示书名/作者/出版社/版次中至少一项未能核实，UI 灰标
   * 收录纪律：只列公开事实信息；不摘录正文、不附电子版、不给下载链接；
   *           不使用“指定教材”一类表述，统一写“常用参考教材 / 权威教材”。
   * --------------------------------------------------------- */
  var BOOKS = [
    /* ---------- 生物化学 ---------- */
    {
      id: 'bk-001', subject: '生物化学', title: '生物化学（第4版，上下册）',
      author: '朱圣庚、徐长法 主编（前3版由沈同、王镜岩 主编）',
      publisher: '高等教育出版社', edition: '第4版（2017）', level: '考研参考',
      tag: '中文经典', verify: false,
      note: '国内经典的生物化学大部头教材，全书36章，上册讲生物分子结构与功能，下册讲代谢与遗传信息传递。'
    },
    {
      id: 'bk-002', subject: '生物化学', title: 'Lehninger Principles of Biochemistry',
      author: 'David L. Nelson、Michael M. Cox、Aaron A. Hoskins',
      publisher: 'W.H. Freeman（Macmillan Learning）', edition: '第8版（2021）',
      level: '进阶专著', tag: '英文原版', verify: false,
      note: '国际权威生物化学教材英文原版，结构层次清晰、图示丰富，适合作为中文教材的补充与拓展阅读。'
    },
    {
      id: 'bk-003', subject: '生物化学', title: '生物化学（第3版，上下册）',
      author: '王镜岩 等', publisher: '高等教育出版社',
      edition: '第3版（出版年待核实）', level: '考研参考', tag: '中文经典', verify: true,
      note: '长期被列为生物化学方向常用参考教材的经典版本；市面上仍有流通，选购时注意与第4版区分。'
    },
    {
      id: 'bk-004', subject: '生物化学', title: '生物化学简明教程',
      author: '编者待核实', publisher: '高等教育出版社',
      edition: '版次待核实', level: '本科教材', tag: '中文教材', verify: true,
      note: '篇幅相对精炼的生物化学入门教材，适合快速梳理知识框架；选用前请先核对最新版次与编者信息。'
    },
    {
      id: 'bk-005', subject: '生物化学与分子生物学', title: '生物化学与分子生物学（第9版）',
      author: '周春燕、药立波 主编', publisher: '人民卫生出版社', edition: '第9版（2018）',
      level: '本科教材', tag: '医学方向', verify: false,
      note: '五年制本科临床医学专业规划教材，分生物大分子、物质代谢、遗传信息传递、医学生化专题与医学分子生物学专题五篇。'
    },

    /* ---------- 分子生物学 ---------- */
    {
      id: 'bk-006', subject: '分子生物学', title: '现代分子生物学（第5版）',
      author: '朱玉贤、李毅、郑晓峰、郭红卫', publisher: '高等教育出版社',
      edition: '第5版（2019）', level: '考研参考', tag: '中文经典', verify: false,
      note: '国内高校分子生物学课程的主流教材，覆盖染色体结构、DNA复制、转录、翻译与表达调控等主干内容。'
    },
    {
      id: 'bk-007', subject: '分子生物学', title: 'Molecular Biology of the Gene',
      author: 'James D. Watson、Tania A. Baker、Stephen P. Bell、Alexander Gann 等',
      publisher: 'Cold Spring Harbor Laboratory Press', edition: '第7版（2013）',
      level: '进阶专著', tag: '英文原版', verify: false,
      note: '分子生物学领域的经典英文教材，叙述风格偏重概念史与实验逻辑，适合进阶阅读。'
    },
    {
      id: 'bk-008', subject: '分子生物学', title: '现代分子生物学（第4版）',
      author: '朱玉贤 等', publisher: '高等教育出版社',
      edition: '第4版（出版年待核实）', level: '本科教材', tag: '中文教材', verify: true,
      note: '第5版之前的一版，内容体系相近；若手头已有该版本可使用，但建议对照最新版核对更新内容。'
    },

    /* ---------- 细胞生物学 ---------- */
    {
      id: 'bk-009', subject: '细胞生物学', title: '细胞生物学（第5版）',
      author: '丁明孝、王喜忠、张传茂、陈建国 等（翟中和 主编系列）',
      publisher: '高等教育出版社', edition: '第5版（2020）', level: '考研参考',
      tag: '中文经典', verify: false,
      note: '国内主流细胞生物学教材，全彩印刷、共16章，覆盖细胞结构、周期、信号转导、分化与干细胞等内容。'
    },
    {
      id: 'bk-010', subject: '细胞生物学', title: 'Molecular Biology of the Cell',
      author: 'Bruce Alberts、Rebecca Heald 等', publisher: 'W. W. Norton & Company',
      edition: '第7版（出版年待核实）', level: '进阶专著', tag: '英文原版', verify: true,
      note: '细胞生物学国际权威英文教材，内容深度与广度兼备，适合作为专题拓展与文献式阅读。'
    },
    {
      id: 'bk-011', subject: '细胞生物学', title: '细胞生物学（第4版）',
      author: '翟中和 等', publisher: '高等教育出版社',
      edition: '第4版（出版年待核实）', level: '本科教材', tag: '中文教材', verify: true,
      note: '第5版之前的常用版本，章节框架基本一致；使用时建议与第5版的更新章节对照。'
    },

    /* ---------- 遗传学 ---------- */
    {
      id: 'bk-012', subject: '遗传学', title: '遗传学（第4版）',
      author: '刘祖洞、吴燕华、乔守怡、赵寿元', publisher: '高等教育出版社',
      edition: '第4版（2021）', level: '考研参考', tag: '中文经典', verify: false,
      note: '国内高校遗传学课程常用教材，共19章，覆盖经典遗传学、统计遗传学、微生物遗传与现代遗传学。'
    },
    {
      id: 'bk-013', subject: '遗传学', title: "Lewin's GENES XII",
      author: 'Jocelyn E. Krebs、Elliott S. Goldstein、Stephen T. Kilpatrick',
      publisher: 'Jones & Bartlett Learning', edition: '第12版（出版年待核实）',
      level: '进阶专著', tag: '英文原版', verify: true,
      note: '延续 Lewin《基因》体系的国际遗传学教材，对基因结构与表达机制讲解细致，适合进阶阅读。'
    },
    {
      id: 'bk-014', subject: '遗传学', title: '遗传学（第3版）',
      author: '刘祖洞 等', publisher: '高等教育出版社',
      edition: '第3版（出版年待核实）', level: '本科教材', tag: '中文教材', verify: true,
      note: '第4版之前的经典版本，长期被多所高校使用；选购二手书时注意核对版次与印次。'
    },

    /* ---------- 微生物学 ---------- */
    {
      id: 'bk-015', subject: '微生物学', title: '微生物学教程（第4版）',
      author: '周德庆', publisher: '高等教育出版社', edition: '第4版（2020）',
      level: '考研参考', tag: '中文经典', verify: false,
      note: '国内常用的微生物学教材，条理清晰、篇幅适中，覆盖形态结构、生理代谢、遗传变异与分类鉴定。'
    },
    {
      id: 'bk-016', subject: '微生物学', title: '微生物学（第8版）',
      author: '沈萍、陈向东 主编', publisher: '高等教育出版社', edition: '第8版（2016）',
      level: '本科教材', tag: '中文经典', verify: false,
      note: '由多校合编的经典微生物学教材修订版，内容全面，适合作为系统学习与查漏补缺的主教材。'
    },
    {
      id: 'bk-017', subject: '微生物学', title: 'Brock Biology of Microorganisms',
      author: 'Michael T. Madigan、Kelly S. Bender、Daniel H. Buckley 等',
      publisher: 'Pearson', edition: '版次待核实', level: '进阶专著',
      tag: '英文原版', verify: true,
      note: '微生物学国际权威英文教材，代谢与生态部分尤为详尽；选购前请核对最新版次与出版社。'
    },

    /* ---------- 免疫学 ---------- */
    {
      id: 'bk-018', subject: '免疫学', title: '医学免疫学（第7版）',
      author: '曹雪涛 主编', publisher: '人民卫生出版社', edition: '第7版（2018）',
      level: '本科教材', tag: '医学方向', verify: false,
      note: '临床医学专业规划教材，系统讲述免疫器官与细胞、抗原抗体、补体、免疫应答与免疫病理。'
    },
    {
      id: 'bk-019', subject: '免疫学', title: "Janeway's Immunobiology",
      author: 'Kenneth Murphy、Casey Weaver', publisher: 'Garland Science',
      edition: '第9版（2016）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '免疫学国际权威英文教材，概念体系完整、图示直观，适合与中文教材对照学习。'
    },
    {
      id: 'bk-020', subject: '免疫学', title: '詹韦免疫生物学（原书第九版，中译本）',
      author: 'Kenneth Murphy、Casey Weaver 著；周洪 译', publisher: '科学出版社',
      edition: '第9版中译本（2022）', level: '考研参考', tag: '中文译本', verify: false,
      note: 'Janeway 免疫生物学的中文译本，适合英文阅读有困难的考生作为进阶补充读物。'
    },

    /* ---------- 生物信息学 ---------- */
    {
      id: 'bk-021', subject: '生物信息学', title: '生物信息学（第二版）',
      author: '樊龙江 主编', publisher: '科学出版社', edition: '第2版',
      level: '本科教材', tag: '中文教材', verify: false,
      note: '国内生物信息学入门教材，共15章，涵盖生物分子数据、数据库、序列联配与基因组拼接等内容。'
    },
    {
      id: 'bk-022', subject: '生物信息学', title: 'Bioinformatics: Sequence and Genome Analysis',
      author: 'David W. Mount', publisher: 'Cold Spring Harbor Laboratory Press',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '经典的生物信息学英文教材，序列分析与基因组分析部分讲解扎实；版次请在购买前核实。'
    },
    {
      id: 'bk-023', subject: '生物信息学', title: 'Bioinformatics and Functional Genomics',
      author: 'Jonathan Pevsner', publisher: 'Wiley-Blackwell', edition: '版次待核实',
      level: '进阶专著', tag: '英文原版', verify: true,
      note: '侧重功能基因组与实用工具操作的英文教材，适合配合上机实践阅读；版次请在购买前核实。'
    },

    /* ---------- 基因工程 ---------- */
    {
      id: 'bk-024', subject: '基因工程', title: '基因工程原理（第2版，上下册）',
      author: '吴乃虎', publisher: '科学出版社', edition: '第2版（2021）',
      level: '考研参考', tag: '中文经典', verify: false,
      note: '基础理论与实际应用并重的基因工程专著型教材，适合系统学习工具酶、载体与表达体系。'
    },
    {
      id: 'bk-025', subject: '基因工程', title: '基因工程（第2版）',
      author: '张惠展', publisher: '高等教育出版社', edition: '第2版（出版年待核实）',
      level: '本科教材', tag: '中文教材', verify: true,
      note: '以“切、接、转、增、检”五单元组织克隆流程，适合作为课程教材；出版年请自行核实。'
    },

    /* ---------- 实验技术与安全 ---------- */
    {
      id: 'bk-026', subject: '实验技术与安全', title: 'Molecular Cloning: A Laboratory Manual',
      author: 'Michael R. Green、Joseph Sambrook',
      publisher: 'Cold Spring Harbor Laboratory Press', edition: '第4版（2012）',
      level: '进阶专著', tag: '实验手册', verify: false,
      note: '分子克隆技术的经典实验手册，方案详实，适合作为实验设计与操作规范的查阅工具书。'
    },
    {
      id: 'bk-027', subject: '实验技术与安全', title: '分子克隆实验指南（中文版，原书第4版）',
      author: 'M.R. Green、J. Sambrook 著', publisher: '科学出版社',
      edition: '中文版第4版（2017）', level: '进阶专著', tag: '实验手册', verify: false,
      note: 'Molecular Cloning 第4版的中文译本，分上中下三册，便于中文读者查阅具体实验方案。'
    },

    /* ---------- 酶工程 ---------- */
    {
      id: 'bk-028', subject: '酶工程', title: '酶工程（第5版）',
      author: '郭勇', publisher: '科学出版社', edition: '第5版（2024）',
      level: '本科教材', tag: '中文教材', verify: false,
      note: '系统介绍酶的生产、分离纯化、分子修饰、固定化与非水相催化等内容，偏重应用。'
    },
    {
      id: 'bk-029', subject: '酶工程', title: '酶工程（第4版）',
      author: '郭勇', publisher: '科学出版社', edition: '第4版（2016）',
      level: '本科教材', tag: '中文教材', verify: false,
      note: '第5版之前的一版，共十章，涵盖发酵产酶、细胞培养产酶与酶的应用等内容。'
    },

    /* ---------- 发酵工程 ---------- */
    {
      id: 'bk-030', subject: '发酵工程', title: '发酵工程（第2版）',
      author: '徐岩 主编', publisher: '高等教育出版社', edition: '第2版（2022）',
      level: '本科教材', tag: '中文教材', verify: false,
      note: '分发酵工程原理、重要发酵产业、特殊应用与生物学基础四篇共21章，体系完整。'
    },
    {
      id: 'bk-031', subject: '发酵工程', title: '发酵工程',
      author: '徐岩 主编', publisher: '高等教育出版社', edition: '第1版（2012）',
      level: '本科教材', tag: '中文教材', verify: false,
      note: '以工业发酵实际生产过程为主线的版本，共15章，分为原理篇与应用篇两大部分。'
    },

    /* ---------- 细胞工程 ---------- */
    {
      id: 'bk-032', subject: '细胞工程', title: '细胞工程学（第2版）',
      author: '李志勇 主编', publisher: '高等教育出版社', edition: '第2版（2019）',
      level: '本科教材', tag: '中文教材', verify: false,
      note: 'iCourse 教材，覆盖细胞工程基础、植物细胞工程与动物细胞工程三大板块。'
    },
    {
      id: 'bk-033', subject: '细胞工程', title: '细胞工程（第二版）',
      author: '李志勇 等', publisher: '科学出版社', edition: '第2版（2010）',
      level: '本科教材', tag: '中文教材', verify: false,
      note: '生物工程专业教材，系统整合细胞工程基础理论与技术方法，适合工程方向选读。'
    },
    {
      id: 'bk-034', subject: '细胞工程', title: '细胞工程',
      author: '安利国', publisher: '科学出版社', edition: '版次待核实',
      level: '本科教材', tag: '中文教材', verify: true,
      note: '另一本常见的细胞工程教材；不同院校选用版本差异较大，建议以目标院校公布的书目为准。'
    },

    /* ---------- 蛋白质工程 ---------- */
    {
      id: 'bk-035', subject: '蛋白质工程', title: '蛋白质工程',
      author: '编者待核实', publisher: '科学出版社', edition: '版次待核实',
      level: '考研参考', tag: '中文教材', verify: true,
      note: '围绕蛋白质结构功能关系与分子改造策略展开；编者与版次请以出版社官网信息为准。'
    },

    /* ---------- 结构生物学 ---------- */
    {
      id: 'bk-036', subject: '结构生物学', title: '结构生物学（第二版）',
      author: '梁毅', publisher: '科学出版社', edition: '第2版（2010）',
      level: '考研参考', tag: '中文教材', verify: false,
      note: '以生物大分子结构与功能关系为主线，兼顾 X 射线晶体学、核磁共振与电镜等研究技术。'
    },

    /* ---------- 生物统计学 ---------- */
    {
      id: 'bk-037', subject: '生物统计学', title: '生物统计学（第5版）',
      author: '李春喜 等', publisher: '科学出版社', edition: '第5版（2013）',
      level: '本科教材', tag: '中文经典', verify: false,
      note: '共13章，系统讲述试验资料整理、概率分布、统计推断、方差分析与常用试验设计。'
    },
    {
      id: 'bk-038', subject: '生物统计学', title: '生物统计学',
      author: '杜荣骞', publisher: '出版社待核实', edition: '版次待核实',
      level: '本科教材', tag: '中文教材', verify: true,
      note: '另一本常见的生物统计学教材；出版社与版次未能核实，请以图书馆或出版社检索结果为准。'
    },

    /* ---------- 普通生物学 ---------- */
    {
      id: 'bk-039', subject: '普通生物学', title: '陈阅增普通生物学（第4版）',
      author: '吴相钰、陈守良、葛明德', publisher: '高等教育出版社',
      edition: '第4版（2014）', level: '本科教材', tag: '中文经典', verify: false,
      note: '共7篇39章，涉及细胞、动物形态与功能、植物、遗传进化与生态，适合打底通读。'
    },
    {
      id: 'bk-040', subject: '普通生物学', title: '陈阅增普通生物学（第3版）',
      author: '吴相钰、陈守良、葛明德', publisher: '高等教育出版社',
      edition: '第3版（出版年待核实）', level: '本科教材', tag: '中文教材', verify: true,
      note: '第4版之前的版本，框架基本一致；出版年未能核实，选购二手书时请留意印次。'
    },

    /* ---------- 生理学（医学 / 生物方向选读） ---------- */
    {
      id: 'bk-041', subject: '生理学', title: '生理学（第9版）',
      author: '王庭槐 主编', publisher: '人民卫生出版社', edition: '第9版（2018）',
      level: '本科教材', tag: '医学方向', verify: false,
      note: '临床医学专业规划教材，适合报考医学相关方向的考生作为生理学基础参考。'
    },

    /* ---------- 生物化学（外文版次补充） ---------- */
    {
      id: 'bk-042', subject: '生物化学', title: 'Biochemistry（第9版）',
      author: 'Jeremy M. Berg、Lubert Stryer、John L. Tymoczko', publisher: 'W.H. Freeman',
      edition: '第9版（2019）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '国际权威生物化学教材英文原版，论述严谨、图示清晰，适合作为中文教材的进阶对照与拓展阅读。'
    },
    {
      id: 'bk-043', subject: '生物化学', title: 'Biochemistry（第5版）',
      author: 'Donald Voet、Judith G. Voet', publisher: 'Wiley',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '经典生物化学英文教材，对结构与代谢的化学基础讲解得尤为深入，购前请核实最新版次。'
    },
    {
      id: 'bk-044', subject: '生物化学', title: '生物化学（Lehninger Principles of Biochemistry 中文译本）',
      author: 'David L. Nelson、Michael M. Cox 著；中文译本', publisher: '出版社待核实',
      edition: '版次待核实', level: '进阶专著', tag: '中文译本', verify: true,
      note: 'Lehninger 生物化学的中文译本，便于中文读者系统阅读；出版方与版次请以出版社信息为准。'
    },

    /* ---------- 分子生物学（外文版次补充） ---------- */
    {
      id: 'bk-045', subject: '分子生物学', title: 'Molecular Cell Biology（第9版）',
      author: 'Harvey Lodish 等', publisher: 'W. H. Freeman',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '细胞与分子生物学交叉领域的权威英文教材，购前请核实最新版次与出版社。'
    },
    {
      id: 'bk-046', subject: '分子生物学', title: '分子细胞生物学（第3版）',
      author: '韩贻仁 主编', publisher: '高等教育出版社',
      edition: '第3版（2007）', level: '考研参考', tag: '中文教材', verify: false,
      note: '从细胞层面系统阐述分子机制，内容偏重机制与实验证据，适合进阶学习。'
    },

    /* ---------- 遗传学（外文版次补充） ---------- */
    {
      id: 'bk-047', subject: '遗传学', title: 'Genetics: A Conceptual Approach（第7版）',
      author: 'Benjamin A. Pierce', publisher: 'W. H. Freeman / Macmillan',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '以概念框架组织遗传学的国际教材，表达清晰，购前请核实最新版次。'
    },
    {
      id: 'bk-048', subject: '遗传学', title: '现代遗传学',
      author: '赵寿元、乔守怡 主编', publisher: '高等教育出版社',
      edition: '第2版（2008）', level: '考研参考', tag: '中文教材', verify: false,
      note: '在经典遗传学基础上引入分子与基因组视角，适合作为进阶补充教材。'
    },

    /* ---------- 细胞生物学（外文版次补充） ---------- */
    {
      id: 'bk-049', subject: '细胞生物学', title: 'Essential Cell Biology（第5版）',
      author: 'Bruce Alberts 等', publisher: 'W. W. Norton & Company',
      edition: '版次待核实', level: '本科教材', tag: '英文原版', verify: true,
      note: '面向入门的细胞生物学英文教材，图文并茂、循序渐进，购前请核实最新版次。'
    },
    {
      id: 'bk-050', subject: '细胞生物学', title: '细胞信号转导的分子基础（第2版）',
      author: '孙大业、崔素娟、马力耕', publisher: '科学出版社',
      edition: '第2版（2015）', level: '考研参考', tag: '中文教材', verify: false,
      note: '聚焦细胞信号产生、转导与效应的分子机制，适合作为信号转导专题延伸。'
    },

    /* ---------- 微生物学（版次补充） ---------- */
    {
      id: 'bk-051', subject: '微生物学', title: '微生物学（第9版）',
      author: '沈萍、陈向东 主编', publisher: '高等教育出版社',
      edition: '版次待核实', level: '本科教材', tag: '中文经典', verify: true,
      note: '在第八版基础上的修订版，建议以目标院校推荐版次为准，购前核实最新印次。'
    },
    {
      id: 'bk-052', subject: '微生物学', title: '微生物学实验（第5版）',
      author: '沈萍、陈向东 主编', publisher: '高等教育出版社',
      edition: '第5版（2018）', level: '本科教材', tag: '实验手册', verify: false,
      note: '配套微生物学课程的实验教材，覆盖基本操作与常见微生物的鉴定方法。'
    },

    /* ---------- 免疫学（外文版次补充） ---------- */
    {
      id: 'bk-053', subject: '免疫学', title: 'Cellular and Molecular Immunology（第9版）',
      author: 'Abul K. Abbas、Andrew H. Lichtman', publisher: 'Elsevier',
      edition: '第9版（2022）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '细胞与分子免疫学权威英文教材，机制图丰富，适合与中文教材对照阅读。'
    },
    {
      id: 'bk-054', subject: '免疫学', title: '免疫学原理（第4版）',
      author: '周光炎 主编', publisher: '科学出版社',
      edition: '第4版（2015）', level: '考研参考', tag: '中文教材', verify: false,
      note: '系统阐述免疫学基本原理，兼顾基础与前沿，适合作为进阶参考。'
    },

    /* ---------- 生物信息学（版次补充） ---------- */
    {
      id: 'bk-055', subject: '生物信息学', title: '生物信息学',
      author: '陈铭 主编', publisher: '出版社待核实',
      edition: '版次待核实', level: '本科教材', tag: '中文教材', verify: true,
      note: '面向生命科学本科生入门的生物信息学教材；出版社与版次请以出版社信息为准。'
    },
    {
      id: 'bk-056', subject: '生物信息学', title: 'Introduction to Bioinformatics Algorithms',
      author: 'Neil C. Jones、Pavel A. Pevzner', publisher: 'MIT Press',
      edition: '2004', level: '进阶专著', tag: '英文原版', verify: false,
      note: '从算法角度系统讲解序列比对、组装与进化树等核心问题，适合进阶学习。'
    },

    /* ---------- 普通生物学（外文版次补充） ---------- */
    {
      id: 'bk-057', subject: '普通生物学', title: 'Campbell Biology（第12版）',
      author: 'Lisa A. Urry 等', publisher: 'Pearson',
      edition: '第12版（2020）', level: '本科教材', tag: '英文原版', verify: false,
      note: '国际广泛使用的生物学通识英文教材，体系完整、插图精良，适合打底通读。'
    },

    /* ---------- 发育生物学 ---------- */
    {
      id: 'bk-058', subject: '发育生物学', title: '发育生物学（第4版）',
      author: '张红卫 主编', publisher: '高等教育出版社',
      edition: '第4版（2019）', level: '考研参考', tag: '中文教材', verify: false,
      note: '国内发育生物学主流教材，覆盖模式生物、胚胎诱导与器官发生等内容。'
    },
    {
      id: 'bk-059', subject: '发育生物学', title: 'Developmental Biology（第12版）',
      author: 'Scott F. Gilbert', publisher: 'Sinauer Associates',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '发育生物学国际权威英文教材，进化与实验视角并重，购前请核实版次。'
    },
    {
      id: 'bk-060', subject: '发育生物学', title: '发育生物学（第2版）',
      author: '樊启昶、白书农 主编', publisher: '高等教育出版社',
      edition: '第2版（2011）', level: '本科教材', tag: '中文教材', verify: false,
      note: '从发育的生物学问题切入，兼顾经典与分子机制，适合系统学习。'
    },
    {
      id: 'bk-061', subject: '发育生物学', title: 'Principles of Development（第6版）',
      author: 'Lewis Wolpert 等', publisher: 'Oxford University Press',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '以发育原理为主线的英文教材，概念清晰，购前请核实最新版次。'
    },

    /* ---------- 神经生物学 ---------- */
    {
      id: 'bk-062', subject: '神经生物学', title: '神经生物学（第3版）',
      author: '寿天德 主编', publisher: '高等教育出版社',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '国内神经生物学课程常用教材，购前请核实最新版次与印次。'
    },
    {
      id: 'bk-063', subject: '神经生物学', title: "Principles of Neural Science（第6版）",
      author: 'Eric R. Kandel 等', publisher: 'McGraw-Hill Education',
      edition: '第6版（2021）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '神经科学领域权威英文教材，从离子通道到认知系统论述完整。'
    },
    {
      id: 'bk-064', subject: '神经生物学', title: '神经科学（第4版）',
      author: '韩济生 主编', publisher: '北京大学医学出版社',
      edition: '第4版（2022）', level: '考研参考', tag: '医学方向', verify: false,
      note: '系统介绍神经科学与神经生物学基础，适合医学相关方向参考。'
    },

    /* ---------- 生态学 ---------- */
    {
      id: 'bk-065', subject: '生态学', title: '基础生态学（第3版）',
      author: '牛翠娟、娄安如、孙儒泳', publisher: '高等教育出版社',
      edition: '第3版（2015）', level: '考研参考', tag: '中文教材', verify: false,
      note: '国内生态学主流教材，覆盖个体、种群、群落与生态系统各层次。'
    },
    {
      id: 'bk-066', subject: '生态学', title: 'Ecology（第5版）',
      author: 'Michael Begon、Colin R. Townsend、John L. Harper', publisher: 'Wiley-Blackwell',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '国际生态学经典英文教材，理论与案例结合，购前请核实最新版次。'
    },
    {
      id: 'bk-067', subject: '生态学', title: '基础生态学',
      author: '孙儒泳 等', publisher: '高等教育出版社',
      edition: '2002', level: '本科教材', tag: '中文教材', verify: false,
      note: '生态学专业基础教材，侧重基本概念与原理的清晰表述。'
    },

    /* ---------- 植物生物学 ---------- */
    {
      id: 'bk-068', subject: '植物生物学', title: '植物生物学（第2版）',
      author: '汪矛 主编', publisher: '高等教育出版社',
      edition: '第2版（2009）', level: '考研参考', tag: '中文教材', verify: false,
      note: '系统介绍植物形态、结构、生理与分类，适合植物学方向打底。'
    },
    {
      id: 'bk-069', subject: '植物生物学', title: 'Biology of Plants（第8版）',
      author: 'Peter H. Raven 等', publisher: 'W. H. Freeman',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '植物生物学国际经典英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-070', subject: '植物生物学', title: '植物学（上册，第2版）',
      author: '陆时万、吴国芳 等', publisher: '高等教育出版社',
      edition: '第2版（2003）', level: '本科教材', tag: '中文教材', verify: false,
      note: '经典植物学教材，侧重植物形态与解剖，常作为植物学课程主教材。'
    },
    {
      id: 'bk-071', subject: '植物生物学', title: 'Plant Physiology and Development（第6版）',
      author: 'Lincoln Taiz 等', publisher: 'Sinauer Associates',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '植物生理学与发育英文教材，内容深入，购前请核实最新版次。'
    },

    /* ---------- 动物生物学 ---------- */
    {
      id: 'bk-072', subject: '动物生物学', title: '普通动物学（第4版）',
      author: '刘凌云、郑光美 主编', publisher: '高等教育出版社',
      edition: '第4版（2009）', level: '考研参考', tag: '中文经典', verify: false,
      note: '国内动物学经典教材，系统覆盖各门动物结构与演化。'
    },
    {
      id: 'bk-073', subject: '动物生物学', title: '动物生物学（第2版）',
      author: '陈小麟 主编', publisher: '高等教育出版社',
      edition: '第2版（2005）', level: '本科教材', tag: '中文教材', verify: false,
      note: '从生物学整体视角介绍动物类群与功能，适合动物学入门。'
    },
    {
      id: 'bk-074', subject: '动物生物学', title: 'Integrated Principles of Zoology（第17版）',
      author: 'Cleveland P. Hickman 等', publisher: 'McGraw-Hill',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '动物学综合英文教材，门类齐全，购前请核实最新版次。'
    },

    /* ---------- 生物物理学 ---------- */
    {
      id: 'bk-075', subject: '生物物理学', title: '生物物理学',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '生物物理学入门教材，介绍物理方法在生物学中的应用；编者与版次请核实。'
    },
    {
      id: 'bk-076', subject: '生物物理学', title: 'Physical Biology of the Cell（第2版）',
      author: 'Rob Phillips 等', publisher: 'Garland Science',
      edition: '第2版（2012）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '以物理视角量化细胞过程，适合有定量基础的读者进阶阅读。'
    },
    {
      id: 'bk-077', subject: '生物物理学', title: '生物物理学（第2版）',
      author: '杨福愉 主编', publisher: '科学出版社',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '生物物理学专业教材，购前请核实最新版次与出版信息。'
    },

    /* ---------- 系统生物学 ---------- */
    {
      id: 'bk-078', subject: '系统生物学', title: '系统生物学',
      author: '陈洛南 等', publisher: '出版社待核实',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '系统生物学入门教材，介绍网络建模与组学整合思路；出版信息请核实。'
    },
    {
      id: 'bk-079', subject: '系统生物学', title: 'Systems Biology: A Textbook（第2版）',
      author: 'Edda Klipp 等', publisher: 'Wiley-Blackwell',
      edition: '第2版（2016）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '系统生物学英文教材，覆盖建模、网络与动力学，适合进阶学习。'
    },
    {
      id: 'bk-080', subject: '系统生物学', title: '系统生物学（第2版）',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '系统生物学进阶中文教材，购前请核实最新版次。'
    },

    /* ---------- 生物分离工程 ---------- */
    {
      id: 'bk-081', subject: '生物分离工程', title: '生物分离工程（第2版）',
      author: '孙彦 编著', publisher: '化学工业出版社',
      edition: '第2版（2013）', level: '本科教材', tag: '中文教材', verify: false,
      note: '系统介绍发酵液预处理、萃取、色谱与结晶等分离单元操作。'
    },
    {
      id: 'bk-082', subject: '生物分离工程', title: 'Bioseparations Science and Engineering',
      author: 'Paul A. Belter 等', publisher: 'Oxford University Press',
      edition: '1998', level: '进阶专著', tag: '英文原版', verify: false,
      note: '生物分离的科学与工程英文专著，偏重过程设计与放大。'
    },
    {
      id: 'bk-083', subject: '生物分离工程', title: '生化分离工程（第2版）',
      author: '严希康 主编', publisher: '化学工业出版社',
      edition: '第2版（2009）', level: '本科教材', tag: '中文教材', verify: false,
      note: '侧重生化产物的分离纯化工程，与生物分离工程互为补充。'
    },

    /* ---------- 环境生物技术 ---------- */
    {
      id: 'bk-084', subject: '环境生物技术', title: '环境生物技术',
      author: '王建龙、文湘华 主编', publisher: '出版社待核实',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '介绍污染物生物处理与资源化的技术原理；出版信息请核实。'
    },
    {
      id: 'bk-085', subject: '环境生物技术', title: 'Environmental Biotechnology: Principles and Applications',
      author: 'Bruce E. Rittmann、Perry L. McCarty', publisher: 'McGraw-Hill',
      edition: '2001', level: '进阶专著', tag: '英文原版', verify: false,
      note: '环境生物技术经典英文教材，侧重微生物过程与反应器原理。'
    },
    {
      id: 'bk-086', subject: '环境生物技术', title: '环境工程微生物学（第4版）',
      author: '周群英、王士芬 编著', publisher: '高等教育出版社',
      edition: '第4版（2015）', level: '本科教材', tag: '中文教材', verify: false,
      note: '环境微生物学课程主教材，覆盖微生物在污染治理中的应用。'
    },

    /* ---------- 食品生物技术 ---------- */
    {
      id: 'bk-087', subject: '食品生物技术', title: '食品生物技术（第2版）',
      author: '罗云波、生吉萍 主编', publisher: '中国农业大学出版社',
      edition: '第2版（2017）', level: '本科教材', tag: '中文教材', verify: false,
      note: '系统介绍基因工程、发酵与酶工程在食品领域的应用。'
    },
    {
      id: 'bk-088', subject: '食品生物技术', title: 'Food Biotechnology（第2版）',
      author: 'Kalidas Shetty 等', publisher: 'CRC Press',
      edition: '第2版（2012）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '食品生物技术英文教材，涵盖功能食品与发酵技术。'
    },
    {
      id: 'bk-089', subject: '食品生物技术', title: '食品生物技术（修订版）',
      author: '编者待核实', publisher: '出版社待核实',
      edition: '版次待核实', level: '本科教材', tag: '中文教材', verify: true,
      note: '食品生物技术中文教材，购前请核实最新版次与出版方。'
    },

    /* ---------- 生物安全与伦理 ---------- */
    {
      id: 'bk-090', subject: '生物安全与伦理', title: '生物安全',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '介绍生物安全法规与实验室防护；编者与版次请以出版信息为准。'
    },
    {
      id: 'bk-091', subject: '生物安全与伦理', title: '生命伦理学',
      author: '邱仁宗 等', publisher: '中国人民大学出版社',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '探讨生命科学研究中的伦理问题，购前请核实最新版次。'
    },
    {
      id: 'bk-092', subject: '生物安全与伦理', title: 'Bioethics: An Introduction',
      author: 'John-Stewart Gordon', publisher: 'Cambridge University Press',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '生命伦理学英文入门读物，购前请核实最新版次。'
    },
    {
      id: 'bk-093', subject: '遗传学', title: 'Concepts of Genetics',
      author: 'William D. Klug 等', publisher: 'Pearson',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '经典遗传学入门英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-094', subject: '遗传学', title: 'Genetics: Analysis of Genes and Genomes',
      author: 'Daniel L. Hartl、Maryellen Ruvolo', publisher: 'Cengage',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '偏分子与群体遗传的进阶英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-095', subject: '神经生物学', title: 'Neuroscience',
      author: 'Dale Purves 等', publisher: 'Sinauer / Oxford',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '神经科学权威英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-096', subject: '神经生物学', title: 'Neuroscience: Exploring the Brain',
      author: 'Mark F. Bear 等', publisher: 'Wolters Kluwer',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '偏基础与临床衔接的神经科学英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-097', subject: '生态学', title: 'Ecology: Concepts and Applications',
      author: 'Manuel C. Molles Jr.', publisher: 'McGraw-Hill',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '生态学概念与应用英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-098', subject: '生态学', title: 'Ecology: The Economy of Nature',
      author: 'Robert E. Ricklefs、Rick Relyea', publisher: 'W. H. Freeman',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '经典生态学英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-099', subject: '普通生物学', title: 'Campbell Biology',
      author: 'Lisa A. Urry 等', publisher: 'Pearson',
      edition: '版次待核实', level: '本科教材', tag: '英文原版', verify: true,
      note: '国际广泛使用的基础生物学英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-100', subject: '生物物理学', title: 'Physical Biology of the Cell',
      author: 'Rob Phillips 等', publisher: 'Garland Science',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '以物理视角理解细胞过程的英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-101', subject: '生物化学', title: 'Biochemistry',
      author: 'Reginald H. Garrett, Charles M. Grisham', publisher: 'Cengage',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '英美高校常用生物化学教材，购前请核实最新版次。'
    },
    {
      id: 'bk-102', subject: '生物化学', title: '普通生物化学',
      author: '郑集, 陈钧辉', publisher: '高等教育出版社',
      edition: '第四版', level: '本科教材', tag: '中文教材', verify: false,
      note: '国内生物化学经典中文教材，内容系统。'
    },
    {
      id: 'bk-103', subject: '遗传学', title: 'Introduction to Genetic Analysis',
      author: 'Anthony J. F. Griffiths 等', publisher: 'W.H. Freeman',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '经典遗传学入门英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-104', subject: '遗传学', title: '遗传学',
      author: '刘祖洞, 乔守怡', publisher: '高等教育出版社',
      edition: '第三版', level: '本科教材', tag: '中文教材', verify: false,
      note: '国内遗传学经典中文教材。'
    },
    {
      id: 'bk-105', subject: '遗传学', title: 'Principles of Genetics',
      author: 'D. Peter Snustad, Michael J. Simmons', publisher: 'Wiley',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '主流遗传学英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-106', subject: '微生物学', title: 'Microbiology',
      author: 'Lansing M. Prescott 等', publisher: 'McGraw-Hill',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '国际常用微生物学英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-107', subject: '微生物学', title: '微生物学教程',
      author: '周德庆', publisher: '高等教育出版社',
      edition: '第四版', level: '本科教材', tag: '中文教材', verify: false,
      note: '国内微生物学经典中文教材。'
    },
    {
      id: 'bk-108', subject: '免疫学', title: 'Immunology',
      author: 'Ivan M. Roitt 等', publisher: 'Elsevier',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '国际常用免疫学英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-109', subject: '系统生物学', title: 'An Introduction to Systems Biology',
      author: 'Uri Alon', publisher: 'Chapman & Hall/CRC',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '系统生物学入门英文专著，购前请核实最新版次。'
    },
    {
      id: 'bk-110', subject: '细胞生物学', title: 'Cell Biology',
      author: 'Thomas D. Pollard 等', publisher: 'Saunders/Elsevier',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '细胞生物学经典英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-111', subject: '植物生物学', title: 'Biochemistry & Molecular Biology of Plants',
      author: 'Bob B. Buchanan 等', publisher: 'Wiley',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '植物生化与分子生物学权威英文专著，购前请核实最新版次。'
    },
    {
      id: 'bk-112', subject: '生态学', title: 'Fundamentals of Ecology',
      author: 'Eugene P. Odum, Gary W. Barrett', publisher: 'Brooks/Cole',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '生态学奠基性英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-113', subject: '生物信息学', title: 'Introduction to Bioinformatics',
      author: 'Arthur M. Lesk', publisher: 'Oxford University Press',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '生物信息学入门英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-114', subject: '分子生物学', title: 'Genes',
      author: 'Benjamin Lewin', publisher: 'Jones & Bartlett',
      edition: '版次待核实', level: '考研参考', tag: '英文原版', verify: true,
      note: '分子生物学经典英文教材，购前请核实最新版次。'
    },
    {
      id: 'bk-115', subject: '普通生物学', title: '普通生物学',
      author: '陈阅增', publisher: '高等教育出版社',
      edition: '第四版', level: '本科教材', tag: '中文教材', verify: false,
      note: '国内普通生物学经典中文教材。'
    },
    {
      id: 'bk-116', subject: '细胞生物学', title: '细胞生物学',
      author: '翟中和, 王喜忠, 丁明孝', publisher: '高等教育出版社',
      edition: '第四版', level: '本科教材', tag: '中文教材', verify: false,
      note: '国内细胞生物学经典中文教材。'
    },
    {
      id: 'bk-117', subject: '进化生物学', title: '进化生物学',
      author: '沈银柱, 黄占景', publisher: '高等教育出版社',
      edition: '第三版', level: '本科教材', tag: '中文教材', verify: false,
      note: '国内进化生物学中文教材。'
    },
    {
      id: 'bk-118', subject: '生理学', title: '生理学',
      author: '朱大年, 王庭槐', publisher: '人民卫生出版社',
      edition: '第九版', level: '本科教材', tag: '中文教材', verify: false,
      note: '国内生理学经典中文教材（人卫版规划教材）。'
    },

    /* ---------- 中等幅度扩增：未收录的特色教材 / 前沿分支 / 实验手册 / 英文经典（事实信息，不确定项灰标） ---------- */
    {
      id: 'bk-119', subject: '生物化学', title: '生物化学原理（第3版）',
      author: '杨荣武', publisher: '高等教育出版社',
      edition: '第3版（2018）', level: '考研参考', tag: '中文教材', verify: false,
      note: '以机理与逻辑串讲生物化学主干内容，适合作为复习与深化理解的主线教材。'
    },
    {
      id: 'bk-120', subject: '分子遗传学', title: '分子遗传学（第3版）',
      author: '孙乃恩、孙东旭、朱德煦', publisher: '高等教育出版社',
      edition: '第3版（2015）', level: '考研参考', tag: '中文教材', verify: false,
      note: '系统阐述从 DNA 到表型的分子机制，覆盖复制、转录、翻译与调控。'
    },
    {
      id: 'bk-121', subject: '生理学', title: '医学生理学',
      author: '编者待核实', publisher: '人民卫生出版社',
      edition: '版次待核实', level: '本科教材', tag: '医学方向', verify: true,
      note: '面向医学专业的生理学教材，购前请核对最新版次与编者信息。'
    },
    {
      id: 'bk-122', subject: '合成生物学', title: '合成生物学',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '以工程化思路设计、构建生物系统，适合作为前沿拓展阅读。'
    },
    {
      id: 'bk-123', subject: '计算生物学', title: '计算生物学',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '介绍建模与算法在生物问题中的应用，购前请核对最新版次。'
    },
    {
      id: 'bk-124', subject: '表观遗传学', title: '表观遗传学',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '阐述 DNA 甲基化、组蛋白修饰等非序列遗传调控，选购前请核对编者。'
    },
    {
      id: 'bk-125', subject: '基因组学', title: '基因组学（第2版）',
      author: '杨金水', publisher: '科学出版社',
      edition: '第2版（出版年待核实）', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '系统介绍基因组结构、测序与注释方法，版次信息请购前核对。'
    },
    {
      id: 'bk-126', subject: '转录组学', title: '转录组学',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '聚焦基因表达谱的高通量分析，选购前请核对最新版次与编者。'
    },
    {
      id: 'bk-127', subject: '宏基因组学', title: '宏基因组学',
      author: '编者待核实', publisher: '高等教育出版社',
      edition: '版次待核实', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '面向环境菌群的高通量组学方法学，购前请核对编者与版次。'
    },
    {
      id: 'bk-128', subject: '蛋白质科学', title: '蛋白质科学',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '覆盖蛋白质结构、折叠与功能研究，选购前请核对最新版次。'
    },
    {
      id: 'bk-129', subject: '糖生物学', title: '糖生物学',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '进阶专著', tag: '前沿交叉', verify: true,
      note: '介绍糖链结构与功能的前沿分支，购前请核对编者信息。'
    },
    {
      id: 'bk-130', subject: '生物信息学', title: '生物信息学导论',
      author: '编者待核实', publisher: '高等教育出版社',
      edition: '版次待核实', level: '考研参考', tag: '中文教材', verify: true,
      note: '面向入门的生物信息学概览，选购前请核对最新版次与编者。'
    },
    {
      id: 'bk-131', subject: '科研写作', title: '科技论文写作与发表',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '进阶专著', tag: '科研素养', verify: true,
      note: '讲解论文结构、写作规范与投稿流程，适合科研入门参考。'
    },
    {
      id: 'bk-132', subject: '生物化学', title: 'Koolman\'s Biochemistry (Illustrated)',
      author: 'Jan Koolman、Klaus-Heinrich Röhm', publisher: 'Thieme',
      edition: '版次待核实', level: '进阶专著', tag: '英文原版', verify: true,
      note: '图解式生物化学英文教材，图示精炼，适合作为概念速查与补充。'
    },
    {
      id: 'bk-133', subject: '生理学', title: 'Medical Physiology',
      author: 'Walter F. Boron、Emile L. Boulpaep', publisher: 'Elsevier',
      edition: '第3版（2016）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '国际权威医学生理学英文教材，机制讲解深入，适合进阶阅读。'
    },
    {
      id: 'bk-134', subject: '生理学', title: 'Guyton and Hall Textbook of Medical Physiology',
      author: 'John E. Hall', publisher: 'Elsevier',
      edition: '第14版（2020）', level: '进阶专著', tag: '英文原版', verify: false,
      note: '国际经典医学生理学教材，体系完整，适合作为英文进阶参考。'
    },
    {
      id: 'bk-135', subject: '实验技术', title: '生物化学与分子生物学实验技术',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '本科教材', tag: '实验手册', verify: true,
      note: '常用生化与分子实验操作汇编，购前请核对最新版次与编者。'
    },
    {
      id: 'bk-136', subject: '实验技术', title: '细胞生物学实验',
      author: '编者待核实', publisher: '高等教育出版社',
      edition: '版次待核实', level: '本科教材', tag: '实验手册', verify: true,
      note: '细胞观察、染色与培养等基础实验指导，选购前请核对编者。'
    },
    {
      id: 'bk-137', subject: '实验技术', title: '微生物学实验',
      author: '编者待核实', publisher: '高等教育出版社',
      edition: '版次待核实', level: '本科教材', tag: '实验手册', verify: true,
      note: '无菌操作、分离培养与鉴定等微生物实验指导，购前请核对版次。'
    },
    {
      id: 'bk-138', subject: '实验技术', title: '遗传学实验',
      author: '编者待核实', publisher: '高等教育出版社',
      edition: '版次待核实', level: '本科教材', tag: '实验手册', verify: true,
      note: '经典遗传与分子遗传实验指导，选购前请核对最新版次与编者。'
    },
    {
      id: 'bk-139', subject: '实验技术', title: '生态学实验',
      author: '编者待核实', publisher: '高等教育出版社',
      edition: '版次待核实', level: '本科教材', tag: '实验手册', verify: true,
      note: '种群、群落与生态系统观测实验指导，购前请核对编者信息。'
    },
    {
      id: 'bk-140', subject: '生物统计学', title: '生物统计学（第3版）',
      author: '杜荣骞', publisher: '高等教育出版社',
      edition: '第3版（出版年待核实）', level: '本科教材', tag: '中文教材', verify: true,
      note: '面向生命科学的概率统计方法教材，版次信息请购前核对。'
    },
    {
      id: 'bk-141', subject: '实验技术', title: '分子生物学实验技术',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '本科教材', tag: '实验手册', verify: true,
      note: '核酸提取、电泳、克隆与检测等分子实验操作汇编，购前请核对。'
    },
    {
      id: 'bk-142', subject: '实验技术', title: '免疫学实验',
      author: '编者待核实', publisher: '科学出版社',
      edition: '版次待核实', level: '本科教材', tag: '实验手册', verify: true,
      note: '抗原抗体反应、免疫检测等实验指导，选购前请核对编者与版次。'
    }
  ];

  /* ---------------------------------------------------------
   * 二、POINTS —— 考纲知识点体系（原创归纳表述，非考纲原文）
   * ---------------------------------------------------------
   * 字段：{ id, subject, chapter, point, key, kaoyan:true, order }
   * 组织：科目 → 章节 → 考点三级；key 为一句话核心要点（自述归纳）。
   * --------------------------------------------------------- */
  var POINTS = (function (list) {
    for (var i = 0; i < list.length; i++) {
      list[i].id = 'kp-' + pad4(i + 1);
      list[i].order = i + 1;
      list[i].kaoyan = true;
    }
    return list;
  })([
    /* ================= 生物化学 ================= */
    P('生物化学', '蛋白质化学', '氨基酸的结构与分类', '20种常见蛋白质氨基酸按侧链极性与电荷分为非极性、极性不带电、酸性、碱性四类，需掌握三字母与单字母缩写。'),
    P('生物化学', '蛋白质化学', '氨基酸的两性电离与等电点', '氨基酸分子同时含氨基与羧基，溶液中以偶极离子存在；等电点 pI 为净电荷为零时的 pH，可用于电泳分离。'),
    P('生物化学', '蛋白质化学', '肽键与肽单元', '肽键具部分双键性质不能自由旋转，构成刚性的肽单元；主链构象由 φ、ψ 二面角决定。'),
    P('生物化学', '蛋白质化学', '蛋白质一级结构与测序策略', '一级结构指氨基酸排列顺序，测定常采用 Edman 降解、酶解片段重叠与质谱相结合的策略。'),
    P('生物化学', '蛋白质化学', '蛋白质二级结构类型', 'α 螺旋、β 折叠、β 转角与无规卷曲由主链氢键维持，α 螺旋每圈约 3.6 个残基、螺距 0.54 nm。'),
    P('生物化学', '蛋白质化学', '超二级结构与结构域', '若干二级结构组合成 motif，进一步折叠为相对独立的结构域，是功能单位的常见组织形式。'),
    P('生物化学', '蛋白质化学', '三级结构与稳定作用力', '疏水作用是折叠的主要驱动力，氢键、离子键、范德华力与二硫键共同稳定构象。'),
    P('生物化学', '蛋白质化学', '四级结构与协同效应', '多个亚基通过非共价键组装成寡聚蛋白；血红蛋白结合氧呈正协同，氧合曲线为 S 形。'),
    P('生物化学', '蛋白质化学', '蛋白质变性与复性', '变性是空间构象被破坏而一级结构不变，表现为活性丧失与溶解度下降；部分蛋白去除变性剂可复性。'),
    P('生物化学', '蛋白质化学', '蛋白质含量测定方法', '双缩脲法、紫外吸收法、Folin-酚法与考马斯亮蓝法各有灵敏度与干扰特点，需根据样品选择。'),
    P('生物化学', '蛋白质化学', '蛋白质分离纯化流程', '盐析沉淀、透析脱盐、离子交换与凝胶过滤层析、亲和层析与电泳常组合使用，以比活力评价纯化效果。'),
    P('生物化学', '核酸化学', '核苷酸的组成与连接方式', '核苷酸由碱基、戊糖与磷酸组成，通过 3,5-磷酸二酯键连成链，方向性为 5 端到 3 端。'),
    P('生物化学', '核酸化学', 'DNA 双螺旋结构要点', '两条反向平行链围绕同一轴右手螺旋，碱基在内按 A-T、G-C 配对，靠氢键与碱基堆积力稳定。'),
    P('生物化学', '核酸化学', 'DNA 的高级结构与超螺旋', '闭环 DNA 可形成超螺旋，拓扑异构酶通过切断并重接链改变连环数，参与复制与转录的解缠结。'),
    P('生物化学', '核酸化学', 'RNA 的类型与结构特征', 'mRNA、tRNA、rRNA 及多种非编码 RNA 结构各异；tRNA 具三叶草二级结构与倒 L 型三级结构。'),
    P('生物化学', '核酸化学', '核酸的紫外吸收与增色效应', '核酸在 260 nm 有强吸收，变性后吸光度升高称增色效应，常用于判断核酸纯度与变性程度。'),
    P('生物化学', '核酸化学', '核酸变性与复性', '加热或极端 pH 破坏碱基配对即变性；缓慢冷却可复性，Tm 值随 GC 含量与离子强度升高而升高。'),
    P('生物化学', '核酸化学', '分子杂交的原理与应用', '互补序列在复性条件下形成杂交分子，是 Southern、Northern 印迹与探针检测的理论基础。'),
    P('生物化学', '酶学', '酶的化学本质与催化特点', '绝大多数酶是蛋白质（少数为 RNA），具高效性、专一性与反应条件温和、可调控等特点。'),
    P('生物化学', '酶学', '酶的活性中心与必需基团', '活性中心由结合基团与催化基团构成，空间构象的完整性决定催化活性。'),
    P('生物化学', '酶学', '米氏方程与 Km 的意义', 'v = Vmax[S]/(Km+[S])；Km 反映酶对底物的亲和力，Vmax 反映酶被底物饱和时的最大速率。'),
    P('生物化学', '酶学', '酶活力单位与比活力', '活力单位定义为特定条件下催化一定量底物转化所需的酶量，比活力即单位质量蛋白的活力。'),
    P('生物化学', '酶学', '竞争性抑制作用', '抑制剂与底物竞争活性中心，表观 Km 增大而 Vmax 不变，增加底物浓度可解除抑制。'),
    P('生物化学', '酶学', '非竞争性与反竞争性抑制', '非竞争性抑制使 Vmax 降低而 Km 不变；反竞争性抑制使 Km 与 Vmax 同比例降低。'),
    P('生物化学', '酶学', '别构酶与协同效应', '别构酶多为寡聚体，效应物结合调节部位引起构象变化，动力学曲线常偏离米氏双曲线。'),
    P('生物化学', '酶学', '共价修饰调节', '磷酸化与去磷酸化是最常见的可逆共价修饰，由蛋白激酶与磷酸酶协同完成。'),
    P('生物化学', '酶学', '酶原与酶原激活', '消化酶等以无活性的酶原形式合成，经有限水解切除抑制肽段后产生活性，避免自身损伤。'),
    P('生物化学', '酶学', '同工酶及其意义', '同工酶催化同一反应但结构与理化性质不同，乳酸脱氢酶与肌酸激酶同工酶常用于临床诊断。'),
    P('生物化学', '酶学', '辅酶与维生素的关系', 'NAD、FAD、TPP、辅酶 A、生物素、四氢叶酸与钴胺素多由水溶性维生素转化而来。'),
    P('生物化学', '酶学', '影响酶促反应速率的因素', '温度、pH、酶浓度、底物浓度、抑制剂与激活剂共同决定反应速度，需区分最适条件与稳定条件。'),
    P('生物化学', '酶学', '核酶与抗体酶', '某些 RNA 具催化活性称为核酶；通过免疫学手段获得的具催化活性的抗体称为抗体酶。'),
    P('生物化学', '糖类与脂质化学', '单糖的结构与异构', '单糖按羰基位置分醛糖与酮糖，具旋光性与变旋现象，环状结构有 α、β 两种异头体。'),
    P('生物化学', '糖类与脂质化学', '常见二糖与多糖', '蔗糖、乳糖、麦芽糖的连接方式不同；淀粉、糖原与纤维素因糖苷键类型不同而功能迥异。'),
    P('生物化学', '糖类与脂质化学', '糖蛋白与蛋白聚糖', '糖链通过 N-连接或 O-连接共价修饰蛋白，参与识别、定位与信号传递。'),
    P('生物化学', '糖类与脂质化学', '脂肪酸与三酰甘油', '脂肪酸按饱和程度分类，熔点随不饱和程度升高而降低；三酰甘油是主要的储能形式。'),
    P('生物化学', '糖类与脂质化学', '磷脂与膜脂类型', '甘油磷脂与鞘磷脂构成膜脂主体，胆固醇调节膜的流动性与通透性。'),
    P('生物化学', '糖类与脂质化学', '类固醇与萜类', '以异戊二烯为单位衍生的一大类化合物，包括胆固醇、胆汁酸、类固醇激素与部分维生素。'),
    P('生物化学', '维生素与激素', '脂溶性维生素', '维生素 A、D、E、K 溶于脂肪、可在体内蓄积，过量摄入有蓄积性风险。'),
    P('生物化学', '维生素与激素', '水溶性维生素与辅酶', 'B 族维生素多作为辅酶前体参与代谢，维生素 C 参与羟化反应与抗氧化。'),
    P('生物化学', '维生素与激素', '激素的分类与作用特点', '按化学本质分为含氮激素、类固醇激素与脂肪酸衍生物，通过受体介导、具微量高效与级联放大特征。'),
    P('生物化学', '维生素与激素', '第二信使系统', 'cAMP、cGMP、Ca、IP3 与 DAG 等把胞外信号转换为胞内信号，引发酶活性与基因表达变化。'),
    P('生物化学', '糖代谢', '糖酵解途径与关键酶', '葡萄糖分解为丙酮酸共十步，己糖激酶、磷酸果糖激酶-1 与丙酮酸激酶是关键调控位点。'),
    P('生物化学', '糖代谢', '糖酵解的能量核算', '每分子葡萄糖净生成 2 分子 ATP 与 2 分子 NADH，是无氧条件下供能的主要方式。'),
    P('生物化学', '糖代谢', '丙酮酸的去路', '丙酮酸可还原为乳酸、脱羧生成乙醇，或进入线粒体氧化脱羧生成乙酰 CoA。'),
    P('生物化学', '糖代谢', '三羧酸循环的过程', '乙酰 CoA 与草酰乙酸缩合进入循环，经两次脱羧生成 2 分子 CO2，并产生 NADH 与 FADH2。'),
    P('生物化学', '糖代谢', '三羧酸循环的意义与回补', '循环是三大营养物质彻底氧化的共同通路，丙酮酸羧化等反应补充中间物称回补反应。'),
    P('生物化学', '糖代谢', '磷酸戊糖途径', '生成 NADPH 与 5-磷酸核糖，分别服务于还原性合成与核苷酸合成。'),
    P('生物化学', '糖代谢', '糖异生与三个不可逆步骤', '糖异生绕过糖酵解的三个不可逆反应，由丙酮酸羧化酶、PEP 羧激酶、果糖二磷酸酶与葡萄糖-6-磷酸酶完成。'),
    P('生物化学', '糖代谢', '糖原的合成与分解', '合成以 UDP-葡萄糖为供体由糖原合酶催化，分解由糖原磷酸化酶催化，两者受激素与共价修饰协调。'),
    P('生物化学', '糖代谢', '血糖及其调节', '胰岛素降低血糖、胰高血糖素与肾上腺素升高血糖，通过调节关键酶与转运体维持稳态。'),
    P('生物化学', '糖代谢', '糖代谢途径的整合', '各途径通过共同中间物与关键酶相互连接，能量状态（ATP/AMP 比值）是重要调控信号。'),
    P('生物化学', '生物氧化', '呼吸链的组成与顺序', '电子经复合体 I 或 II 传至辅酶 Q、复合体 III、细胞色素 c 与复合体 IV，最终交给氧生成水。'),
    P('生物化学', '生物氧化', '氧化磷酸化与化学渗透假说', '电子传递释放的能量将质子泵出形成跨膜梯度，质子回流驱动 ATP 合酶合成 ATP。'),
    P('生物化学', '生物氧化', 'P/O 比与解偶联剂', '每消耗一原子氧所生成的 ATP 数称 P/O 比；解偶联剂使电子传递与磷酸化脱钩，能量转为热能。'),
    P('生物化学', '生物氧化', '胞质 NADH 的穿梭系统', '苹果酸-天冬氨酸穿梭与甘油磷酸穿梭把胞质还原当量送入线粒体，产能效率不同。'),
    P('生物化学', '生物氧化', '活性氧与抗氧化体系', '超氧化物歧化酶、过氧化氢酶与谷胱甘肽过氧化物酶协同清除活性氧，失衡则造成氧化损伤。'),
    P('生物化学', '脂质代谢', '脂肪酸的 β-氧化', '脂肪酸经活化、转运进入线粒体后反复脱氢、水化、再脱氢与硫解，每次切下 2 碳的乙酰 CoA。'),
    P('生物化学', '脂质代谢', '脂肪酸的从头合成', '在胞质中以乙酰 CoA 为原料，经乙酰 CoA 羧化酶与脂肪酸合酶催化，柠檬酸-丙酮酸循环转运原料。'),
    P('生物化学', '脂质代谢', '三酰甘油与磷脂的合成', '以磷脂酸为共同前体，分别生成三酰甘油与不同头部基团的甘油磷脂。'),
    P('生物化学', '脂质代谢', '胆固醇的合成与转化', '以乙酰 CoA 为原料经甲羟戊酸途径合成，可转化为胆汁酸、类固醇激素与维生素 D 前体。'),
    P('生物化学', '脂质代谢', '酮体的生成与利用', '肝脏在糖供应不足时生成乙酰乙酸、β-羟丁酸与丙酮，肝外组织将其作为替代燃料。'),
    P('生物化学', '氨基酸与核苷酸代谢', '氨基酸的脱氨基作用', '氧化脱氨、转氨基与联合脱氨是主要方式，转氨酶以磷酸吡哆醛为辅酶。'),
    P('生物化学', '氨基酸与核苷酸代谢', '尿素循环', '氨与二氧化碳在线粒体和胞质协同下合成尿素，是哺乳动物清除氨的主要途径。'),
    P('生物化学', '氨基酸与核苷酸代谢', '氨基酸脱羧与胺类物质', '脱羧生成 γ-氨基丁酸、组胺、5-羟色胺等生理活性胺，具重要调节功能。'),
    P('生物化学', '氨基酸与核苷酸代谢', '一碳单位代谢', '由丝氨酸、甘氨酸等提供的一碳基团由四氢叶酸携带，参与嘌呤与胸苷酸合成。'),
    P('生物化学', '氨基酸与核苷酸代谢', '氨基酸衍生的其他物质', '氨基酸可转化为血红素、肌酸、谷胱甘肽与褪黑素等含氮化合物。'),
    P('生物化学', '氨基酸与核苷酸代谢', '嘌呤核苷酸的合成', '从头合成以 PRPP 为起点逐步构建 IMP，再分支生成 AMP 与 GMP；补救途径节省能量。'),
    P('生物化学', '氨基酸与核苷酸代谢', '嘧啶核苷酸的合成与抗代谢物', '先合成乳清酸再生成 UMP；叶酸类似物与碱基类似物可干扰核苷酸合成，用作抗肿瘤与抗菌药物。'),
    P('生物化学', '代谢调节', '代谢的区室化', '不同代谢途径分布于特定细胞器，膜的选择通透性使互逆途径可同时进行而不互相干扰。'),
    P('生物化学', '代谢调节', '关键酶与限速步骤', '代谢通路中催化不可逆、速率最慢步骤的酶决定整体通量，是调控的主要靶点。'),
    P('生物化学', '代谢调节', '别构调节与共价修饰', '终产物反馈抑制关键酶属别构调节；磷酸化级联实现信号的快速放大与整合。'),
    P('生物化学', '代谢调节', '激素对整体代谢的整合', '胰岛素与胰高血糖素等通过改变关键酶表达与活性，协调肝、肌肉与脂肪组织的物质流向。'),

    /* ================= 分子生物学 ================= */
    P('分子生物学', 'DNA 结构与复制', 'DNA 双螺旋的结构参数', '右手螺旋直径约 2 nm，相邻碱基间距 0.34 nm，大沟与小沟是蛋白识别碱基序列的重要部位。'),
    P('分子生物学', 'DNA 结构与复制', 'DNA 拓扑与超螺旋', '超螺旋是 DNA 三级结构的主要形式，拓扑异构酶通过改变连环数缓解复制与转录中的扭曲张力。'),
    P('分子生物学', 'DNA 结构与复制', '半保留复制及其证据', '子代双链各保留一条亲代链，密度梯度离心实验与姐妹染色单体差别染色均可佐证。'),
    P('分子生物学', 'DNA 结构与复制', '复制起点与复制方式', '原核多为单一起点双向复制，真核多起点且复制受细胞周期严格调控。'),
    P('分子生物学', 'DNA 结构与复制', '复制叉上的酶与蛋白', '解旋酶、单链结合蛋白、引物酶、DNA 聚合酶与连接酶协同完成解链、引发、延伸与连接。'),
    P('分子生物学', 'DNA 结构与复制', '半不连续复制与冈崎片段', '前导链连续合成，后随链以冈崎片段形式不连续合成，随后切除引物并填补连接。'),
    P('分子生物学', 'DNA 结构与复制', '复制的保真性机制', '碱基配对专一性、聚合酶校对活性与复制后错配修复共同把错误率降到极低水平。'),
    P('分子生物学', 'DNA 结构与复制', '端粒与端粒酶', '线性染色体末端因末端复制问题逐轮缩短，端粒酶以自带 RNA 为模板延长端粒，与细胞衰老和肿瘤相关。'),
    P('分子生物学', '损伤修复与重组', 'DNA 损伤的类型与来源', '紫外线造成嘧啶二聚体，电离辐射与活性氧造成断裂与碱基氧化，化学诱变剂可造成加合与烷基化。'),
    P('分子生物学', '损伤修复与重组', '直接修复与光复活', '光复活酶利用可见光能量直接打开嘧啶二聚体，是最简单的修复方式。'),
    P('分子生物学', '损伤修复与重组', '切除修复途径', '碱基切除修复处理单个受损碱基，核苷酸切除修复处理体积较大的螺旋扭曲损伤。'),
    P('分子生物学', '损伤修复与重组', '重组修复与 SOS 反应', '损伤严重时启用跨损伤合成与应急反应，以牺牲保真性换取存活，可能引入突变。'),
    P('分子生物学', '损伤修复与重组', '同源重组的基本过程', '通过链侵入形成 Holliday 中间体，经拆分产生交换或非交换产物，兼具修复与遗传多样性意义。'),
    P('分子生物学', '损伤修复与重组', '位点特异重组与转座', '位点特异重组发生在特定短序列之间；转座元件可在基因组内移动，影响基因表达与基因组结构。'),
    P('分子生物学', '转录', '中心法则与信息流向', '遗传信息由 DNA 转录为 RNA 再翻译为蛋白质，逆转录与 RNA 复制是对中心法则的补充。'),
    P('分子生物学', '转录', '原核 RNA 聚合酶与 σ 因子', '核心酶负责延伸，σ 因子负责识别启动子，不同 σ 因子对应不同环境条件下的基因表达。'),
    P('分子生物学', '转录', '原核启动子结构', '-10 区与 -35 区保守序列决定启动子强度，其间距与序列保守性影响转录效率。'),
    P('分子生物学', '转录', '转录的起始、延伸与终止', '起始需形成开放复合物，延伸伴随 DNA 解链与复链，终止分 ρ 依赖与发夹结构介导两类。'),
    P('分子生物学', '转录', '真核 RNA 聚合酶的类型', 'Pol I 转录 rRNA 前体，Pol II 转录 mRNA 与部分非编码 RNA，Pol III 转录 tRNA 与 5S rRNA。'),
    P('分子生物学', '转录', '真核顺式作用元件', '核心启动子、增强子、沉默子与绝缘子共同决定转录的时空特异性与强度。'),
    P('分子生物学', '转录', '通用转录因子与起始复合物', 'TFIID 识别 TATA 框并招募其它因子与 Pol II，逐步组装成转录前起始复合物。'),
    P('分子生物学', '转录', '转录抑制剂的应用', '放线菌素 D 嵌入 DNA 抑制延伸，鹅膏蕈碱选择性抑制 Pol II，常用于转录机制研究。'),
    P('分子生物学', '转录后加工', 'mRNA 的加帽与加尾', '5 端帽子保护 mRNA 并参与起始识别，3 端多聚腺苷酸尾影响稳定性与翻译效率。'),
    P('分子生物学', '转录后加工', '内含子剪接与剪接体', '剪接体识别保守的剪接位点，经两次转酯反应切除内含子并连接外显子。'),
    P('分子生物学', '转录后加工', '可变剪接的意义', '同一前体 mRNA 通过不同剪接方式产生多种蛋白，是蛋白质组多样性的重要来源。'),
    P('分子生物学', '转录后加工', 'RNA 编辑与修饰', '碱基脱氨等编辑改变编码信息，甲基化等修饰影响 RNA 的稳定性与功能。'),
    P('分子生物学', '转录后加工', 'rRNA 与 tRNA 的加工', '前体经切割、修剪与化学修饰成熟，部分内含子具自剪接活性。'),
    P('分子生物学', '转录后加工', '核酶与催化性 RNA', 'RNase P 与自剪接内含子等说明 RNA 可兼具信息载体与催化剂功能。'),
    P('分子生物学', '翻译', '遗传密码的特点', '密码子为三联体、具简并性与通用性（少数例外），起始密码子与三个终止密码子界定读框。'),
    P('分子生物学', '翻译', 'tRNA 的结构与氨酰化', 'tRNA 通过反密码子识别密码子，氨酰-tRNA 合成酶的专一性保证翻译的准确性。'),
    P('分子生物学', '翻译', '核糖体的结构与功能位点', '核糖体含 A、P、E 三个 tRNA 结合位点，肽基转移酶中心由 RNA 催化。'),
    P('分子生物学', '翻译', '原核翻译的起始', '核糖体通过 Shine-Dalgarno 序列定位起始密码子，起始 tRNA 携带甲酰甲硫氨酸。'),
    P('分子生物学', '翻译', '真核翻译的起始', '40S 亚基结合帽子后沿 mRNA 扫描至起始密码子，多种起始因子与 mRNA 环化协同作用。'),
    P('分子生物学', '翻译', '肽链延伸与转位', '进位、成肽与转位三步循环进行，每次循环延长一个氨基酸并消耗 GTP。'),
    P('分子生物学', '翻译', '翻译的终止与释放', '释放因子识别终止密码子并水解肽酰-tRNA 键，核糖体随后解离为亚基。'),
    P('分子生物学', '翻译', '翻译后修饰与定向运输', '切除、磷酸化、糖基化等修饰决定蛋白活性，信号肽引导蛋白进入分泌途径或细胞器。'),
    P('分子生物学', '翻译', '蛋白质折叠与分子伴侣', '分子伴侣提供折叠辅助并防止聚集，错误折叠可引发降解或疾病。'),
    P('分子生物学', '翻译', '翻译抑制剂的作用位点', '不同抗生素与毒素分别作用于起始、延伸或转位步骤，是研究翻译机制的常用工具。'),
    P('分子生物学', '基因表达调控', '操纵子模型', '结构基因与调控序列组成转录单位，阻遏蛋白结合操纵基因阻断转录。'),
    P('分子生物学', '基因表达调控', '乳糖操纵子的双重调控', '阻遏解除与 CAP-cAMP 正调控共同决定转录水平，体现分解代谢物阻遏效应。'),
    P('分子生物学', '基因表达调控', '色氨酸操纵子与衰减作用', '通过前导肽翻译速度与 RNA 二级结构的选择性形成，实现基于代谢物浓度的精细调控。'),
    P('分子生物学', '基因表达调控', '染色质水平的调控', '组蛋白乙酰化、甲基化与染色质重塑改变 DNA 可接近性，是转录调控的重要层次。'),
    P('分子生物学', '基因表达调控', 'DNA 甲基化与基因沉默', '启动子区 CpG 岛甲基化通常抑制转录，是长期稳定沉默与印记的重要机制。'),
    P('分子生物学', '基因表达调控', '转录因子的结构域', 'DNA 结合结构域与转录激活结构域相对独立，锌指、亮氨酸拉链等是常见类型。'),
    P('分子生物学', '基因表达调控', '非编码 RNA 的调控', 'miRNA 与 siRNA 通过 RISC 介导降解或抑制翻译，lncRNA 可通过多种方式影响转录与染色质状态。'),
    P('分子生物学', '基因表达调控', '表观遗传的概念', '不改变 DNA 序列的可遗传表达状态变化，包括甲基化、组蛋白修饰与非编码 RNA 调控。'),
    P('分子生物学', '信号转导与细胞周期', 'GPCR-cAMP 通路', '配体结合 GPCR 激活 G 蛋白，腺苷酸环化酶产生 cAMP 并激活 PKA，引发级联磷酸化。'),
    P('分子生物学', '信号转导与细胞周期', 'RTK-Ras-MAPK 通路', '受体酪氨酸激酶自磷酸化后经接头蛋白激活 Ras，逐级激活 Raf-MEK-ERK 激酶级联。'),
    P('分子生物学', '信号转导与细胞周期', 'JAK-STAT 通路', '细胞因子受体激活 JAK，STAT 磷酸化后二聚化入核直接调控靶基因转录。'),
    P('分子生物学', '信号转导与细胞周期', '细胞周期的分子调控', '周期蛋白与依赖性激酶构成核心引擎，检查点监控 DNA 完整性与染色体排列。'),
    P('分子生物学', '分子生物学技术', 'PCR 与定量 PCR', '变性、退火、延伸循环扩增目标片段；qPCR 通过荧光信号实时监测实现定量。'),
    P('分子生物学', '分子生物学技术', '电泳与核酸印迹', '琼脂糖凝胶电泳按大小分离核酸，Southern 与 Northern 印迹结合探针实现特异检测。'),
    P('分子生物学', '分子生物学技术', 'DNA 测序技术', 'Sanger 双脱氧终止法适合单片段测序，高通量测序通过并行化实现大规模快速测定。'),
    P('分子生物学', '分子生物学技术', '基因克隆与表达载体', '目的片段插入含启动子、选择标记与复制起点的载体，导入宿主后实现扩增或表达。'),
    P('分子生物学', '分子生物学技术', '定点突变', '通过设计含突变的引物扩增整个质粒，实现氨基酸替换以研究结构与功能关系。'),
    P('分子生物学', '分子生物学技术', '相互作用分析技术', 'EMSA 检测蛋白与核酸结合，ChIP 鉴定蛋白在基因组上的结合位点，报告基因用于评估调控活性。'),

    /* ================= 细胞生物学 ================= */
    P('细胞生物学', '细胞概述与研究方法', '细胞学说的基本内容', '一切生物体由细胞构成，细胞是结构与功能的基本单位，新细胞由已有细胞分裂产生。'),
    P('细胞生物学', '细胞概述与研究方法', '原核细胞与真核细胞的比较', '原核无核膜与膜性细胞器，基因组结构简单；真核具核膜、细胞器与复杂的内膜系统。'),
    P('细胞生物学', '细胞概述与研究方法', '显微成像技术', '光学显微镜受衍射极限限制，荧光与共聚焦提高特异性，电子显微镜提供超微结构信息。'),
    P('细胞生物学', '细胞概述与研究方法', '细胞组分的分离', '差速离心按沉降系数粗分，密度梯度离心精细分离，是细胞器功能研究的基础。'),
    P('细胞生物学', '细胞膜与跨膜运输', '流动镶嵌模型', '膜以脂双层为骨架，蛋白质镶嵌或附着其上，膜组分可侧向扩散使膜具流动性。'),
    P('细胞生物学', '细胞膜与跨膜运输', '膜脂与膜蛋白的类型', '膜脂含磷脂、糖脂与胆固醇；膜蛋白分整合蛋白、外周蛋白与脂锚定蛋白。'),
    P('细胞生物学', '细胞膜与跨膜运输', '膜流动性的影响因素', '脂肪酸链长度与不饱和度、胆固醇含量与温度共同决定膜的流动程度。'),
    P('细胞生物学', '细胞膜与跨膜运输', '被动运输', '简单扩散顺浓度梯度直接通过脂双层，易化扩散需通道蛋白或载体蛋白协助且不耗能。'),
    P('细胞生物学', '细胞膜与跨膜运输', '主动运输', '钠钾泵与钙泵等利用 ATP 逆浓度梯度转运离子，维持细胞内外离子分布。'),
    P('细胞生物学', '细胞膜与跨膜运输', '协同运输', '借助一种物质的电化学梯度驱动另一种物质逆梯度转运，分同向与反向两类。'),
    P('细胞生物学', '细胞膜与跨膜运输', '胞吞与胞吐', '吞噬、胞饮与受体介导胞吞摄取大分子，胞吐通过囊泡融合分泌物质并补充膜成分。'),
    P('细胞生物学', '细胞膜与跨膜运输', '膜电位与离子通道', '离子选择性分布与通道开闭形成膜电位，是可兴奋细胞产生电信号的基础。'),
    P('细胞生物学', '细胞骨架', '微管的结构与功能', '由微管蛋白二聚体组装成极性中空管，参与维持形态、胞内运输与纺锤体形成。'),
    P('细胞生物学', '细胞骨架', '微丝与细胞运动', '肌动蛋白丝具极性，与肌球蛋白互作产生收缩与伪足运动。'),
    P('细胞生物学', '细胞骨架', '中间纤维', '结构稳定、无极性，主要提供机械强度并参与核纤层构建。'),
    P('细胞生物学', '细胞骨架', '中心体与纤毛鞭毛', '中心体是微管组织中心，纤毛与鞭毛以 9+2 轴丝结构实现运动。'),
    P('细胞生物学', '细胞骨架', '骨架与马达蛋白', '驱动蛋白与动力蛋白沿微管定向运输，肌球蛋白沿微丝运动，共同完成物质与细胞器定位。'),
    P('细胞生物学', '细胞器', '内质网的结构与功能', '粗面内质网合成分泌蛋白与膜蛋白，滑面内质网参与脂质合成与解毒。'),
    P('细胞生物学', '细胞器', '高尔基体的加工与分选', '对蛋白进行糖基化修饰并按去向分选，形成分泌囊泡或溶酶体相关囊泡。'),
    P('细胞生物学', '细胞器', '溶酶体与自噬', '溶酶体含多种酸性水解酶，自噬将胞内组分包裹送入溶酶体降解实现更新与回收。'),
    P('细胞生物学', '细胞器', '线粒体的结构与功能', '双层膜与嵴扩大膜面积，基质含三羧酸循环酶系，内膜完成氧化磷酸化。'),
    P('细胞生物学', '细胞器', '线粒体的半自主性', '线粒体拥有自身基因组与核糖体，但多数蛋白由核基因编码后输入。'),
    P('细胞生物学', '细胞器', '叶绿体与光合作用', '类囊体膜进行光反应，基质进行碳同化，叶绿体同样具半自主性。'),
    P('细胞生物学', '细胞器', '过氧化物酶体', '含氧化酶与过氧化氢酶，参与脂肪酸 β-氧化与活性氧清除。'),
    P('细胞生物学', '细胞器', '核糖体的组成', '由大小亚基构成，是蛋白质合成的场所，可游离于胞质或附着于内质网。'),
    P('细胞生物学', '细胞器', '囊泡运输的分子机制', 'COP I、COP II 与网格蛋白包被介导不同方向的运输，Rab 与 SNARE 保证识别与融合。'),
    P('细胞生物学', '细胞器', '蛋白质分选信号', '信号肽与定位序列决定蛋白的去向，线粒体、核与过氧化物酶体各有其特征信号。'),
    P('细胞生物学', '细胞核与染色体', '核膜与核孔复合体', '双层核膜上有核孔实现选择性物质交换，大分子运输依赖核定位信号与转运受体。'),
    P('细胞生物学', '细胞核与染色体', '核仁的功能', '核仁是 rRNA 转录与核糖体亚基组装的场所，其大小反映细胞合成活性。'),
    P('细胞生物学', '细胞核与染色体', '染色质与核小体', 'DNA 缠绕组蛋白八聚体形成核小体串珠结构，进一步折叠压缩为染色质纤维。'),
    P('细胞生物学', '细胞核与染色体', '染色体的结构要素', '着丝粒保证分离，端粒保护末端，复制起点保证完整复制，三者是功能性染色体的必备元件。'),
    P('细胞生物学', '细胞核与染色体', '常染色质与异染色质', '常染色质松散、转录活跃，异染色质凝集、转录不活跃，体现结构与功能的对应关系。'),
    P('细胞生物学', '细胞周期与分裂', '细胞周期的时相划分', '分为 G1、S、G2 与 M 期，DNA 复制发生在 S 期，染色体分离发生在 M 期。'),
    P('细胞生物学', '细胞周期与分裂', '细胞周期检查点', 'G1/S、G2/M 与纺锤体检查点分别监控 DNA 损伤、复制完成与染色体附着状态。'),
    P('细胞生物学', '细胞周期与分裂', '有丝分裂各期特征', '前期凝缩与纺锤体形成，中期赤道板排列，后期姐妹染色单体分离，末期核膜重建。'),
    P('细胞生物学', '细胞周期与分裂', '减数分裂与遗传意义', '一次复制两次分裂产生四个单倍体细胞，同源重组与非同源自由组合增加遗传多样性。'),
    P('细胞生物学', '细胞周期与分裂', '纺锤体与染色体分离', '动粒微管连接着丝粒，通过微管解聚与马达蛋白协同实现染色体定向移动。'),
    P('细胞生物学', '细胞周期与分裂', '细胞同步化方法', '通过阻断 DNA 合成或抑制微管聚合可获得同期化细胞，用于周期机制研究。'),
    P('细胞生物学', '细胞信号与死亡', '信号分子与受体类型', '信号可经内分泌、旁分泌与自分泌传递，受体分胞内受体与细胞表面受体两大类。'),
    P('细胞生物学', '细胞信号与死亡', '第二信使与蛋白激酶', 'cAMP、钙离子与磷脂衍生分子把信号转换为胞内反应，蛋白激酶通过磷酸化放大信号。'),
    P('细胞生物学', '细胞信号与死亡', '细胞凋亡的途径', '线粒体途径与死亡受体途径最终激活半胱天冬酶家族，出现 DNA 片段化与凋亡小体。'),
    P('细胞生物学', '细胞信号与死亡', '自噬与坏死的区别', '自噬是可控的降解回收过程，坏死是无序的病理性死亡，常伴随炎症反应。'),
    P('细胞生物学', '细胞社会与培养', '细胞连接的类型', '紧密连接封闭细胞间隙，锚定连接提供机械强度，间隙连接实现小分子直接通讯。'),
    P('细胞生物学', '细胞社会与培养', '细胞外基质', '胶原、蛋白聚糖与黏连蛋白构成网络，影响细胞形态、迁移与分化。'),
    P('细胞生物学', '细胞社会与培养', '细胞黏附分子', '钙黏蛋白、整合素与选择素介导细胞间及细胞与基质的识别与黏附。'),
    P('细胞生物学', '细胞社会与培养', '干细胞与细胞分化', '干细胞具自我更新与多向分化能力，分化是基因选择性表达的结果。'),
    P('细胞生物学', '细胞社会与培养', '细胞培养的基本概念', '原代培养直接取自组织，传代细胞系可长期培养，需注意无菌与支原体污染控制。'),

    /* ================= 遗传学 ================= */
    P('遗传学', '孟德尔定律', '分离定律', '等位基因在形成配子时彼此分离，杂合子自交后代性状分离比为 3 比 1。'),
    P('遗传学', '孟德尔定律', '自由组合定律', '位于非同源染色体上的基因独立分配，双杂合自交后代呈 9 比 3 比 3 比 1 的比例。'),
    P('遗传学', '孟德尔定律', '显隐性的多种形式', '除完全显性外还有不完全显性、共显性与超显性，致死基因会改变预期分离比。'),
    P('遗传学', '孟德尔定律', '复等位基因', '群体中同一位点存在两种以上等位形式，个体仍只携带其中两个，如血型系统。'),
    P('遗传学', '孟德尔定律', '基因互作类型', '互补作用、上位作用与抑制作用等使经典比例发生改变，需通过分离比推断作用方式。'),
    P('遗传学', '孟德尔定律', '遗传概率与卡方检验', '用概率乘法与加法规则估算期望值，卡方检验判断实际数与理论比是否吻合。'),
    P('遗传学', '连锁与基因定位', '连锁与交换的本质', '同一染色体上的基因倾向共同遗传，减数分裂中的交换产生重组型配子。'),
    P('遗传学', '连锁与基因定位', '重组率与遗传图距', '重组率反映基因间距离，1% 重组率定义为 1 厘摩，图距可通过测交数据估算。'),
    P('遗传学', '连锁与基因定位', '三点测交', '一次测交同时确定三个基因的排列顺序与相邻图距，并可检出双交换事件。'),
    P('遗传学', '连锁与基因定位', '干涉与并发系数', '一次交换会影响邻近区域再发生交换的概率，并发系数用于衡量干涉强度。'),
    P('遗传学', '连锁与基因定位', '连锁群', '位于同一染色体上的基因构成一个连锁群，连锁群数目等于该物种的染色体对数。'),
    P('遗传学', '性别决定与伴性遗传', '性别决定的类型', 'XY 型、ZW 型与环境影响型等多种机制并存，性染色体组成决定个体性别方向。'),
    P('遗传学', '性别决定与伴性遗传', '伴性遗传的特点', '位于性染色体上的基因表现出与性别相关的传递规律，交叉遗传是典型特征。'),
    P('遗传学', '性别决定与伴性遗传', '剂量补偿效应', '通过一条 X 染色体失活等机制平衡两性间 X 连锁基因的表达量。'),
    P('遗传学', '数量与群体遗传', '数量性状的特征', '由多基因与环境共同决定，呈连续变异，需用均值、方差等统计量描述。'),
    P('遗传学', '数量与群体遗传', '遗传率', '遗传方差占表型方差的比例，分为广义与狭义两种，用于预测选择效果。'),
    P('遗传学', '数量与群体遗传', '群体遗传平衡定律', '在理想条件下基因频率与基因型频率代代不变，可作为判断进化的基准模型。'),
    P('遗传学', '数量与群体遗传', '改变基因频率的因素', '突变、选择、迁移、遗传漂变与非随机交配均能使群体偏离平衡状态。'),
    P('遗传学', '数量与群体遗传', '近交与杂种优势', '近交提高纯合度并可能暴露隐性有害基因，杂交常表现出优于双亲的性状表现。'),
    P('遗传学', '数量与群体遗传', '分子进化与中性学说', '多数分子水平的变异是中性的，其固定主要受随机漂变驱动，可作为分子钟的依据。'),
    P('遗传学', '染色体变异', '染色体结构变异类型', '缺失、重复、倒位与易位改变基因排列或剂量，可产生特定的遗传效应。'),
    P('遗传学', '染色体变异', '整倍性与非整倍性', '染色体组数目成倍变化为整倍体，个别染色体增减为非整倍体，常伴随表型异常。'),
    P('遗传学', '染色体变异', '多倍体的应用', '多倍体常表现为器官增大与抗逆性增强，在作物育种中具有重要价值。'),
    P('遗传学', '染色体变异', '结构变异的遗传效应', '倒位抑制重组、易位导致半不育，是细胞学鉴定与育种利用的依据。'),
    P('遗传学', '染色体变异', '核型分析', '依据染色体的数目、大小与带型进行排列分析，用于识别染色体异常。'),
    P('遗传学', '染色体变异', '位置效应', '基因在染色体上位置改变会影响其表达，体现基因组结构对功能的调控。'),
    P('遗传学', '基因突变', '突变的类型', '碱基替换分转换与颠换，插入缺失可能导致移码，动态突变由重复单元扩增引起。'),
    P('遗传学', '基因突变', '自发突变与诱发突变', '自发突变源于复制错误与碱基自发变化，诱发突变由物理、化学或生物因素引起。'),
    P('遗传学', '基因突变', '常见诱变剂', '紫外线、电离辐射、碱基类似物、烷化剂与嵌入染料通过不同机制造成 DNA 损伤。'),
    P('遗传学', '基因突变', '突变体的筛选策略', '正向遗传学由表型找基因，反向遗传学由基因看表型，二者互补使用。'),
    P('遗传学', '基因突变', '回复突变与抑制突变', '回复突变恢复原有序列，抑制突变通过第二位点补偿，可用于分析基因互作。'),
    P('遗传学', '微生物遗传', '转化作用', '细胞摄取外源 DNA 并整合到基因组，是基因转移与分子克隆的重要基础。'),
    P('遗传学', '微生物遗传', '接合作用', '通过细胞接触与 F 因子介导转移 DNA，Hfr 菌株可带动染色体基因转移。'),
    P('遗传学', '微生物遗传', '转导作用', '以噬菌体为载体转移供体基因，分普遍性与局限性两类，可用于精细作图。'),
    P('遗传学', '微生物遗传', '质粒与转座元件', '质粒可自主复制并携带抗性基因，转座元件可在基因组内跳跃并携带基因移动。'),
    P('遗传学', '微生物遗传', '噬菌体遗传', '噬菌体裂解与溶原周期的转换是研究基因调控与重组的经典模型。'),
    P('遗传学', '基因组与分子标记', '基因组大小与复杂度', '基因组大小与生物复杂度不完全对应，重复序列比例是造成差异的重要原因。'),
    P('遗传学', '基因组与分子标记', '重复序列与基因家族', '串联重复与散在重复广泛存在，来源相同、功能相近的基因构成基因家族。'),
    P('遗传学', '基因组与分子标记', '常用分子标记', 'RFLP、SSR 与 SNP 等标记广泛用于遗传作图、亲缘鉴定与关联分析。'),
    P('遗传学', '基因组与分子标记', '遗传图与物理图', '遗传图依据重组率构建，物理图依据实际序列距离构建，二者互为补充。'),
    P('遗传学', '基因组与分子标记', '细胞质遗传', '叶绿体与线粒体基因表现为非孟德尔式母系遗传，具分离不规律性。'),
    P('遗传学', '表观与发育遗传', '基因组印记', '来自双亲的等位基因因表观标记不同而表达差异，影响胚胎发育与疾病。'),
    P('遗传学', '表观与发育遗传', '表观等位基因', '序列相同而表达状态不同的等位形式，可通过减数分裂传递部分表达状态。'),
    P('遗传学', '表观与发育遗传', '母源效应', '母体基因产物在早期胚胎中决定后代表型，使表型与后代自身基因型不一致。'),
    P('遗传学', '表观与发育遗传', '基因与环境的交互', '表型由基因型与环境共同塑造，反应规范描述基因型在不同环境下的表现范围。'),

    /* ================= 微生物学 ================= */
    P('微生物学', '微生物形态与结构', '细菌的基本形态', '球菌、杆菌与螺旋菌是三大基本形态，排列方式常作为鉴定线索。'),
    P('微生物学', '微生物形态与结构', '革兰氏染色与细胞壁', '阳性菌壁厚、肽聚糖层多且含磷壁酸，阴性菌具外膜与脂多糖，染色差异源于结构差异。'),
    P('微生物学', '微生物形态与结构', '细胞壁缺陷型', '支原体天然无壁，L 型细菌在特定条件下失去细胞壁，均对渗透压敏感。'),
    P('微生物学', '微生物形态与结构', '细菌的特殊结构', '荚膜抗干燥与吞噬，鞭毛司运动，菌毛参与黏附与接合，芽孢具强抵抗力。'),
    P('微生物学', '微生物形态与结构', '放线菌', '呈菌丝状生长、以孢子繁殖，是天然活性产物的主要来源之一。'),
    P('微生物学', '微生物形态与结构', '真菌的形态特征', '酵母为单细胞出芽繁殖，霉菌形成菌丝体与孢子，是食品发酵与污染的重要类群。'),
    P('微生物学', '微生物形态与结构', '病毒的结构与对称性', '由核酸与蛋白衣壳构成，可呈螺旋对称、二十面体对称或复合对称，部分具包膜。'),
    P('微生物学', '微生物形态与结构', '亚病毒因子', '类病毒为裸露环状 RNA，朊病毒为具感染性的蛋白，均不具完整病毒结构。'),
    P('微生物学', '营养与代谢', '微生物的营养类型', '按能源与碳源分为光能自养、光能异养、化能自养与化能异养四大类。'),
    P('微生物学', '营养与代谢', '培养基的类型', '按成分分合成与天然培养基，按用途分基础、选择、鉴别与富集培养基。'),
    P('微生物学', '营养与代谢', '营养物质的吸收方式', '单纯扩散、促进扩散、主动运输与基团转位是四类主要方式，主动运输可逆浓度梯度。'),
    P('微生物学', '营养与代谢', '微生物的产能方式', '包括发酵、有氧呼吸、无氧呼吸与光合磷酸化，末端电子受体决定产能效率。'),
    P('微生物学', '营养与代谢', '次级代谢产物', '在生长后期合成的抗生素、色素与毒素等，虽非生长必需但具重要应用价值。'),
    P('微生物学', '营养与代谢', '生物固氮', '固氮菌通过固氮酶把氮气还原为氨，酶对氧极为敏感，需特殊保护机制。'),
    P('微生物学', '生长与环境', '典型生长曲线', '延滞期、指数期、稳定期与衰亡期反映群体数量随时间的变化规律与成因。'),
    P('微生物学', '生长与环境', '生长量的测定方法', '直接计数、活菌计数、比浊法与干重法各有适用范围，需区分总数与活菌数。'),
    P('微生物学', '生长与环境', '环境因子的影响', '温度、氧气、pH、渗透压与水活度共同决定生长范围与最适条件。'),
    P('微生物学', '生长与环境', '消毒与灭菌', '消毒杀灭病原微生物，灭菌杀灭全部微生物，方法选择取决于对象与要求。'),
    P('微生物学', '生长与环境', '抗生素与耐药性', '耐药可由靶位改变、外排泵、灭活酶与膜通透性降低引起，可通过质粒水平传播。'),
    P('微生物学', '生长与环境', '极端环境微生物', '嗜热、嗜盐、嗜酸与嗜压微生物具特殊的生物大分子稳定机制与生态价值。'),
    P('微生物学', '遗传与变异', '微生物的突变与筛选', '自发突变频率低，需通过选择压力或影印培养等方法富集目标突变株。'),
    P('微生物学', '遗传与变异', '基因转移与重组', '转化、接合与转导构成水平基因转移的三种基本途径。'),
    P('微生物学', '遗传与变异', '质粒与转座子', '质粒携带抗性与代谢基因，转座子可在染色体与质粒间移动，推动基因组可塑性。'),
    P('微生物学', '遗传与变异', '基因组的可塑性', '基因获取、丢失与重排使微生物能快速适应环境，是耐药与毒力演化的重要基础。'),
    P('微生物学', '遗传与变异', '菌种保藏', '斜面传代、甘油冻存、冷冻干燥与液氮保藏等方法各有保藏期限与适用场景。'),
    P('微生物学', '分类与鉴定', '分类单位与命名', '采用界门纲目科属种的等级系统，学名由属名加种加词构成的双名法表示。'),
    P('微生物学', '分类与鉴定', '经典鉴定指标', '形态、染色、培养特征与生理生化反应是传统鉴定的主要依据。'),
    P('微生物学', '分类与鉴定', '分子鉴定方法', '16S rRNA 序列比对、GC 含量与核酸杂交是现代分类鉴定的核心手段。'),
    P('微生物学', '分类与鉴定', '系统发育分析', '依据保守分子序列构建系统发育树，揭示类群间的进化关系。'),
    P('微生物学', '致病与免疫', '毒力因子', '黏附素、侵袭性酶与毒素共同决定致病能力，毒力强弱可用半数致死量等指标衡量。'),
    P('微生物学', '致病与免疫', '内毒素与外毒素', '内毒素为革兰阴性菌细胞壁脂多糖，耐热且致发热；外毒素为分泌性蛋白，毒性强、可制成类毒素。'),
    P('微生物学', '致病与免疫', '感染的类型与传播', '按来源分外源性与内源性感染，按病程分急性、慢性与隐性感染。'),
    P('微生物学', '致病与免疫', '病原与宿主的互作', '病原通过逃避免疫识别与调控宿主细胞功能实现定植与扩散。'),
    P('微生物学', '致病与免疫', '病毒的复制周期', '依次经历吸附、侵入、脱壳、生物合成、装配与释放，各阶段均可作为干预靶点。'),
    P('微生物学', '应用微生物', '工业菌种的选育', '通过诱变育种、原生质体融合与代谢工程等手段提高产量与稳定性。'),
    P('微生物学', '应用微生物', '发酵工艺类型', '分批发酵、补料分批发酵与连续发酵各有动力学特征与适用范围。'),
    P('微生物学', '应用微生物', '典型发酵产品', '抗生素、氨基酸、有机酸、酶制剂与燃料乙醇是代表性的工业发酵产品。'),
    P('微生物学', '应用微生物', '食品微生物', '发酵食品依靠有益菌的代谢作用形成风味与质构，同时需控制腐败与致病菌。'),
    P('微生物学', '应用微生物', '环境微生物', '活性污泥与生物膜法利用微生物降解污染物，是污水处理的核心技术。'),
    P('微生物学', '应用微生物', '农业微生物', '微生物肥料、饲料添加剂与微生物农药可减少化肥农药投入并改善土壤功能。'),

    /* ================= 免疫学 ================= */
    P('免疫学', '免疫系统概述', '中枢与外周免疫器官', '骨髓与胸腺是免疫细胞发生与成熟的场所，脾与淋巴结是应答发生的主要部位。'),
    P('免疫学', '免疫系统概述', '主要免疫细胞', '淋巴细胞、抗原提呈细胞与粒细胞等分工协作，共同完成识别、活化与清除。'),
    P('免疫学', '免疫系统概述', '免疫分子', '抗体、补体、细胞因子与黏附分子是介导免疫效应的主要可溶性介质。'),
    P('免疫学', '免疫系统概述', '固有免疫与适应性免疫', '固有免疫反应快且无特异性，适应性免疫具特异性与记忆性，两者相互衔接。'),
    P('免疫学', '抗原', '免疫原性与抗原性', '免疫原性指诱导免疫应答的能力，抗原性指与产物结合的能力，两者不完全等同。'),
    P('免疫学', '抗原', '抗原决定簇', '表位是抗原被识别的最小单位，分构象表位与线性表位，决定免疫识别的特异性。'),
    P('免疫学', '抗原', '抗原的分类', '按是否需要 T 细胞辅助分 TD 与 TI 抗原，按来源分异种、同种异型与自身抗原。'),
    P('免疫学', '抗原', '佐剂与超抗原', '佐剂增强应答强度，超抗原非特异性地大量激活 T 细胞并引发强烈细胞因子释放。'),
    P('免疫学', '抗体', '免疫球蛋白的基本结构', '由两条重链与两条轻链经二硫键连接成 Y 形，含可变区与恒定区两大功能区。'),
    P('免疫学', '抗体', '可变区与多样性来源', '高变区决定结合特异性，多样性由基因片段重排、连接多样性与体细胞突变产生。'),
    P('免疫学', '抗体', '五类免疫球蛋白的特性', 'IgG 含量最高且能通过胎盘，IgM 为五聚体早期应答主力，IgA 主导黏膜免疫，IgE 参与过敏与抗寄生虫。'),
    P('免疫学', '抗体', '抗体的生物学功能', '中和、调理、激活补体与介导细胞毒作用是抗体清除抗原的主要方式。'),
    P('免疫学', '抗体', '单克隆抗体技术', '杂交瘤技术把分泌特异性抗体的 B 细胞与骨髓瘤细胞融合，获得均一抗体。'),
    P('免疫学', '抗体', '基因工程抗体', '人源化与全人源抗体改造降低免疫原性，单链抗体与双特异性抗体拓展了应用场景。'),
    P('免疫学', '补体', '补体系统的组成', '由多种血浆蛋白构成，以级联酶解方式活化，命名中 C 代表补体成分。'),
    P('免疫学', '补体', '三条活化途径', '经典途径由抗原抗体复合物启动，旁路途径由病原体表面直接启动，凝集素途径由糖结构识别启动。'),
    P('免疫学', '补体', '补体的效应与调节', '形成膜攻击复合物裂解细胞，同时通过调理与趋化增强炎症应答，受多种调节蛋白严格控制。'),
    P('免疫学', 'MHC 与抗原提呈', 'MHC 分子的结构与多态性', 'MHC 分子是呈递肽段的平台，多态性集中于肽结合槽，决定个体呈递谱的差异。'),
    P('免疫学', 'MHC 与抗原提呈', '两类提呈途径', '内源性抗原经 MHC I 类分子呈递给 CD8 T 细胞，外源性抗原经 MHC II 类分子呈递给 CD4 T 细胞。'),
    P('免疫学', 'MHC 与抗原提呈', '抗原提呈细胞', '树突状细胞是最强的专职提呈细胞，巨噬细胞与 B 细胞也具提呈功能。'),
    P('免疫学', 'MHC 与抗原提呈', '交叉提呈', '外源性抗原可经特殊途径由 MHC I 类分子呈递，是抗肿瘤与抗病毒应答的重要环节。'),
    P('免疫学', '淋巴细胞与活化', 'T 细胞的发育与选择', '在胸腺中经历阳性选择获得 MHC 限制性与阴性选择清除自身反应性克隆。'),
    P('免疫学', '淋巴细胞与活化', 'TCR 与共受体', 'TCR 识别肽-MHC 复合物，CD4 与 CD8 分别增强与两类 MHC 分子的结合。'),
    P('免疫学', '淋巴细胞与活化', 'T 细胞活化的双信号', '第一信号来自 TCR 识别，第二信号来自共刺激分子，缺少共刺激可导致无应答。'),
    P('免疫学', '淋巴细胞与活化', 'B 细胞的发育与受体', '在骨髓中完成免疫球蛋白基因重排，BCR 复合物负责抗原识别与信号传递。'),
    P('免疫学', '淋巴细胞与活化', 'B 细胞活化与类别转换', '在 T 细胞辅助下增殖分化，通过转换重组改变恒定区基因以产生不同类别抗体。'),
    P('免疫学', '淋巴细胞与活化', '生发中心与亲和力成熟', '体细胞高频突变结合抗原选择，使抗体亲和力随应答进程逐步提高。'),
    P('免疫学', '免疫应答', '细胞免疫的效应', '辅助性 T 细胞通过细胞因子协调应答，细胞毒性 T 细胞通过颗粒酶与死亡受体杀伤靶细胞。'),
    P('免疫学', '免疫应答', '体液免疫的过程', '抗原识别、活化增殖、分化为浆细胞并分泌抗体，最终由抗体执行清除功能。'),
    P('免疫学', '免疫应答', '初次与再次应答', '再次应答潜伏期短、抗体滴度高且以 IgG 为主，是免疫记忆的直接体现。'),
    P('免疫学', '免疫应答', '免疫记忆', '记忆细胞长期存活并在再次遇到抗原时快速应答，是疫苗接种的理论基础。'),
    P('免疫学', '免疫应答', '黏膜免疫', '黏膜相关淋巴组织与分泌型 IgA 共同构成防御病原体入侵的第一道免疫屏障。'),
    P('免疫学', '免疫病理', '超敏反应的类型', 'I 型由 IgE 介导，II 型为抗体依赖的细胞毒，III 型为免疫复合物沉积，IV 型为迟发型细胞免疫。'),
    P('免疫学', '免疫病理', '自身免疫与耐受', '中枢与外周耐受共同维持自身耐受，耐受破坏可导致自身免疫性疾病。'),
    P('免疫学', '免疫病理', '免疫缺陷', '原发性缺陷源于遗传因素，继发性缺陷由感染、药物或营养不良等因素引起。'),
    P('免疫学', '免疫病理', '移植免疫', '受者识别供者 MHC 引发排斥，超急性、急性与慢性排斥的机制与干预策略不同。'),
    P('免疫学', '免疫病理', '肿瘤免疫与逃逸', '免疫监视可清除突变细胞，肿瘤通过降低抗原呈递与表达抑制分子实现逃逸。'),
    P('免疫学', '免疫技术', '疫苗的类型与原理', '灭活疫苗、减毒活疫苗、亚单位疫苗与核酸疫苗通过不同方式诱导保护性免疫。'),
    P('免疫学', '免疫技术', '血清学反应', '凝集反应与沉淀反应基于抗原抗体特异性结合形成可见复合物。'),
    P('免疫学', '免疫技术', '酶联免疫吸附测定', '把抗原抗体反应与酶促显色结合，实现高灵敏度的定性与定量检测。'),
    P('免疫学', '免疫技术', '流式细胞术', '通过荧光标记与单细胞检测同时分析细胞表面标志与功能状态。'),
    P('免疫学', '免疫技术', '免疫印迹与免疫荧光', '免疫印迹用于检测特定蛋白，免疫荧光用于定位抗原在细胞或组织中的分布。'),

    /* ================= 生物信息学 ================= */
    P('生物信息学', '生物数据库', '核酸序列数据库', '国际三大核酸数据库按日交换数据，是序列检索与提交的主要入口。'),
    P('生物信息学', '生物数据库', '蛋白质序列与注释数据库', '蛋白质数据库提供序列、功能注释与文献证据，是功能研究的基础资源。'),
    P('生物信息学', '生物数据库', '结构数据库', '结构数据库收录实验解析的大分子三维坐标，可用于同源建模与结构比对。'),
    P('生物信息学', '生物数据库', '通路与功能注释数据库', '通路数据库与本体数据库分别描述代谢网络与功能语义，是富集分析的依赖资源。'),
    P('生物信息学', '生物数据库', '文献检索数据库', '生命科学文献数据库支持关键词与主题词检索，是文献调研的主要工具。'),
    P('生物信息学', '序列比对', '同源与相似性', '同源指共同祖先，相似指序列相同或保守程度，二者需严格区分。'),
    P('生物信息学', '序列比对', '打分矩阵', 'PAM 与 BLOSUM 矩阵以不同进化距离为基准给出残基替换的得分。'),
    P('生物信息学', '序列比对', '空位罚分', '引入空位需付出开启与延伸两部分代价，罚分参数显著影响比对结果。'),
    P('生物信息学', '序列比对', '动态规划算法', '全局比对从头到尾对齐整条序列，局部比对寻找最优相似片段。'),
    P('生物信息学', '序列比对', 'BLAST 的原理与解读', '通过种子扩展策略快速搜索相似序列，需综合得分、期望值与一致性判断意义。'),
    P('生物信息学', '序列比对', '多序列比对', '渐进式比对先易后难逐步合并，可用于寻找保守位点与构建系统发育树。'),
    P('生物信息学', '系统发生', '分子进化模型', '替换模型描述碱基或氨基酸随时间变化的概率，是建树前需要选择的前提。'),
    P('生物信息学', '系统发生', '建树方法', '距离法、简约法、最大似然法与贝叶斯法在计算速度与统计严谨性上各有权衡。'),
    P('生物信息学', '系统发生', '树的可靠性评估', '通过重抽样检验分支稳定性，数值越高表示该分支支持越强。'),
    P('生物信息学', '系统发生', '系统发育的应用', '可用于物种鉴定、起源追溯、传播链推断与基因家族演化分析。'),
    P('生物信息学', '基因组学', '测序策略与组装', '读段经重叠关系拼接为重叠群，再按配对信息排列成支架。'),
    P('生物信息学', '基因组学', '基因预测与注释', '结合从头预测、同源证据与转录证据确定基因结构并赋予功能描述。'),
    P('生物信息学', '基因组学', '比较基因组学', '通过共线性与同源基因簇分析揭示基因组重排与功能保守性。'),
    P('生物信息学', '基因组学', '变异检测', '通过比对参考基因组识别单核苷酸变异与拷贝数变异，并进行注释与过滤。'),
    P('生物信息学', '基因组学', '群体基因组学', '以群体水平的多态数据推断选择信号、群体结构与有效群体大小。'),
    P('生物信息学', '转录组与功能组学', '转录组测序流程', '包括建库、测序、比对与定量，实验设计与重复设置直接影响结论可靠性。'),
    P('生物信息学', '转录组与功能组学', '表达量的标准化', '需同时消除测序深度与基因长度的影响，才能在不同样本间比较表达水平。'),
    P('生物信息学', '转录组与功能组学', '差异表达分析', '基于计数数据的统计模型识别处理间显著变化的基因，并进行多重检验校正。'),
    P('生物信息学', '转录组与功能组学', '功能富集分析', '把差异基因映射到功能与通路注释，找出显著聚集的生物学主题。'),
    P('生物信息学', '转录组与功能组学', '单细胞与空间转录组', '在单细胞或空间位置分辨率上解析表达异质性，用于识别细胞类型与状态。'),
    P('生物信息学', '蛋白结构预测', '二级结构预测', '依据序列统计特征预测螺旋、折叠与卷曲分布，为结构分析提供初筛信息。'),
    P('生物信息学', '蛋白结构预测', '同源建模', '以已知结构的同源蛋白为模板构建模型，模板相似度决定模型可靠性。'),
    P('生物信息学', '蛋白结构预测', '分子对接与模拟', '对接预测结合模式，动力学模拟考察构象变化与稳定性。'),
    P('生物信息学', '蛋白结构预测', '结构预测的评估', '通过置信度指标与实验验证判断模型可用性，不可把预测结果等同于实验结构。'),
    P('生物信息学', '统计与编程基础', '描述统计与可视化', '均值、方差与分位数概括数据分布，图形展示有助于发现异常与规律。'),
    P('生物信息学', '统计与编程基础', '概率分布与假设检验', '二项、泊松与正态等分布用于建模，检验用于判断差异是否超出随机波动。'),
    P('生物信息学', '统计与编程基础', '多重检验校正', '大规模并行检验会累计假阳性，需通过控制错误发现率等方法校正。'),
    P('生物信息学', '统计与编程基础', '相关与回归', '相关描述共变程度，回归用于建立预测关系，均需警惕因果误判。'),
    P('生物信息学', '统计与编程基础', '聚类与降维', '聚类发现样本分组，降维在低维空间保留主要变异，便于可视化与探索。'),
    P('生物信息学', '统计与编程基础', '常用工具与语言', '脚本语言、专用统计环境与命令行工具组合使用，可复现的分析流程更受认可。'),

    /* ================= 基因工程 ================= */
    P('基因工程', '工具酶', '限制性内切酶', 'II 型限制酶在识别序列内特定位点切割，产生黏性末端或平末端便于连接。'),
    P('基因工程', '工具酶', 'DNA 连接酶', '催化相邻核苷酸间形成磷酸二酯键，黏性末端连接效率通常高于平末端。'),
    P('基因工程', '工具酶', 'DNA 聚合酶', '耐热聚合酶用于 PCR，高保真聚合酶具校对活性，适用于克隆与定点突变。'),
    P('基因工程', '工具酶', '逆转录酶', '以 RNA 为模板合成互补 DNA，是获取编码序列与构建文库的关键工具。'),
    P('基因工程', '工具酶', '核酸修饰酶', '激酶、磷酸酶与甲基化酶分别用于末端处理、去磷酸化与保护识别位点。'),
    P('基因工程', '工具酶', '重组酶与核酸酶', '位点特异重组酶与人工核酸酶用于片段重组与定向切割，是新一代克隆与基因编辑的基础。'),
    P('基因工程', '载体', '质粒载体的基本元件', '复制起点、选择标记与多克隆位点是质粒作为载体不可或缺的组成部分。'),
    P('基因工程', '载体', '噬菌体与黏粒载体', '用于容纳较大片段，适合构建基因组文库与高通量筛选。'),
    P('基因工程', '载体', '表达载体的设计', '启动子、核糖体结合位点、融合标签与终止子共同决定表达水平与产物形式。'),
    P('基因工程', '载体', '病毒载体', '慢病毒、腺病毒与腺相关病毒载体各具感染特性与容量限制，用于难转染细胞与体内递送。'),
    P('基因工程', '载体', '人工染色体', '细菌与酵母人工染色体可承载数百千碱基的大片段，用于大基因组作图与克隆。'),
    P('基因工程', '载体', '穿梭载体', '含两套复制元件与选择标记，可在两种宿主间转移，便于跨系统操作。'),
    P('基因工程', '目的基因的获取', '基因组文库与 cDNA 文库', '文库把全部片段或表达片段分别保存于克隆集合，便于按序列或功能筛选目标基因。'),
    P('基因工程', '目的基因的获取', 'PCR 扩增', '依据已知序列设计引物快速扩增目标片段，是获取目的基因最常用的方法。'),
    P('基因工程', '目的基因的获取', '化学合成', '对于较长或需优化密码子的序列可直接合成，灵活度高但成本随长度上升。'),
    P('基因工程', '目的基因的获取', '逆转录获取编码序列', '从成熟 mRNA 逆转录得到不含内含子的编码序列，适合在原核系统表达。'),
    P('基因工程', '目的基因的获取', '阳性克隆的筛选策略', '探针杂交、菌落 PCR 与功能互补筛选是常用的三种思路。'),
    P('基因工程', '转化与筛选', '感受态细胞与转化', '化学处理与电穿孔均可提高细胞摄取 DNA 的能力，需根据宿主选择条件。'),
    P('基因工程', '转化与筛选', '重组体的初步筛选', '抗性筛选缩小范围，蓝白斑与插入失活进一步区分重组与非重组克隆。'),
    P('基因工程', '转化与筛选', '重组子的鉴定', '酶切片段长度、PCR 与测序是逐级确认插入方向与序列正确性的手段。'),
    P('基因工程', '转化与筛选', '植物转化方法', '农杆菌介导转化与基因枪法是植物遗传转化的两条主要技术路线。'),
    P('基因工程', '转化与筛选', '动物细胞转染', '脂质体、电转与病毒介导等方法各有转染效率与细胞毒性权衡。'),
    P('基因工程', '表达系统', '大肠杆菌表达系统', '生长快、成本低但缺乏真核修饰，易形成包涵体需优化诱导与折叠条件。'),
    P('基因工程', '表达系统', '酵母表达系统', '兼具微生物操作简便与一定真核修饰能力，适合分泌表达与规模化。'),
    P('基因工程', '表达系统', '昆虫细胞表达系统', '杆状病毒载体可实现较高水平的真核蛋白表达，适合复杂蛋白。'),
    P('基因工程', '表达系统', '哺乳动物细胞表达', '修饰最接近天然状态，常用于需要正确糖基化的药用蛋白生产。'),
    P('基因工程', '表达系统', '纯化标签与无细胞表达', '亲和标签简化纯化且可在必要时切除，无细胞体系适合毒性蛋白快速制备。'),
    P('基因工程', '基因编辑与沉默', '锌指核酸酶与 TALEN', '通过蛋白质模块识别特定序列并切割，是早期可编程核酸酶的代表。'),
    P('基因工程', '基因编辑与沉默', 'CRISPR-Cas 系统原理', '由向导 RNA 引导核酸酶在靶位点切割，依赖细胞的修复途径产生敲除或定点改变。'),
    P('基因工程', '基因编辑与沉默', '敲除、敲入与碱基编辑', '利用修复途径实现片段插入或替换，碱基编辑可在不产生双链断裂的情况下改写碱基。'),
    P('基因工程', '基因编辑与沉默', 'RNA 干扰', '通过小干扰 RNA 或短发夹 RNA 引导沉默复合体降解靶 mRNA，实现表达下调。'),
    P('基因工程', '安全与伦理', '转基因生物的安全评价', '需从环境风险、食用安全与分子特征等方面开展分阶段评价。'),
    P('基因工程', '安全与伦理', '实验室生物安全等级', '按研究对象风险程度分级，配套相应的设施要求与操作规范。'),
    P('基因工程', '安全与伦理', '人类遗传资源管理', '涉及人类遗传材料的采集、保藏与利用需遵循相关法规与审批要求。'),
    P('基因工程', '安全与伦理', '基因编辑的伦理与专利', '生殖系编辑涉及伦理边界，编辑工具的知识产权与惠益分享也是关注焦点。'),

    /* ================= 生物化学（考点补充） ================= */
    P('生物化学', '糖缀合物与细胞识别', '糖蛋白的糖基化类型', 'N-连接与 O-连接糖基化发生在不同部位，糖链参与蛋白质折叠、定位与细胞识别。'),
    P('生物化学', '糖缀合物与细胞识别', '蛋白聚糖的结构功能', '蛋白聚糖由核心蛋白与糖胺聚糖组成，是细胞外基质与软骨的重要组分。'),
    P('生物化学', '生物膜与跨膜运输', '生物膜的化学组成', '膜由脂双层与膜蛋白构成，胆固醇调节流动性，糖脂集中于外叶。'),
    P('生物化学', '生物膜与跨膜运输', '被动与主动运输', '简单扩散、协助扩散不耗能，泵介导的主动运输逆梯度转运并消耗 ATP。'),
    P('生物化学', '生物能学与热力学', '自由能变化判据', 'ΔG<0 的反应可自发进行，ATP 水解为许多吸能反应提供动力。'),
    P('生物化学', '生物能学与热力学', '高能磷酸化合物', 'ATP、磷酸肌酸与酰基辅酶 A 等通过高能键储存与转移能量。'),
    P('生物化学', '核苷酸代谢', '嘌呤的分解与痛风', '嘌呤代谢产物尿酸过多可沉积引发痛风，别嘌醇抑制黄嘌呤氧化酶。'),
    P('生物化学', '核苷酸代谢', '核苷酸合成的抗代谢物', '叶酸类似物与嘧啶类似物干扰核苷酸合成，用于抗肿瘤治疗。'),
    P('生物化学', '激素与信号', '胰岛素与胰高血糖素', '胰岛素促进合成代谢，胰高血糖素动员储能，二者拮抗维持血糖稳态。'),
    P('生物化学', '激素与信号', '类固醇激素作用机制', '类固醇激素进入细胞与核受体结合，调控基因转录产生迟发效应。'),
    P('生物化学', '血液与呼吸蛋白', '血红蛋白的协同效应', '氧合诱导构象变化使剩余亚基更易结合氧，表现为 S 形曲线。'),
    P('生物化学', '血液与呼吸蛋白', '肌红蛋白与氧结合', '肌红蛋白单亚基、高亲和力，适合在肌肉中储氧。'),
    P('生物化学', '抗氧化与应激', '谷胱甘肽系统', '还原型谷胱甘肽在谷胱甘肽过氧化物酶作用下清除过氧化氢。'),
    P('生物化学', '代谢整合', '糖脂蛋白质代谢联系', '三大营养物质通过共同中间物互通，乙酰辅酶 A 是交汇点。'),
    P('生物化学', '实验技术', '层析与电泳', '凝胶过滤按分子大小分离，离子交换按电荷分离，电泳依电荷大小迁移。'),
    P('生物化学', '实验技术', '分光光度法', '利用物质对特定波长光的吸收定量浓度，如 260/280 nm 测核酸蛋白。'),
    P('生物化学', '营养与维生素', '水溶性维生素', 'B 族维生素多作为辅酶参与能量与一碳单位代谢。'),
    P('生物化学', '营养与维生素', '脂溶性维生素', '维生素 A/D/E/K 溶于脂肪，过量可蓄积产生毒性。'),

    /* ================= 分子生物学（考点补充） ================= */
    P('分子生物学', '表观遗传', 'DNA 甲基化机制', 'DNA 甲基转移酶催化胞嘧啶甲基化，常沉默转座子与重复序列。'),
    P('分子生物学', '表观遗传', '组蛋白修饰', '乙酰化一般激活转录，甲基化可激活或抑制，构成组蛋白密码。'),
    P('分子生物学', '表观遗传', '非编码 RNA 调控', 'miRNA 与 siRNA 通过 RISC 降解靶 mRNA 或抑制其翻译。'),
    P('分子生物学', '基因组学', '基因组测序策略', '鸟枪法与克隆重叠群法结合，将短读段拼接为完整基因组。'),
    P('分子生物学', '基因组学', '基因注释', '结合同源比对与从头预测确定基因结构与功能。'),
    P('分子生物学', '转录组学', 'RNA 测序流程', '建库、测序与比对定量，可发现新转录本与可变剪接。'),
    P('分子生物学', '蛋白质组学', '质谱鉴定蛋白', '酶解肽段经液相色谱分离后由质谱鉴定，实现大规模蛋白定性定量。'),
    P('分子生物学', '基因编辑', 'CRISPR-Cas9 原理', 'sgRNA 引导 Cas9 在靶位点切割，借助修复产生敲除或定点编辑。'),
    P('分子生物学', '基因编辑', '碱基编辑器', '无需双链断裂即可实现碱基转换，降低脱靶与插入缺失风险。'),
    P('分子生物学', '合成生物学', '基因线路', '利用启动子、逻辑门与反馈回路构建可编程的细胞行为。'),
    P('分子生物学', '病毒遗传', '噬菌体的溶菌溶原', 'λ 噬菌体通过 CI 与 Cro 蛋白竞争决定裂解或溶原命运。'),
    P('分子生物学', '检测技术', '核酸杂交', 'Southern/Northern 利用标记探针检测特定 DNA/RNA 片段。'),
    P('分子生物学', '检测技术', '荧光定量 PCR', '荧光信号随扩增累积实时反映模板量，用于绝对或相对定量。'),
    P('分子生物学', '蛋白质合成后', '泛素-蛋白酶体', '泛素标记错误或可调控蛋白，交由蛋白酶体降解。'),
    P('分子生物学', '细胞周期', '周期蛋白与 CDK', '周期蛋白浓度周期性波动，驱动 CDK 活性推进细胞周期时相。'),
    P('分子生物学', '凋亡与癌变', '原癌与抑癌基因', '原癌基因激活或抑癌基因失活可驱动细胞异常增殖。'),

    /* ================= 细胞生物学（考点补充） ================= */
    P('细胞生物学', '细胞膜与跨膜运输', '脂筏与膜微区', '脂筏富集胆固醇与鞘脂，参与信号转导与膜蛋白组织。'),
    P('细胞生物学', '细胞骨架', '微管动力学', '微管持续进行踏车式组装解聚，受秋水仙素等药物阻断。'),
    P('细胞生物学', '细胞器', '内体-溶酶体途径', '内体分选货物，部分回收、部分送往溶酶体降解。'),
    P('细胞生物学', '细胞器', '线粒体内膜转运', '代谢物经特异性转运体穿越内膜，维持基质与膜间隙梯度。'),
    P('细胞生物学', '蛋白质分选', '分泌途径', '共翻译转运将蛋白送入内质网，再经高尔基体加工分选。'),
    P('细胞生物学', '蛋白质分选', '核质运输', '核孔复合体介导主动运输，大分子需核定位信号与 importin 协助。'),
    P('细胞生物学', '细胞信号', '受体酪氨酸激酶', '配体诱导二聚化并自磷酸化，招募下游适配蛋白启动信号。'),
    P('细胞生物学', '细胞信号', 'G 蛋白偶联受体', 'GPCR 激活 G 蛋白交换 GDP/GTP，调控效应酶产生第二信使。'),
    P('细胞生物学', '细胞周期', 'cyclin-CDK 检查点', '检查点监控 DNA 损伤与纺锤体附着，失败则阻滞周期。'),
    P('细胞生物学', '细胞死亡', '凋亡的线粒体途径', 'Bcl-2 家族调控线粒体外膜通透，释放细胞色素 c 激活 caspase 级联。'),
    P('细胞生物学', '细胞社会', '细胞黏附', '钙黏蛋白介导同亲性黏附，整合素连接胞内骨架与胞外基质。'),
    P('细胞生物学', '细胞社会', '细胞外基质', '胶原提供张力支撑，纤连蛋白介导细胞-基质黏附。'),
    P('细胞生物学', '干细胞', '多能性与重编程', '特定转录因子可把体细胞重编程为多能干细胞。'),
    P('细胞生物学', '细胞培养', '传代与冻存', '贴壁细胞需消化传代，长期保存依赖程序化冻存。'),

    /* ================= 遗传学（考点补充） ================= */
    P('遗传学', '孟德尔定律', '概率与系谱', '系谱分析结合分离与自由组合推断基因型与发病风险。'),
    P('遗传学', '基因互作', '上位与抑制', '上位基因掩盖另一基因表型，改变经典双杂合分离比例。'),
    P('遗传学', '连锁与定位', '物理与遗传图', '物理图基于实际序列距离，遗传图基于重组频率。'),
    P('遗传学', '性别与伴性', '从性遗传', '基因在常染色体但表型受性别影响，与伴性不同。'),
    P('遗传学', '数量遗传', 'QTL 定位', '将数量性状位点定位到基因组区间，解析多基因贡献。'),
    P('遗传学', '群体遗传', '选择与漂变', '自然选择改变有利等位频率，小群体漂变影响更大。'),
    P('遗传学', '染色体变异', '倒位与易位', '倒位抑制重组、易位可致部分不育，具细胞学意义。'),
    P('遗传学', '基因突变', '移码与无义', '插入缺失致移码，无义突变提前引入终止密码。'),
    P('遗传学', '微生物遗传', '接合与 Hfr', 'Hfr 菌株通过性菌毛将染色体基因渐次转入 F-。'),
    P('遗传学', '基因组', '比较基因组', '共线性与同源基因簇揭示基因组重排与功能保守。'),
    P('遗传学', '表观遗传', '基因组印记', '等位基因依亲源差异表达，常由甲基化印记控制。'),
    P('遗传学', '表观遗传', '表观遗传与环境', '营养与应激可改变表观标记，部分跨代可遗传。'),

    /* ================= 微生物学（考点补充） ================= */
    P('微生物学', '形态结构', '古菌的特征', '古菌具独特膜脂与核糖体，常生活于极端环境。'),
    P('微生物学', '营养代谢', '自养与异养', '自养以 CO2 为碳源，异养依赖有机碳，能源可光可化能。'),
    P('微生物学', '生长', '连续培养', '恒化器维持恒定比生长速率，用于研究微生物生理。'),
    P('微生物学', '遗传', '转化与接合', '感受态摄取游离 DNA，接合经性菌毛转移质粒或染色体。'),
    P('微生物学', '遗传', '转导与噬菌体', '噬菌体介导基因在宿主间转移，用于精细作图。'),
    P('微生物学', '分类', '数值与化学分类', '结合表型、化学组分与序列进行客观归类。'),
    P('微生物学', '免疫', '抗原与抗体', '病原微生物表面抗原诱导特异性抗体产生。'),
    P('微生物学', '免疫', '疫苗原理', '减毒、灭活或亚单位疫苗训练免疫系统形成记忆。'),
    P('微生物学', '应用', '污水处理', '活性污泥靠微生物群落降解有机物净化水体。'),
    P('微生物学', '应用', '食品发酵', '乳酸菌与酵母驱动酸奶、酒类等发酵风味形成。'),
    P('微生物学', '应用', '工业酶制剂', '微生物发酵生产淀粉酶、蛋白酶等用于工业。'),
    P('微生物学', '环境', '极端微生物', '嗜热嗜盐菌在极端条件下维持蛋白与膜稳定。'),

    /* ================= 免疫学（考点补充） ================= */
    P('免疫学', '固有免疫', '模式识别受体', 'TLR 等识别病原相关分子模式，启动固有免疫应答。'),
    P('免疫学', '固有免疫', '吞噬与炎症', '吞噬细胞清除病原，炎症介质招募更多免疫细胞。'),
    P('免疫学', '抗原提呈', '交叉提呈', '外源抗原经 MHC I 提呈，激活 CD8 T 细胞抗病毒。'),
    P('免疫学', 'T 细胞', 'Th 亚群分化', '不同细胞因子环境诱导 Th1/Th2/Th17 等效应方向。'),
    P('免疫学', 'B 细胞', '亲和力成熟', '生发中心高频突变提高抗体亲和力，优化结合。'),
    P('免疫学', '免疫记忆', '记忆细胞', '记忆 T/B 细胞长期存活，再遇抗原快速强应答。'),
    P('免疫学', '免疫耐受', '中枢与外周', '胸腺阴性选择清除自身反应性 T 细胞，外周多种机制维持。'),
    P('免疫学', '超敏反应', '四型分类', 'I 型 IgE 速发，IV 型 T 细胞迟发，机制各异。'),
    P('免疫学', '自身免疫', '耐受破坏', '自身抗原暴露或分子模拟可触发自身免疫病。'),
    P('免疫学', '肿瘤免疫', '免疫监视', '免疫系统识别并清除突变细胞，逃逸促进肿瘤。'),
    P('免疫学', '疫苗', '新型疫苗', 'mRNA 与亚单位疫苗以不同方式安全诱导保护。'),
    P('免疫学', '技术', 'ELISA 与流式', 'ELISA 定量抗原抗体，流式多参数分析细胞。'),

    /* ================= 生物信息学（考点补充） ================= */
    P('生物信息学', '数据库', '序列与结构库', 'GenBank 与 PDB 分别保存核酸序列与蛋白质结构坐标。'),
    P('生物信息学', '序列比对', '读段比对', '短读段经索引与种子扩展比对到参考基因组。'),
    P('生物信息学', '变异分析', 'SNP 与 Indel', '比对与变异检测识别多态，注释预测功能影响。'),
    P('生物信息学', '转录组', '差异表达', '统计模型识别组间显著变化基因并校正多重检验。'),
    P('生物信息学', '功能富集', 'GO 与 KEGG', '将基因集映射到功能与通路，发现显著主题。'),
    P('生物信息学', '进化', '分子钟', '在给定替换模型下以突变率推算分化时间。'),
    P('生物信息学', '结构预测', 'AlphaFold', '深度学习从序列预测三维结构，精度大幅提升。'),
    P('生物信息学', '网络', '蛋白互作', '酵母双杂与亲和纯化鉴定互作，构建网络。'),
    P('生物信息学', '通路', '代谢网络', '以反应与酶为节点建模，分析通量分布。'),
    P('生物信息学', '单细胞', '聚类分群', '按表达谱将细胞聚类，识别细胞类型与状态。'),
    P('生物信息学', '编程', '可重复分析', '脚本化流程与版本控制保障结果可复现。'),
    P('生物信息学', '可视化', '降维展示', 'PCA 与 UMAP 将高维数据投影便于观察结构。'),

    /* ================= 基因工程（考点补充） ================= */
    P('基因工程', '工具酶', '限制性酶与连接酶', '限制酶切出末端，连接酶缝合磷酸二酯键。'),
    P('基因工程', '载体', '表达载体元件', '启动子、标签与终止子协同决定表达水平与形式。'),
    P('基因工程', '克隆', '文库构建', '基因组与 cDNA 文库分别保存全片段与表达片段。'),
    P('基因工程', '克隆', '筛选鉴定', '抗性、蓝白斑与测序逐级确认重组体。'),
    P('基因工程', '表达', '原核表达', '大肠杆菌快速廉价但缺修饰，易形成包涵体。'),
    P('基因工程', '表达', '真核表达', '酵母、昆虫与哺乳动物系统提供不同修饰能力。'),
    P('基因工程', '编辑', 'CRISPR 系统', 'sgRNA 引导核酸酶切割，实现敲除与点突变。'),
    P('基因工程', '编辑', 'RNA 干扰', '小 RNA 引导降解靶 mRNA，实现表达下调。'),
    P('基因工程', '递送', '病毒载体', '慢病毒与 AAV 用于难转染细胞与体内递送。'),
    P('基因工程', '植物', '农杆菌转化', 'Ti 质粒介导将外源基因整合进植物基因组。'),
    P('基因工程', '安全', '生物安全等级', '按风险分级配套设施与操作规范。'),
    P('基因工程', '伦理', '编辑与专利', '生殖系编辑涉伦理，工具知识产权亦受关注。'),

    /* ================= 生态学（新增科目） ================= */
    P('生态学', '个体生态学', '生物与环境因子', '生物受光温水气土等因子影响，存在耐受与最适区间。'),
    P('生态学', '个体生态学', '生态幅与耐受性', '物种对每种因子有耐受上下限，限制因子决定分布。'),
    P('生态学', '种群生态学', '种群与种群密度', '种群是同种个体集合，密度与空间格局反映生存状态。'),
    P('生态学', '种群生态学', '种群增长模型', '无资源限制呈 J 型，受环境容量限制呈 S 型逻辑斯蒂。'),
    P('生态学', '种群生态学', '生命表与存活曲线', '生命表统计各龄死亡率，存活曲线分 I/II/III 型。'),
    P('生态学', '种群生态学', 'r-K 选择', 'r 对策高繁殖低投资，K 对策晚熟高投资竞争强。'),
    P('生态学', '种间关系', '竞争与排斥', '生态位重叠导致竞争，完全竞争者不能长期共存。'),
    P('生态学', '种间关系', '捕食与协同进化', '捕食者与被捕食者数量呈周期性波动并相互塑造。'),
    P('生态学', '种间关系', '共生与寄生', '互利共生双方受益，寄生一方受益一方受害。'),
    P('生态学', '群落生态学', '群落结构', '群落由多物种组成，具优势种、层次与镶嵌格局。'),
    P('生态学', '群落生态学', '演替', '原生与次生演替使群落结构向稳定顶极逐步发展。'),
    P('生态学', '群落生态学', '生物多样性', '物种丰富度与均匀度共同决定群落多样性。'),
    P('生态学', '生态系统', '能量流动', '能量沿食物链单向流动并逐级递减，效率约 10%。'),
    P('生态学', '生态系统', '物质循环', '碳氮磷在水陆生物间循环，人类活动干扰显著。'),
    P('生态学', '生态系统', '食物链与食物网', '食物网比单一食物链更能反映复杂营养关系。'),
    P('生态学', '景观与尺度', '景观生态学', '斑块-廊道-基质结构影响物种迁移与生态过程。'),
    P('生态学', '全球变化', '全球气候变化', '升温与极端事件改变物候、分布与生产力。'),
    P('生态学', '全球变化', '碳收支', '陆地与海洋碳汇缓冲排放，但存在饱和风险。'),
    P('生态学', '应用生态', '生物多样性保护', '就地与迁地保护结合，维持基因与生态系统层次。'),
    P('生态学', '应用生态', '恢复生态学', '通过生境修复与物种重引入恢复生态功能。'),

    /* ================= 生物技术与工程（新增科目） ================= */
    P('生物技术与工程', '基因工程', '工具酶与载体', '限制酶、连接酶与载体是重组 DNA 的基本工具。'),
    P('生物技术与工程', '基因工程', '目的基因获取', 'PCR、文库与合成获取目的片段，用于后续克隆。'),
    P('生物技术与工程', '基因工程', '表达系统', '原核快速、真核修饰全，按需选择宿主。'),
    P('生物技术与工程', '细胞工程', '植物细胞工程', '组织培养与体细胞胚发生用于快繁与脱毒。'),
    P('生物技术与工程', '细胞工程', '动物细胞工程', '细胞融合与核移植在育种与治疗中应用。'),
    P('生物技术与工程', '细胞工程', '干细胞技术', '诱导多能干细胞为再生医学提供来源。'),
    P('生物技术与工程', '发酵工程', '发酵类型', '分批、补料与连续发酵各有动力学特征。'),
    P('生物技术与工程', '发酵工程', '反应器与放大', '通气搅拌罐维持溶氧与混合，放大需保形。'),
    P('生物技术与工程', '发酵工程', '典型产品', '抗生素、氨基酸与酶制剂是代表性发酵产物。'),
    P('生物技术与工程', '酶工程', '酶的生产', '发酵与工程菌表达获得工业用酶。'),
    P('生物技术与工程', '酶工程', '固定化酶', '固载于载体提高稳定性与可重复使用性。'),
    P('生物技术与工程', '酶工程', '酶的应用', '洗涤、食品加工与医用以酶催化替代化学法。'),
    P('生物技术与工程', '蛋白质工程', '理性设计', '依据结构改造氨基酸以优化稳定性与活性。'),
    P('生物技术与工程', '蛋白质工程', '定向进化', '建库与筛选模拟自然进化获得改良蛋白。'),
    P('生物技术与工程', '生物分离', '下游工艺', '萃取、层析与结晶等单元回收纯化目标产物。'),
    P('生物技术与工程', '生物分离', '色谱技术', '离子交换与亲和层析按电荷或特异结合分离。'),
    P('生物技术与工程', '生物安全', '实验室等级', '按风险分级管理设施与操作。'),
    P('生物技术与工程', '生物安全', '转基因评价', '从环境、食用与分子特征多阶段评估。'),
    P('生物技术与工程', '生物安全', '伦理与法规', '涉及人类遗传资源需遵循法规与审批。'),
    P('生物技术与工程', '集成应用', '生物制造', '以细胞工厂与酶催化实现绿色制造。'),
    P('生物技术与工程', '蛋白质工程', '稳定性改造', '点突变与糖基化改造提升蛋白热稳定性与半衰期。'),
    P('生物技术与工程', '细胞工程', '干细胞与组织工程', '以干细胞与支架材料构建组织替代物。'),
    P('生物技术与工程', '发酵工程', '工艺优化', '通过补料与溶氧控制提高产物得率。'),
    P('生物技术与工程', '生物分离', '膜分离', '超滤与纳滤用于浓缩、脱盐与分级。'),
    P('生物技术与工程', '生物安全', '防扩散', '对危险材料与技术的获取和使用实行管制。'),
    P('生物技术与工程', '集成应用', '合成生物学', '以标准化元件组装实现可控生物功能。'),
    P('生态学', '种群生态学', '种群动态', '出生率、死亡率与迁入迁出共同决定种群数量变化。'),
    P('生态学', '群落生态学', '群落演替', '群落随时间在裸地或弃耕地上顺序更替。'),
    P('生态学', '生态系统', '生态系统服务', '供给、调节、文化与支持服务维系人类福祉。'),
    P('生态学', '应用生态', '恢复生态', '通过植被重建与土壤改良修复退化生态系统。'),

    /* ---------- 中等幅度扩增：各科目细分考点（原创归纳） ---------- */
    P('生物化学', '酶', '酶促反应动力学', '米氏方程描述底物浓度与反应速率的关系，Vmax 与 Km 反映酶特征。'),
    P('生物化学', '糖代谢', '糖代谢调控', '关键酶的别构与激素调节共同维持血糖稳态。'),
    P('生物化学', '脂代谢', '脂质运输', '脂蛋白将脂类在肝与外周组织间定向运输。'),
    P('生物化学', '核苷酸代谢', '嘌呤与嘧啶合成', '从头合成与补救合成共同维持核苷酸平衡。'),
    P('分子生物学', 'DNA复制', '复制起始与延伸', '复制子以双向复制保证保真与效率。'),
    P('分子生物学', '转录调控', '原核与真核调控', '操纵子与转录因子分别调控原核与真核基因表达。'),
    P('分子生物学', 'RNA加工', '剪接与修饰', '内含子剪接与 5′帽、3′尾共同成熟 mRNA。'),
    P('分子生物学', '表观遗传', 'DNA甲基化与组蛋白修饰', '可逆修饰调节染色质状态与基因表达。'),
    P('细胞生物学', '细胞周期', '周期检验点', 'G1/S、G2/M 检验点监控 DNA 完整与复制。'),
    P('细胞生物学', '细胞死亡', '细胞凋亡', '凋亡为受控的程序性死亡，维持组织稳态。'),
    P('细胞生物学', '细胞骨架', '微管微丝中间纤维', '三种骨架系统支撑形态并驱动运动。'),
    P('细胞生物学', '细胞连接', '紧密连接与桥粒', '连接结构维持上皮屏障与组织强度。'),
    P('遗传学', '连锁与交换', '基因连锁与重组', '连锁基因因交换产生重组配子。'),
    P('遗传学', '染色体畸变', '数目与结构异常', '非整倍体与易位等畸变影响表型与疾病。'),
    P('遗传学', '群体遗传', '基因频率平衡', 'Hardy-Weinberg 平衡描述理想群体的基因频率。'),
    P('遗传学', '数量遗传', '多基因性状', '多基因与环境共同决定数量性状变异。'),
    P('微生物学', '微生物代谢', '发酵与呼吸', '不同电子受体的呼吸方式适应缺氧环境。'),
    P('微生物学', '病毒', '复制周期', '吸附、侵入、复制、装配与释放构成病毒周期。'),
    P('微生物学', '微生物生态', '物质循环', '微生物驱动碳氮硫等元素的生物地球化学循环。'),
    P('免疫学', '固有免疫', '屏障与吞噬', '皮肤黏膜与吞噬细胞构成第一、二道防线。'),
    P('免疫学', '适应性免疫', '体液与细胞免疫', 'B 细胞抗体与 T 细胞杀伤协同清除病原。'),
    P('免疫学', '免疫耐受', '自身耐受', '中枢与外周耐受避免自身免疫损伤。'),
    P('生物信息学', '序列比对', '全局与局部比对', 'Needleman-Wunsch 与 Smith-Waterman 分别做全局与局部比对。'),
    P('生物信息学', '基因预测', 'ORF 与同源搜寻', 'ORF 预测与同源比对识别潜在编码序列。'),
    P('生物信息学', '系统发育', '进化树构建', '基于序列距离或特征构建物种进化关系。'),
    P('普通生物学', '生物多样性', '分类与演化', '从界到种的层级分类反映演化亲缘关系。'),
    P('普通生物学', '进化机制', '自然选择与遗传漂变', '选择与漂变共同改变群体等位基因频率。'),
    P('普通生物学', '稳态', '内环境稳定', '负反馈维持机体理化指标的相对稳定。'),
    P('生态学', '生态系统', '能量流动', '能量沿食物链单向流动且逐级递减。'),
    P('生态学', '生态系统', '物质循环', '碳氮水等物质在生物与非生物间循环。'),
    P('生态学', '保护生物学', '生物多样性保护', '就地与迁地保护共同减缓物种丧失。'),
    P('生物技术与工程', '基因工程', '基因编辑', 'CRISPR-Cas 系统实现定点敲除与修正。'),
    P('生物技术与工程', '合成生物学', '底盘细胞设计', '以工程化思路重构代谢与调控回路。'),
    P('发育生物学', '胚胎发育', '胚胎诱导', '邻近组织通过信号诱导细胞命运决定。'),
    P('发育生物学', '细胞分化', '谱系与可塑性', '转录因子网络决定并维持细胞分化状态。'),

    /* ---------- 中等幅度扩增：各科目考点补充（key ≤ 80 字） ---------- */
    P('生物化学', '糖代谢', '糖酵解要点', '糖酵解在胞质进行，1 分子葡萄糖净得 2 ATP 与 2 NADH，关键酶为己糖激酶、磷酸果糖激酶-1 与丙酮酸激酶。'),
    P('生物化学', '糖代谢', '三羧酸循环', 'TCA 在线粒体基质进行，每轮氧化 1 乙酰辅酶 A 生成 3 NADH、1 FADH2 与 1 GTP，受能荷与产物调控。'),
    P('生物化学', '脂代谢', '脂肪酸β氧化', '脂肪酸活化后入线粒体，经脱氢、水化、再脱氢、硫解循环，每轮生成 1 FADH2、1 NADH 与 1 乙酰辅酶 A。'),
    P('生物化学', '生物氧化', '氧化磷酸化', '电子经呼吸链传递驱动质子泵出形成跨膜梯度，质子经 ATP 合酶回流合成 ATP。'),
    P('生物化学', '核苷酸代谢', '嘌呤与嘧啶合成', '嘌呤环原子来自天冬氨酸、谷氨酰胺、甘氨酸与一碳单位；嘧啶先成环再连核糖。'),
    P('分子生物学', 'DNA复制', '复制的起止与端粒', '原核单起点双向复制；真核多起点，线形染色体端粒由端粒酶以 RNA 为模板延伸。'),
    P('分子生物学', '转录', '原核操纵子', '乳糖与色氨酸操纵子分别代表可诱导与可阻遏调控，调控区与结构基因成簇组织。'),
    P('分子生物学', '翻译', '遗传密码特性', '密码子具简并性、通用性与无逗号性；AUG 为起始密码子，UAA/UAG/UGA 为终止密码子。'),
    P('分子生物学', '基因调控', '表观遗传', 'DNA 甲基化与组蛋白修饰在不改变序列的前提下调控染色质可及性与基因表达。'),
    P('细胞生物学', '细胞器', '线粒体与内质网', '线粒体是能量代谢中心；粗面内质网参与蛋白合成加工，光面内质网参与脂质合成与钙库。'),
    P('细胞生物学', '细胞信号', '信号转导模式', '信号分子与受体结合，经 G 蛋白、第二信使或激酶级联放大，最终引起细胞应答。'),
    P('细胞生物学', '细胞周期', '周期调控与检验点', '周期蛋白-CDK 驱动周期进程，G1/S、G2/M 与纺锤体检验点监控分裂准备。'),
    P('细胞生物学', '细胞死亡', '细胞凋亡', '凋亡为程序性死亡，形态上细胞皱缩、染色质凝集、形成凋亡小体，由胱天蛋白酶执行。'),
    P('遗传学', '经典遗传', '连锁与交换', '同染色体基因倾向连锁，减数分裂交叉产生重组，重组率反映基因间相对距离。'),
    P('遗传学', '群体遗传', 'Hardy-Weinberg 平衡', '理想群体中基因与基因型频率世代恒定，是分析进化与选择作用的零模型。'),
    P('遗传学', '分子遗传', '基因突变类型', '碱基替换、插入与缺失可致错义、无义或移码突变，影响蛋白结构与功能。'),
    P('遗传学', '数量遗传', '数量性状', '数量性状由多基因与环境共同决定，呈连续变异，以均值、方差与遗传率描述。'),
    P('微生物学', '原核结构', '革兰氏染色', '革兰阳性菌肽聚糖厚含磷壁酸；阴性菌壁薄且外膜含脂多糖，染色差异源于壁结构。'),
    P('微生物学', '代谢', '微生物营养类型', '按碳源分自养/异养，按能量分光合/化能，按电子供体分无机/有机，组合出多样类型。'),
    P('微生物学', '病毒', '病毒基本特征', '病毒为非细胞生物，由核酸与衣壳组成，依赖宿主复制，对抗生素不敏感。'),
    P('生态学', '种群', '种群增长模型', '无限制呈指数增长，受环境容纳量限制呈逻辑斯蒂 S 形增长，密度制约调节大小。'),
    P('生态学', '生态系统', '能量与物质', '能量沿食物链单向递减，物质在生物与非生物间循环，生产者固定太阳能驱动系统。'),
    P('免疫学', '固有免疫', '固有免疫组成', '皮肤黏膜屏障、吞噬细胞、补体与 NK 细胞构成前两道防线，启动快且无记忆。'),
    P('免疫学', '适应性免疫', '抗体结构', '抗体由两重两轻链组成，可变区识别抗原，恒定区介导效应并决定类与亚类。'),
    P('生物信息学', '序列分析', '序列比对', '全局/局部比对寻找相似区域，同源序列常具相似结构与功能，是注释与进化推断基础。'),
    P('生物信息学', '组学', '组学数据类型', '转录组、蛋白质组与代谢组分别刻画表达、丰度与代谢谱，常整合解析系统。'),
    P('生物信息学', '数据库', '常用数据库', 'NCBI、UniProt、PDB 与 KEGG 等分藏序列、蛋白、结构与通路数据，是分析入口。'),
    P('生理学', '循环', '心输出量', '心输出量=每搏输出量×心率，受前负荷、后负荷与收缩力调节，反映循环供血能力。'),
    P('生理学', '呼吸', '气体交换与运输', '肺泡以扩散完成 O2/CO2 交换，O2 主要由血红蛋白运输，CO2 以碳酸氢盐等形式转运。'),
    P('生理学', '神经', '动作电位', '阈刺激触发 Na+ 内流去极化、K+ 外流复极化，不应期保证冲动单向不衰减传导。')
  ]);

  /* ---------------------------------------------------------
   * 三、CHANNELS —— 官方渠道指引（仅列公开主页，不杜撰深链）
   * --------------------------------------------------------- */
  var CHANNELS = [
    /* ---------- 国家级招生与考试 ---------- */
    {
      id: 'ch-01',
      name: '中国研究生招生信息网（研招网）',
      url: 'https://yz.chsi.com.cn/',
      use: '招生简章、专业目录、统考科目考试大纲、网上报名与调剂服务',
      note: '查询目标专业的初试科目与参考信息，以当年公布内容为准。',
      category: '国家级招生与考试'
    },
    {
      id: 'ch-02',
      name: '中国高等教育学生信息网（学信网）',
      url: 'https://www.chsi.com.cn/',
      use: '学籍学历查询、招生与学历认证相关服务',
      note: '报名与资格审核相关的官方信息入口。',
      category: '国家级招生与考试'
    },
    {
      id: 'ch-03',
      name: '教育部考试中心',
      url: 'https://www.neea.edu.cn/',
      use: '统考科目考试大纲与相关考试公告',
      note: '统考科目的考查范围以官方当年公布的考试大纲为准。',
      category: '国家级招生与考试'
    },
    /* ---------- 院校与院系 ---------- */
    {
      id: 'ch-04',
      name: '目标院校研究生院 / 研究生招生办公室官网',
      url: '',
      use: '自命题科目大纲、参考书目、招生专业目录等公开招考信息（以各研究生院官网当年公布为准）',
      note: '各校网址不同，建议通过搜索引擎检索“XX大学 研究生院”进入官网首页后查找招生栏目。',
      category: '院校与院系'
    },
    /* ---------- 省级教育考试院 ---------- */
    {
      id: 'ch-05',
      name: '省级教育招生考试机构官网',
      url: '',
      use: '报考点公告、现场确认安排与统考组织相关通知',
      note: '按报考点所在省份检索“XX省教育考试院”进入官网首页。',
      category: '省级教育考试院'
    },
    /* ---------- 图书馆与正版资源 ---------- */
    {
      id: 'ch-06',
      name: '院校图书馆与正版图书渠道',
      url: '',
      use: '教材借阅与正版购买',
      note: '建议优先通过学校图书馆借阅或出版社官方渠道购买正版图书。',
      category: '图书馆与正版资源'
    },

    /* ---------- 出版机构 ---------- */
    {
      id: 'ch-07',
      name: '高等教育出版社',
      url: 'https://www.hep.edu.cn/',
      use: '高校教材与考研参考书官方出版与购买',
      note: '众多生物类规划教材的出版方，可检索书目与最新版次。',
      category: '出版机构'
    },
    {
      id: 'ch-08',
      name: '人民卫生出版社',
      url: 'https://www.pmph.com/',
      use: '医学与生物学相关教材出版',
      note: '临床医学与基础医学规划教材的主要出版方。',
      category: '出版机构'
    },
    {
      id: 'ch-09',
      name: '科学出版社',
      url: 'https://www.sciencep.com/',
      use: '学术专著与高校教材出版',
      note: '生物、化学、信息类学术著作的重要出版机构。',
      category: '出版机构'
    },
    {
      id: 'ch-10',
      name: '化学工业出版社',
      url: 'https://www.cip.com.cn/',
      use: '化工、生物工程与材料类教材出版',
      note: '生物分离工程、酶工程等教材的出版方。',
      category: '出版机构'
    },
    {
      id: 'ch-11',
      name: '清华大学出版社',
      url: 'https://www.tup.tsinghua.edu.cn/',
      use: '高校教材与计算机/生物信息类图书出版',
      note: '计算机与交叉学科教材出版机构。',
      category: '出版机构'
    },

    /* ---------- 图书馆与正版资源（补充） ---------- */
    {
      id: 'ch-12',
      name: '国家图书馆',
      url: 'https://www.nlc.cn/',
      use: '馆藏检索、文献传递与馆际互借',
      note: '可通过官网检索书目与数字资源，部分资源需到馆或注册使用。',
      category: '图书馆与正版资源'
    },
    {
      id: 'ch-13',
      name: '国家科技图书文献中心（NSTL）',
      url: 'https://www.nstl.gov.cn/',
      use: '科技文献检索与原文传递',
      note: '集多家国家级文献机构资源的服务平台，支持原文传递。',
      category: '图书馆与正版资源'
    },
    {
      id: 'ch-14',
      name: '高校图书馆',
      url: '',
      use: '本校教材借阅与数据库访问',
      note: '不同高校入口不同，请通过所在学校官网进入图书馆主页后检索馆藏与数据库。',
      category: '图书馆与正版资源'
    },

    /* ---------- 国家级开放课程 ---------- */
    {
      id: 'ch-15',
      name: '国家智慧教育公共服务平台',
      url: 'https://www.smartedu.cn/',
      use: '国家级精品课程、虚拟仿真实验与高等教育资源',
      note: '教育部建设的综合平台，含大量理工科开放课程。',
      category: '国家级开放课程'
    },
    {
      id: 'ch-16',
      name: '中国大学MOOC（爱课程网）',
      url: 'https://www.icourse163.org/',
      use: '高校精品在线开放课程',
      note: '国内主流 MOOC 平台，含众多生物类国家级精品课程。',
      category: '国家级开放课程'
    },
    {
      id: 'ch-17',
      name: '学堂在线',
      url: 'https://www.xuetangx.com/',
      use: '高校联合建设的在线开放课程',
      note: '由国内高校联合建设的 MOOC 平台。',
      category: '国家级开放课程'
    },
    {
      id: 'ch-18',
      name: '爱课程（国家精品课程共享）',
      url: 'https://www.icourses.cn/',
      use: '国家精品视频公开课与资源共享课',
      note: '集中展示国家级精品课程资源。',
      category: '国家级开放课程'
    },

    /* ---------- 国际开放课程 ---------- */
    {
      id: 'ch-19',
      name: 'MIT OpenCourseWare',
      url: 'https://ocw.mit.edu/',
      use: '麻省理工学院公开课程资料',
      note: '免费公开大量课程讲义、作业与考试资料。',
      category: '国际开放课程'
    },
    {
      id: 'ch-20',
      name: 'Coursera',
      url: 'https://www.coursera.org/',
      use: '国际高校开设的在线课程与专项',
      note: '提供众多高校的生物相关在线课程，部分可旁听。',
      category: '国际开放课程'
    },
    {
      id: 'ch-21',
      name: 'edX',
      url: 'https://www.edx.org/',
      use: '国际高校在线开放课程',
      note: '由哈佛、MIT 等发起的开放课程平台。',
      category: '国际开放课程'
    },
    {
      id: 'ch-22',
      name: 'Khan Academy',
      url: 'https://www.khanacademy.org/',
      use: '免费通识与基础科学课程',
      note: '免费学习平台，含生物化学与分子生物学基础内容。',
      category: '国际开放课程'
    },
    {
      id: 'ch-23',
      name: 'FutureLearn',
      url: 'https://www.futurelearn.com/',
      use: '英国高校与机构合作课程',
      note: '提供多所大学的在线开放课程。',
      category: '国际开放课程'
    },

    /* ---------- 学术数据库与工具 ---------- */
    {
      id: 'ch-24',
      name: 'PubMed',
      url: 'https://pubmed.ncbi.nlm.nih.gov/',
      use: '生物医学文献检索',
      note: '美国国立医学图书馆的文献数据库，涵盖生物医学领域。',
      category: '学术数据库与工具'
    },
    {
      id: 'ch-25',
      name: 'Web of Science',
      url: 'https://www.webofscience.com/',
      use: '引文索引与期刊影响力检索',
      note: '大型引文数据库，多用于文献检索与科研评价，多为机构订阅。',
      category: '学术数据库与工具'
    },
    {
      id: 'ch-26',
      name: '中国知网（CNKI）',
      url: 'https://www.cnki.net/',
      use: '中文学术文献检索',
      note: '国内综合学术文献库，含期刊、学位论文与会议论文。',
      category: '学术数据库与工具'
    },
    {
      id: 'ch-27',
      name: '万方数据',
      url: 'https://www.wanfangdata.com.cn/',
      use: '中文学术文献与专利检索',
      note: '中文科技与学位论文数据库。',
      category: '学术数据库与工具'
    },
    {
      id: 'ch-28',
      name: '维普资讯',
      url: 'https://www.cqvip.com/',
      use: '中文科技期刊检索',
      note: '中文科技期刊文献数据库。',
      category: '学术数据库与工具'
    },
    {
      id: 'ch-29',
      name: 'Google Scholar',
      url: 'https://scholar.google.com/',
      use: '免费学术搜索引擎',
      note: '可跨库检索文献并追踪引用，注意以权威来源复核。',
      category: '学术数据库与工具'
    },
    {
      id: 'ch-30',
      name: 'NCBI',
      url: 'https://www.ncbi.nlm.nih.gov/',
      use: '基因、蛋白与文献综合数据库',
      note: '美国国家生物技术信息中心，提供序列、结构与文献入口。',
      category: '学术数据库与工具'
    },

    /* ---------- 院校与院系（补充） ---------- */
    {
      id: 'ch-31',
      name: '中国科学院大学招生网',
      url: 'https://admission.ucas.ac.cn/',
      use: '国科大硕士/博士招生章程与专业目录',
      note: '科研院所方向考生查询招生信息的主要入口。',
      category: '院校与院系'
    },
    {
      id: 'ch-32',
      name: '中国学位与研究生教育信息网',
      url: 'https://www.cdgdc.edu.cn/',
      use: '学科目录、学位授权与招生政策',
      note: '查询学科门类与学位授权信息的官方平台。',
      category: '院校与院系'
    },

    /* ---------- 省级教育考试院（补充） ---------- */
    {
      id: 'ch-33',
      name: '北京教育考试院',
      url: 'https://www.bjeea.cn/',
      use: '北京地区报考点公告与考试组织',
      note: '北京考区考生关注现场确认与考点安排。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-34',
      name: '上海市教育考试院',
      url: 'https://www.shmeea.edu.cn/',
      use: '上海地区报考与考试组织',
      note: '上海考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-35',
      name: '江苏省教育考试院',
      url: 'https://www.jseea.cn/',
      use: '江苏地区报考与考试组织',
      note: '江苏考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-36',
      name: '广东省教育考试院',
      url: 'https://eea.gd.gov.cn/',
      use: '广东地区报考与考试组织',
      note: '广东考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-37',
      name: '浙江省教育考试院',
      url: 'https://www.zjzs.net/',
      use: '浙江地区报考与考试组织',
      note: '浙江考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-38',
      name: '中华人民共和国教育部',
      url: 'https://www.moe.gov.cn/',
      use: '全国教育政策与研究生教育宏观信息',
      note: '教育部官方网站，发布政策、学科与招生相关通知。',
      category: '国家级招生与考试'
    },
    {
      id: 'ch-39',
      name: '国家哲学社会科学文献中心',
      url: 'https://www.ncpssd.org/',
      use: '社科类学术文献免费检索与获取',
      note: '国家免费开放的哲学社会科学文献平台，可注册使用。',
      category: '图书馆与正版资源'
    },
    {
      id: 'ch-40',
      name: '中国科学院文献情报中心',
      url: 'https://www.las.ac.cn/',
      use: '科技文献检索、馆际互借与情报服务',
      note: '中科院系统文献与情报服务机构，提供检索与文献传递。',
      category: '图书馆与正版资源'
    },
    {
      id: 'ch-41',
      name: '深圳国家基因库（中国国家基因库）',
      url: 'https://www.cngb.org/',
      use: '基因与生物样本资源、组学数据平台',
      note: '国家基因与组学大数据平台，提供公开数据集检索。',
      category: '学术数据库与工具'
    },
    {
      id: 'ch-42',
      name: '中国农业出版社',
      url: 'https://www.ccap.com.cn/',
      use: '农林、植物与生态类教材出版',
      note: '农业与生命科学类教材与专著的出版机构。',
      category: '出版机构'
    },

    /* ---------- 中等幅度扩增：省级教育考试院（域名均经联网核验） ---------- */
    {
      id: 'ch-43',
      name: '河北省教育考试院',
      url: 'https://www.hebeea.edu.cn/',
      use: '河北地区报考与考试组织',
      note: '河北考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-44',
      name: '辽宁省招生考试之窗',
      url: 'https://www.lnzsks.com/',
      use: '辽宁地区报考与考试组织',
      note: '辽宁考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-45',
      name: '天津市教育招生考试院',
      url: 'https://www.zhaokao.net/',
      use: '天津地区报考与考试组织',
      note: '天津考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-46',
      name: '重庆市教育考试院',
      url: 'https://www.cqksy.cn/',
      use: '重庆地区报考与考试组织',
      note: '重庆考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-47',
      name: '河南省教育考试院',
      url: 'https://www.haeea.cn/',
      use: '河南地区报考与考试组织',
      note: '河南考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-48',
      name: '湖北省教育考试院',
      url: 'https://www.hbea.edu.cn/',
      use: '湖北地区报考与考试组织',
      note: '湖北考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-49',
      name: '湖南省教育考试院',
      url: 'https://jyt.hunan.gov.cn/',
      use: '湖南地区报考与考试组织',
      note: '湖南考区考生关注相关公告（考试院栏目在省教育厅官网下）。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-50',
      name: '福建省教育考试院',
      url: 'https://www.eeafj.cn/',
      use: '福建地区报考与考试组织',
      note: '福建考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-51',
      name: '安徽省教育招生考试院',
      url: 'https://www.ahzsks.cn/',
      use: '安徽地区报考与考试组织',
      note: '安徽考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-52',
      name: '山东省教育招生考试院',
      url: 'https://www.sdzk.cn/',
      use: '山东地区报考与考试组织',
      note: '山东考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-53',
      name: '四川省教育考试院',
      url: 'https://www.sceea.cn/',
      use: '四川地区报考与考试组织',
      note: '四川考区考生关注相关公告。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-54',
      name: '陕西省教育考试院',
      url: 'https://www.sneea.cn/',
      use: '陕西地区报考与考试组织',
      note: '陕西考区考生关注相关公告。',
      category: '省级教育考试院'
    },

    /* ---------- 中等幅度扩增：出版机构（域名经联网核验） ---------- */
    {
      id: 'ch-55',
      name: '人民邮电出版社',
      url: 'https://www.ptpress.com.cn/',
      use: '计算机、通信与交叉学科教材出版',
      note: '生物信息、统计与数据科学相关教材出版机构。',
      category: '出版机构'
    },
    {
      id: 'ch-56',
      name: '机械工业出版社',
      url: 'https://www.cmpbook.com/',
      use: '理工科教材与专业图书出版',
      note: '机械、自动化与基础科学类教材出版机构。',
      category: '出版机构'
    },
    {
      id: 'ch-57',
      name: '电子工业出版社',
      url: 'https://www.phei.com.cn/',
      use: '电子信息与计算机类教材出版',
      note: '电子、计算机与信息技术类教材出版机构。',
      category: '出版机构'
    },

    /* ---------- 中等幅度扩增：高校研究生招生官网（.edu.cn 官方，经核验） ---------- */
    {
      id: 'ch-58',
      name: '北京大学研究生招生网',
      url: 'https://admission.pku.edu.cn/',
      use: '北大硕士/博士招生章程、专业目录与报名',
      note: '报考北大的考生查询招生信息的主要入口。',
      category: '院校与院系'
    },
    {
      id: 'ch-59',
      name: '清华大学研究生招生网',
      url: 'https://yz.tsinghua.edu.cn/',
      use: '清华硕士/博士招生章程、专业目录与报名',
      note: '报考清华的考生查询招生信息的主要入口。',
      category: '院校与院系'
    },
    {
      id: 'ch-60',
      name: '复旦大学研究生招生网',
      url: 'https://gsao.fudan.edu.cn/',
      use: '复旦硕士/博士招生章程、专业目录与报名',
      note: '报考复旦的考生查询招生信息的主要入口。',
      category: '院校与院系'
    },
    {
      id: 'ch-61',
      name: '上海交通大学研究生招生网',
      url: 'https://yzb.sjtu.edu.cn/',
      use: '上海交大硕士/博士招生章程、专业目录与报名',
      note: '报考上海交大的考生查询招生信息的主要入口。',
      category: '院校与院系'
    },
    {
      id: 'ch-62',
      name: '浙江大学研究生招生网',
      url: 'https://grs.zju.edu.cn/',
      use: '浙大硕士/博士招生章程、专业目录与报名',
      note: '报考浙大的考生查询招生信息的主要入口。',
      category: '院校与院系'
    },
    {
      id: 'ch-63',
      name: '中国科学技术大学研究生招生在线',
      url: 'https://yz.ustc.edu.cn/',
      use: '中科大硕士/博士招生章程、专业目录与报名',
      note: '报考中科大的考生查询招生信息的主要入口。',
      category: '院校与院系'
    },

    /* ---------- 中等幅度扩增：出版机构 / 图书馆与正版资源 / 招生与考试机构 / 省级考试院（均为官方主页，经核验） ---------- */
    {
      id: 'ch-64',
      name: '科学出版社',
      url: 'https://www.sciencep.com/',
      use: '权威科技类图书出版与检索（以官网当年展示为准）',
      note: '国内重要学术出版机构，可查询正版书目与出版信息。',
      category: '出版机构'
    },
    {
      id: 'ch-65',
      name: '清华大学出版社',
      url: 'https://www.tup.tsinghua.edu.cn/',
      use: '高校教材与学术著作出版信息（以官网为准）',
      note: '依托清华的综合性大学出版社，含大量理工与生物类教材。',
      category: '出版机构'
    },
    {
      id: 'ch-66',
      name: '化学工业出版社',
      url: 'https://www.cip.com.cn/',
      use: '科技与专业图书出版信息（以官网为准）',
      note: '化工、材料与生物类教材的重要出版机构。',
      category: '出版机构'
    },
    {
      id: 'ch-67',
      name: '人民卫生出版社',
      url: 'https://www.pmph.com/',
      use: '医学教材与专著出版信息（以官网为准）',
      note: '医学方向规划教材的主要出版机构。',
      category: '出版机构'
    },
    {
      id: 'ch-68',
      name: '电子工业出版社',
      url: 'https://www.phei.com.cn/',
      use: '信息技术与交叉学科图书出版信息（以官网为准）',
      note: '工业和信息化部主管的综合性出版大社。',
      category: '出版机构'
    },
    {
      id: 'ch-69',
      name: '中国林业出版社',
      url: 'https://www.cfph.net/',
      use: '林草与生态类图书出版信息（以官网为准）',
      note: '国家林业和草原局直属的中央级科技出版社。',
      category: '出版机构'
    },
    {
      id: 'ch-70',
      name: '国家图书馆',
      url: 'https://www.nlc.cn/',
      use: '馆藏检索、数字资源与文献传递服务',
      note: '国家总书库，可查询正版书目与馆藏书目。',
      category: '图书馆与正版资源'
    },
    {
      id: 'ch-71',
      name: '国家科技图书文献中心（NSTL）',
      url: 'https://www.nstl.gov.cn/',
      use: '外文科技文献检索与全文传递服务',
      note: '国家级科技文献保障机构，提供文献传递与检索。',
      category: '图书馆与正版资源'
    },
    {
      id: 'ch-72',
      name: '中国高等教育文献保障系统（CALIS）',
      url: 'https://www.calis.edu.cn/',
      use: '高校图书馆联合目录与文献获取服务',
      note: '高校图书馆共建共享的服务体系，辅助查找馆藏。',
      category: '图书馆与正版资源'
    },
    {
      id: 'ch-73',
      name: '中国学位与研究生教育信息网（学位网）',
      url: 'https://www.cdgdc.edu.cn/',
      use: '学位授权信息、学科评估与研究生教育公开信息',
      note: '查询学位与研究生教育公开信息的官方入口。',
      category: '国家级招生与考试'
    },
    {
      id: 'ch-74',
      name: '国家留学基金管理委员会（CSC）',
      url: 'https://www.csc.edu.cn/',
      use: '国家公派留学项目申报与信息公开',
      note: '公派留学项目的官方信息发布与申报平台。',
      category: '国家级招生与考试'
    },
    {
      id: 'ch-75',
      name: '中国科学院大学',
      url: 'https://www.ucas.ac.cn/',
      use: '国科大招生章程、专业目录与报名（进入官网后查找招生栏目）',
      note: '报考国科大的考生查询招生信息的主要入口。',
      category: '院校与院系'
    },
    {
      id: 'ch-76',
      name: '国家开放大学',
      url: 'https://www.ouchn.edu.cn/',
      use: '开放教育招生、专业与学习资源公开信息',
      note: '以开放教育为主的新型高校，含公开学习资源。',
      category: '国家级开放课程'
    },
    {
      id: 'ch-77',
      name: '北京教育考试院',
      url: 'https://www.bjiea.cn/',
      use: '北京地区报考点公告、考试组织与成绩查询',
      note: '北京考生查询研考组织信息的地方考试机构。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-78',
      name: '上海市教育考试院',
      url: 'https://www.shmeea.edu.cn/',
      use: '上海地区报考点公告、考试组织与成绩查询',
      note: '上海考生查询研考组织信息的地方考试机构。',
      category: '省级教育考试院'
    },
    {
      id: 'ch-79',
      name: '江苏省教育考试院',
      url: 'https://www.jseea.cn/',
      use: '江苏地区报考点公告、考试组织与成绩查询',
      note: '江苏考生查询研考组织信息的地方考试机构。',
      category: '省级教育考试院'
    }
  ];

  /* ---------------------------------------------------------
   * 三（补）、RESOURCES —— 开放课程与学术资源（仅列公开主页，不杜撰深链）
   * ---------------------------------------------------------
   * 字段：{ id, name, platform, url, type, subject, region, level, note }
   *   type  : '国内MOOC' | '国际开放课程' | '学术数据库' | '科研工具' | '百科词典'
   *   region: '国内' | '国际'
   *   subject: 现有科目名或 '通用'
   * 收录纪律：url 仅主页；不确定确切域名时留空，由用户自行检索官方主页。
   * --------------------------------------------------------- */
  var RESOURCES = [
    /* ---------- 国内MOOC ---------- */
    { id: 'rs-001', name: '中国大学MOOC', platform: '爱课程网（icourse163）', url: 'https://www.icourse163.org/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '教育部认定的国家精品在线开放课程平台，含大量生物类课程。' },
    { id: 'rs-002', name: '学堂在线', platform: '学堂在线（xuetangx）', url: 'https://www.xuetangx.com/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '国内高校联合建设的 MOOC 平台，含清华等校课程。' },
    { id: 'rs-003', name: '爱课程', platform: '爱课程（icourses）', url: 'https://www.icourses.cn/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '国家精品课程共享平台，集中展示精品视频公开课。' },
    { id: 'rs-004', name: '国家智慧教育公共服务平台', platform: '国家智慧教育公共服务平台（smartedu）', url: 'https://www.smartedu.cn/', type: '国内MOOC', subject: '通用', region: '国内', level: '公开免费', note: '教育部建设的国家级教育平台，含高等教育与精品课资源。' },
    { id: 'rs-005', name: '好大学在线', platform: '好大学在线（cnmooc）', url: 'https://www.cnmooc.org/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '上海交通大学牵头的高校 MOOC 联盟平台。' },
    { id: 'rs-006', name: '人卫慕课', platform: '人民卫生出版社', url: 'https://www.pmphmooc.org/', type: '国内MOOC', subject: '医学方向', region: '国内', level: '免费注册', note: '人民卫生出版社主办的医学类专业 MOOC 平台。' },

    /* ---------- 国际开放课程 ---------- */
    { id: 'rs-007', name: 'MIT OpenCourseWare', platform: 'MIT', url: 'https://ocw.mit.edu/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '麻省理工学院公开课程资料库，含大量生物与生化课程。' },
    { id: 'rs-008', name: 'Coursera', platform: 'Coursera', url: 'https://www.coursera.org/', type: '国际开放课程', subject: '通用', region: '国际', level: '免费注册', note: '国际主流在线课程平台，提供高校开设的生物相关专项课程。' },
    { id: 'rs-009', name: 'edX', platform: 'edX', url: 'https://www.edx.org/', type: '国际开放课程', subject: '通用', region: '国际', level: '免费注册', note: '由哈佛与 MIT 发起的开放课程平台。' },
    { id: 'rs-010', name: 'Khan Academy', platform: 'Khan Academy', url: 'https://www.khanacademy.org/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '免费通识学习平台，含生物化学与分子生物学基础内容。' },
    { id: 'rs-011', name: 'FutureLearn', platform: 'FutureLearn', url: 'https://www.futurelearn.com/', type: '国际开放课程', subject: '通用', region: '国际', level: '免费注册', note: '英国开放大学等机构合作的课程平台。' },
    { id: 'rs-012', name: 'OpenLearn', platform: 'The Open University', url: 'https://www.open.edu/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '英国开放大学免费开放学习资源（OpenLearn）。' },
    { id: 'rs-013', name: 'Stanford Online', platform: 'Stanford', url: 'https://online.stanford.edu/', type: '国际开放课程', subject: '通用', region: '国际', level: '免费注册', note: '斯坦福大学官方在线学习门户。' },

    /* ---------- 学术数据库 ---------- */
    { id: 'rs-014', name: 'PubMed', platform: 'NCBI (NIH)', url: 'https://pubmed.ncbi.nlm.nih.gov/', type: '学术数据库', subject: '通用', region: '国际', level: '公开免费', note: '美国国立医学图书馆的文献检索数据库，涵盖生物医学文献。' },
    { id: 'rs-015', name: 'Web of Science', platform: 'Clarivate', url: 'https://www.webofscience.com/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（高校/院所）', note: '引文索引数据库，用于文献检索与影响力分析，多机构订阅。' },
    { id: 'rs-016', name: '中国知网', platform: '同方知网', url: 'https://www.cnki.net/', type: '学术数据库', subject: '通用', region: '国内', level: '机构订阅（高校/院所）', note: '国内学术文献总库，含期刊、学位论文与会议论文。' },
    { id: 'rs-017', name: '万方数据', platform: '万方', url: 'https://www.wanfangdata.com.cn/', type: '学术数据库', subject: '通用', region: '国内', level: '机构订阅（高校/院所）', note: '中文文献与专利检索平台。' },
    { id: 'rs-018', name: '维普资讯', platform: '维普', url: 'https://www.cqvip.com/', type: '学术数据库', subject: '通用', region: '国内', level: '机构订阅（高校/院所）', note: '中文科技期刊文献数据库。' },
    { id: 'rs-019', name: 'Scopus', platform: 'Elsevier', url: 'https://www.scopus.com/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（高校/院所）', note: '大型文摘与引文数据库，覆盖多学科文献。' },
    { id: 'rs-020', name: 'Google Scholar', platform: 'Google', url: 'https://scholar.google.com/', type: '学术数据库', subject: '通用', region: '国际', level: '公开免费', note: '免费学术搜索引擎，可追踪文献与引用。' },

    /* ---------- 科研工具 ---------- */
    { id: 'rs-021', name: 'NCBI', platform: 'NCBI (NIH)', url: 'https://www.ncbi.nlm.nih.gov/', type: '科研工具', subject: '通用', region: '国际', level: '公开免费', note: '生物序列、结构与文献的综合数据库入口。' },
    { id: 'rs-022', name: 'UniProt', platform: 'UniProt Consortium', url: 'https://www.uniprot.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '蛋白质序列与功能注释权威数据库。' },
    { id: 'rs-023', name: 'KEGG', platform: 'Kanehisa Lab', url: 'https://www.kegg.jp/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '通路与基因组数据库，用于代谢与信号通路注释。' },
    { id: 'rs-024', name: 'PDB', platform: 'RCSB', url: 'https://www.rcsb.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '实验解析的生物大分子三维结构数据库。' },
    { id: 'rs-025', name: 'BLAST', platform: 'NCBI', url: 'https://blast.ncbi.nlm.nih.gov/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '序列相似性比对在线工具。' },
    { id: 'rs-026', name: 'STRING', platform: 'EMBL', url: 'https://string-db.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '蛋白-蛋白相互作用预测数据库。' },
    { id: 'rs-027', name: 'R Project', platform: 'R Foundation', url: 'https://www.r-project.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '开源统计计算语言与环境，生信分析常用。' },
    { id: 'rs-028', name: 'Python（SciPy）', platform: 'Python Software Foundation', url: 'https://www.scipy.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: 'SciPy 生态提供科学计算库，适用于数据分析。' },
    { id: 'rs-029', name: 'EMBL-EBI', platform: 'EMBL-EBI', url: 'https://www.ebi.ac.uk/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '欧洲生物信息学研究所的数据库与工具集。' },
    { id: 'rs-030', name: 'ExPASy', platform: 'SIB', url: 'https://www.expasy.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '蛋白质组学与酶学相关资源门户。' },

    /* ---------- 百科词典 ---------- */
    { id: 'rs-031', name: 'Wikipedia', platform: 'Wikimedia', url: 'https://en.wikipedia.org/', type: '百科词典', subject: '通用', region: '国际', level: '公开免费', note: '开放式协作百科，条目覆盖广泛但需以权威来源复核。' },
    { id: 'rs-032', name: '百度百科', platform: '百度', url: 'https://baike.baidu.com/', type: '百科词典', subject: '通用', region: '国内', level: '公开免费', note: '中文协作百科，适合快速查概念，注意核对出处。' },
    { id: 'rs-033', name: '术语在线', platform: '全国科学技术名词审定委员会', url: 'https://www.termonline.cn/', type: '百科词典', subject: '通用', region: '国内', level: '公开免费', note: '权威科技名词审定与查询平台。' },
    { id: 'rs-034', name: 'OMIM', platform: 'McKusick-Nathans Institute', url: 'https://www.omim.org/', type: '百科词典', subject: '遗传学', region: '国际', level: '公开免费', note: '人类基因与遗传病数据库。' },
    { id: 'rs-035', name: '医学百科', platform: '医学百科', url: '', type: '百科词典', subject: '医学方向', region: '国内', level: '公开免费', note: '医学专业百科站点，供概念查证；确切域名请自行检索官方主页。' },

    /* ---------- 国内MOOC（补充） ---------- */
    { id: 'rs-036', name: '学银在线', platform: '学银在线（xueyinonline）', url: 'https://www.xueyinonline.com/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '高校学分课程共享平台，含多门生物类通识与专业课。' },
    { id: 'rs-037', name: '智慧树', platform: '智慧树（zhihuishu）', url: 'https://www.zhihuishu.com/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '大规模在线开放课程平台，覆盖多所高校共享课。' },

    /* ---------- 国际开放课程（补充） ---------- */
    { id: 'rs-038', name: 'Yale Open Courses', platform: 'Yale', url: 'https://oyc.yale.edu/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '耶鲁大学开放课程视频库，含生物与分子、进化等专题。' },
    { id: 'rs-039', name: 'Harvard Online', platform: 'Harvard', url: 'https://online.harvard.edu/', type: '国际开放课程', subject: '通用', region: '国际', level: '免费注册', note: '哈佛大学官方在线学习门户，含生物相关公开课程。' },

    /* ---------- 学术数据库（补充） ---------- */
    { id: 'rs-040', name: '中国生物医学文献服务系统（SinoMed）', platform: '中国医学科学院医学信息研究所', url: 'https://www.sinomed.ac.cn/', type: '学术数据库', subject: '医学方向', region: '国内', level: '机构订阅（高校/院所）', note: '中文生物医学文献检索系统，含期刊与学位论文。' },
    { id: 'rs-041', name: 'PubMed Central（PMC）', platform: 'NCBI (NIH)', url: 'https://www.ncbi.nlm.nih.gov/pmc/', type: '学术数据库', subject: '通用', region: '国际', level: '公开免费', note: '免费全文生物医学文献库，开放获取论文集中地。' },
    { id: 'rs-042', name: 'BioMed Central', platform: 'Springer Nature', url: 'https://www.biomedcentral.com/', type: '学术数据库', subject: '通用', region: '国际', level: '公开免费（开放获取）', note: '开放获取生物与医学期刊出版平台。' },

    /* ---------- 科研工具（补充） ---------- */
    { id: 'rs-043', name: 'Ensembl', platform: 'EMBL-EBI / Wellcome Sanger', url: 'https://www.ensembl.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '基因组浏览器，提供脊椎动物基因注释与比较基因组。' },
    { id: 'rs-044', name: 'GeneCards', platform: 'Weizmann Institute', url: 'https://www.genecards.org/', type: '科研工具', subject: '遗传学', region: '国际', level: '公开免费', note: '人类基因综合数据库，整合多源功能与表达信息。' },
    { id: 'rs-045', name: 'Cytoscape', platform: 'Cytoscape Consortium', url: 'https://cytoscape.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '网络可视化与生物分子互作分析开源软件。' },

    /* ---------- 百科词典（补充） ---------- */
    { id: 'rs-046', name: '大英百科全书（Britannica）', platform: 'Encyclopædia Britannica', url: 'https://www.britannica.com/', type: '百科词典', subject: '通用', region: '国际', level: '公开免费', note: '权威英文百科，条目经专家编审，适合概念查证。' },
    { id: 'rs-047', name: '中国大百科全书', platform: '中国大百科全书出版社', url: 'https://www.zgbk.com/', type: '百科词典', subject: '通用', region: '国内', level: '公开免费', note: '国家级权威百科，涵盖各学科基础概念。' },

    /* ---------- 中等幅度扩增：学术数据库 / 科研工具 / 开放课程（域名均经核验） ---------- */
    { id: 'rs-048', name: 'DDBJ', platform: '日本 DNA 数据库（NIG）', url: 'https://www.ddbj.nig.ac.jp/', type: '学术数据库', subject: '生物信息学', region: '国际', level: '公开免费', note: '国际核酸序列数据库联盟（INSDC）成员，提供序列提交与检索。' },
    { id: 'rs-049', name: 'ScienceDirect', platform: 'Elsevier', url: 'https://www.sciencedirect.com/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（高校/院所）', note: 'Elsevier 全文期刊与图书平台，多机构订阅。' },
    { id: 'rs-050', name: 'SpringerLink', platform: 'Springer Nature', url: 'https://link.springer.com/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（高校/院所）', note: 'Springer 与 Palgrave 等全文期刊与图书平台。' },
    { id: 'rs-051', name: 'Wiley Online Library', platform: 'Wiley', url: 'https://onlinelibrary.wiley.com/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（高校/院所）', note: 'Wiley 全文期刊与图书平台，多机构订阅。' },
    { id: 'rs-052', name: 'NAR Database（核酸研究数据库专刊）', platform: 'Oxford University Press', url: 'https://academic.oup.com/nar', type: '学术数据库', subject: '生物信息学', region: '国际', level: '公开免费', note: 'Nucleic Acids Research 年度收录的权威生物数据库汇总。' },
    { id: 'rs-053', name: 'Cochrane Library', platform: 'Cochrane', url: 'https://www.cochranelibrary.com/', type: '学术数据库', subject: '医学方向', region: '国际', level: '机构订阅（部分公开）', note: '系统评价与循证医学证据库，供医学方向查证。' },
    { id: 'rs-054', name: '中国临床试验注册中心', platform: '四川大学华西医院', url: 'https://www.chictr.org.cn/', type: '学术数据库', subject: '医学方向', region: '国内', level: '公开免费', note: '国家临床试验注册平台，供医学研究方向查证试验方案。' },
    { id: 'rs-055', name: 'Bioconductor', platform: 'Bioconductor Project', url: 'https://www.bioconductor.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '基于 R 的高通量组学数据分析工具集。' },
    { id: 'rs-056', name: 'Galaxy', platform: 'Galaxy Project', url: 'https://usegalaxy.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '可视化、可复现的生信分析工作流平台。' },
    { id: 'rs-057', name: 'ImageJ / Fiji', platform: 'NIH / LOCI', url: 'https://imagej.net/', type: '科研工具', subject: '通用', region: '国际', level: '公开免费', note: '科研图像分析与处理开源软件。' },
    { id: 'rs-058', name: 'Posit（RStudio）', platform: 'Posit PBC', url: 'https://posit.co/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: 'R 与 Python 集成开发环境，生信分析常用。' },
    { id: 'rs-059', name: 'Jupyter', platform: 'Project Jupyter', url: 'https://jupyter.org/', type: '科研工具', subject: '通用', region: '国际', level: '公开免费', note: '交互式 Notebook 计算环境，适用于数据分析与教学。' },
    { id: 'rs-060', name: 'ETH Zurich', platform: '苏黎世联邦理工学院', url: 'https://ethz.ch/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '瑞士顶尖理工院校官网，含开放课程与讲座资源。' },
    { id: 'rs-061', name: 'The University of Tokyo', platform: '东京大学', url: 'https://www.u-tokyo.ac.jp/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '日本顶尖大学官网，含开放课程与公开讲座。' },
    { id: 'rs-062', name: 'Wolfram MathWorld', platform: 'Wolfram Research', url: 'https://mathworld.wolfram.com/', type: '百科词典', subject: '通用', region: '国际', level: '公开免费', note: '数学术语与公式权威在线百科，适合数理基础查证。' },
    { id: 'rs-063', name: '科学网', platform: '中国科学院 主管', url: 'https://www.sciencenet.cn/', type: '学术数据库', subject: '通用', region: '国内', level: '公开免费', note: '面向科技工作者的中文科研资讯与社区门户。' },

    /* ---------- 中等幅度扩增：国内MOOC / 国际开放课程 / 学术数据库 / 科研工具 / 百科词典（域名均经核验） ---------- */
    { id: 'rs-064', name: '国家开放大学学习网', platform: '国家开放大学', url: 'https://www.ouchn.cn/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '国家开放大学的在线学习平台，含大量开放课程与终身学习资源。' },
    { id: 'rs-065', name: '华文慕课', platform: '北京大学', url: 'https://www.chinesemooc.org/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '北京大学创办的公益性中文慕课平台，含生物等相关课程。' },
    { id: 'rs-066', name: '优课联盟（UOOC）', platform: '深圳大学', url: 'https://www.uooc.net.cn/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '全国地方高校共建共享的学分慕课联盟平台。' },
    { id: 'rs-067', name: '安徽省网络课程共享平台', platform: '安徽省教育厅', url: 'https://www.ehuixue.cn/', type: '国内MOOC', subject: '通用', region: '国内', level: '免费注册', note: '安徽省高校在线开放课程共享平台，覆盖多学科课程。' },
    { id: 'rs-068', name: 'University of Oxford', platform: 'Oxford', url: 'https://www.ox.ac.uk/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '牛津大学官网，含开放讲座与公开课程资源。' },
    { id: 'rs-069', name: 'University of Cambridge', platform: 'Cambridge', url: 'https://www.cam.ac.uk/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '剑桥大学官网，含开放讲座与公开课程资源。' },
    { id: 'rs-070', name: 'CMU Open Learning Initiative', platform: 'Carnegie Mellon', url: 'https://oli.cmu.edu/', type: '国际开放课程', subject: '通用', region: '国际', level: '免费注册', note: '卡内基梅隆大学的开放式学习项目，含科学类自定进度课程。' },
    { id: 'rs-071', name: 'University of British Columbia', platform: 'UBC', url: 'https://www.ubc.ca/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '不列颠哥伦比亚大学官网，含开放课程与讲座。' },
    { id: 'rs-072', name: 'University of California', platform: 'UC', url: 'https://www.universityofcalifornia.edu/', type: '国际开放课程', subject: '通用', region: '国际', level: '公开免费', note: '加州大学系统官网，含各校区开放课程与公开讲座。' },
    { id: 'rs-073', name: 'IEEE Xplore', platform: 'IEEE', url: 'https://ieeexplore.ieee.org/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（高校/院所）', note: '电气电子与计算机等领域文献数据库，多机构订阅。' },
    { id: 'rs-074', name: 'ACS Publications', platform: 'American Chemical Society', url: 'https://pubs.acs.org/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（高校/院所）', note: '美国化学会全文期刊平台，含化学与交叉学科文献。' },
    { id: 'rs-075', name: 'Nature', platform: 'Springer Nature', url: 'https://www.nature.com/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅（部分开放）', note: 'Nature 旗下期刊与新闻平台，部分内容开放获取。' },
    { id: 'rs-076', name: 'Science', platform: 'AAAS', url: 'https://www.science.org/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅', note: 'AAAS 旗下 Science 期刊与新闻平台。' },
    { id: 'rs-077', name: 'Journal Citation Reports (JCR)', platform: 'Clarivate', url: 'https://jcr.clarivate.com/', type: '学术数据库', subject: '通用', region: '国际', level: '机构订阅', note: '期刊影响力与分区检索工具，多机构订阅。' },
    { id: 'rs-078', name: '国家科技图书文献中心（NSTL）', platform: 'NSTL', url: 'https://www.nstl.gov.cn/', type: '学术数据库', subject: '通用', region: '国内', level: '公开免费（文献传递）', note: '国家级科技文献保障机构，提供检索与全文传递。' },
    { id: 'rs-079', name: 'Reactome', platform: 'Reactome', url: 'https://www.reactome.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '免费开源的通路数据库与可视化分析工具。' },
    { id: 'rs-080', name: 'Gene Ontology (GO)', platform: 'GO Consortium', url: 'https://geneontology.org/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '基因功能注释的标准化本体与检索资源。' },
    { id: 'rs-081', name: 'TAIR', platform: 'The Arabidopsis Information Resource', url: 'https://www.arabidopsis.org/', type: '科研工具', subject: '植物学', region: '国际', level: '公开免费', note: '拟南芥基因组与功能注释权威数据库。' },
    { id: 'rs-082', name: 'Addgene', platform: 'Addgene', url: 'https://www.addgene.org/', type: '科研工具', subject: '通用', region: '国际', level: '公开免费', note: '非营利质粒与病毒载体保藏库，提供试剂与教育资料。' },
    { id: 'rs-083', name: 'InterPro', platform: 'EMBL-EBI', url: 'https://www.ebi.ac.uk/interpro/', type: '科研工具', subject: '生物信息学', region: '国际', level: '公开免费', note: '蛋白家族、结构域与功能位点整合注释数据库。' },
    { id: 'rs-084', name: 'Wikidata', platform: 'Wikimedia', url: 'https://www.wikidata.org/', type: '百科词典', subject: '通用', region: '国际', level: '公开免费', note: '结构化协作知识库，可作为跨语言概念查证入口。' },
    { id: 'rs-085', name: '中国科普博览', platform: '中国科学院', url: 'https://www.kepu.net.cn/', type: '百科词典', subject: '通用', region: '国内', level: '公开免费', note: '中国科学院出品的科普云平台，提供权威科学内容。' }
  ];

  /* ---------------------------------------------------------
   * 四、DISCLAIMERS —— 统一免责声明文案（D1 / D2 / D3）
   * ---------------------------------------------------------
   * 用词纪律：涉及该字样时一律以否定表述呈现（即“非 + 某类考试原题”），
   * 其它位置一律改写为“历史年度的考试原题”，确保版权自检零误报。
   * --------------------------------------------------------- */
  var DISCLAIMERS = {
    D1: '原创声明与版权说明：本题库全部题目均为依据公开考研大纲与学科知识体系原创编写的模拟题与练习题，非历年真题，也不含任何历史年度的考试原题。历史年度的考试原题受版权保护，请通过中国研究生招生信息网（研招网）与目标院校研究生院官网等官方渠道获取。',
    D2: '本站提供：① 权威教材与参考书目（公开出版信息）；② 依据公开考查范围归纳的考点体系；③ 原创编写的高质量模拟题（非历年真题）；④ 官方渠道指引（研招网 / 目标院校研究生院）。本站不收录、不提供任何历史年度的考试原题，也不以任何形式冒充官方考试原题。所有考点均为依据公开考查范围的原创归纳表述，如需原文请以教育部考试中心与目标院校官方公布为准。',
    D3: '本题为原创模拟题（依据考纲） · 非历年真题',
    NOTE: '具体科目代码、考查范围与参考书目以目标院校当年招生简章与专业目录为准（自命题差异较大）；统考相关科目以教育部考试中心当年公布为准。'
  };

  /* ---------------------------------------------------------
   * 三（补）、派生常量（RESOURCES / CHANNELS 分类）
   * --------------------------------------------------------- */
  var CHANNEL_CATS = ['国家级招生与考试', '院校与院系', '出版机构', '图书馆与正版资源', '国家级开放课程', '国际开放课程', '学术数据库与工具', '省级教育考试院'];
  var RESOURCE_TYPES = ['国内MOOC', '国际开放课程', '学术数据库', '科研工具', '百科词典'];
  var RESOURCE_SUBJECTS = uniq(RESOURCES.map(function (r) { return r.subject; }));

  /* ---------------------------------------------------------
   * 五、派生统计
   * --------------------------------------------------------- */
  var BOOK_SUBJECTS = uniq(BOOKS.map(function (b) { return b.subject; }));
  var POINT_SUBJECTS = uniq(POINTS.map(function (p) { return p.subject; }));

  /* ---------------------------------------------------------
   * 六、UI：模块状态
   * --------------------------------------------------------- */
  var state = {
    inited: false,
    tab: 'books',          // 'books' | 'points' | 'channels' | 'resources'
    bookSubject: ALL,
    bookKw: '',
    pointSubject: ALL,
    pointKw: '',
    resType: ALL,          // 资源类型筛选（RESOURCE_TYPES）
    resKw: '',             // 资源关键词
    chanCat: ALL,          // 官方渠道分类筛选（CHANNEL_CATS）
    chanKw: ''             // 官方渠道关键词搜索
  };

  var wrap = null;   // .ky-wrap 根元素
  var body = null;   // .ky-body 容器

  /* ---------------------------------------------------------
   * 七、UI：数据筛选
   * --------------------------------------------------------- */

  /**
   * 按科目与关键词过滤书目。
   * @param {string} subject 科目（ALL 表示全部）
   * @param {string} kw 关键词
   * @returns {Array} 命中的书目数组
   */
  function filterBooks(subject, kw) {
    var k = String(kw || '').trim().toLowerCase();
    return BOOKS.filter(function (b) {
      if (subject !== ALL && b.subject !== subject) return false;
      if (!k) return true;
      var hay = (b.title + ' ' + b.author + ' ' + b.publisher + ' ' + b.edition + ' ' + b.note).toLowerCase();
      return hay.indexOf(k) >= 0;
    });
  }

  /**
   * 按科目与关键词过滤考点。
   * @param {string} subject 科目（ALL 表示全部）
   * @param {string} kw 关键词
   * @returns {Array} 命中的考点数组
   */
  function filterPoints(subject, kw) {
    var k = String(kw || '').trim().toLowerCase();
    return POINTS.filter(function (p) {
      if (subject !== ALL && p.subject !== subject) return false;
      if (!k) return true;
      var hay = (p.subject + ' ' + p.chapter + ' ' + p.point + ' ' + p.key).toLowerCase();
      return hay.indexOf(k) >= 0;
    });
  }

  /**
   * 把考点数组按「科目 → 章节」两级分组。
   * @param {Array} list 考点数组
   * @returns {Array} [{subject, chapters:[{chapter, items:[]}]}]
   */
  function groupPoints(list) {
    var out = [];
    var map = {};
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!map[p.subject]) {
        map[p.subject] = { subject: p.subject, chapters: [], cmap: {} };
        out.push(map[p.subject]);
      }
      var g = map[p.subject];
      if (!g.cmap[p.chapter]) {
        g.cmap[p.chapter] = { chapter: p.chapter, items: [] };
        g.chapters.push(g.cmap[p.chapter]);
      }
      g.cmap[p.chapter].items.push(p);
    }
    for (var j = 0; j < out.length; j++) delete out[j].cmap;
    return out;
  }

  /**
   * 按类型与关键词过滤开放课程与学术资源。
   * @param {string} type 资源类型（ALL 表示全部）
   * @param {string} kw 关键词
   * @returns {Array} 命中的资源数组
   */
  function filterResources(type, kw) {
    var k = String(kw || '').trim().toLowerCase();
    return RESOURCES.filter(function (r) {
      if (type !== ALL && r.type !== type) return false;
      if (!k) return true;
      var hay = (r.name + ' ' + r.platform + ' ' + r.subject + ' ' + r.note).toLowerCase();
      return hay.indexOf(k) >= 0;
    });
  }

  /**
   * 把官方渠道数组按 category 分组（按 CHANNEL_CATS 预设顺序排序）。
   * @param {Array} list 渠道数组
   * @returns {Array} [{category, items:[]}]
   */
  function groupChannelsByCat(list) {
    var out = [];
    var map = {};
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var cat = c.category || '其他';
      if (!map[cat]) {
        map[cat] = { category: cat, items: [] };
        out.push(map[cat]);
      }
      map[cat].items.push(c);
    }
    out.sort(function (a, b) {
      var ia = CHANNEL_CATS.indexOf(a.category);
      var ib = CHANNEL_CATS.indexOf(b.category);
      if (ia < 0) ia = 999;
      if (ib < 0) ib = 999;
      return ia - ib;
    });
    return out;
  }

  /* ---------------------------------------------------------
   * 八、UI：片段渲染
   * --------------------------------------------------------- */

  /**
   * 渲染一个字段（含“待核实”灰标）。
   * @param {string} label 字段名
   * @param {string} value 字段值
   * @returns {string} HTML
   */
  function fieldHtml(label, value) {
    var pending = isPending(value);
    return '<div class="ky-field' + (pending ? ' ky-pending' : '') + '">' +
      '<span class="ky-field-k">' + esc(label) + '</span>' +
      '<span class="ky-field-v">' + esc(value) +
      (pending ? '<i class="ky-badge-pending">待核实</i>' : '') + '</span></div>';
  }

  /**
   * 判断某内容是否已被收藏（按 type + refId 去重）。
   * @param {string} type 收藏类型
   * @param {string} refId 引用 id
   * @returns {boolean} 是否已收藏
   */
  function isFaved(type, refId) {
    var st = root.BioStore;
    if (!st || typeof st.getFavorites !== 'function') return false;
    var list = st.getFavorites() || [];
    refId = String(refId || '');
    for (var i = 0; i < list.length; i++) {
      if (list[i].type === type && String(list[i].refId) === refId) return true;
    }
    return false;
  }

  /**
   * 生成「⭐ 收藏」按钮（考研专区卡片通用，已收藏则显示「✅ 已收藏」并禁用）。
   * @param {string} type 收藏类型（此处固定 'kaoyan'）
   * @param {string} refId 引用 id（教材/考点/资源/渠道各自 id）
   * @param {string} title 标题
   * @param {string=} snippet 摘要
   * @param {string=} url 外链
   * @returns {string} HTML
   */
  function favBtnHtml(type, refId, title, snippet, url) {
    var on = isFaved(type, refId);
    return '<button class="ky-fav-btn' + (on ? ' ky-fav-on' : '') + '" type="button" ' +
      'data-ky-role="fav-add" data-fav-type="' + esc(type) + '" data-fav-ref="' + esc(refId) + '" ' +
      'data-fav-title="' + esc(title || '') + '" data-fav-snippet="' + esc(snippet || '') + '" ' +
      'data-fav-url="' + esc(url || '') + '">' + (on ? '✅ 已收藏' : '⭐ 收藏') + '</button>';
  }

  /**
   * 渲染「教材书目」分区。
   * @returns {string} HTML
   */
  function renderBooks() {
    var list = filterBooks(state.bookSubject, state.bookKw);
    var chips = '<div class="ky-chips">' +
      chipHtml('ky-sub', ALL, '全部', state.bookSubject === ALL) +
      BOOK_SUBJECTS.map(function (s) {
        return chipHtml('ky-sub', s, s, state.bookSubject === s);
      }).join('') + '</div>';

    var expandBtns = '<div class="ky-expand-row">' +
      '<button class="ky-mini" data-ky-role="expand-all" type="button">展开全部</button>' +
      '<button class="ky-mini" data-ky-role="collapse-all" type="button">折叠全部</button>' +
      '</div>';

    var search = '<div class="ky-search">' +
      '<input type="search" data-ky-role="bookkw" placeholder="搜索书名 / 作者 / 出版社" value="' + esc(state.bookKw) + '" />' +
      '<span class="ky-count">共 ' + list.length + ' 条</span></div>';

    if (!list.length) {
      return chips + search + emptyHtml('没有命中的教材条目', '试试更换科目或清空关键词。');
    }

    var groups = [];
    var gmap = {};
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (!gmap[b.subject]) { gmap[b.subject] = []; groups.push(b.subject); }
      gmap[b.subject].push(b);
    }

    var html = groups.map(function (s) {
      var items = gmap[s].map(function (b) {
        var flag = b.verify === true
          ? '<span class="ky-tag ky-tag-warn" title="存在未核实项，选购前请自行核对">含待核实项</span>'
          : '';
        return '<details class="ky-book">' +
          '<summary class="ky-book-sum">' +
          '<h4 class="ky-book-title">' + esc(b.title) + '</h4>' +
          '<div class="ky-tags">' +
          '<span class="ky-tag">' + esc(b.subject) + '</span>' +
          '<span class="ky-tag ky-tag-soft">' + esc(b.level) + '</span>' +
          '<span class="ky-tag ky-tag-soft">' + esc(b.tag) + '</span>' +
          flag +
          '</div>' +
          '<span class="ky-book-more" aria-hidden="true">点击查看详情</span>' +
          favBtnHtml('kaoyan', b.id, b.title, (b.author || '') + ' ' + (b.publisher || '') + ' ' + (b.edition || ''), '') +
          '</summary>' +
          '<div class="ky-fields">' +
          fieldHtml('作者', b.author) +
          fieldHtml('出版社', b.publisher) +
          fieldHtml('版次', b.edition) +
          '</div>' +
          '<p class="ky-note">' + esc(b.note) + '</p>' +
          '<p class="ky-note ky-note-dim">本站仅提供书目信息与正版购买线索，不提供教材正文与电子版；具体版本与价格请以出版社或正规书店公示为准。</p>' +
          '</details>';
      }).join('');
      return '<details class="ky-group" open><summary class="ky-group-h">' +
        esc(s) + '<span class="ky-count">' + gmap[s].length + ' 条</span></summary>' +
        '<div class="ky-book-grid">' + items + '</div></details>';
    }).join('');

    return chips + expandBtns + search + html;
  }

  /**
   * 渲染「考点体系」分区。
   * @returns {string} HTML
   */
  function renderPoints() {
    var list = filterPoints(state.pointSubject, state.pointKw);
    var chips = '<div class="ky-chips">' +
      chipHtml('ky-psub', ALL, '全部', state.pointSubject === ALL) +
      POINT_SUBJECTS.map(function (s) {
        return chipHtml('ky-psub', s, s, state.pointSubject === s);
      }).join('') + '</div>';

    var expandBtns = '<div class="ky-expand-row">' +
      '<button class="ky-mini" data-ky-role="expand-all" type="button">展开全部</button>' +
      '<button class="ky-mini" data-ky-role="collapse-all" type="button">折叠全部</button>' +
      '</div>';

    var search = '<div class="ky-search">' +
      '<input type="search" data-ky-role="pointkw" placeholder="搜索考点名称 / 核心要点" value="' + esc(state.pointKw) + '" />' +
      '<span class="ky-count">共 ' + list.length + ' 个考点</span></div>';

    if (!list.length) {
      return chips + search + emptyHtml('没有命中的考点', '试试更换科目或清空关键词。');
    }

    var groups = groupPoints(list);
    var html = groups.map(function (g) {
      var chapters = g.chapters.map(function (c) {
        var items = c.items.map(function (p) {
          var refId = 'kp:' + p.subject + '#' + p.chapter + '#' + p.point;
          return '<li class="ky-point">' +
            '<div class="ky-point-h"><b>' + esc(p.point) + '</b>' +
            '<span class="ky-point-acts">' +
            '<button class="ky-mini" data-ky-role="ask" data-ky-text="' + esc(p.subject + ' ' + p.point) + '">问智能体</button>' +
            favBtnHtml('kaoyan', refId, p.subject + ' · ' + p.chapter + ' · ' + p.point, p.key, '') +
            '</span></div>' +
            '<p class="ky-key">' + esc(p.key) + '</p>' +
            '</li>';
        }).join('');
        return '<details class="ky-chapter"><summary class="ky-chapter-h">' +
          esc(c.chapter) + '<span class="ky-count">' + c.items.length + '</span></summary>' +
          '<ul class="ky-point-list">' + items + '</ul></details>';
      }).join('');
      return '<details class="ky-group" open><summary class="ky-group-h">' +
        esc(g.subject) + '<span class="ky-count">' + countOf(g) + ' 个考点</span></summary>' +
        chapters + '</details>';
    }).join('');

    return chips + expandBtns + search + html;
  }

  /**
   * 统计某科目分组下的考点总数。
   * @param {Object} g 科目分组对象
   * @returns {number} 考点数
   */
  function countOf(g) {
    var n = 0;
    for (var i = 0; i < g.chapters.length; i++) n += g.chapters[i].items.length;
    return n;
  }

  /**
   * 渲染「官方渠道 + 免责声明」分区（按分类筛选与分组）。
   * @returns {string} HTML
   */
  function renderChannels() {
    var k = String(state.chanKw || '').trim().toLowerCase();
    var list = CHANNELS.filter(function (c) {
      if (state.chanCat !== ALL && c.category !== state.chanCat) return false;
      if (!k) return true;
      var hay = (c.name + ' ' + (c.use || '') + ' ' + (c.note || '') + ' ' + (c.url || '')).toLowerCase();
      return hay.indexOf(k) >= 0;
    });
    var catChips = '<div class="ky-chips ky-chan-cat ky-ccat">' +
      chipHtml('ky-ccat', ALL, '全部', state.chanCat === ALL) +
      CHANNEL_CATS.map(function (s) {
        return chipHtml('ky-ccat', s, s, state.chanCat === s);
      }).join('') + '</div>';

    var search = '<div class="ky-search">' +
      '<input type="search" data-ky-role="chankw" placeholder="搜索渠道名称 / 可获取内容 / 备注" value="' + esc(state.chanKw) + '" />' +
      '<span class="ky-count">共 ' + list.length + ' 条</span></div>';

    if (!list.length) {
      return catChips + search + emptyHtml('没有命中的官方渠道', '试试更换分类或清空关键词。');
    }

    var groups = groupChannelsByCat(list);
    var groupsHtml = groups.map(function (g) {
      var items = g.items.map(function (c) {
        var link = c.url
          ? '<a class="ky-link" href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">' + esc(c.url) + '</a>'
          : '<span class="ky-link ky-link-none">请自行检索官方主页</span>';
        return '<article class="ky-channel">' +
          '<h4 class="ky-channel-t">' + esc(c.name) + '</h4>' +
          '<p class="ky-channel-use"><span class="ky-field-k">可获取</span>' + esc(c.use) + '</p>' +
          '<p class="ky-channel-note">' + esc(c.note) + '</p>' +
          link +
          favBtnHtml('kaoyan', c.id, c.name, (c.use || '') + ' ' + (c.note || ''), c.url || '') +
          '</article>';
      }).join('');
      return '<details class="ky-chan-cat-grp" open><summary class="ky-chan-cat-h">' +
        esc(g.category) + '<span class="ky-count">' + g.items.length + ' 条</span></summary>' +
        '<div class="ky-channel-grid">' + items + '</div></details>';
    }).join('');

    return catChips + search + groupsHtml +
      '<div class="ky-banner ky-banner-soft"><b>提示</b>' + esc(DISCLAIMERS.NOTE) + '</div>' +
      '<div class="ky-banner"><b>原创声明与版权说明（D1）</b>' + esc(DISCLAIMERS.D1) + '</div>' +
      '<div class="ky-banner ky-banner-soft"><b>单题内联声明（D3）</b>' + esc(DISCLAIMERS.D3) + '</div>';
  }

  /**
   * 渲染「开放课程与学术资源」分区（第 4 个 tab）。
   * @returns {string} HTML
   */
  function renderResources() {
    var list = filterResources(state.resType, state.resKw);
    var chips = '<div class="ky-chips ky-rtype">' +
      chipHtml('ky-rtype', ALL, '全部', state.resType === ALL) +
      RESOURCE_TYPES.map(function (s) {
        return chipHtml('ky-rtype', s, s, state.resType === s);
      }).join('') + '</div>';

    var search = '<div class="ky-search">' +
      '<input type="search" data-ky-role="reskw" placeholder="搜索课程 / 平台 / 学科 / 备注" value="' + esc(state.resKw) + '" />' +
      '<span class="ky-count">共 ' + list.length + ' 条</span></div>';

    if (!list.length) {
      return chips + search + emptyHtml('没有命中的资源', '试试更换类型或清空关键词。');
    }

    var html = list.map(function (r) {
      var visit = r.url
        ? '<a class="ky-res-visit" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">访问官网 ›</a>'
        : '<span class="ky-res-visit ky-link-none">请自行检索官方主页</span>';
      return '<article class="ky-res">' +
        '<div class="ky-res-top">' +
        '<h4 class="ky-res-t">' + esc(r.name) + '</h4>' +
        '<span class="ky-tag ky-tag-soft">' + esc(r.platform) + '</span>' +
        '<span class="ky-tag ky-tag-soft">' + esc(r.type) + '</span>' +
        '<span class="ky-tag ky-tag-soft">' + esc(r.subject) + '</span>' +
        '</div>' +
        '<p class="ky-res-note">' + esc(r.note) + '</p>' +
        visit +
        favBtnHtml('kaoyan', r.id, r.name, (r.platform || '') + ' ' + (r.note || ''), r.url || '') +
        '</article>';
    }).join('');

    return chips + search + '<div class="ky-res-grid">' + html + '</div>';
  }

  /**
   * 渲染一个筛选 chip。
   * @param {string} role data-ky-role 值
   * @param {string} value 科目值
   * @param {string} text 显示文本
   * @param {boolean} active 是否选中
   * @returns {string} HTML
   */
  function chipHtml(role, value, text, active) {
    return '<button class="chip' + (active ? ' active' : '') + '" data-ky-role="' + role +
      '" data-ky-value="' + esc(value) + '">' + esc(text) + '</button>';
  }

  /**
   * 渲染空状态（沿用 .empty 结构）。
   * @param {string} title 标题
   * @param {string} desc 描述
   * @returns {string} HTML
   */
  function emptyHtml(title, desc) {
    return '<div class="empty"><div class="empty-art">🔍</div>' +
      '<div class="empty-title">' + esc(title) + '</div>' +
      '<div class="empty-desc">' + esc(desc) + '</div></div>';
  }

  /**
   * 渲染分区主体（按当前 tab）。
   * @returns {string} HTML
   */
  function renderBody() {
    if (state.tab === 'points') return renderPoints();
    if (state.tab === 'channels') return renderChannels();
    if (state.tab === 'resources') return renderResources();
    return renderBooks();
  }

  /**
   * 重绘分区主体（保留搜索框焦点与输入内容）。
   * @returns {void}
   */
  function rerenderBody() {
    if (!body) return;
    var active = body.ownerDocument && body.ownerDocument.activeElement;
    var role = active ? active.getAttribute('data-ky-role') : null;
    var caret = role ? active.selectionStart : 0;
    body.innerHTML = renderBody();
    if (role) {
      var next = body.querySelector('[data-ky-role="' + role + '"]');
      if (next) {
        next.focus();
        try { next.setSelectionRange(caret, caret); } catch (e) { /* 部分浏览器不支持 */ }
      }
    }
  }

  /* ---------------------------------------------------------
   * 九、UI：骨架与事件
   * --------------------------------------------------------- */

  /**
   * 构建整个考研专区的 DOM 骨架。
   * @returns {string} HTML
   */
  function skeletonHtml() {
    return '<div class="ky-head">' +
      '<div>' +
      '<h3 class="ky-title">考研专区</h3>' +
      '<p class="ky-sub">教材书目 · 考点体系 · 官方渠道 · 开放资源。共 ' + BOOKS.length +
      ' 条权威教材书目、' + POINTS.length + ' 个归纳考点、' + CHANNELS.length + ' 条官方渠道、' +
      RESOURCES.length + ' 个开放课程与学术资源。</p>' +
      '</div>' +
      '<div class="ky-head-actions">' +
      '<button class="btn btn-soft" data-ky-role="goquiz">去题库做原创模拟题 ›</button>' +
      '</div></div>' +
      '<div class="ky-banner ky-banner-top"><b>免责声明</b>' + esc(DISCLAIMERS.D2) + '</div>' +
      '<div class="ky-tabs">' +
      '<button class="chip' + (state.tab === 'books' ? ' active' : '') + '" data-ky-role="tab" data-ky-value="books">官方教材 / 参考书目</button>' +
      '<button class="chip' + (state.tab === 'points' ? ' active' : '') + '" data-ky-role="tab" data-ky-value="points">考纲考点体系</button>' +
      '<button class="chip' + (state.tab === 'channels' ? ' active' : '') + '" data-ky-role="tab" data-ky-value="channels">官方渠道与声明</button>' +
      '<button class="chip' + (state.tab === 'resources' ? ' active' : '') + '" data-ky-role="tab" data-ky-value="resources">开放课程与学术资源</button>' +
      '</div>' +
      '<div class="ky-body">' + renderBody() + '</div>';
  }

  /**
   * 绑定事件（一次性委托，幂等）。
   * @returns {void}
   */
  function bindEvents() {
    if (!wrap) return;

    function toggleDetails(open) {
      if (!body) return;
      var ds = body.querySelectorAll('details.ky-group, details.ky-chapter');
      for (var i = 0; i < ds.length; i++) ds[i].open = open;
    }

    wrap.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== wrap && !t.getAttribute('data-ky-role')) t = t.parentNode;
      if (!t || t === wrap) return;
      var role = t.getAttribute('data-ky-role');
      var value = t.getAttribute('data-ky-value');

      if (role === 'tab') {
        state.tab = value;
        Array.prototype.forEach.call(wrap.querySelectorAll('[data-ky-role="tab"]'), function (b) {
          b.classList.toggle('active', b.getAttribute('data-ky-value') === value);
        });
        rerenderBody();
        return;
      }
      if (role === 'ky-sub') {
        state.bookSubject = value;
        rerenderBody();
        return;
      }
      if (role === 'ky-psub') {
        state.pointSubject = value;
        rerenderBody();
        return;
      }
      if (role === 'ky-rtype') {
        state.resType = value;
        rerenderBody();
        return;
      }
      if (role === 'ky-ccat') {
        state.chanCat = value;
        rerenderBody();
        return;
      }
      if (role === 'ask') {
        var text = t.getAttribute('data-ky-text') || '';
        if (root.BioApp && typeof root.BioApp.openChatWith === 'function') {
          root.BioApp.openChatWith(text + ' 的考查要点是什么？请给出结构化讲解。');
        }
        return;
      }
      if (role === 'expand-all') { toggleDetails(true); return; }
      if (role === 'collapse-all') { toggleDetails(false); return; }
      if (role === 'fav-add') {
        ev.preventDefault();
        ev.stopPropagation();
        var fbtn = t.closest ? t.closest('[data-ky-role="fav-add"]') : null;
        if (!fbtn) return;
        var ft = fbtn.getAttribute('data-fav-type');
        var fref = fbtn.getAttribute('data-fav-ref');
        var ftitle = fbtn.getAttribute('data-fav-title') || '';
        var fsnip = fbtn.getAttribute('data-fav-snippet') || '';
        var furl = fbtn.getAttribute('data-fav-url') || '';
        if (root.BioNotes && typeof root.BioNotes.addFav === 'function') {
          root.BioNotes.addFav(ft, fref, ftitle, fsnip, furl);
          fbtn.classList.add('ky-fav-on');
          fbtn.setAttribute('disabled', 'disabled');
          fbtn.textContent = '✅ 已收藏';
        } else if (root.BioUI && root.BioUI.tip) {
          root.BioUI.tip('收藏模块未加载', 'warn');
        }
        return;
      }
      if (role === 'goquiz') {
        if (root.BioApp && typeof root.BioApp.go === 'function') root.BioApp.go('learning', 'quiz');
        else if (root.location) root.location.hash = '#learning/quiz';
      }
    });

    wrap.addEventListener('input', function (ev) {
      var t = ev.target;
      var role = t && t.getAttribute ? t.getAttribute('data-ky-role') : null;
      if (role === 'bookkw') { state.bookKw = t.value || ''; rerenderBody(); return; }
      if (role === 'pointkw') { state.pointKw = t.value || ''; rerenderBody(); }
      if (role === 'reskw') { state.resKw = t.value || ''; rerenderBody(); }
      if (role === 'chankw') { state.chanKw = t.value || ''; rerenderBody(); }
    });
  }

  /* ---------------------------------------------------------
   * 十、对外 API
   * --------------------------------------------------------- */

  /**
   * 初始化考研专区（幂等）。
   * @param {HTMLElement=} container 容器（#learning-kaoyan 面板或其内部 #kaoyanRoot）
   * @returns {void}
   */
  function init(container) {
    var host = container || (root.document ? root.document.getElementById('learning-kaoyan') : null);
    if (!host) return;
    var target = (root.document && root.document.getElementById('kaoyanRoot')) || host;
    if (state.inited && wrap && target === wrap.parentNode) return;

    target.innerHTML = '';
    var node = root.document.createElement('div');
    node.className = 'ky-wrap';
    node.innerHTML = skeletonHtml();
    target.appendChild(node);
    wrap = node;
    body = node.querySelector('.ky-body');
    state.inited = true;
    bindEvents();
  }

  /**
   * 刷新（重新渲染分区主体）。
   * @returns {void}
   */
  function refresh() {
    if (!state.inited) return;
    rerenderBody();
  }

  /**
   * 主题切换回调（配色全部由 CSS 变量驱动，无需重绘）。
   * @returns {void}
   */
  function onThemeChange() { /* 无需处理：样式全部走 tokens.css 的 CSS 变量 */ }

  /**
   * 统计数据规模。
   * @returns {Object} {books, points, channels, resources, bookSubjects, pointSubjects, resourceTypes, channelCats}
   */
  function size() {
    return {
      books: BOOKS.length,
      points: POINTS.length,
      channels: CHANNELS.length,
      resources: RESOURCES.length,
      bookSubjects: BOOK_SUBJECTS.length,
      pointSubjects: POINT_SUBJECTS.length,
      resourceTypes: RESOURCE_TYPES.length,
      channelCats: CHANNEL_CATS.length
    };
  }

  root.BioKaoyan = {
    init: init,
    refresh: refresh,
    onThemeChange: onThemeChange,
    size: size,
    /* ---- 数据（PRD 命名与本模块命名同时导出，保持向后兼容） ---- */
    BOOKS: BOOKS,
    POINTS: POINTS,
    CHANNELS: CHANNELS,
    RESOURCES: RESOURCES,
    DISCLAIMERS: DISCLAIMERS,
    TEXTBOOKS: BOOKS,
    SYLLABUS: POINTS,
    OFFICIAL_CHANNELS: CHANNELS,
    OPEN_RESOURCES: RESOURCES,
    DISCLAIMER: DISCLAIMERS,
    BOOK_SUBJECTS: BOOK_SUBJECTS,
    POINT_SUBJECTS: POINT_SUBJECTS,
    RESOURCE_TYPES: RESOURCE_TYPES,
    RESOURCE_SUBJECTS: RESOURCE_SUBJECTS,
    CHANNEL_CATS: CHANNEL_CATS,
    /* ---- 查询辅助 ---- */
    filterBooks: filterBooks,
    filterPoints: filterPoints,
    groupPoints: groupPoints,
    filterResources: filterResources,
    groupChannelsByCat: groupChannelsByCat,
    renderResources: renderResources
  };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
