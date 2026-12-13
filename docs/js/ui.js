/* ============================================================
 * js/ui.js —— 通用 UI 原语
 * ------------------------------------------------------------
 * 全局导出：window.BioUI
 *
 * 契约（对齐《设计-v2-增量升级.md》§2.5 / §6.2）：
 *   · toast(text, type, ms)        轻提示；同时监听 bio:toast 统一渲染
 *   · skeleton(el, n, opts)        骨架屏（返回句柄，可 .remove()）
 *   · hideSkeleton(el)             清除骨架屏
 *   · empty(el, text, opts)        空状态（内联 SVG 插画）
 *   · confirm(text, opts)          确认对话框，返回 Promise<boolean>
 *   · escapeHtml / formatTime / formatDuration / copyText / debounce / throttle
 *   · 监听 bio:store-quota，配额失败时提示用户导出备份
 *
 * 依赖：css/style.css 中 .toast-* / .skeleton* / .empty / .dialog* 类名。
 * ============================================================ */
(function (root) {
  'use strict';

  var doc = root.document;

  /* ---------------------------------------------------------
   * 零、基础工具
   * --------------------------------------------------------- */

  /**
   * 按 id 取元素。
   * @param {string} id 元素 id
   * @returns {HTMLElement|null} 元素
   */
  function byId(id) { return doc.getElementById(id); }

  /**
   * 选择器取单个元素。
   * @param {string} sel CSS 选择器
   * @param {ParentNode=} scope 作用域，默认 document
   * @returns {Element|null} 元素
   */
  function qs(sel, scope) { return (scope || doc).querySelector(sel); }

  /**
   * 选择器取多个元素（返回真数组）。
   * @param {string} sel CSS 选择器
   * @param {ParentNode=} scope 作用域，默认 document
   * @returns {Array<Element>} 元素数组
   */
  function qsa(sel, scope) {
    return Array.prototype.slice.call((scope || doc).querySelectorAll(sel));
  }

  /**
   * HTML 转义（优先复用 chat.js 导出的 BioUtil.esc，保证全站同一口径）。
   * @param {*} s 输入
   * @returns {string} 转义后字符串
   */
  function escapeHtml(s) {
    if (root.BioUtil && typeof root.BioUtil.esc === 'function') return root.BioUtil.esc(s);
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * 补齐两位数字。
   * @param {number} n 数字
   * @returns {string} 两位字符串
   */
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /**
   * 时间格式化：今天显示 HH:mm，今年显示 MM-DD HH:mm，更早显示 YYYY-MM-DD HH:mm。
   * @param {number|string|Date} ts 时间戳
   * @returns {string} 格式化串
   */
  function formatTime(ts) {
    var d = ts instanceof Date ? ts : new Date(Number(ts));
    if (!d || isNaN(d.getTime())) return '';
    var now = new Date();
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (d.getFullYear() === now.getFullYear()) {
      return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /**
   * 时长格式化：毫秒 → 3′20″ / 1:02:03。
   * @param {number} ms 毫秒
   * @returns {string} 易读时长
   */
  function formatDuration(ms) {
    var s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    if (h > 0) return h + ':' + pad2(m) + ':' + pad2(sec);
    return m + '′' + pad2(sec) + '″';
  }

  /**
   * 防抖：停止触发 wait 毫秒后才执行。
   * @param {Function} fn 目标函数
   * @param {number} wait 等待毫秒
   * @returns {Function} 包装后的函数
   */
  function debounce(fn, wait) {
    var timer = null;
    return function debounced() {
      var ctx = this;
      var args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = null; fn.apply(ctx, args); }, wait || 200);
    };
  }

  /**
   * 节流：wait 毫秒内至多执行一次。
   * @param {Function} fn 目标函数
   * @param {number} wait 间隔毫秒
   * @returns {Function} 包装后的函数
   */
  function throttle(fn, wait) {
    var last = 0;
    var timer = null;
    return function throttled() {
      var ctx = this;
      var args = arguments;
      var now = Date.now();
      var remain = (wait || 200) - (now - last);
      if (remain <= 0) {
        if (timer) { clearTimeout(timer); timer = null; }
        last = now;
        fn.apply(ctx, args);
      } else if (!timer) {
        timer = setTimeout(function () {
          timer = null;
          last = Date.now();
          fn.apply(ctx, args);
        }, remain);
      }
    };
  }

  /* ---------------------------------------------------------
   * 一、Toast
   * --------------------------------------------------------- */

  /** 四种类型对应图标 */
  var TOAST_ICON = { ok: '✅', warn: '⚠️', err: '❌', info: '💡' };
  /** 容器懒加载句柄 */
  var toastWrap = null;
  /** body 未就绪时排队的消息 */
  var pendingToasts = [];

  /**
   * 取（必要时创建）Toast 容器。
   * @returns {HTMLElement|null} 容器节点
   */
  function getToastWrap() {
    if (toastWrap && doc.body && toastWrap.parentNode) return toastWrap;
    if (!doc.body) return null;
    toastWrap = byId('toastWrap');
    if (!toastWrap) {
      toastWrap = doc.createElement('div');
      toastWrap.id = 'toastWrap';
      toastWrap.className = 'toast-wrap';
      toastWrap.setAttribute('role', 'status');
      toastWrap.setAttribute('aria-live', 'polite');
      doc.body.appendChild(toastWrap);
    }
    return toastWrap;
  }

  /**
   * 轻提示。
   * @param {string} text 文案
   * @param {'info'|'ok'|'warn'|'err'=} type 类型，默认 info
   * @param {number=} ms 停留毫秒，默认 2400
   * @returns {HTMLElement|null} Toast 节点（body 未就绪时返回 null，稍后补渲染）
   */
  function toast(text, type, ms) {
    var msg = String(text == null ? '' : text);
    var kind = TOAST_ICON[type] ? type : 'info';
    var life = typeof ms === 'number' ? ms : 2400;

    var wrap = getToastWrap();
    if (!wrap) {
      // body 尚未就绪：排队等 DOMContentLoaded 后统一渲染
      pendingToasts.push({ text: msg, kind: kind, life: life });
      return null;
    }

    var item = doc.createElement('div');
    item.className = 'toast ' + kind;
    var icon = doc.createElement('span');
    icon.className = 'toast-icon';
    icon.textContent = TOAST_ICON[kind];
    var label = doc.createElement('span');
    label.className = 'toast-text';
    label.textContent = msg;
    item.appendChild(icon);
    item.appendChild(label);
    wrap.appendChild(item);

    // 最多同时保留 4 条，避免刷屏
    while (wrap.children.length > 4) wrap.removeChild(wrap.firstChild);

    setTimeout(function () {
      item.classList.add('out');
      setTimeout(function () { if (item.parentNode) item.parentNode.removeChild(item); }, 260);
    }, life);

    return item;
  }

  /* ---------------------------------------------------------
   * 二、骨架屏
   * --------------------------------------------------------- */

  /**
   * 渲染指定数量的骨架卡片到容器。
   * @param {HTMLElement|string} el 容器（或其 id）
   * @param {number=} n 数量，默认 3
   * @param {{type?:'card'|'row'|'text'|'block', height?:string}=} opts 选项
   * @returns {{remove: Function, el: HTMLElement|null}} 句柄
   */
  function skeleton(el, n, opts) {
    var box = typeof el === 'string' ? byId(el) : el;
    var count = Math.max(1, Number(n) || 3);
    var type = (opts && opts.type) || 'card';
    if (!box) return { remove: function () {}, el: null };

    var frag = doc.createDocumentFragment();
    for (var i = 0; i < count; i++) {
      frag.appendChild(buildSkeletonUnit(type, opts));
    }
    box.innerHTML = '';
    box.appendChild(frag);

    return {
      el: box,
      remove: function () { hideSkeleton(box); }
    };
  }

  /**
   * 构造单个骨架单元。
   * @param {string} type 类型
   * @param {Object=} opts 选项
   * @returns {HTMLElement} 骨架节点
   */
  function buildSkeletonUnit(type, opts) {
    var unit = doc.createElement('div');
    if (type === 'card') {
      unit.className = 'card skeleton-card';
      unit.innerHTML =
        '<div class="skeleton skeleton-thumb"></div>' +
        '<div class="skeleton skeleton-line"></div>' +
        '<div class="skeleton skeleton-line short"></div>' +
        '<div class="skeleton skeleton-line tiny"></div>';
    } else if (type === 'row') {
      unit.className = 'skeleton-row';
      unit.innerHTML =
        '<div class="skeleton skeleton-av"></div>' +
        '<div style="flex:1"><div class="skeleton skeleton-text"></div><div class="skeleton skeleton-text" style="width:60%"></div></div>';
    } else if (type === 'block') {
      unit.className = 'skeleton skeleton-block';
      if (opts && opts.height) unit.style.height = opts.height;
    } else {
      unit.className = 'skeleton skeleton-text';
      if (opts && opts.height) unit.style.height = opts.height;
    }
    return unit;
  }

  /**
   * 清除容器内的骨架屏。
   * @param {HTMLElement|string} el 容器（或其 id）
   * @returns {boolean} 是否清理成功
   */
  function hideSkeleton(el) {
    var box = typeof el === 'string' ? byId(el) : el;
    if (!box) return false;
    qsa('.skeleton, .skeleton-card, .skeleton-row', box).forEach(function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    return true;
  }

  /* ---------------------------------------------------------
   * 三、空状态
   * --------------------------------------------------------- */

  /** 空状态内联 SVG 插画（无色 + 圆底，走 currentColor 便于主题适配） */
  var EMPTY_ART =
    '<svg class="empty-art" viewBox="0 0 96 96" fill="none" aria-hidden="true">' +
    '<rect x="10" y="22" width="76" height="56" rx="10" stroke="currentColor" stroke-width="3"/>' +
    '<path d="M10 38h76" stroke="currentColor" stroke-width="3"/>' +
    '<circle cx="22" cy="30" r="2.5" fill="currentColor"/>' +
    '<circle cx="31" cy="30" r="2.5" fill="currentColor"/>' +
    '<path d="M28 54h18M28 64h30" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="64" cy="60" r="13" stroke="currentColor" stroke-width="3"/>' +
    '<path d="M73 69l7 7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
    '</svg>';

  /**
   * 渲染空状态。
   * @param {HTMLElement|string} el 容器（或其 id）
   * @param {string} text 主文案
   * @param {{title?:string, desc?:string, icon?:string, html?:boolean}=} opts 选项
   * @returns {HTMLElement|null} 空状态节点
   */
  function empty(el, text, opts) {
    var box = typeof el === 'string' ? byId(el) : el;
    if (!box) return null;
    var o = opts || {};
    var div = doc.createElement('div');
    div.className = 'empty';
    div.innerHTML = EMPTY_ART;
    if (o.title) {
      var t = doc.createElement('div');
      t.className = 'empty-title';
      t.textContent = o.title;
      div.appendChild(t);
    }
    var d = doc.createElement('div');
    d.className = 'empty-desc';
    var mainText = String(text == null ? '' : text);
    d.textContent = (o.desc || mainText);
    div.appendChild(d);
    box.innerHTML = '';
    box.appendChild(div);
    return div;
  }

  /* ---------------------------------------------------------
   * 四、确认对话框
   * --------------------------------------------------------- */

  /**
   * 确认对话框（Promise 风格）。
   * @param {string} text 正文
   * @param {{title?:string, okText?:string, cancelText?:string, danger?:boolean}=} opts 选项
   * @returns {Promise<boolean>} 用户确认 true，取消 false
   */
  function confirmBox(text, opts) {
    var o = opts || {};
    return new Promise(function (resolve) {
      var mask = doc.createElement('div');
      mask.className = 'dialog-mask';
      mask.innerHTML =
        '<div class="dialog" role="dialog" aria-modal="true">' +
        '<h4>' + escapeHtml(o.title || '请确认') + '</h4>' +
        '<p>' + escapeHtml(String(text == null ? '' : text)) + '</p>' +
        '<div class="dialog-actions">' +
        '<button type="button" class="btn btn-soft" data-act="cancel">' + escapeHtml(o.cancelText || '取消') + '</button>' +
        '<button type="button" class="btn ' + (o.danger ? 'btn-primary' : 'btn-primary') + '" data-act="ok">' + escapeHtml(o.okText || '确定') + '</button>' +
        '</div></div>';

      function close(result) {
        doc.removeEventListener('keydown', onKey);
        if (mask.parentNode) mask.parentNode.removeChild(mask);
        resolve(result);
      }
      function onKey(e) {
        if (e.key === 'Escape') close(false);
        if (e.key === 'Enter') close(true);
      }

      mask.addEventListener('click', function (e) {
        var act = e.target && e.target.getAttribute ? e.target.getAttribute('data-act') : null;
        if (act === 'ok') close(true);
        else if (act === 'cancel') close(false);
        else if (e.target === mask) close(false);
      });
      doc.addEventListener('keydown', onKey);
      (doc.body || doc.documentElement).appendChild(mask);

      var okBtn = mask.querySelector('[data-act="ok"]');
      if (okBtn) okBtn.focus();
    });
  }

  /* ---------------------------------------------------------
   * 五、复制文本
   * --------------------------------------------------------- */

  /**
   * 复制文本到剪贴板（优先 Clipboard API，降级 execCommand）。
   * @param {string} text 待复制文本
   * @param {{toast?:boolean|string, successText?:string}=} opts 是否/如何提示
   * @returns {Promise<boolean>} 是否复制成功
   */
  function copyText(text, opts) {
    var o = opts || {};
    var str = String(text == null ? '' : text);
    var done = function (ok) {
      if (o.toast !== false) {
        toast(o.successText || (ok ? '已复制到剪贴板' : '复制失败，请手动选择文本'), ok ? 'ok' : 'err', 1800);
      }
      return ok;
    };

    if (root.navigator && root.navigator.clipboard && root.isSecureContext) {
      return root.navigator.clipboard.writeText(str)
        .then(function () { return done(true); })
        .catch(function () { return legacyCopy(str) ? done(true) : done(false); });
    }
    return Promise.resolve(legacyCopy(str) ? done(true) : done(false));
  }

  /**
   * execCommand 兜底复制（file:// 与 http 非安全上下文可用）。
   * @param {string} str 待复制文本
   * @returns {boolean} 是否成功
   */
  function legacyCopy(str) {
    try {
      var ta = doc.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, str.length);
      var ok = doc.execCommand('copy');
      doc.body.removeChild(ta);
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  /* ---------------------------------------------------------
   * 六、分段控件（Segmented Control）
   * --------------------------------------------------------- */

  /**
   * 给已有的分段控件容器绑定切换逻辑。
   * @param {HTMLElement|string} rootEl 容器（或其 id）
   * @param {{tabs:Array<{key:string,label:string}>, active?:string, onChange:Function}} cfg 配置
   * @returns {{getActive:function, setActive:function}} 控制器
   */
  function segmented(rootEl, cfg) {
    var box = typeof rootEl === 'string' ? byId(rootEl) : rootEl;
    var state = { active: (cfg && cfg.active) || null };
    if (!box) return { getActive: function () { return state.active; }, setActive: function () {} };

    if (cfg && Array.isArray(cfg.tabs) && !box.children.length) {
      cfg.tabs.forEach(function (t) {
        var b = doc.createElement('button');
        b.type = 'button';
        b.className = 'subtab';
        b.setAttribute('data-sub', t.key);
        b.textContent = t.label;
        box.appendChild(b);
      });
    }

    function setActive(key, silent) {
      state.active = key;
      qsa('[data-sub]', box).forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-sub') === key);
      });
      if (!silent && cfg && typeof cfg.onChange === 'function') cfg.onChange(key);
    }

    box.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-sub]') : null;
      if (!btn || !box.contains(btn)) return;
      setActive(btn.getAttribute('data-sub'));
    });

    setActive(state.active || (cfg && cfg.tabs && cfg.tabs[0] ? cfg.tabs[0].key : null), true);
    return { getActive: function () { return state.active; }, setActive: setActive };
  }

  /* ---------------------------------------------------------
   * 七、事件桥接：bio:toast / bio:store-quota
   * --------------------------------------------------------- */
  doc.addEventListener('bio:toast', function (e) {
    var d = (e && e.detail) || {};
    toast(d.text || d.message || '', d.type || 'info', d.ms);
  });

  doc.addEventListener('bio:store-quota', function (e) {
    var d = (e && e.detail) || {};
    if (d.level === 'fail') {
      toast('本地存储空间不足且已降级为临时模式，请尽快导出备份后清理', 'err', 5000);
    } else if (d.level === 'warn') {
      toast('本地存储空间不足，已自动清理较旧数据，建议导出备份', 'warn', 4200);
    }
  });

  /* ---------------------------------------------------------
   * 八、「我的学习」路由兜底（T05 升级 app.js 后自动失效）
   * ---------------------------------------------------------
   * 背景：当前 app.js 的 VIEWS 尚未包含 learning（该改动属于 T05，且不在本任务的可改文件范围内）。
   * 为保证第 7 项导航与 #learning/xxx 深链在 T02 阶段即可用，这里提供最小兜底：
   *   · 仅在 app.js「没有」把 #view-learning 置为激活时才介入；
   *   · app.js 一旦支持 SUB_VIEWS.learning（见设计文档 §6.6），本兜底自动让位；
   *   · 若子模块已存在（BioQuiz / BioNotes / BioReport），按 T05 契约做一次懒初始化。
   */
  var LEARNING_SUBS = ['quiz', 'notes', 'favs', 'report'];
  var LEARNING_MODULES = {
    quiz: 'BioQuiz',
    notes: 'BioNotes',
    favs: 'BioNotes',
    report: 'BioReport'
  };
  var localInited = {};

  /**
   * 解析 hash 为 {view, sub}。
   * @returns {{view:string, sub:string|null}} 路由信息
   */
  function parseHash() {
    var h = String(root.location.hash || '').replace(/^#/, '').trim();
    if (!h) return { view: '', sub: null };
    var parts = h.split('/');
    return { view: parts[0] || '', sub: parts[1] || null };
  }

  /**
   * 兜底激活 learning 视图与其子面板。
   * @returns {boolean} 是否执行了兜底（false = app.js 已接管，无需介入）
   */
  function ensureLearningRoute() {
    var route = parseHash();
    var section = byId('view-learning');
    var chatSection = byId('view-chat');
    if (!section || !chatSection || route.view !== 'learning') return false;

    // 判定 app.js 是否已接管 learning：
    // 旧版 app.js 的 VIEWS 不含 learning，遇到未知 hash 一律回退 view-chat（并把它置为 active）；
    // 升级后的 app.js 会正确只激活 view-learning，此时 chat 不带 active → 本兜底自动退场。
    if (!chatSection.classList.contains('active')) return false;

    var sub = LEARNING_SUBS.indexOf(route.sub) >= 0 ? route.sub : LEARNING_SUBS[0];

    qsa('.view').forEach(function (v) { v.classList.remove('active'); });
    section.classList.add('active');
    qsa('.nav-links a').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-view') === 'learning');
    });
    qsa('#learningTabs .subtab').forEach(function (t) {
      t.classList.toggle('active', t.getAttribute('data-sub') === sub);
    });
    qsa('.subpanel').forEach(function (p) {
      p.classList.toggle('active', p.getAttribute('data-sub') === sub);
    });

    // 子模块若已就绪，按 T05 契约做一次懒初始化 / refresh
    var modName = LEARNING_MODULES[sub];
    var mod = modName && root[modName];
    if (mod && typeof mod.init === 'function' && !localInited[sub]) {
      try { mod.init(byId('learning-' + sub)); localInited[sub] = true; } catch (err) { console.error('[BioUI] 初始化 ' + sub + ' 失败：', err); }
    } else if (mod && typeof mod.refresh === 'function' && localInited[sub]) {
      try { mod.refresh(); } catch (err2) { console.error('[BioUI] 刷新 ' + sub + ' 失败：', err2); }
    } else if (mod && typeof mod.show === 'function' && root[modName] === root.BioNotes) {
      try { mod.show(sub); } catch (err3) { /* 忽略 */ }
    }

    root.scrollTo(0, 0);
    return true;
  }

  /**
   * 延迟一拍执行兜底，确保排在 app.js 的 hashchange 处理之后。
   */
  function ensureLearningRouteDeferred() {
    setTimeout(ensureLearningRoute, 0);
  }

  /**
   * 导航滚动阴影：页面下滚后给 .nav 加 .scrolled（PRD B4：滚动加深阴影）。
   */
  function watchNavShadow() {
    var nav = qs('.nav');
    if (!nav) return;
    var update = function () {
      nav.classList.toggle('scrolled', (root.pageYOffset || doc.documentElement.scrollTop || 0) > 8);
    };
    update();
    root.addEventListener('scroll', throttle(update, 120), { passive: true });
  }

  root.addEventListener('hashchange', ensureLearningRouteDeferred);
  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', function () {
      flushPendingToasts();
      watchNavShadow();
      ensureLearningRouteDeferred();
    });
  } else {
    flushPendingToasts();
    watchNavShadow();
    ensureLearningRouteDeferred();
  }

  /**
   * 输出 body 就绪前排队的 Toast。
   */
  function flushPendingToasts() {
    if (!pendingToasts.length) return;
    var queue = pendingToasts.slice();
    pendingToasts.length = 0;
    queue.forEach(function (t) { toast(t.text, t.kind, t.life); });
  }

  /* ---------------------------------------------------------
   * 九、对外导出
   * --------------------------------------------------------- */
  root.BioUI = {
    /* DOM 小工具 */
    byId: byId,
    qs: qs,
    qsa: qsa,
    /* 提示 */
    toast: toast,
    /* 骨架屏 */
    skeleton: skeleton,
    hideSkeleton: hideSkeleton,
    /* 空状态 / 对话框 */
    empty: empty,
    confirm: confirmBox,
    /* 分段控件 */
    segmented: segmented,
    /* 文本与格式 */
    escapeHtml: escapeHtml,
    formatTime: formatTime,
    formatDuration: formatDuration,
    copyText: copyText,
    /* 函数工具 */
    debounce: debounce,
    throttle: throttle,
    /* 路由兜底（T05 后可不再使用） */
    parseHash: parseHash,
    ensureLearningRoute: ensureLearningRoute
  };
})(window);
