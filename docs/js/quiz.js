/* ============================================================
 * js/quiz.js —— 自测 / 测验 + 错题本
 * ------------------------------------------------------------
 * 全局导出：window.BioQuiz
 *
 * 契约（对齐《设计-v2-增量升级.md》§3.1 / T05-5.2 / 5.3）：
 *   · init(container)     首次进入 learning/quiz 时调用一次
 *   · start(cat, count, opts)   从本地题库按分类/题型/难度抽题开考（不调用任何 AI 接口）
 *   · submit(idx, picked) 作答并即时判定，返回是否答对
 *   · finish()            交卷：写 quiz.records，返回记录对象
 *   · refresh()           每次切回子标签时调用
 *
 * 数据流：BioKB.getQuizBank（题库）→ BioStore.addWrong / removeWrong（错题本）
 *        → BioStore.addQuizRecord（答题记录，供 report.js 统计）
 * 依赖：BioKB / BioStore / BioUI（运行时延迟取用，避免加载顺序问题）
 * ============================================================ */
(function (root) {
  'use strict';

  var doc = root.document;

  /**
   * 取 BioStore。
   * @returns {Object|null} 存储模块
   */
  function S() { return root.BioStore || null; }

  /**
   * 取 BioUI。
   * @returns {Object|null} UI 模块
   */
  function U() { return root.BioUI || null; }

  /**
   * 取 BioKB。
   * @returns {Object|null} 知识库模块
   */
  function K() { return root.BioKB || null; }

  /** 可选题量 */
  var COUNTS = [5, 10, 20, 30];
  /** 错题本筛选的「全部」值 */
  var ALL = '__all__';
  /** 题型下拉的「全部」值（按模拟卷配比混合出题） */
  var TYPE_ALL = '';
  /** 难度下拉的「全部」值 */
  var DIFF_ALL = '';

  /* ---------------------------------------------------------
   * 一、模块状态
   * --------------------------------------------------------- */
  var state = {
    container: null,   // 根容器（#quizRoot）
    bar: null,         // 工具栏节点
    stage: null,       // 配置 / 答题 / 成绩卡 容器
    wrongWrap: null,   // 错题本列表容器
    mode: 'config',    // 'config' | 'running' | 'result'
    questions: [],     // 当前试卷
    answers: [],       // 每题 {picked:number, ok:boolean}
    idx: 0,            // 当前题号
    startedAt: 0,      // 开考时间戳
    cat: '',           // 当前试卷分类（'' = 综合）
    qtype: TYPE_ALL,   // 当前题型（'' = 全部题型/混合模拟卷）
    qdiff: DIFF_ALL,   // 当前难度（'' = 全部难度）
    count: 10,         // 题量
    lastRecord: null,  // 最近一次成绩
    wrongFilter: ALL,  // 错题本分类筛选
    wrongMode: false,  // 本次是否为「只练错题」
    multiPick: [],     // 多选题当前勾选的下标
    selfRate: {}       // 主观题自评：题号 → 'ok' | 'mid' | 'no'
  };

  /* ---------------------------------------------------------
   * 二、小工具
   * --------------------------------------------------------- */

  /**
   * HTML 转义（优先复用 BioUI.escapeHtml）。
   * @param {*} s 输入
   * @returns {string} 转义后字符串
   */
  function esc(s) {
    if (U() && typeof U().escapeHtml === 'function') return U().escapeHtml(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /**
   * 轻提示。
   * @param {string} text 文案
   * @param {string=} type 类型
   * @param {number=} ms 停留毫秒
   */
  function tip(text, type, ms) {
    if (U() && typeof U().toast === 'function') U().toast(text, type || 'info', ms);
  }

  /**
   * 取 13 个分类。
   * @returns {Array<Object>} 分类列表
   */
  function cats() {
    var kb = K();
    if (!kb || typeof kb.getCats !== 'function') return [];
    return kb.getCats() || [];
  }

  /**
   * 取题型元数据；知识库未升级时回退为「单选」。
   * @returns {Array<Object>} [{id,name,short,objective,desc}]
   */
  function qtypes() {
    var kb = K();
    if (kb && typeof kb.getQuizTypes === 'function') {
      var t = kb.getQuizTypes();
      if (t && t.length) return t;
    }
    return [{ id: 'single', name: '单项选择题', short: '单选', objective: true, desc: '' }];
  }

  /**
   * 取难度列表；知识库未升级时回退为空。
   * @returns {Array<string>} 难度数组
   */
  function qdiffs() {
    var kb = K();
    if (kb && typeof kb.getQuizDifficulties === 'function') {
      var d = kb.getQuizDifficulties();
      if (d && d.length) return d;
    }
    return [];
  }

  /**
   * 题型 id → 题干前缀标签（如「【多选】」）。
   * @param {Object} q 题目
   * @returns {string} 前缀文本
   */
  function typeTag(q) {
    if (!q || !q.type) return '';
    var list = qtypes();
    for (var i = 0; i < list.length; i++) if (list[i].id === q.type) return '【' + list[i].short + '】';
    return '';
  }

  /**
   * 判断题型是否为客观题（可自动判分）。
   * @param {Object} q 题目
   * @returns {boolean} true 表示可自动判分
   */
  function isObjective(q) {
    var list = qtypes();
    for (var i = 0; i < list.length; i++) if (list[i].id === q.type) return !!list[i].objective;
    return true;
  }

  /**
   * 正确答案的可读文本（按题型渲染）。
   * @param {Object} q 题目
   * @returns {string} 答案文本
   */
  function answerText(q) {
    if (!q) return '';
    if (q.type === 'multi') {
      return (q.answer || []).map(function (i) { return optAt(q.options, i); }).join('、') || '（缺失）';
    }
    if (q.type === 'fill') {
      return (q.answer || []).map(function (s, i) { return '(' + (i + 1) + ') ' + s; }).join('；') || '（缺失）';
    }
    if (!isObjective(q)) return String(q.reference || '') || '（暂无参考答案）';
    return optAt(q.options, q.answer);
  }

  /**
   * 用户作答的可读文本（按题型渲染）。
   * @param {Object} q 题目
   * @param {*} res 作答
   * @returns {string} 作答文本
   */
  function respText(q, res) {
    if (!q) return '（未作答）';
    if (q.type === 'multi') {
      var arr = Array.isArray(res) ? res : [];
      if (!arr.length) return '（未作答）';
      return arr.map(function (i) { return optAt(q.options, i); }).join('、');
    }
    if (q.type === 'fill') {
      var fs = Array.isArray(res) ? res : [];
      if (!fs.length) return '（未作答）';
      return fs.map(function (s, i) { return '(' + (i + 1) + ') ' + (String(s || '').trim() || '空'); }).join('；');
    }
    if (!isObjective(q)) {
      var t = Array.isArray(res) ? String(res[0] || '') : String(res || '');
      var tt = t.trim();
      if (!tt) return '（未作答）';
      return tt.length > 60 ? tt.slice(0, 60) + '…' : tt;
    }
    return optAt(q.options, res);
  }

  /**
   * 分类 id → 分类名。
   * @param {string} id 分类 id
   * @returns {string} 分类名
   */
  function catName(id) {
    if (!id) return '综合';
    var list = cats();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i].name || list[i].short || id;
    }
    return id;
  }

  /**
   * 生成稳定的错题 key（同一知识点跨场次去重）。
   * @param {Object} item 题目
   * @returns {string} key
   */
  function wrongKey(item) {
    return 'kb:' + String((item && (item.sourceId || item.id)) || 'unknown');
  }

  /**
   * 正确率百分比（整数）。
   * @param {number} c 正确数
   * @param {number} t 总数
   * @returns {number} 百分比
   */
  function pct(c, t) {
    var total = Number(t) || 0;
    return total ? Math.round((Number(c) || 0) / total * 100) : 0;
  }

  /**
   * 时长格式化。
   * @param {number} ms 毫秒
   * @returns {string} 易读时长
   */
  function durText(ms) {
    if (U() && typeof U().formatDuration === 'function') return U().formatDuration(ms);
    var s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    var sec = s % 60;
    return Math.floor(s / 60) + '′' + (sec < 10 ? '0' : '') + sec + '″';
  }

  /**
   * 取选项文本（下标容错）。
   * @param {Array<string>} options 选项数组
   * @param {number} idx 下标
   * @returns {string} 选项文本
   */
  function optAt(options, idx) {
    var i = Number(idx);
    if (isNaN(i) || i < 0) return '（未作答）';
    return (options && options[i]) ? options[i] : '（未作答）';
  }

  /* ---------------------------------------------------------
   * 二·B9、原创标签与免责展示
   * ---------------------------------------------------------
   * 纯展示增量：只读取题目字段并输出 HTML，不参与任何判分 / 筛选 / 组卷逻辑，
   * 因此 start / submit / finish / 错题本 / 导出等既有行为完全不变。
   * 版权红线：全部文案只允许「非历年真题」这类否定式表述；本文件内任何位置
   *           都不得出现把本站题目描述为历年考试原题（含其复制、改编或各类
   *           转述版本）的正面表述，相关字样一律禁止写入。
   * --------------------------------------------------------- */

  /** kaoyan.js 未加载时的 D1 降级文案（与 PRD §3.4 D1 等价，纯否定式表述） */
  var D1_FALLBACK = '本题库全部题目均为依据公开考研大纲与学科知识体系原创编写的模拟题与练习题，' +
    '非历年真题，也不含任何历史年度的考试原题。历史年度的考试原题受版权保护，' +
    '请通过中国研究生招生信息网（研招网）与目标院校研究生院官网等官方渠道获取。';

  /** kaoyan.js 未加载时的 D3 降级文案（与 PRD §3.4 D3 等价） */
  var D3_FALLBACK = '本题为原创模拟题（依据考纲） · 非历年真题';

  /**
   * 取免责文案（优先取 js/kaoyan.js 的 DISCLAIMERS，未加载时降级为等价中文）。
   * @param {string} key 'D1' | 'D3'
   * @param {string} fallback 降级文案
   * @returns {string} 文案（永远返回字符串，不会为 null）
   */
  function disclaimer(key, fallback) {
    var ky = root.BioKaoyan;
    var box = (ky && ky.DISCLAIMERS) ? ky.DISCLAIMERS : null;
    var text = box ? box[key] : '';
    return String(text || fallback || '');
  }

  /**
   * 题库页顶部 D1 免责横幅（配置态 / 答题态 / 成绩态 / 错题模式共用同一渲染逻辑）。
   * @returns {string} 横幅 HTML
   */
  function bannerHtml() {
    return '<div class="qz-banner" id="quizDisclaimer" role="note" aria-label="原创声明与版权说明">' +
      '<b>原创声明与版权说明</b>' +
      '<span>' + esc(disclaimer('D1', D1_FALLBACK)) + '</span>' +
      '</div>';
  }

  /**
   * 题目卡上的原创标签：source（原创标注）+ 科目 + 考点 + 子题型。
   * 全部字段缺省安全：老题没有这些字段时不渲染对应 chip，也不会报错。
   * @param {Object} q 题目
   * @returns {string} chip 组 HTML；无任何可展示内容时返回空串
   */
  function chipsHtml(q) {
    if (!q) return '';
    var out = [];
    var src = String(q.source || '');
    var subject = String(q.subject || '');
    /* 考点名优先取 B5 的 syllabus，缺失时回退到既有 point（不改变 point 本身） */
    var point = String(q.syllabus || q.point || '');
    var subtype = String(q.subtype || '');
    if (src) out.push('<span class="qz-chip qz-chip-src">' + esc(src) + '</span>');
    if (subject) out.push('<span class="qz-chip qz-chip-sub">' + esc(subject) + '</span>');
    if (point) out.push('<span class="qz-chip qz-chip-point">考点：' + esc(point) + '</span>');
    if (subtype) out.push('<span class="qz-chip">' + esc(subtype) + '</span>');
    if (!out.length) return '';
    return '<div class="qz-chips">' + out.join('') + '</div>';
  }

  /**
   * 单题内联短免责（D3），渲染在题目卡 / 解析区附近的小字。
   * @returns {string} 小字 HTML
   */
  function noteHtml() {
    return '<div class="qz-note">' + esc(disclaimer('D3', D3_FALLBACK)) + '</div>';
  }

  /* ---------------------------------------------------------
   * 三、骨架（只建一次，避免输入控件状态丢失）
   * --------------------------------------------------------- */

  /**
   * 构建面板骨架：工具栏 + 舞台 + 错题本。
   * @returns {boolean} 是否成功
   */
  function buildShell() {
    if (!state.container) return false;
    state.container.innerHTML =
      /* B9：题库页顶部 D1 免责横幅（一次渲染，配置/答题/成绩/错题各态常驻） */
      bannerHtml() +
      '<div class="lrn-bar" id="quizBar"></div>' +
      '<div id="quizStage"></div>' +
      '<div class="lrn-sec" id="quizWrongSec">' +
      '<div class="lrn-row lrn-between" style="margin-bottom:var(--sp-3)">' +
      '<h3 class="lrn-title" style="margin:0">错题本</h3>' +
      '<select class="lrn-select" id="quizWrongFilter" aria-label="错题本分类筛选"></select>' +
      '</div>' +
      '<div id="quizWrongBox"></div>' +
      '</div>';
    state.bar = doc.getElementById('quizBar');
    state.stage = doc.getElementById('quizStage');
    state.wrongWrap = doc.getElementById('quizWrongBox');
    renderBar();
    bindBar();
    bindWrongBook();
    var wf = doc.getElementById('quizWrongFilter');
    if (wf) {
      wf.addEventListener('change', function () {
        state.wrongFilter = wf.value || ALL;
        renderWrongBook();
      });
    }
    return true;
  }

  /**
   * 渲染工具栏（分类 / 题量 / 开始 / 只练错题 / 导出）。
   * @returns {void}
   */
  function renderBar() {
    if (!state.bar) return;
    var opts = ['<option value="">全部分类（综合）</option>'];
    cats().forEach(function (c) {
      opts.push('<option value="' + esc(c.id) + '">' + esc((c.icon ? c.icon + ' ' : '') + c.name) + '</option>');
    });
    /* 题型下拉：'' = 全部题型（按配比混合的模拟卷） */
    var tOpts = ['<option value="' + TYPE_ALL + '">全部题型（混合模拟卷）</option>'];
    qtypes().forEach(function (t) {
      tOpts.push('<option value="' + esc(t.id) + '">' + esc(t.name) + (t.objective ? '' : '（主观·自评）') + '</option>');
    });
    /* 难度下拉 */
    var dOpts = ['<option value="' + DIFF_ALL + '">全部难度</option>'];
    qdiffs().forEach(function (d) { dOpts.push('<option value="' + esc(d) + '">' + esc(d) + '</option>'); });

    var segs = COUNTS.map(function (n) {
      return '<button type="button" data-count="' + n + '" class="' + (n === state.count ? 'active' : '') + '">' + n + ' 题</button>';
    }).join('');
    state.bar.innerHTML =
      '<span class="lrn-label">分类</span>' +
      '<select class="lrn-select" id="quizCat" aria-label="测验分类">' + opts.join('') + '</select>' +
      '<span class="lrn-label" style="margin-left:var(--sp-3)">题型</span>' +
      '<select class="lrn-select" id="quizType" aria-label="测验题型">' + tOpts.join('') + '</select>' +
      '<span class="lrn-label" style="margin-left:var(--sp-3)">难度</span>' +
      '<select class="lrn-select" id="quizDiff" aria-label="测验难度">' + dOpts.join('') + '</select>' +
      '<span class="lrn-label" style="margin-left:var(--sp-3)">题量</span>' +
      '<span class="lrn-seg" id="quizCountSeg" role="group" aria-label="题量选择">' + segs + '</span>' +
      '<span class="lrn-grow"></span>' +
      '<button type="button" class="btn btn-primary" id="quizStartBtn">开始测验</button>' +
      '<button type="button" class="btn btn-soft" id="quizWrongBtn">只练错题</button>' +
      '<button type="button" class="lrn-btn-mini" id="quizExportBtn">导出记录</button>';
    var sel = doc.getElementById('quizCat');
    if (sel) sel.value = state.cat;
    var tSel = doc.getElementById('quizType');
    if (tSel) tSel.value = state.qtype;
    var dSel = doc.getElementById('quizDiff');
    if (dSel) dSel.value = state.qdiff;
  }

  /**
   * 绑定工具栏事件（事件委托）。
   * @returns {void}
   */
  function bindBar() {
    if (!state.bar || state.bar.dataset.bound === '1') return;
    state.bar.dataset.bound = '1';
    state.bar.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var segBtn = t.closest ? t.closest('#quizCountSeg button') : null;
      if (segBtn) {
        state.count = Number(segBtn.getAttribute('data-count')) || 10;
        var all = state.bar.querySelectorAll('#quizCountSeg button');
        for (var i = 0; i < all.length; i++) all[i].classList.toggle('active', all[i] === segBtn);
        return;
      }
      if (t.id === 'quizStartBtn') {
        var sel = doc.getElementById('quizCat');
        var ts = doc.getElementById('quizType');
        var ds = doc.getElementById('quizDiff');
        state.qtype = ts ? ts.value : TYPE_ALL;
        state.qdiff = ds ? ds.value : DIFF_ALL;
        start(sel ? sel.value : '', state.count, { type: state.qtype, difficulty: state.qdiff });
        return;
      }
      if (t.id === 'quizWrongBtn') { startWrong(state.count); return; }
      if (t.id === 'quizExportBtn') { exportRecords(); }
    });
  }

  /**
   * 刷新错题本分类下拉（保持当前选中）。
   * @returns {void}
   */
  function renderWrongFilter() {
    var wf = doc.getElementById('quizWrongFilter');
    if (!wf) return;
    var st = S();
    var book = st ? st.getWrongBook() : [];
    var used = {};
    var opts = ['<option value="' + ALL + '">全部分类（' + book.length + '）</option>'];
    book.forEach(function (w) {
      if (!w.category || used[w.category]) return;
      used[w.category] = true;
      var n = book.filter(function (x) { return x.category === w.category; }).length;
      opts.push('<option value="' + esc(w.category) + '">' + esc(catName(w.category)) + '（' + n + '）</option>');
    });
    wf.innerHTML = opts.join('');
    wf.value = state.wrongFilter;
    if (!wf.value) { wf.value = ALL; state.wrongFilter = ALL; }
  }

  /* ---------------------------------------------------------
   * 四、配置态 / 答题态 / 成绩态
   * --------------------------------------------------------- */

  /**
   * 渲染「出题配置」卡片。
   * @returns {void}
   */
  function renderConfig() {
    if (!state.stage) return;
    var kb = K();
    var bankSize = 0;
    if (kb && typeof kb.getQuizBank === 'function') {
      try { bankSize = kb.getQuizBank(null, 9999).length; } catch (e) { bankSize = 0; }
    }
    var st = S();
    var records = st ? st.getQuizRecords() : [];
    var wrongCount = st ? st.getWrongBook().length : 0;
    var totalQ = 0;
    var totalC = 0;
    records.forEach(function (r) { totalQ += Number(r.total) || 0; totalC += Number(r.correct) || 0; });

    state.stage.innerHTML =
      '<div class="lrn-card">' +
      '<h3 class="lrn-title">开始一场自测</h3>' +
      '<p class="lrn-body" style="margin-bottom:var(--sp-3)">' +
      '题目全部来自本地知识库（共 <b>' + bankSize + '</b> 道），全程离线、不调用任何 AI 接口。' +
      '选择分类与题量后点「开始测验」，或点「只练错题」复习错题本。' +
      '</p>' +
      '<div class="lrn-stats">' +
      '<div class="lrn-stat"><b>' + records.length + '</b><span>累计测验场次</span></div>' +
      '<div class="lrn-stat"><b>' + pct(totalC, totalQ) + '%</b><span>历史正确率</span></div>' +
      '<div class="lrn-stat"><b>' + totalQ + '</b><span>累计答题数</span></div>' +
      '<div class="lrn-stat"><b>' + wrongCount + '</b><span>错题本待复习</span></div>' +
      '</div></div>';
  }

  /**
   * 按题型渲染作答区（单选 / 多选 / 填空 / 名解 / 简答 / 论述）。
   * @param {Object} q 题目
   * @param {Object} answered 该题已有作答记录（未作答传 null）
   * @returns {string} 作答区 HTML
   */
  function renderBody(q, answered) {
    var dis = answered ? ' disabled' : '';
    var i;
    /* 单选：点击选项即判定 */
    if (q.type === 'single') {
      return '<div class="lrn-opts" id="quizOpts">' + (q.options || []).map(function (o, k) {
        var cls = 'lrn-opt';
        if (answered) {
          if (k === Number(q.answer)) cls += ' right';
          else if (k === Number(answered.response)) cls += ' wrong';
        }
        return '<button type="button" class="' + cls + '" data-opt="' + k + '"' + dis + '>' + esc(o) + '</button>';
      }).join('') + '</div>';
    }
    /* 多选：复选，需点「提交本题」 */
    if (q.type === 'multi') {
      var ansArr = Array.isArray(q.answer) ? q.answer : [];
      return '<div class="lrn-opts" id="quizOpts">' + (q.options || []).map(function (o, k) {
        var cls = 'lrn-opt multi';
        var isAns = ansArr.indexOf(k) >= 0;
        var isPick = answered && Array.isArray(answered.response) && answered.response.indexOf(k) >= 0;
        if (answered) {
          if (isAns) cls += ' right';
          else if (isPick) cls += ' wrong';
        } else if (isPick) {
          cls += ' picked';
        }
        return '<button type="button" class="' + cls + '" data-opt="' + k + '"' + dis +
          ' aria-pressed="' + (isPick ? 'true' : 'false') + '">' +
          '<span class="lrn-box" aria-hidden="true">' + (isPick ? '✓' : '') + '</span>' + esc(o) + '</button>';
      }).join('') + '</div>';
    }
    /* 填空：逐空输入 */
    if (q.type === 'fill') {
      var n = Math.max(1, Number(q.blanks) || (Array.isArray(q.answer) ? q.answer.length : 1) || 1);
      var html = '<div class="lrn-fill" id="quizFill">';
      for (i = 0; i < n; i++) {
        var v = (answered && Array.isArray(answered.response) && answered.response[i] != null) ? answered.response[i] : '';
        var cls2 = 'lrn-input';
        if (answered && Array.isArray(answered.blankOk) && answered.blankOk[i] != null) {
          cls2 += answered.blankOk[i] ? ' ok' : ' wrong';
        }
        html += '<div class="lrn-fill-row">' +
          '<label class="lrn-fill-idx" for="quizBlank' + i + '">(' + (i + 1) + ')</label>' +
          '<input id="quizBlank' + i + '" class="' + cls2 + '" type="text" data-blank="' + i +
          '" value="' + esc(v) + '"' + dis + ' placeholder="填写第 ' + (i + 1) + ' 空" autocomplete="off"></div>';
      }
      return html + '</div>';
    }
    /* 名解 / 简答 / 论述：文本作答 */
    var sv = (answered && typeof answered.response === 'string') ? answered.response : '';
    return '<div class="lrn-subj" id="quizSubj">' +
      '<textarea id="quizAnswer" class="lrn-textarea" rows="6" placeholder="请在此分条写出你的作答要点…"' + dis + '>' + esc(sv) + '</textarea>' +
      '<div class="lrn-meta" style="margin-top:var(--sp-1)">作答后点「提交本题」查看参考答案并自评。</div>' +
      '</div>';
  }

  /**
   * 渲染当前题目。
   * @returns {void}
   */
  function renderQuestion() {
    if (!state.stage) return;
    var q = state.questions[state.idx];
    if (!q) { finish(); return; }
    var n = state.questions.length;
    var answered = state.answers[state.idx];
    var progress = Math.round((state.idx + (answered ? 1 : 0)) / n * 100);
    /* 单选点击即判定，无需显式提交；其余题型需「提交本题」 */
    var showSubmit = (q.type !== 'single') && !answered;
    var nextLabel = (state.idx + 1 >= state.questions.length) ? '查看成绩' : '下一题';

    state.stage.innerHTML =
      '<div class="lrn-card">' +
      '<div class="lrn-row lrn-between" style="margin-bottom:var(--sp-2)">' +
      '<span class="lrn-meta">第 ' + (state.idx + 1) + ' / ' + n + ' 题 · ' + esc(typeTag(q)) + ' · ' + esc(catName(q.category)) + ' · ' + esc(q.level || '基础') + '</span>' +
      '<span class="lrn-meta">已用时 ' + durText(Date.now() - state.startedAt) + '</span>' +
      '</div>' +
      '<div class="lrn-progress" style="margin-bottom:var(--sp-3)"><i style="width:' + progress + '%"></i></div>' +
      /* B9：题目卡上的原创标签（source / 科目 / 考点 / 子题型） */
      chipsHtml(q) +
      '<h3 class="lrn-title">' + esc(q.q) + '</h3>' +
      renderBody(q, answered) +
      '<div class="lrn-exp" id="quizExp" hidden></div>' +
      /* B9：单题内联短免责 D3（解析区下方小字） */
      noteHtml() +
      '<div class="lrn-row lrn-actions">' +
      '<button type="button" class="btn btn-primary" id="quizSubmitBtn"' + (showSubmit ? '' : ' hidden') + '>提交本题</button>' +
      '<button type="button" class="btn btn-primary" id="quizNextBtn"' + (answered ? '' : ' hidden') + '>' + nextLabel + '</button>' +
      '<button type="button" class="btn btn-soft" id="quizFinishBtn">提前交卷</button>' +
      '</div></div>';

    bindQuestion();
    if (answered) showExplain(answered);
  }

  /**
   * 绑定题目区事件。
   * @returns {void}
   */
  function bindQuestion() {
    var opts = doc.getElementById('quizOpts');
    if (opts) {
      opts.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('.lrn-opt') : null;
        if (!btn || btn.disabled) return;
        var k = Number(btn.getAttribute('data-opt'));
        var q = state.questions[state.idx];
        if (q && q.type === 'multi') {
          /* 多选：仅切换勾选态，提交时才判分 */
          var on = btn.classList.toggle('picked');
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          var box = btn.querySelector('.lrn-box');
          if (box) box.textContent = on ? '✓' : '';
          return;
        }
        onPick(state.idx, k);
      });
    }
    var subBtn = doc.getElementById('quizSubmitBtn');
    if (subBtn) subBtn.addEventListener('click', function () { onSubmit(state.idx); });
    var nextBtn = doc.getElementById('quizNextBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (state.idx + 1 >= state.questions.length) { finish(); return; }
        state.idx += 1;
        renderQuestion();
      });
    }
    var finBtn = doc.getElementById('quizFinishBtn');
    if (finBtn) finBtn.addEventListener('click', function () { finish(); });
  }

  /**
   * 从 DOM 收集当前题作答（按题型）。
   * @param {Object} q 题目
   * @returns {*} 作答：number / number[] / string[] / string
   */
  function collectResponse(q) {
    var i;
    if (q.type === 'single') return null;
    if (q.type === 'multi') {
      var picks = [];
      var btns = doc.querySelectorAll('#quizOpts .lrn-opt');
      for (i = 0; i < btns.length; i++) {
        if (btns[i].classList.contains('picked')) picks.push(Number(btns[i].getAttribute('data-opt')));
      }
      return picks;
    }
    if (q.type === 'fill') {
      var vals = [];
      var inputs = doc.querySelectorAll('#quizFill .lrn-input');
      for (i = 0; i < inputs.length; i++) vals.push(String(inputs[i].value || '').trim());
      return vals;
    }
    var ta = doc.getElementById('quizAnswer');
    return ta ? String(ta.value || '') : '';
  }

  /**
   * 提交当前题（非单选）：收集作答 → 判定 → 展示参考答案 / 解析。
   * @param {number} idx 题号
   * @returns {void}
   */
  function onSubmit(idx) {
    var q = state.questions[idx];
    if (!q || state.answers[idx]) return;
    var res = judge(idx, collectResponse(q));
    /* 锁定输入并按判定结果着色 */
    if (q.type === 'multi') {
      var btns = doc.querySelectorAll('#quizOpts .lrn-opt');
      for (var i = 0; i < btns.length; i++) {
        var k = Number(btns[i].getAttribute('data-opt'));
        var isAns = Array.isArray(q.answer) && q.answer.indexOf(k) >= 0;
        btns[i].disabled = true;
        if (isAns) btns[i].classList.add('right');
        else if (Array.isArray(res.response) && res.response.indexOf(k) >= 0) btns[i].classList.add('wrong');
      }
    } else if (q.type === 'fill') {
      var inputs = doc.querySelectorAll('#quizFill .lrn-input');
      for (var j = 0; j < inputs.length; j++) {
        inputs[j].disabled = true;
        if (Array.isArray(res.blankOk) && res.blankOk[j] != null) {
          inputs[j].classList.add(res.blankOk[j] ? 'ok' : 'wrong');
        }
      }
    } else {
      var ta = doc.getElementById('quizAnswer');
      if (ta) ta.disabled = true;
    }
    showExplain(state.answers[idx]);
    var sub = doc.getElementById('quizSubmitBtn');
    if (sub) sub.hidden = true;
    var next = doc.getElementById('quizNextBtn');
    if (next) {
      next.hidden = false;
      next.textContent = (state.idx + 1 >= state.questions.length) ? '查看成绩' : '下一题';
    }
    var bar = doc.querySelector('#quizStage .lrn-progress > i');
    if (bar) bar.style.width = Math.round((state.idx + 1) / state.questions.length * 100) + '%';
    tip(res.scored ? (res.ok ? '回答正确 ✅' : '回答错误，已加入错题本') : '已记录作答，请对照参考答案自评',
      res.scored ? (res.ok ? 'ok' : 'warn') : 'info', 1500);
    autoFinishIfDone();
  }

  /**
   * 全部题目已作答时自动交卷。
   * @returns {void}
   */
  function autoFinishIfDone() {
    var done = 0;
    state.answers.forEach(function (a) { if (a) done += 1; });
    if (done >= state.questions.length) {
      setTimeout(function () { if (state.mode === 'running') finish(); }, 800);
    }
  }

  /**
   * 主观题自评：更新 ok、写/移错题本、刷新解析区。
   * @param {number} idx 题号
   * @param {string} rate 'ok' | 'mid' | 'no'
   * @returns {void}
   */
  function applySelfRate(idx, rate) {
    var ans = state.answers[idx];
    if (!ans) return;
    ans.rate = rate;
    ans.ok = (rate === 'ok');
    state.selfRate[idx] = rate;
    var q = state.questions[idx];
    var st = S();
    if (st) {
      if (rate === 'ok') {
        st.removeWrong(wrongKey(q));
      } else {
        st.addWrong({
          key: wrongKey(q), q: q.q, options: q.options || [],
          answer: Number(q.answer) || 0, explain: q.explain || '',
          category: q.category || '', sourceId: q.sourceId || q.id || ''
        });
      }
    }
    showExplain(ans);
  }

  /**
   * 选择选项（单选）：判定 + 即时反馈 + 写错题本。
   * @param {number} idx 题号
   * @param {number} picked 选中的选项下标
   * @returns {void}
   */
  function onPick(idx, picked) {
    var ok = submit(idx, picked);
    var q = state.questions[idx];
    var opts = doc.getElementById('quizOpts');
    if (opts) {
      var btns = opts.querySelectorAll('.lrn-opt');
      for (var i = 0; i < btns.length; i++) {
        btns[i].disabled = true;
        if (i === Number(q.answer)) btns[i].classList.add('right');
        else if (i === Number(picked)) btns[i].classList.add('wrong');
      }
    }
    showExplain(state.answers[idx]);
    var nextBtn = doc.getElementById('quizNextBtn');
    if (nextBtn) {
      nextBtn.hidden = false;
      nextBtn.textContent = (state.idx + 1 >= state.questions.length) ? '查看成绩' : '下一题';
    }
    var bar = doc.querySelector('#quizStage .lrn-progress > i');
    if (bar) bar.style.width = Math.round((state.idx + 1) / state.questions.length * 100) + '%';
    tip(ok ? '回答正确 ✅' : '回答错误，已加入错题本', ok ? 'ok' : 'warn', 1500);
    autoFinishIfDone();
  }

  /**
   * 显示解析（即时判对错 / 主观题展示参考答案并自评）。
   * @param {{response:*, ok:boolean, scored:boolean, rate:string}} ans 作答结果
   * @returns {void}
   */
  function showExplain(ans) {
    var box = doc.getElementById('quizExp');
    if (!box || !ans) return;
    var q = state.questions[state.idx];
    var subjective = !isObjective(q);
    var html = '';

    if (subjective) {
      var rated = !!ans.rate;
      var head = rated
        ? (ans.rate === 'ok' ? '✅ 自评：掌握良好' : (ans.rate === 'mid' ? '🟡 自评：部分掌握' : '❌ 自评：需要复习'))
        : '📝 主观题：请对照参考答案自评';
      html += '<div style="font-weight:var(--fw-bold);margin-bottom:var(--sp-2)">' + head + '</div>';
      html += '<div class="lrn-body" style="margin-bottom:var(--sp-2)">你的作答：<b>' + esc(respText(q, ans.response)) + '</b></div>';
      html += '<div class="lrn-body">参考答案：<b>' + esc(answerText(q)) + '</b></div>';
      if (!rated) {
        html += '<div class="lrn-row lrn-actions" id="quizRate">' +
          '<button type="button" class="lrn-btn-mini" data-rate="ok">掌握良好</button>' +
          '<button type="button" class="lrn-btn-mini" data-rate="mid">部分掌握</button>' +
          '<button type="button" class="lrn-btn-mini danger" data-rate="no">需要复习</button>' +
          '</div>';
      }
    } else {
      html += '<div style="font-weight:var(--fw-bold);margin-bottom:var(--sp-2)">' +
        (ans.ok ? '✅ 回答正确' : '❌ 回答错误') + '</div>';
      html += '<div class="lrn-body">正确答案：<b>' + esc(answerText(q)) + '</b></div>';
      if (Array.isArray(ans.response) && ans.response.length) {
        html += '<div class="lrn-body" style="margin-top:var(--sp-2)">你的作答：<b>' + esc(respText(q, ans.response)) + '</b></div>';
      }
    }

    html += '<div class="lrn-body" style="margin-top:var(--sp-2)">' + esc(q.explain || '（本题暂无解析）') + '</div>';
    if (q.source) html += '<div class="lrn-meta" style="margin-top:var(--sp-2)">来源：' + esc(q.source) + '</div>';

    box.hidden = false;
    box.className = 'lrn-exp ' + (subjective ? (ans.rate === 'ok' ? 'ok' : (ans.rate ? 'no' : '')) : (ans.ok ? 'ok' : 'no'));
    box.innerHTML = html;

    var rate = doc.getElementById('quizRate');
    if (rate) {
      rate.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-rate]') : null;
        if (!b) return;
        applySelfRate(state.idx, b.getAttribute('data-rate') || 'no');
      });
    }
  }

  /**
   * 渲染成绩卡 + 错题回顾。
   * @returns {void}
   */
  function renderResult() {
    if (!state.stage || !state.lastRecord) { renderConfig(); return; }
    var r = state.lastRecord;
    var wrongItems = [];
    state.questions.forEach(function (q, i) {
      var a = state.answers[i];
      if (!a || !a.ok) wrongItems.push({ q: q, picked: a ? a.response : null, no: i + 1 });
    });

    var review = wrongItems.length
      ? '<div class="lrn-sec"><h3 class="lrn-title">错题回顾（' + wrongItems.length + '）</h3>' +
        wrongItems.map(function (x, i) {
          return '<div class="lrn-card" style="margin-top:var(--sp-3)">' +
            '<div class="lrn-row lrn-between"><span class="lrn-tag accent">' + esc(catName(x.q.category)) + '</span>' +
            '<span class="lrn-meta">第 ' + x.no + ' 题</span></div>' +
            '<h4 class="lrn-title" style="margin-top:var(--sp-2)">' + (i + 1) + '. ' + esc(x.q.q) + '</h4>' +
            '<div class="lrn-body">你选了：<b>' + esc(respText(x.q, x.picked)) + '</b></div>' +
            '<div class="lrn-body">' + (isObjective(x.q) ? '正确答案：<b>' : '参考答案：<b>') + esc(answerText(x.q)) + '</b></div>' +
            '<div class="lrn-exp no">' + esc(x.q.explain || '') + '</div>' +
            '<div class="lrn-row lrn-actions"><button type="button" class="lrn-btn-mini" data-ask="' + esc(x.q.q) + '">问智能体</button></div>' +
            '</div>';
        }).join('') + '</div>'
      : '<div class="lrn-body" style="margin-top:var(--sp-3)">🎉 全部答对，没有错题！</div>';

    state.stage.innerHTML =
      '<div class="lrn-card">' +
      '<div class="lrn-row" style="gap:var(--sp-4);align-items:center">' +
      ringSvg(pct(r.correct, r.total)) +
      '<div style="flex:1 1 220px">' +
      '<h3 class="lrn-title">测验完成</h3>' +
      '<div class="lrn-stats" style="margin:var(--sp-2) 0 0">' +
      '<div class="lrn-stat"><b>' + r.correct + '/' + r.total + '</b><span>答对 / 总题</span></div>' +
      '<div class="lrn-stat"><b>' + pct(r.correct, r.total) + '%</b><span>正确率</span></div>' +
      '<div class="lrn-stat"><b>' + durText(r.durationMs) + '</b><span>用时</span></div>' +
      '<div class="lrn-stat"><b>' + wrongItems.length + '</b><span>错题数</span></div>' +
      '</div></div></div>' +
      '<div class="lrn-row lrn-actions">' +
      '<button type="button" class="btn btn-primary" id="quizAgainBtn">再来一组</button>' +
      '<button type="button" class="btn btn-soft" id="quizRedoWrongBtn">重做本组错题</button>' +
      '<button type="button" class="lrn-btn-mini" id="quizExportBtn2">导出本场</button>' +
      '</div>' + review + '</div>';

    var again = doc.getElementById('quizAgainBtn');
    if (again) again.addEventListener('click', function () { start(state.cat, state.count, { type: state.qtype, difficulty: state.qdiff }); });
    var redo = doc.getElementById('quizRedoWrongBtn');
    if (redo) {
      redo.disabled = !wrongItems.length;
      redo.addEventListener('click', function () { redoCurrentWrong(); });
    }
    var exp2 = doc.getElementById('quizExportBtn2');
    if (exp2) {
      exp2.addEventListener('click', function () {
        if (!root.BioExport) { tip('导出模块未加载', 'warn'); return; }
        root.BioExport.exportQuiz('md');
      });
    }
    state.stage.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-ask]') : null;
      if (!b) return;
      if (root.BioApp && typeof root.BioApp.openChatWith === 'function') {
        root.BioApp.openChatWith(b.getAttribute('data-ask') || '');
      }
    });
  }

  /**
   * 正确率环形图（内联 SVG，纯 CSS 变量着色）。
   * @param {number} p 百分比
   * @returns {string} SVG 字符串
   */
  function ringSvg(p) {
    var v = Math.max(0, Math.min(100, Number(p) || 0));
    var r = 34;
    var c = 2 * Math.PI * r;
    var off = c * (1 - v / 100);
    return '<svg viewBox="0 0 88 88" width="88" height="88" role="img" aria-label="正确率 ' + v + '%">' +
      '<circle cx="44" cy="44" r="' + r + '" fill="none" stroke="var(--surface-3)" stroke-width="9"></circle>' +
      '<circle cx="44" cy="44" r="' + r + '" fill="none" stroke="var(--green)" stroke-width="9" stroke-linecap="round" ' +
      'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 44 44)"></circle>' +
      '<text x="44" y="49" text-anchor="middle" style="fill:var(--ink);font-size:19px;font-weight:700">' + v + '%</text>' +
      '</svg>';
  }

  /* ---------------------------------------------------------
   * 五、错题本
   * --------------------------------------------------------- */

  /**
   * 渲染错题本列表。
   * @returns {void}
   */
  function renderWrongBook() {
    if (!state.wrongWrap) return;
    renderWrongFilter();
    var st = S();
    if (!st) return;
    var list = st.getWrongBook(state.wrongFilter === ALL ? undefined : state.wrongFilter);
    if (!list.length) {
      if (U() && typeof U().empty === 'function') {
        U().empty(state.wrongWrap, '', { title: '错题本是空的', desc: '答错的题目会自动进入这里，方便你随时复习。' });
      } else {
        state.wrongWrap.innerHTML = '<div class="panel-desc">错题本暂无内容。</div>';
      }
      return;
    }
    state.wrongWrap.innerHTML = list.map(function (w) {
      var opts = (w.options || []).map(function (o, i) {
        var isAns = (i === Number(w.answer));
        return '<div class="lrn-opt' + (isAns ? ' right' : '') + '" style="cursor:default;opacity:' + (isAns ? '1' : '.7') + '">' + esc(o) + '</div>';
      }).join('');
      var when = (U() && U().formatTime) ? String(U().formatTime(w.lastWrongAt)) : '';
      return '<div class="lrn-card" data-wrong="' + esc(w.key) + '">' +
        '<div class="lrn-row lrn-between">' +
        '<span class="lrn-tag accent">' + esc(catName(w.category)) + '</span>' +
        '<span class="lrn-meta">错 ' + (w.wrongCount || 1) + ' 次 · 最近 ' + esc(when) + '</span>' +
        '</div>' +
        '<h4 class="lrn-title" style="margin-top:var(--sp-2)">' + esc(w.q) + '</h4>' +
        '<div class="lrn-opts" style="margin-top:var(--sp-2)">' + opts + '</div>' +
        '<div class="lrn-exp ok">' + esc(w.explain || '（暂无解析）') + '</div>' +
        '<div class="lrn-row lrn-actions">' +
        '<button type="button" class="lrn-btn-mini" data-act="redo">重做</button>' +
        '<button type="button" class="lrn-btn-mini" data-act="ask">问智能体</button>' +
        '<button type="button" class="lrn-btn-mini danger" data-act="del">移出错题本</button>' +
        '</div></div>';
    }).join('');
  }

  /**
   * 绑定错题本操作（重做 / 提问 / 移除）。
   * @returns {void}
   */
  function bindWrongBook() {
    if (!state.wrongWrap || state.wrongWrap.dataset.bound === '1') return;
    state.wrongWrap.dataset.bound = '1';
    state.wrongWrap.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      var card = btn.closest ? btn.closest('[data-wrong]') : null;
      var key = card ? card.getAttribute('data-wrong') : '';
      var st = S();
      if (!st) return;
      var act = btn.getAttribute('data-act');
      var hit = null;
      var book = st.getWrongBook();
      for (var i = 0; i < book.length; i++) { if (book[i].key === key) { hit = book[i]; break; } }
      if (act === 'redo') {
        if (hit) startWith([fromWrong(hit)]);
        return;
      }
      if (act === 'ask') {
        if (hit && root.BioApp && typeof root.BioApp.openChatWith === 'function') root.BioApp.openChatWith(hit.q);
        return;
      }
      if (act === 'del' && st.removeWrong(key)) {
        tip('已移出错题本', 'ok');
        renderWrongBook();
      }
    });
  }

  /**
   * 错题本条目 → 试卷题目。
   * @param {Object} w 错题
   * @returns {Object} 题目对象
   */
  function fromWrong(w) {
    return {
      id: w.key, sourceId: w.sourceId || '', category: w.category || '', level: '错题',
      q: w.q, options: w.options || [], answer: w.answer, explain: w.explain || '', source: '错题本'
    };
  }

  /* ---------------------------------------------------------
   * 六、对外行为：start / submit / finish
   * --------------------------------------------------------- */

  /**
   * 开考：按分类 / 题型 / 难度与题量从本地题库抽题。
   * @param {string=} cat 分类 id（空表示综合）
   * @param {number=} count 题量（5 / 10 / 20）
   * @param {Object=} opts 筛选条件 { type, difficulty }（空串/缺省 = 不限）
   * @returns {number} 实际题目数
   */
  function start(cat, count, opts) {
    var kb = K();
    if (!kb || typeof kb.getQuizBank !== 'function') { tip('题库未加载，无法开始测验', 'err'); return 0; }
    var n = Number(count) || 10;
    if (COUNTS.indexOf(n) < 0) n = 10;
    /* 透传题型/难度筛选：交由 getQuizBank → pickQuiz/filterQuiz 真正生效 */
    var o = {};
    if (opts) { for (var ok in opts) { if (Object.prototype.hasOwnProperty.call(opts, ok)) o[ok] = opts[ok]; } }
    var typeWanted = o.type || '';
    var diffWanted = o.difficulty || '';
    var bank = [];
    try { bank = kb.getQuizBank(cat || null, n, o) || []; } catch (e) { bank = []; }
    /* 该分类 + 所选题型/难度无题时，先放宽分类，保留题型/难度 */
    if (!bank.length && cat && (typeWanted || diffWanted)) {
      tip('该分类下所选题型/难度暂无题目，已放宽为综合题库（题型/难度不变）', 'warn');
      var o2 = {};
      for (var k2 in o) { if (Object.prototype.hasOwnProperty.call(o, k2)) o2[k2] = o[k2]; }
      delete o2.cat;
      try { bank = kb.getQuizBank(null, n, o2) || []; } catch (e2) { bank = []; }
    }
    /* 仍为空则完全放宽 */
    if (!bank.length && (cat || typeWanted || diffWanted)) {
      tip('所选条件下暂无可用题目，已切换为综合题库', 'warn');
      try { bank = kb.getQuizBank(null, n) || []; } catch (e3) { bank = []; }
    }
    if (!bank.length) { tip('题库为空，无法开始测验', 'err'); return 0; }
    return startWith(bank, cat || '', false);
  }

  /**
   * 只练错题：从错题本抽题。
   * @param {number=} count 题量
   * @returns {number} 实际题目数
   */
  function startWrong(count) {
    var st = S();
    if (!st) return 0;
    var book = st.getWrongBook();
    if (!book.length) { tip('错题本是空的，先做几道题吧', 'info'); return 0; }
    var n = Number(count) || 10;
    return startWith(book.slice(0, n).map(fromWrong), '', true);
  }

  /**
   * 用给定题卷开考。
   * @param {Array<Object>} items 题目列表
   * @param {string=} cat 分类标签
   * @param {boolean=} wrongMode 是否错题复习模式
   * @returns {number} 题目数
   */
  function startWith(items, cat, wrongMode) {
    state.questions = items || [];
    if (!state.questions.length) return 0;
    state.answers = new Array(state.questions.length);
    state.idx = 0;
    state.startedAt = Date.now();
    state.cat = cat || '';
    state.wrongMode = !!wrongMode;
    state.mode = 'running';
    state.lastRecord = null;
    renderQuestion();
    return state.questions.length;
  }

  /**
   * 重做本组错题。
   * @returns {number} 题目数
   */
  function redoCurrentWrong() {
    var items = [];
    state.questions.forEach(function (q, i) {
      var a = state.answers[i];
      if (a && !a.ok) items.push(q);
    });
    if (!items.length) { tip('本组没有错题', 'info'); return 0; }
    return startWith(items, state.cat, true);
  }

  /**
   * 判定单题作答（委托 BioKB.judgeQuiz，按题型自动/自评分）。
   * @param {number} idx 题号
   * @param {*} response 作答：number / number[] / string[] / string
   * @returns {{response:*, ok:(boolean|null), scored:boolean, blankOk:Array|null, rate:string}}
   */
  function judge(idx, response) {
    var q = state.questions[idx];
    if (!q) return { response: response, ok: null, scored: false, blankOk: null, rate: '' };
    var kb = K();
    var res = (kb && typeof kb.judgeQuiz === 'function')
      ? kb.judgeQuiz(q, response)
      : { scored: true, ok: Number(response) === Number(q.answer), blankOk: null };
    var scored = !!res.scored;
    var record = {
      response: response,
      ok: scored ? !!res.ok : null,
      scored: scored,
      blankOk: res.blankOk || null,
      rate: ''
    };
    state.answers[idx] = record;
    var st = S();
    if (st && scored) {
      if (!res.ok) {
        st.addWrong({
          key: wrongKey(q), q: q.q, options: q.options || [],
          answer: Number(q.answer) || 0, explain: q.explain || '',
          category: q.category || '', sourceId: q.sourceId || q.id || ''
        });
      } else {
        st.removeWrong(wrongKey(q));
      }
    }
    return record;
  }

  /**
   * 作答并即时判定（错则写入错题本，对则移出）。单选走此入口。
   * @param {number} idx 题号
   * @param {number} picked 选项下标
   * @returns {boolean} 是否答对；重复作答返回首次结果
   */
  function submit(idx, picked) {
    var q = state.questions[idx];
    if (!q) return false;
    if (state.answers[idx]) return !!state.answers[idx].ok;
    var rec = judge(idx, Number(picked));
    return !!rec.ok;
  }

  /**
   * 交卷：写答题记录、刷新成绩卡与错题本。
   * @returns {Object|null} 测验记录
   */
  function finish() {
    if (!state.questions.length) return null;
    var correct = 0;
    var answered = 0;
    var items = [];
    state.questions.forEach(function (q, i) {
      var a = state.answers[i];
      var ok = !!(a && a.ok);
      if (a) answered += 1;
      if (ok) correct += 1;
      items.push({
        id: q.id, q: q.q, type: q.type || 'single', options: q.options || [],
        picked: a ? a.response : null, answer: q.answer, reference: q.reference || '',
        ok: ok, category: q.category || ''
      });
    });
    var record = {
      mode: state.wrongMode ? 'wrong' : 'kb',
      category: state.cat || '',
      total: state.questions.length,
      correct: correct,
      durationMs: Math.max(0, Date.now() - state.startedAt),
      items: items
    };
    var st = S();
    // addQuizRecord 内部会自动 bumpUsage 并派发 bio:quiz-done
    state.lastRecord = (st && typeof st.addQuizRecord === 'function') ? st.addQuizRecord(record) : record;
    state.mode = 'result';
    renderResult();
    renderWrongBook();
    if (!answered) tip('未作答，已记录为 0 分', 'warn');
    return state.lastRecord;
  }

  /**
   * 导出测验记录（Markdown）。
   * @returns {void}
   */
  function exportRecords() {
    if (!root.BioExport) { tip('导出模块未加载', 'warn'); return; }
    var st = S();
    if (!st || !st.getQuizRecords().length) { tip('还没有测验记录可导出', 'info'); return; }
    root.BioExport.exportQuiz('md');
  }

  /* ---------------------------------------------------------
   * 七、生命周期
   * --------------------------------------------------------- */

  /**
   * 初始化（app.js 首次切到 learning/quiz 时调用一次）。
   * @param {HTMLElement=} container 容器节点（缺省回退 #quizRoot）
   * @returns {boolean} 是否成功
   */
  function init(container) {
    // app.js 传入的是子面板 #learning-quiz，真正的渲染容器是其内部的 #quizRoot
    var host = container || doc.getElementById('quizRoot');
    var inner = (host && host.querySelector) ? host.querySelector('#quizRoot') : null;
    state.container = inner || doc.getElementById('quizRoot') || host;
    if (!state.container) return false;
    buildShell();
    renderWrongBook();
    if (state.mode === 'running') renderQuestion();
    else if (state.mode === 'result') renderResult();
    else renderConfig();
    return true;
  }

  /**
   * 每次切回子标签时调用。
   * @returns {void}
   */
  function refresh() {
    if (!state.container) return;
    renderWrongBook();
    if (state.mode === 'running') renderQuestion();
    else if (state.mode === 'result') renderResult();
    else renderConfig();
  }

  /**
   * 主题变更回调（图表走 CSS 变量，重绘一次确保一致）。
   * @returns {void}
   */
  function onThemeChange() { if (state.container) refresh(); }

  doc.addEventListener('bio:theme', function () { onThemeChange(); });

  root.BioQuiz = {
    init: init,
    refresh: refresh,
    onThemeChange: onThemeChange,
    start: start,
    startWrong: startWrong,
    submit: submit,
    finish: finish,
    catName: catName,
    getState: function () { return state; }
  };
})(window);
