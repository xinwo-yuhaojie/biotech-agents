/* ============================================================
 * js/report.js —— 学习报告（统计 + 自研内联 SVG 图表）
 * ------------------------------------------------------------
 * 全局导出：window.BioReport
 *
 * 契约（对齐《设计-v2-增量升级.md》§3.1 / T05-5.5）：
 *   · init(container)   首次进入 learning/report 时调用一次
 *   · compute(range)    计算统计（'7d' | '30d'），返回 Stats
 *   · drawBar(el, data) 横向条形图（内联 SVG）
 *   · drawLine(el, data)折线趋势图（内联 SVG）
 *   · drawRing(el, pct) 正确率进度环（内联 SVG）
 *   · refresh()         切回子标签 / 主题变更时重算重绘
 *
 * 数据源：BioStore.getUsage / getQuizRecords / getWrongBook / getSessions /
 *         getNotes / getFavorites
 * 约束：**不引入任何图表库**；SVG 一律用 CSS 变量着色，深色模式可读。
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
   * 取 BioKB（分类名映射）。
   * @returns {Object|null} 知识库模块
   */
  function K() { return root.BioKB || null; }

  /** 可选统计区间 */
  var RANGES = [
    { id: '7d', name: '近 7 天', days: 7 },
    { id: '30d', name: '近 30 天', days: 30 },
    { id: 'all', name: '全部', days: 0 }
  ];
  /** 一天的毫秒数 */
  var DAY = 86400000;

  /* ---------------------------------------------------------
   * 一、模块状态
   * --------------------------------------------------------- */
  var state = {
    container: null,   // #reportCanvas
    body: null,        // 报告主体
    range: '7d',       // 当前区间
    ready: false       // 骨架是否已建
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
   * 百分比（整数）。
   * @param {number} c 分子
   * @param {number} t 分母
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
   * 取某天 00:00 的时间戳。
   * @param {number} ts 时间戳
   * @returns {number} 零点时间戳
   */
  function dayStart(ts) {
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /**
   * 时间戳 → YYYY-MM-DD（store 不可用时的兜底）。
   * @param {number} ts 时间戳
   * @returns {string} 天字符串
   */
  function dayKeyLocal(ts) {
    var d = new Date(ts);
    var m = String(d.getMonth() + 1);
    var dd = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (dd.length < 2 ? '0' + dd : dd);
  }

  /**
   * YYYY-MM-DD → 时间戳（本地时区）。
   * @param {string} k 天字符串
   * @returns {number} 时间戳
   */
  function parseDayKey(k) {
    var p = String(k || '').split('-');
    if (p.length < 3) return 0;
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getTime();
  }

  /* ---------------------------------------------------------
   * 三、统计计算
   * --------------------------------------------------------- */

  /**
   * 取区间定义。
   * @param {string} range 区间 id
   * @returns {Object} 区间对象
   */
  function rangeOf(range) {
    for (var i = 0; i < RANGES.length; i++) { if (RANGES[i].id === range) return RANGES[i]; }
    return RANGES[0];
  }

  /**
   * 计算指定区间的学习统计。
   * @param {'7d'|'30d'} range 区间
   * @returns {Object} Stats 对象
   */
  function compute(range) {
    var st = S();
    var r = rangeOf(range);
    var days = r.days;
    var now = Date.now();
    var from = days > 0 ? dayStart(now) - (days - 1) * DAY : 0;

    var empty = {
      range: r.id, rangeName: r.name, days: days, from: from,
      askCount: 0, quizCount: 0, quizTotal: 0, quizCorrect: 0, accuracy: 0,
      avgQuizMs: 0, activeDays: 0, streak: { cur: 0, max: 0 },
      catDist: [], daily: [], weak: [], wrongTotal: 0,
      noteCount: 0, favCount: 0, sessionCount: 0, suggestions: [], hasData: false
    };
    if (!st) return empty;

    var usage = st.getUsage() || { days: {}, streak: { cur: 0, max: 0, lastDay: '' } };
    var records = st.getQuizRecords() || [];
    var wrongBook = st.getWrongBook() || [];
    var sessions = st.getSessions() || [];

    // ① 区间内的测验记录
    var inRange = records.filter(function (x) { return (Number(x.createdAt) || 0) >= from; });
    var quizTotal = 0;
    var quizCorrect = 0;
    var quizMs = 0;
    inRange.forEach(function (x) {
      quizTotal += Number(x.total) || 0;
      quizCorrect += Number(x.correct) || 0;
      quizMs += Number(x.durationMs) || 0;
    });

    // ② 逐日序列（提问 / 答题）
    var daily = [];
    var askCount = 0;
    var activeDays = 0;
    for (var i = days - 1; i >= 0; i--) {
      var ts = dayStart(now) - i * DAY;
      var key = (typeof st.dayKey === 'function') ? st.dayKey(ts) : dayKeyLocal(ts);
      var d = usage.days[key] || null;
      var ask = d ? (Number(d.ask) || 0) : 0;
      var dayQuizTotal = 0;
      var dayQuizCount = 0;
      inRange.forEach(function (x) {
        if (dayStart(Number(x.createdAt) || 0) === ts) {
          dayQuizCount += 1;
          dayQuizTotal += Number(x.total) || 0;
        }
      });
      askCount += ask;
      if (ask || dayQuizTotal) activeDays += 1;
      daily.push({ day: key, label: key.slice(5), ask: ask, quiz: dayQuizTotal, count: dayQuizCount });
    }

    // ③ 分类分布（答题明细 + 埋点 + 会话消息兜底）
    var catMap = {};
    /**
     * 累加分类计数。
     * @param {string} id 分类 id
     * @param {number} n 增量
     */
    function bump(id, n) {
      if (!id) return;
      catMap[id] = (Number(catMap[id]) || 0) + (Number(n) || 1);
    }
    inRange.forEach(function (x) {
      (x.items || []).forEach(function (it) { if (it && it.category) bump(it.category, 1); });
      if (x.category) bump(x.category, 1);
    });
    Object.keys(usage.days || {}).forEach(function (k) {
      if (parseDayKey(k) < from) return;
      var d2 = usage.days[k];
      var cs = (d2 && d2.categories) ? d2.categories : {};
      Object.keys(cs).forEach(function (c) { bump(c, cs[c]); });
    });
    sessions.forEach(function (s) {
      (s.messages || []).forEach(function (m) {
        if (m && m.category && (Number(m.ts) || 0) >= from) bump(m.category, 1);
      });
    });
    var catSum = 0;
    var catList = Object.keys(catMap).map(function (id) {
      catSum += catMap[id];
      return { cat: id, name: catName(id), value: catMap[id] };
    }).sort(function (a, b) { return b.value - a.value; });
    catList.forEach(function (x) { x.pct = pct(x.value, catSum); });

    // ④ 薄弱分类（错题本聚合）
    var weakMap = {};
    wrongBook.forEach(function (w) {
      var id = w.category || '';
      if (!weakMap[id]) weakMap[id] = { cat: id, name: catName(id), wrong: 0, items: 0 };
      weakMap[id].wrong += Number(w.wrongCount) || 1;
      weakMap[id].items += 1;
    });
    var wrongSum = 0;
    var weakList = Object.keys(weakMap).map(function (id) {
      wrongSum += weakMap[id].wrong;
      return weakMap[id];
    }).sort(function (a, b) { return b.wrong - a.wrong; }).slice(0, 5);
    weakList.forEach(function (x) { x.pct = pct(x.wrong, wrongSum); });

    var hasData = !!(askCount || quizTotal || catSum || st.getNotes().length || st.getFavorites().length);
    var stats = {
      range: r.id, rangeName: r.name, days: days, from: from,
      askCount: askCount, quizCount: inRange.length, quizTotal: quizTotal, quizCorrect: quizCorrect,
      accuracy: pct(quizCorrect, quizTotal),
      avgQuizMs: inRange.length ? Math.round(quizMs / inRange.length) : 0,
      activeDays: activeDays,
      streak: {
        cur: Number(usage.streak && usage.streak.cur) || 0,
        max: Number(usage.streak && usage.streak.max) || 0
      },
      catDist: catList.slice(0, 8), daily: daily, weak: weakList, wrongTotal: wrongBook.length,
      noteCount: st.getNotes().length, favCount: st.getFavorites().length, sessionCount: sessions.length,
      suggestions: [], hasData: hasData
    };
    if (days === 0) {
      var totalActive = Object.keys(usage.days || {}).length;
      stats.activeDays = totalActive;
      stats.days = totalActive;
    }
    stats.suggestions = buildSuggestions(stats);
    return stats;
  }

  /**
   * 规则化学习建议（不依赖网络）。
   * @param {Object} s Stats 对象
   * @returns {Array<string>} 建议列表
   */
  function buildSuggestions(s) {
    var out = [];
    if (!s.hasData) {
      out.push('还没有学习数据：先去「智能体问答」提几个问题，或到「测验」做一组自测，报告会自动生成。');
      return out;
    }
    if (s.quizTotal >= 5) {
      if (s.accuracy >= 85) out.push('正确率 ' + s.accuracy + '%，掌握得很扎实，可挑战更细分的方向或把题量提高到 20 题。');
      else if (s.accuracy >= 60) out.push('正确率 ' + s.accuracy + '%，整体不错，建议优先清掉错题本里「错 ≥2 次」的题目。');
      else out.push('正确率 ' + s.accuracy + '% 偏低，建议先回到知识库把对应知识点过一遍，再用「只练错题」巩固。');
    } else if (s.quizTotal > 0) {
      out.push('本区间已答 ' + s.quizTotal + ' 题，样本还不多，做满一组 10 题后正确率更有参考价值。');
    } else {
      out.push('还没有测验记录：去「测验」做一组自测，能快速定位薄弱知识点。');
    }
    if (s.weak.length) {
      var w = s.weak[0];
      out.push('错题最多的方向是「' + w.name + '」（累计错 ' + w.wrong + ' 次，占 ' + w.pct + '%），建议集中复习该分类。');
    }
    if (s.askCount === 0 && s.quizTotal > 0) {
      out.push('本区间提问数为 0：遇到不懂的题目可以点「问智能体」直接追问原理。');
    }
    if (s.activeDays <= 1 && s.days >= 7) {
      out.push('本区间只有 ' + s.activeDays + ' 天有学习活动，建议固定每天 10~15 分钟，形成连续记忆。');
    }
    if (s.streak.cur >= 3) {
      out.push('已连续学习 ' + s.streak.cur + ' 天（历史最长 ' + s.streak.max + ' 天），保持这个节奏 👍');
    }
    if (s.noteCount === 0) out.push('还没有笔记：把智能体的好回答一键存入笔记，复习效率会高很多。');
    if (s.catDist.length >= 3) {
      out.push('学习覆盖 ' + s.catDist.length + ' 个分类，前三是 ' +
        s.catDist.slice(0, 3).map(function (c) { return c.name; }).join('、') + '，可适当补齐冷门方向。');
    }
    if (!out.length) out.push('数据积累中，继续保持提问与自测的节奏。');
    return out;
  }

  /* ---------------------------------------------------------
   * 四、自研内联 SVG 图表（CSS 变量着色）
   * --------------------------------------------------------- */

  /**
   * 写入容器（兼容 id 与节点）。
   * @param {HTMLElement|string} el 容器
   * @param {string} html 内容
   * @returns {string} 写入的内容
   */
  function put(el, html) {
    var box = (typeof el === 'string') ? doc.getElementById(el) : el;
    if (!box) return html;
    box.innerHTML = html;
    return html;
  }

  /**
   * 正确率进度环。
   * @param {HTMLElement|string} el 容器
   * @param {number} p 百分比
   * @returns {string} SVG 字符串
   */
  function drawRing(el, p) {
    var v = Math.max(0, Math.min(100, Number(p) || 0));
    var r = 40;
    var c = 2 * Math.PI * r;
    var off = c * (1 - v / 100);
    return put(el,
      '<svg class="lrn-chart" viewBox="0 0 100 100" width="100" height="100" role="img" aria-label="正确率 ' + v + '%">' +
      '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="var(--surface-3)" stroke-width="10"></circle>' +
      '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="var(--green)" stroke-width="10" stroke-linecap="round" ' +
      'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 50 50)"></circle>' +
      '<text x="50" y="56" text-anchor="middle" style="fill:var(--ink);font-size:22px;font-weight:700">' + v + '%</text>' +
      '</svg>');
  }

  /**
   * 横向条形图（分类分布 / 薄弱分类）。
   * @param {HTMLElement|string} el 容器
   * @param {Array<{label:string, value:number, pct?:number}>} data 数据
   * @returns {string} HTML 字符串
   */
  function drawBar(el, data) {
    var list = Array.isArray(data) ? data : [];
    if (!list.length) return put(el, '<div class="lrn-meta">暂无分布数据。</div>');
    var max = 0;
    list.forEach(function (d) { if (Number(d.value) > max) max = Number(d.value); });
    if (!max) max = 1;
    return put(el, list.map(function (d) {
      var v = Number(d.value) || 0;
      var w = Math.max(2, Math.round(v / max * 100));
      return '<div class="lrn-bar-row">' +
        '<span class="lrn-bar-name" title="' + esc(d.label) + '">' + esc(d.label) + '</span>' +
        '<svg class="lrn-bar-svg" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">' +
        '<rect x="0" y="0" width="100" height="10" rx="5" style="fill:var(--surface-3)"></rect>' +
        '<rect x="0" y="0" width="' + w + '" height="10" rx="5" style="fill:var(--green)"></rect>' +
        '</svg>' +
        '<span class="lrn-bar-val">' + v + (d.pct != null ? ' · ' + d.pct + '%' : '') + '</span>' +
        '</div>';
    }).join(''));
  }

  /**
   * 折线趋势图（逐日提问 / 答题）。
   * @param {HTMLElement|string} el 容器
   * @param {Array<{label:string, ask:number, quiz:number}>} data 逐日数据
   * @returns {string} SVG + 图例字符串
   */
  function drawLine(el, data) {
    var list = Array.isArray(data) ? data : [];
    if (!list.length) return put(el, '<div class="lrn-meta">暂无趋势数据。</div>');
    var W = 300;
    var H = 96;
    var pad = 6;
    var maxAsk = 0;
    var maxQuiz = 0;
    list.forEach(function (d) {
      if (Number(d.ask) > maxAsk) maxAsk = Number(d.ask);
      if (Number(d.quiz) > maxQuiz) maxQuiz = Number(d.quiz);
    });
    var top = Math.max(1, maxAsk, maxQuiz);

    /**
     * 生成一条折线的 points。
     * @param {string} key 字段名
     * @returns {string} points 串
     */
    function points(key) {
      var n = list.length;
      return list.map(function (d, i) {
        var x = n === 1 ? pad : pad + i * ((W - pad * 2) / (n - 1));
        var y = H - pad - ((Number(d[key]) || 0) / top) * (H - pad * 2);
        return x.toFixed(1) + ',' + y.toFixed(1);
      }).join(' ');
    }

    var grid = '';
    for (var g = 0; g <= 2; g++) {
      var gy = (pad + g * ((H - pad * 2) / 2)).toFixed(1);
      grid += '<line x1="' + pad + '" y1="' + gy + '" x2="' + (W - pad) + '" y2="' + gy + '" stroke="var(--line)" stroke-width="1" stroke-dasharray="3 3"></line>';
    }

    return put(el,
      '<svg class="lrn-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" ' +
      'aria-label="逐日学习趋势" style="height:110px">' + grid +
      '<polyline points="' + points('ask') + '" fill="none" stroke="var(--cyan)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></polyline>' +
      '<polyline points="' + points('quiz') + '" fill="none" stroke="var(--green)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></polyline>' +
      '</svg>' +
      '<div class="lrn-row lrn-legend">' +
      '<span><i style="background:var(--cyan)"></i>提问数（峰值 ' + maxAsk + '）</span>' +
      '<span><i style="background:var(--green)"></i>答题数（峰值 ' + maxQuiz + '）</span>' +
      '</div>' +
      '<div class="lrn-row lrn-between lrn-meta" style="margin-top:var(--sp-1)">' +
      '<span>' + esc(list[0].label) + '</span><span>' + esc(list[list.length - 1].label) + '</span>' +
      '</div>');
  }

  /* ---------------------------------------------------------
   * 五、骨架与渲染
   * --------------------------------------------------------- */

  /**
   * 构建骨架：区间切换 + 导出/导入 + 报告主体。
   * @returns {boolean} 是否成功
   */
  function buildShell() {
    state.container = state.container || doc.getElementById('reportCanvas');
    if (!state.container) return false;
    state.container.innerHTML =
      '<div class="lrn-bar">' +
      '<span class="lrn-seg" id="repRangeSeg" role="group" aria-label="统计区间">' +
      RANGES.map(function (r) {
        return '<button type="button" data-range="' + r.id + '" class="' + (r.id === state.range ? 'active' : '') + '">' + r.name + '</button>';
      }).join('') + '</span>' +
      '<span class="lrn-grow"></span>' +
      '<select class="lrn-select" id="repExportFmt" aria-label="备份格式">' +
      '<option value="json">备份 JSON</option><option value="md">备份 Markdown</option><option value="txt">备份 TXT</option>' +
      '</select>' +
      '<button type="button" class="lrn-btn-mini" id="repExportBtn">导出备份</button>' +
      '<button type="button" class="lrn-btn-mini" id="repImportBtn">导入备份</button>' +
      '<input type="file" id="repImportInput" accept="application/json,.json" hidden />' +
      '</div>' +
      '<div id="reportBody"></div>';
    state.body = doc.getElementById('reportBody');
    bindShell();
    state.ready = true;
    return true;
  }

  /**
   * 绑定工具栏事件（区间切换 / 导出 / 导入）。
   * @returns {void}
   */
  function bindShell() {
    if (!state.container || state.container.dataset.bound === '1') return;
    state.container.dataset.bound = '1';

    state.container.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var rangeBtn = t.closest ? t.closest('#repRangeSeg [data-range]') : null;
      if (rangeBtn) {
        state.range = rangeBtn.getAttribute('data-range') || '7d';
        var all = state.container.querySelectorAll('#repRangeSeg [data-range]');
        for (var i = 0; i < all.length; i++) {
          all[i].classList.toggle('active', all[i].getAttribute('data-range') === state.range);
        }
        renderBody();
        return;
      }
      if (t.id === 'repExportBtn') {
        if (!root.BioExport) { tip('导出模块未加载', 'warn'); return; }
        var sel = doc.getElementById('repExportFmt');
        root.BioExport.exportBackup(sel ? sel.value : 'json');
        return;
      }
      if (t.id === 'repImportBtn') {
        var input = doc.getElementById('repImportInput');
        if (input) input.click();
      }
    });

    var input = doc.getElementById('repImportInput');
    if (input) {
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        input.value = '';
        if (!file) return;
        if (!root.BioExport) { tip('导出模块未加载', 'warn'); return; }
        root.BioExport.importFile(file).then(function (backup) {
          var pv = root.BioExport.preview(backup) || {};
          var lines = Object.keys(pv).map(function (k) { return k + '：' + pv[k] + ' 条'; }).join('，');
          /**
           * 执行导入并刷新全部面板。
           */
          function go() {
            root.BioExport.applyImport(backup);
            try { if (root.BioNotes && root.BioNotes.refresh) root.BioNotes.refresh(); } catch (e) { /* 忽略 */ }
            try { if (root.BioQuiz && root.BioQuiz.refresh) root.BioQuiz.refresh(); } catch (e2) { /* 忽略 */ }
            renderBody();
          }
          if (U() && U().confirm) {
            U().confirm('将用备份覆盖当前全部本地数据（' + lines + '），确定继续吗？', {
              title: '导入备份', okText: '导入并覆盖', danger: true
            }).then(function (ok) { if (ok) go(); });
          } else {
            go();
          }
        })['catch'](function (err) {
          tip('导入失败：' + ((err && err.message) || '未知错误'), 'err', 3200);
        });
      });
    }
  }

  /**
   * 渲染报告主体。
   * @returns {void}
   */
  function renderBody() {
    if (!state.body) return;
    var st = S();
    var stats = null;
    if (st && typeof st.getReportCache === 'function') {
      var cached = st.getReportCache(state.range);
      if (cached && cached.stats) stats = cached.stats;
    }
    if (!stats) {
      stats = compute(state.range);
      if (st && typeof st.setReportCache === 'function') st.setReportCache(state.range, stats);
    }

    if (!stats.hasData) {
      if (U() && typeof U().empty === 'function') {
        U().empty(state.body, '', {
          title: '暂无学习数据',
          desc: '去「智能体问答」提问、到「测验」做一组自测，或收藏几条知识点，报告就会自动生成。'
        });
      } else {
        state.body.innerHTML = '<div class="panel-desc">暂无学习数据。</div>';
      }
      return;
    }

    var html = '<div class="lrn-card">' +
      '<div class="lrn-row lrn-between" style="margin-bottom:var(--sp-3)">' +
      '<h3 class="lrn-title" style="margin:0">' + esc(stats.rangeName) + '学习概览</h3>' +
      '<span class="lrn-meta">活跃 ' + stats.activeDays + ' / ' + stats.days + ' 天 · 连续 ' + stats.streak.cur +
      ' 天（最长 ' + stats.streak.max + '）</span>' +
      '</div>' +
      '<div class="lrn-row" style="gap:var(--sp-4);align-items:center">' +
      '<div id="repRing" style="flex:0 0 auto"></div>' +
      '<div class="lrn-stats" style="flex:1 1 220px;margin:0">' +
      '<div class="lrn-stat"><b>' + stats.askCount + '</b><span>累计提问</span></div>' +
      '<div class="lrn-stat"><b>' + stats.quizTotal + '</b><span>累计答题</span></div>' +
      '<div class="lrn-stat"><b>' + stats.quizCount + '</b><span>测验场次</span></div>' +
      '<div class="lrn-stat"><b>' + durText(stats.avgQuizMs) + '</b><span>场均用时</span></div>' +
      '</div></div>' +
      '<div class="lrn-row" style="margin-top:var(--sp-3);gap:var(--sp-2)">' +
      '<span class="lrn-tag accent">笔记 ' + stats.noteCount + '</span>' +
      '<span class="lrn-tag accent">收藏 ' + stats.favCount + '</span>' +
      '<span class="lrn-tag accent">错题 ' + stats.wrongTotal + '</span>' +
      '<span class="lrn-tag">会话 ' + stats.sessionCount + '</span>' +
      '</div></div>';

    html += '<div class="lrn-chart-box"><h3 class="lrn-title">逐日趋势</h3><div id="repLine"></div></div>';
    html += '<div class="lrn-chart-box"><h3 class="lrn-title">分类分布（' + esc(stats.rangeName) + '）</h3><div id="repCatBar"></div></div>';
    html += '<div class="lrn-chart-box"><h3 class="lrn-title">薄弱分类 Top5（来源：错题本）</h3><div id="repWeakBar"></div></div>';
    html += '<div class="lrn-card"><h3 class="lrn-title">学习建议</h3><ul class="lrn-tips">' +
      stats.suggestions.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>';

    state.body.innerHTML = html;

    drawRing('repRing', stats.accuracy);
    drawLine('repLine', stats.daily);
    drawBar('repCatBar', stats.catDist.map(function (c) { return { label: c.name, value: c.value, pct: c.pct }; }));
    if (stats.weak.length) {
      drawBar('repWeakBar', stats.weak.map(function (w) { return { label: w.name, value: w.wrong, pct: w.pct }; }));
    } else {
      put('repWeakBar', '<div class="lrn-meta">🎉 错题本为空，暂无薄弱分类。</div>');
    }
  }

  /* ---------------------------------------------------------
   * 六、生命周期
   * --------------------------------------------------------- */

  /**
   * 初始化（app.js 首次切到 learning/report 时调用一次）。
   * @param {HTMLElement=} container 容器节点（缺省回退 #reportCanvas）
   * @returns {boolean} 是否成功
   */
  function init(container) {
    // app.js 传入的是子面板 #learning-report，真正的渲染容器是其内部的 #reportCanvas
    var host = container || doc.getElementById('reportCanvas');
    var inner = (host && host.querySelector) ? host.querySelector('#reportCanvas') : null;
    state.container = inner || doc.getElementById('reportCanvas') || host;
    if (!state.container) return false;
    buildShell();
    renderBody();
    return true;
  }

  /**
   * 每次切回子标签时调用：重算并重绘。
   * @returns {void}
   */
  function refresh() {
    if (!state.ready) { init(state.container); return; }
    renderBody();
  }

  /**
   * 主题变更回调（图表走 CSS 变量，重绘一次确保一致）。
   * @returns {void}
   */
  function onThemeChange() { if (state.ready) renderBody(); }

  doc.addEventListener('bio:quiz-done', function () {
    if (state.ready && state.container && state.container.offsetParent !== null) refresh();
  });
  doc.addEventListener('bio:theme', function () { onThemeChange(); });

  root.BioReport = {
    init: init,
    refresh: refresh,
    onThemeChange: onThemeChange,
    compute: compute,
    drawBar: drawBar,
    drawLine: drawLine,
    drawRing: drawRing,
    RANGES: RANGES,
    getState: function () { return state; }
  };
})(window);
