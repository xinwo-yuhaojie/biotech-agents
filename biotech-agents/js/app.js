/*
 * js/app.js —— 应用粘合层
 * 职责：基于 hash 的路由（支持 #view 与 #view/sub 两级）、导航高亮、
 *       各板块首次进入时懒初始化、「我的学习」内部子标签切换与懒初始化、
 *       移动端导航横向滚动、初始化知识库与页脚文案。
 * 对外暴露：window.BioApp（go / openChatWith / current）
 *
 * 契约（对齐《设计-v2-增量升级.md》§6.6）：
 *   VIEWS / SUB_VIEWS / MODULES 三个常量是路由的唯一真源；
 *   模块可选方法：init(container) / refresh() / show(tab) / onThemeChange(theme) / destroy()；
 *   懒初始化由 inited 标记保证幂等，不重复渲染。
 *
 * 与 js/ui.js 的协同：ui.js 里有一段「learning 路由自失效兜底」
 * （ensureLearningRoute），其判据是「view-chat 是否仍带 active」——
 * 本文件一旦正确接管 learning（只激活 view-learning），该兜底立即返回 false 自动退场，
 * 不会重复渲染、不会重复初始化。
 */
(function () {
  'use strict';

  /* 一级视图（含 T05 新增的 learning） */
  var VIEWS = ['chat', 'images', '3d', 'videos', 'mindmap', 'keywords', 'learning'];

  /* 二级子视图：只有 learning 有子标签，默认取第一项 */
  /* [B8] 追加 'kaoyan'（考研专区，由 js/kaoyan.js 的 window.BioKaoyan 承接） */
  var SUB_VIEWS = { learning: ['quiz', 'notes', 'favs', 'report', 'kaoyan'] };

  /* 视图（或 view/sub）→ 全局模块名（按设计文档 §6.6 固化） */
  var MODULES = {
    chat: 'BioChat',
    images: 'BioImages',
    '3d': 'BioMol3D',
    videos: 'BioVideos',
    mindmap: 'BioMindmap',
    keywords: 'BioKeywords',
    'learning/quiz': 'BioQuiz',
    'learning/notes': 'BioNotes',
    'learning/favs': 'BioNotes',
    'learning/report': 'BioReport',
    /* [B8] 考研专区：#learning/kaoyan → window.BioKaoyan.init(#learning-kaoyan) */
    'learning/kaoyan': 'BioKaoyan'
  };

  /** 懒初始化标记：key = view 或 view/sub */
  var inited = {};
  /** 待发送的提问（跨板块跳转时用） */
  var pendingAsk = null;

  /**
   * 按 id 取元素。
   * @param {string} id 元素 id
   * @returns {HTMLElement|null} 元素
   */
  function el(id) { return document.getElementById(id); }

  /**
   * 解析当前 hash 为 {view, sub}（解析失败一律回退 #chat）。
   * @returns {{view: string, sub: string|null}} 路由信息
   */
  function parseHash() {
    var h = String(location.hash || '').replace(/^#/, '').trim();
    if (!h) return { view: 'chat', sub: null };
    var parts = h.split('/');
    var view = String(parts[0] || '').trim();
    var sub = String(parts[1] || '').trim();
    if (VIEWS.indexOf(view) < 0) return { view: 'chat', sub: null };
    var subs = SUB_VIEWS[view];
    if (!subs) return { view: view, sub: null };
    // 子标签缺失或非法：回退到第一个（不改写 hash，避免多余路由事件）
    if (!sub || subs.indexOf(sub) < 0) sub = subs[0];
    return { view: view, sub: sub };
  }

  /**
   * 取当前路由（保持与旧版同名，供其它模块调用）。
   * @returns {{view: string, sub: string|null}} 路由信息
   */
  function currentHash() { return parseHash(); }

  /**
   * 切换一级视图显示 + 导航高亮。
   * @param {string} name 视图名
   * @returns {void}
   */
  function setActiveView(name) {
    VIEWS.forEach(function (v) {
      var sec = el('view-' + v);
      if (sec) sec.classList.toggle('active', v === name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.nav-links a'), function (a) {
      a.classList.toggle('active', a.getAttribute('data-view') === name);
    });
  }

  /**
   * 切换 learning 内部子标签与子面板。
   * @param {string} sub 子标签 key
   * @returns {void}
   */
  function setLearningSub(sub) {
    var subs = SUB_VIEWS.learning;
    Array.prototype.forEach.call(document.querySelectorAll('#learningTabs .subtab'), function (t) {
      t.classList.toggle('active', t.getAttribute('data-sub') === sub);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#view-learning .subpanel'), function (p) {
      p.classList.toggle('active', p.getAttribute('data-sub') === sub);
    });
    // 兜底：若 HTML 里没有 data-sub 或遗漏，按 id 兜一次
    var panel = el('learning-' + sub);
    if (panel) panel.classList.add('active');
    // 未命中的面板收起
    subs.forEach(function (s) {
      if (s === sub) return;
      var other = el('learning-' + s);
      if (other) other.classList.remove('active');
    });
  }

  /**
   * 懒初始化模块（首次 init，之后 refresh；BioNotes 还需 show(tab)）。
   * @param {string} view 一级视图
   * @param {string|null} sub 子标签
   * @returns {void}
   */
  function bootModule(view, sub) {
    var key = sub ? (view + '/' + sub) : view;
    var modName = MODULES[key];
    var mod = modName ? window[modName] : null;
    if (!mod) return;

    if (!inited[key]) {
      // 标记必须在 init 之前：即使抛错也不重复初始化（与旧版 try/catch 语义一致）
      inited[key] = true;
      if (typeof mod.init === 'function') {
        try {
          // 旧板块的 init 不接参数，保持零参调用；learning 子模块传入其容器
          if (sub) mod.init(el('learning-' + sub));
          else mod.init();
        } catch (e) {
          console.error('init ' + key + ' failed:', e);
        }
      }
    } else if (typeof mod.refresh === 'function') {
      try { mod.refresh(); } catch (e2) { console.error('refresh ' + key + ' failed:', e2); }
    }

    // BioNotes 同时服务 notes / favs 两个子标签，需显式切换渲染目标
    if (modName === 'BioNotes' && typeof mod.show === 'function') {
      try { mod.show(sub); } catch (e3) { console.error('BioNotes.show ' + sub + ' failed:', e3); }
    }
  }

  /**
   * 路由落地：切视图 → 切子标签 → 懒初始化 → 板块特化逻辑。
   * @param {string} name 视图名
   * @param {string|null} sub 子标签
   * @returns {void}
   */
  function showView(name, sub) {
    if (VIEWS.indexOf(name) < 0) name = 'chat';
    setActiveView(name);

    if (SUB_VIEWS[name]) {
      setLearningSub(sub || SUB_VIEWS[name][0]);
    }
    bootModule(name, SUB_VIEWS[name] ? (sub || SUB_VIEWS[name][0]) : null);

    // 3D 板块在显示后需要重新计算画布尺寸（旧逻辑保留）
    if (name === '3d' && window.BioMol3D && typeof window.BioMol3D.resize === 'function') {
      window.BioMol3D.resize();
    }
    window.scrollTo(0, 0);

    // 若带有“向智能体提问”的待发内容，落到问答板块后直接发送
    if (name === 'chat' && pendingAsk && window.BioChat) {
      var t = pendingAsk;
      pendingAsk = null;
      if (inited['chat']) window.BioChat.ask(t);
    }
  }

  /**
   * hashchange 处理。
   * @returns {void}
   */
  function onRoute() {
    var r = parseHash();
    showView(r.view, r.sub);
  }

  window.BioApp = {
    VIEWS: VIEWS,
    SUB_VIEWS: SUB_VIEWS,
    MODULES: MODULES,
    /**
     * 跳转到指定视图（可带子标签）。
     * @param {string} name 视图名
     * @param {string=} sub 子标签（仅对有 SUB_VIEWS 的视图生效）
     * @returns {void}
     */
    go: function (name, sub) {
      if (SUB_VIEWS[name] && sub && SUB_VIEWS[name].indexOf(sub) >= 0) {
        location.hash = '#' + name + '/' + sub;
      } else {
        location.hash = '#' + name;
      }
    },
    /**
     * 打开问答并直接提问。
     * @param {string} text 提问内容
     * @returns {void}
     */
    openChatWith: function (text) {
      if (parseHash().view === 'chat') {
        if (window.BioChat) window.BioChat.ask(text);
      } else {
        pendingAsk = text;
        location.hash = '#chat';
      }
    },
    /**
     * 取当前路由信息。
     * @returns {{view: string, sub: string|null}} 路由信息
     */
    current: function () { return parseHash(); }
  };

  /**
   * 启动：页脚文案 / Hero 统计 / 路由绑定。
   * @returns {void}
   */
  function boot() {
    // 页脚文案
    var foot = el('footerText');
    if (foot && window.BioKB && typeof window.BioKB.getQA === 'function') {
      foot.innerHTML = '由 AI 大模型驱动 · 内置 <b>' + window.BioKB.getQA().length + '</b> 个生物技术知识点兜底 · 内容仅供参考';
    }
    // Hero 统计数
    var statKb = el('statKb');
    if (statKb && window.BioKB && typeof window.BioKB.getQA === 'function') {
      statKb.textContent = window.BioKB.getQA().length;
    }

    // 路由
    window.addEventListener('hashchange', onRoute);
    var r = parseHash();
    showView(r.view, r.sub);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
