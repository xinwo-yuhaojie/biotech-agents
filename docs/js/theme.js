/* ============================================================
 * js/theme.js —— 主题三态切换（auto / light / dark）
 * ------------------------------------------------------------
 * 全局导出：window.BioTheme
 *
 * 契约（对齐《设计-v2-增量升级.md》§6.2 / §6.3 / 《PRD-v2》§4.2）：
 *   1. 默认 `auto`（跟随系统 prefers-color-scheme）；
 *   2. 解析后的实际 'light' / 'dark' 写入 <html data-theme>；
 *   3. 持久化走 BioStore（不允许直连 localStorage）；
 *   4. 变更时在 document 上派发 `bio:theme` 事件，detail = {theme, mode}，
 *      供 mol3d.js（重设 3Dmol 画布背景）、report.js / mindmap.js 等按需重绘。
 * ============================================================ */
(function (root) {
  'use strict';

  var doc = root.document;
  var VALID = ['auto', 'light', 'dark'];
  /** 当前模式（auto/light/dark），resolve() 后才是真实外观 */
  var mode = 'auto';
  /** 已解析的实际外观（light/dark），缓存用于避免重复派发 */
  var applied = null;
  /** 对外回调集合 */
  var listeners = [];
  /** 上一次是否已挂载 innerHTML 级别的按钮（避免重复绑定） */
  var btnWired = false;

  /**
   * 取系统偏好是否为深色。
   * @returns {boolean} 系统偏好深色返回 true
   */
  function systemPrefersDark() {
    try {
      return !!(root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) {
      return false;
    }
  }

  /**
   * 把三态模式解析为实际外观。
   * @param {string=} m 模式，缺省取当前 mode
   * @returns {'light'|'dark'} 实际外观
   */
  function resolve(m) {
    var mm = m || mode;
    if (mm === 'dark') return 'dark';
    if (mm === 'light') return 'light';
    return systemPrefersDark() ? 'dark' : 'light';
  }

  /**
   * 获取当前模式（未初始化时返回 'auto'）。
   * @returns {'auto'|'light'|'dark'} 模式
   */
  function get() { return mode; }

  /**
   * 取当前实际外观。
   * @returns {'light'|'dark'} 外观
   */
  function current() { return applied || resolve(); }

  /**
   * 更新 <meta name="theme-color"> 与彩色 UA 界面（移动端状态栏）。
   * @param {'light'|'dark'} theme 实际外观
   */
  function syncMeta(theme) {
    try {
      var meta = doc.querySelector('meta[name="theme-color"]');
      if (!meta) return;
      meta.setAttribute('content', theme === 'dark' ? '#0b1220' : '#137a57');
    } catch (e) { /* 忽略 */ }
  }

  /**
   * 套用主题到 DOM，并在变化时派发 bio:theme。
   * @param {boolean=} force 是否强制派发（用于 mol3d 等模块后于事件注册的场景）
   */
  function apply(force) {
    var theme = resolve();
    doc.documentElement.setAttribute('data-theme', theme);
    syncMeta(theme);
    updateButton(theme);
    if (force || theme !== applied) {
      applied = theme;
      try {
        doc.dispatchEvent(new CustomEvent('bio:theme', { detail: { theme: theme, mode: mode } }));
      } catch (e) { /* 忽略 */ }
      listeners.forEach(function (cb) {
        try { cb(theme, mode); } catch (e2) { console.error('[BioTheme] onChange 回调异常：', e2); }
      });
    }
  }

  /**
   * 设置主题模式并持久化。
   * @param {'auto'|'light'|'dark'} m 目标模式
   * @param {boolean=} silent true 时不落盘（用于初始化时读取）
   * @returns {'auto'|'light'|'dark'} 生效后的模式
   */
  function set(m, silent) {
    if (VALID.indexOf(m) < 0) m = 'auto';
    mode = m;
    if (!silent) {
      if (root.BioStore && typeof root.BioStore.setThemeMode === 'function') {
        root.BioStore.setThemeMode(m);
      } else {
        console.warn('[BioTheme] BioStore 缺失，本次切换不会被持久化');
      }
    }
    apply();
    return mode;
  }

  /**
   * 三态循环：浅色 → 深色 → 跟随系统 → 浅色 …
   * @returns {'auto'|'light'|'dark'} 切换后的模式
   */
  function toggle() {
    var order = ['light', 'dark', 'auto'];
    var idx = order.indexOf(mode);
    return set(order[(idx + 1) % order.length]);
  }

  /**
   * 注册主题变更回调（除了 bio:theme 事件之外的补充入口）。
   * @param {Function} cb 回调 (theme, mode) => void
   * @returns {Function} 取消注册函数
   */
  function onChange(cb) {
    if (typeof cb === 'function') listeners.push(cb);
    return function off() {
      var i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  /* ---------------------------------------------------------
   * 导航右上角按钮挂载
   * --------------------------------------------------------- */

  /** 三态图标与无障碍文案 */
  var ICONS = { light: '☀️', dark: '🌙', auto: '🖥️' };
  var LABELS = { light: '当前：浅色模式，点击切换为深色', dark: '当前：深色模式，点击切换为跟随系统', auto: '当前：跟随系统，点击切换为浅色' };

  /**
   * 若 index.html 未提供 #themeToggle，则动态创建并插入导航栏，保证 theme.js 可独立工作。
   * @returns {HTMLElement|null} 按钮节点
   */
  function ensureButton() {
    var btn = doc.getElementById('themeToggle');
    if (btn) return btn;
    var inner = doc.querySelector('.nav-inner');
    if (!inner) return null;
    btn = doc.createElement('button');
    btn.id = 'themeToggle';
    btn.className = 'theme-toggle';
    btn.type = 'button';
    inner.appendChild(btn);
    return btn;
  }

  /**
   * 同步按钮图标 / 提示文案 / aria 属性。
   * @param {'light'|'dark'} theme 实际外观（仅用于兜底，图标按 mode 显示）
   */
  function updateButton(theme) {
    var btn = doc.getElementById('themeToggle');
    if (!btn) return;
    var icon = ICONS[mode] || ICONS.auto;
    btn.textContent = icon;
    btn.setAttribute('aria-label', LABELS[mode] || LABELS.auto);
    btn.setAttribute('title', LABELS[mode] || LABELS.auto);
    btn.setAttribute('data-mode', mode);
    btn.setAttribute('data-theme-state', theme || current());
  }

  /**
   * 给按钮绑定点击（幂等，重复调用只会绑一次）。
   * @returns {boolean} 是否成功绑定
   */
  function wireButton() {
    var btn = ensureButton();
    if (!btn || btnWired) return false;
    btn.addEventListener('click', function () {
      toggle();
      if (root.BioUI && typeof root.BioUI.toast === 'function') {
        var tips = { light: '已切换为浅色模式', dark: '已切换为深色模式', auto: '已跟随系统主题' };
        root.BioUI.toast(tips[mode], 'info', 1600);
      }
    });
    btnWired = true;
    return true;
  }

  /* ---------------------------------------------------------
   * 初始化
   * --------------------------------------------------------- */

  /**
   * 初始化：读取持久化模式 → 套用 → 绑定按钮与系统偏好监听。
   * 可重复调用（幂等）。
   * @returns {'auto'|'light'|'dark'} 初始化后的模式
   */
  function init() {
    if (root.BioStore && typeof root.BioStore.getThemeMode === 'function') {
      var saved = root.BioStore.getThemeMode();
      mode = VALID.indexOf(saved) >= 0 ? saved : 'auto';
    }
    // 把模式写回 store（首次访问时建立默认键；silent 以避免无谓写盘——这里需要落盘，故不 silent）
    if (root.BioStore && typeof root.BioStore.setThemeMode === 'function') {
      root.BioStore.setThemeMode(mode);
    }
    apply(true);
    wireButton();

    // 跟随系统：系统偏好变化时实时切换
    if (root.matchMedia && typeof root.matchMedia === 'function') {
      try {
        var mq = root.matchMedia('(prefers-color-scheme: dark)');
        var handler = function () { if (mode === 'auto') apply(); };
        if (typeof mq.addEventListener === 'function') mq.addEventListener('change', handler);
        else if (typeof mq.addListener === 'function') mq.addListener(handler); // Safari < 14
      } catch (e) { /* 忽略：老旧浏览器不支持则保持一次性解析 */ }
    }

    // 多标签页同步
    root.addEventListener('storage', function (e) {
      if (!e || e.key !== 'bio.v2.theme') return;
      if (VALID.indexOf(e.newValue) >= 0) {
        mode = e.newValue;
        apply();
      }
    });

    return mode;
  }

  root.BioTheme = {
    init: init,
    get: get,
    set: set,
    toggle: toggle,
    resolve: resolve,
    current: current,
    onChange: onChange,
    /** 常量：合法模式列表，便于其它模块做校验 UI */
    modes: VALID.slice()
  };

  // DOM 就绪即初始化；脚本在 body 底部时立即执行
  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
