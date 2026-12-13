/*
 * js/chat.js —— 智能体问答板块（T03：真流式 + 对话体验升级）
 * ---------------------------------------------------------------------------
 * 全局导出：window.BioChat（init / ask / stop / newSession / setCategory / getLog）
 * 全局工具：window.BioUtil（esc / inline / renderMarkdown / renderMarkdownStream /
 *           uid / fmtTime / clamp）；window.renderMarkdown 保留为向后兼容别名。
 *
 * 逻辑：
 *   1) 联网：优先走 BioStream（SSE 真流式），边生成边渲染，首字到达即切换；
 *   2) 流式失败 / 无内容：降级到一次性 /api/chat；
 *   3) 再失败：降级到 BioKB 本地知识库（file:// 直接走本地，不发无谓请求）；
 *   4) 每轮气泡带「停止生成 / 重新生成 / 复制回答 / 收藏」操作条；
 *   5) 回答完成后给 2~4 条追问建议；问答区提供 kb.js 13 分类快捷入口；
 *   6) 会话经 BioStore 持久化（可选能力，缺失时自动跳过，不影响主流程）。
 *
 * DOM 契约（不可改）：chatBox / chatInput / sendBtn / chatWelcome / suggestList
 */
(function (root) {
  'use strict';

  var doc = root.document;

  /* ---------- 常量 ---------- */
  var SLOW_SEC = 15;          // 超过该秒数提示「模型较慢」
  var HISTORY_MAX = 12;       // 送给后端的历史轮数
  var FOLLOWUP_MAX = 4;       // 追问建议上限
  var FOLLOWUP_MIN = 2;       // 追问建议下限
  var PARTIAL_KEEP = 8;       // 已出字数超过该值时，中断也保留内容
  var STYLE_ID = 'bio-chat-t03-style';

  /* ==========================================================
   * 一、轻量 Markdown 渲染
   * ========================================================== */

  /**
   * HTML 转义。
   * @param {*} s 输入
   * @returns {string} 转义结果
   */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /**
   * 行内语法：**加粗**、`代码`、[链接](url)。
   * @param {string} s 原始文本
   * @returns {string} HTML
   */
  function inline(s) {
    s = esc(s);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/`(.+?)`/g, '<code>$1</code>');
    /* 链接仅放行 http/https：阻断 javascript:、data: 等伪协议，避免 AI 输出诱导执行脚本。
       s 已先行转义，href 中的引号已被编码，无法闭合属性。 */
    s = s.replace(/\[(.+?)\]\((..+?)\)/g, function (m, label, href) {
      return /^https?:\/\//i.test(href)
        ? '<a href="' + href + '" target="_blank" rel="noopener noreferrer">' + label + '</a>'
        : label;
    });
    return s;
  }

  /**
   * 切分 Markdown 为「块」（空行分隔；``` 围栏内的空行不切分，避免代码块被拆散）。
   * @param {string} src 源文本
   * @returns {Array<string>} 块数组
   */
  function splitBlocks(src) {
    var lines = String(src || '').split('\n');
    var blocks = [];
    var cur = [];
    var inFence = false;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (/^\s*```/.test(ln)) inFence = !inFence;
      if (!inFence && ln.trim() === '') {
        if (cur.length) { blocks.push(cur.join('\n')); cur = []; }
        continue;
      }
      cur.push(ln);
    }
    if (cur.length) blocks.push(cur.join('\n'));
    return blocks;
  }

  /**
   * 渲染一段 Markdown（支持 ``` 围栏代码块、# 标题、列表、引用、**加粗**、`代码`、---）。
   * 未闭合的代码围栏会自动闭合，保证流式过程中不出现标签截断。
   * @param {string} md Markdown 文本
   * @returns {string} HTML
   */
  function renderMarkdown(md) {
    var lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
    var html = '';
    var inUL = false, inOL = false;
    var fence = null; // {lang, lines}

    function closeLists() {
      if (inUL) { html += '</ul>'; inUL = false; }
      if (inOL) { html += '</ol>'; inOL = false; }
    }
    function closeFence() {
      if (fence === null) return;
      html += '<pre><code>' + esc(fence.lines.join('\n')) + '</code></pre>';
      fence = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      var t = ln.trim();
      if (/^\s*```/.test(t)) {          // 代码围栏开关
        closeLists();
        if (fence === null) fence = { lang: t.slice(3).trim(), lines: [] };
        else closeFence();
        continue;
      }
      if (fence !== null) { fence.lines.push(ln); continue; } // 围栏内原样保留（含缩进）
      if (t === '') { closeLists(); continue; }
      var hm = t.match(/^(#{1,3})\s+(.*)$/);
      if (hm) { closeLists(); var lv = hm[1].length; html += '<h' + (lv + 3) + '>' + inline(hm[2]) + '</h' + (lv + 3) + '>'; continue; }
      if (t === '---') { closeLists(); html += '<hr/>'; continue; }
      if (/^>\s+/.test(t)) { closeLists(); html += '<blockquote>' + inline(t.replace(/^>\s+/, '')) + '</blockquote>'; continue; }
      var um = t.match(/^[-*]\s+(.*)$/);
      if (um) { if (!inUL) { closeLists(); html += '<ul>'; inUL = true; } html += '<li>' + inline(um[1]) + '</li>'; continue; }
      var om = t.match(/^\d+\.\s+(.*)$/);
      if (om) { if (!inOL) { closeLists(); html += '<ol>'; inOL = true; } html += '<li>' + inline(om[1]) + '</li>'; continue; }
      closeLists(); html += '<p>' + inline(t) + '</p>';
    }
    closeLists();
    closeFence(); // 流式过程中的未闭合围栏在此兜底
    return html;
  }

  /**
   * 流式 Markdown 渲染器：把文本切成块，逐块增量更新 DOM。
   * 只新建/更新发生变化的块，避免整段 innerHTML 重排导致的闪烁与滚动跳动。
   * @param {HTMLElement} host 宿主元素（气泡）
   * @constructor
   */
  function StreamRenderer(host) {
    this.host = host;
    this.buf = '';
    this.els = [];
    this.raf = null;
    this.cursor = doc.createElement('span');
    this.cursor.className = 'type-cursor';
    host.appendChild(this.cursor);
  }

  /**
   * 追加增量文本（内部用 rAF 节流）。
   * @param {string} text 增量文本
   */
  StreamRenderer.prototype.push = function (text) {
    if (!text) return;
    this.buf += text;
    this.schedule();
  };

  /** 请求下一帧刷新（不支持 rAF 时用定时器兜底） */
  StreamRenderer.prototype.schedule = function () {
    if (this.raf) return;
    var self = this;
    var raf = root.requestAnimationFrame || function (cb) { return setTimeout(cb, 32); };
    this.raf = raf(function () { self.raf = null; self.flush(); });
  };

  /** 立即把缓冲区渲染到 DOM */
  StreamRenderer.prototype.flush = function () {
    var blocks = splitBlocks(this.buf);
    for (var i = 0; i < blocks.length; i++) {
      var html = renderMarkdown(blocks[i]);
      var el = this.els[i];
      if (!el) {
        el = doc.createElement('div');
        el.className = 'md-block';
        this.els[i] = el;
        this.host.insertBefore(el, this.cursor);
      }
      if (el.__html !== html) { el.innerHTML = html; el.__html = html; }
    }
    while (this.els.length > blocks.length) {
      var extra = this.els.pop();
      if (extra && extra.parentNode) extra.parentNode.removeChild(extra);
    }
    scrollFollow();
  };

  /** 结束渲染：冲刷剩余内容并移除光标 */
  StreamRenderer.prototype.finish = function () {
    this.flush();
    if (this.cursor && this.cursor.parentNode) this.cursor.parentNode.removeChild(this.cursor);
  };

  /** 清空已渲染内容（降级重来时使用） */
  StreamRenderer.prototype.reset = function () {
    this.buf = '';
    while (this.els.length) {
      var e = this.els.pop();
      if (e && e.parentNode) e.parentNode.removeChild(e);
    }
  };

  /**
   * 兼容设计文档 §6.1 的流式渲染入口（一次性渲染整段，供其它模块复用）。
   * @param {HTMLElement} host 宿主元素
   * @param {string} md Markdown 文本
   * @returns {StreamRenderer} 渲染器实例
   */
  function renderMarkdownStream(host, md) {
    var r = new StreamRenderer(host);
    r.push(md);
    r.finish();
    return r;
  }

  /* ---------- 其它通用工具（供全站复用） ---------- */
  /**
   * 生成局部唯一 id。
   * @param {string=} prefix 前缀
   * @returns {string} id
   */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }
  /**
   * 时间格式化 HH:mm。
   * @param {number|Date} ts 时间戳
   * @returns {string} 时间串
   */
  function fmtTime(ts) {
    var d = ts instanceof Date ? ts : new Date(Number(ts));
    if (!d || isNaN(d.getTime())) return '';
    function p2(n) { return n < 10 ? '0' + n : String(n); }
    return p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  /**
   * 区间收敛。
   * @param {number} v 值
   * @param {number} lo 下限
   * @param {number} hi 上限
   * @returns {number} 收敛结果
   */
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  root.BioUtil = {
    esc: esc,
    inline: inline,
    renderMarkdown: renderMarkdown,
    renderMarkdownStream: renderMarkdownStream,
    uid: uid,
    fmtTime: fmtTime,
    clamp: clamp
  };
  root.renderMarkdown = renderMarkdown; // 向后兼容别名

  /* ==========================================================
   * 二、DOM 与状态
   * ========================================================== */
  var chatBox, chatInput, sendBtn, welcome, suggestList;
  var chatContainer, catsWrap, jumpBtn;
  var chatLog = [];        // 多轮对话历史（{role:'user'|'assistant', content}）
  var current = null;      // 当前进行中的一轮（turn）
  var activeCategory = ''; // 当前选中的分类（随请求发给后端做领域限定）
  var autoScroll = true;   // 是否自动滚到底
  var sessionId = null;    // BioStore 会话 id

  /**
   * 按 id 取元素。
   * @param {string} id 元素 id
   * @returns {HTMLElement|null} 元素
   */
  function el(id) { return doc.getElementById(id); }

  /**
   * 轻提示（BioUI 缺失时静默降级）。
   * @param {string} text 文案
   * @param {string=} type 类型
   */
  function toast(text, type) {
    if (root.BioUI && typeof root.BioUI.toast === 'function') {
      root.BioUI.toast(text, type || 'info', 2200);
    }
  }

  /**
   * 是否处于可发请求的联网环境（file:// 直接打开时返回 false）。
   * @returns {boolean} 是否联网可请求
   */
  function isOnline() {
    return String(root.location && root.location.protocol || '').indexOf('http') === 0;
  }

  /**
   * 追加一条气泡。
   * @param {'user'|'bot'} role 角色
   * @param {string} html 气泡内容
   * @returns {HTMLElement} 气泡元素
   */
  function addBubble(role, html) {
    var msg = doc.createElement('div');
    msg.className = 'msg ' + role;
    var av = doc.createElement('div');
    av.className = 'av';
    av.textContent = role === 'user' ? '🙂' : '🧬';
    var bubble = doc.createElement('div');
    bubble.className = 'bubble';
    bubble.innerHTML = html;
    msg.appendChild(av);
    msg.appendChild(bubble);
    chatBox.appendChild(msg);
    scrollFollow(true);
    return bubble;
  }

  /**
   * 隐藏欢迎屏。
   */
  function hideWelcome() {
    if (welcome && welcome.parentNode) welcome.remove();
  }

  /**
   * 自动滚动跟随（用户在上方浏览时不打扰）。
   * @param {boolean=} force 是否强制滚动
   */
  function scrollFollow(force) {
    if (!chatBox) return;
    if (force || autoScroll) chatBox.scrollTop = chatBox.scrollHeight;
  }

  /* ==========================================================
   * 三、新增样式（仅用 tokens.css 变量，主题自动适配）
   * 说明：T03 不改动 css/style.css，这里以一次性内联 style 补齐新增 DOM 的样式。
   * ========================================================== */
  function ensureStyle() {
    if (doc.getElementById(STYLE_ID)) return;
    var st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.chat-container{position:relative;}',
      '.chat-cats{display:flex;flex-direction:column;gap:6px;padding:8px var(--sp-3);border-top:1px dashed var(--line);background:var(--surface-2);}',
      '.chat-cats-row{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-ms-overflow-style:none;-webkit-overflow-scrolling:touch;}',
      '.chat-cats-row::-webkit-scrollbar{display:none;}',
      '.chat-cats-row .chip{flex:none;}',
      '.chat-cat-q{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}',
      '.chat-cat-q .chip{font-size:var(--fs-xs);padding:4px 10px;min-height:28px;}',
      '.chat-cat-tip{font-size:var(--fs-xs);color:var(--gray);}',
      '.bubble .wait-row{display:flex;align-items:center;gap:2px;}',
      '.bubble .md-block+.md-block{margin-top:6px;}',
      '.bubble .bubble-note{margin-top:8px;font-size:var(--fs-xs);color:var(--warn-ink);background:var(--warn-weak);border:1px solid var(--line);border-radius:var(--radius-sm);padding:6px 10px;}',
      '.chat-jump{position:absolute;right:14px;bottom:88px;z-index:var(--z-sticky);width:38px;height:38px;border-radius:var(--radius-pill);border:1px solid var(--line);background:var(--surface-1);color:var(--ink-soft);box-shadow:var(--shadow-sm);cursor:pointer;display:none;align-items:center;justify-content:center;}',
      '.chat-jump.show{display:flex;}',
      '@media (max-width:640px){.chat-jump{bottom:80px;}}'
    ].join('');
    (doc.head || doc.documentElement).appendChild(st);
  }

  /* ==========================================================
   * 四、会话持久化（BioStore 可选）
   * ========================================================== */
  /**
   * 取（必要时创建）当前会话 id。
   * @returns {string|null} 会话 id
   */
  function ensureSession() {
    if (sessionId) return sessionId;
    if (!root.BioStore || typeof root.BioStore.getSessions !== 'function') return null;
    try {
      var list = root.BioStore.getSessions();
      if (list && list.length) { sessionId = list[0].id; return sessionId; }
      var s = root.BioStore.createSession('生物技术问答');
      sessionId = s.id;
    } catch (e) {
      sessionId = null;
    }
    return sessionId;
  }

  /**
   * 追加一条消息到持久化会话。
   * @param {'user'|'assistant'} role 角色
   * @param {string} content 正文
   * @param {string} category 分类
   * @param {string} source 来源 llm / kb
   */
  function persistMessage(role, content, category, source) {
    var sid = ensureSession();
    if (!sid || !root.BioStore || typeof root.BioStore.appendMessage !== 'function') return;
    try {
      root.BioStore.appendMessage(sid, {
        role: role, content: String(content || ''), source: source || 'llm', category: category || ''
      });
    } catch (e) { /* 持久化失败不影响问答 */ }
  }

  /**
   * 恢复上一次会话（页面刷新后延续上下文）。
   */
  function restoreHistory() {
    if (!root.BioStore || typeof root.BioStore.getSessions !== 'function') return;
    var list = null;
    try { list = root.BioStore.getSessions(); } catch (e) { return; }
    if (!list || !list.length) return;
    var msgs = (list[0].messages || []).slice(-20);
    if (!msgs.length) return;
    sessionId = list[0].id;
    hideWelcome();
    msgs.forEach(function (m) {
      var isBot = m.role === 'assistant';
      addBubble(isBot ? 'bot' : 'user', isBot ? renderMarkdown(m.content) : renderMarkdown(esc(m.content)));
      chatLog.push({ role: isBot ? 'assistant' : 'user', content: m.content });
    });
    scrollFollow(true);
    toast('已恢复上次对话（' + msgs.length + ' 条消息）');
  }

  /**
   * 新建对话：清空视图与内存历史（不影响已持久化的旧会话）。
   */
  function newSession() {
    if (current) stopCurrent(true);
    chatLog = [];
    sessionId = null;
    if (chatBox) chatBox.innerHTML = '';
    if (welcome && !welcome.parentNode && chatBox) chatBox.appendChild(welcome);
    ensureSession();
    toast('已开启新对话', 'ok');
  }

  /* ==========================================================
   * 五、本地知识库兜底
   * ========================================================== */
  /**
   * 构造「检索到的知识点」折叠区。
   * @param {Object} retrieval BioKB.retrieve 结果
   * @returns {string} HTML
   */
  function buildSourceFooter(retrieval) {
    var hits = (retrieval && retrieval.hits) ? retrieval.hits : [];
    var shown = hits.filter(function (h) { return h.score >= 2; }).slice(0, 3);
    if (!shown.length) return '';
    var cm = {};
    if (root.BioKB && root.BioKB.getCats) {
      root.BioKB.getCats().forEach(function (c) { cm[c.id] = c.short; });
    }
    var items = shown.map(function (h) {
      return '<li>' + esc(h.entry.question) + ' <span class="src-cat">' + esc(cm[h.entry.category] || '') + '</span></li>';
    }).join('');
    return '<details><summary>📚 本次检索到的知识点（' + shown.length + '）</summary><ul class="src-list">' + items + '</ul></details>';
  }

  /**
   * 本地知识库作答。
   * @param {string} input 提问
   * @returns {{md:string, footer:string}} Markdown 正文与来源脚注
   */
  function localAnswer(input) {
    var retrieval = root.BioKB.retrieve(input, 5);
    return {
      md: root.BioKB.buildLocalAnswer(input, retrieval),
      footer: buildSourceFooter(retrieval)
    };
  }

  /**
   * 用本地知识库完成本轮（最终降级）。
   * @param {Object} rec 本轮记录
   * @param {string} reason 降级原因
   */
  function finishWithLocal(rec, reason) {
    if (rec.finished) return;
    clearWait(rec);
    rec.source = 'kb';
    var ans = localAnswer(rec.userText);
    rec.renderer.reset();
    rec.renderer.push(ans.md);
    rec.text = ans.md;
    rec.localHtml = ans.footer;
    finishTurn(rec, { note: '当前由内置知识库作答' + (reason ? '（' + reason + '）' : '') });
  }

  /* ==========================================================
   * 六、等待反馈
   * ========================================================== */
  /**
   * 启动「思考中 + 已等待 Xs」计时反馈（重复调用会先清掉上一次）。
   * @param {Object} rec 本轮记录
   * @param {string=} label 自定义前缀文案
   */
  function startWait(rec, label) {
    clearWait(rec);
    rec.waitLabel = label || '智能体正在思考…';
    rec.waitEl = doc.createElement('div');
    rec.waitEl.className = 'wait-row';
    rec.bubble.insertBefore(rec.waitEl, rec.bubble.firstChild);
    paintWait(rec);
    rec.waitTimer = setInterval(function () { paintWait(rec); }, 1000);
  }

  /**
   * 刷新等待文案（含 >15s 的「模型较慢」提示）。
   * @param {Object} rec 本轮记录
   */
  function paintWait(rec) {
    if (!rec.waitEl) return;
    var sec = Math.max(0, Math.round((Date.now() - rec.startAt) / 1000));
    var extra = sec >= SLOW_SEC ? ' · 模型较慢，可继续等待或点「停止生成」' : '';
    rec.waitEl.innerHTML = '<span class="typing-dots"><i></i><i></i><i></i></span>' +
      '<span class="think-txt">' + esc(rec.waitLabel || '智能体正在思考…') + ' 已等待 ' + sec + 's' + extra + '</span>';
  }

  /**
   * 清除等待反馈（首字到达或结束时调用）。
   * @param {Object} rec 本轮记录
   */
  function clearWait(rec) {
    if (rec.waitTimer) { clearInterval(rec.waitTimer); rec.waitTimer = null; }
    if (rec.waitEl && rec.waitEl.parentNode) rec.waitEl.parentNode.removeChild(rec.waitEl);
    rec.waitEl = null;
  }

  /* ==========================================================
   * 七、生成中状态与操作条
   * ========================================================== */
  /**
   * 切换「生成中」状态（禁用发送按钮等）。
   * @param {boolean} on 是否生成中
   */
  function setGenerating(on) {
    if (sendBtn) sendBtn.disabled = !!on;
    if (chatInput) chatInput.classList.toggle('generating', !!on);
  }

  /** 生成中显示的操作 */
  var GEN_ACTIONS = [{ act: 'stop', label: '⏹ 停止生成' }];
  /** 完成后显示的操作 */
  var DONE_ACTIONS = [
    { act: 'regen', label: '🔄 重新生成' },
    { act: 'copy', label: '📋 复制回答' },
    { act: 'fav', label: '⭐ 收藏' }
  ];

  /**
   * 渲染（或刷新）气泡操作条。
   * @param {Object} rec 本轮记录
   */
  function refreshActions(rec) {
    if (!rec.actionsEl) {
      rec.actionsEl = doc.createElement('div');
      rec.actionsEl.className = 'bubble-actions';
      rec.actionsEl.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('button[data-act]') : null;
        if (!btn) return;
        var act = btn.getAttribute('data-act');
        if (act === 'stop') stopCurrent(false);
        else if (act === 'regen') regenerate(rec);
        else if (act === 'copy') copyAnswer(rec);
        else if (act === 'fav') favAnswer(rec);
      });
    }
    var list = rec.finished ? DONE_ACTIONS : GEN_ACTIONS;
    rec.actionsEl.innerHTML = list.map(function (a) {
      return '<button type="button" data-act="' + a.act + '">' + a.label + '</button>';
    }).join('');
    rec.bubble.appendChild(rec.actionsEl); // 始终保持在气泡末尾
  }

  /**
   * 复制回答（复制 Markdown 原文，非渲染后的 HTML）。
   * @param {Object} rec 本轮记录
   */
  function copyAnswer(rec) {
    var text = rec.text || '';
    if (!text) { toast('暂无可复制内容', 'warn'); return; }
    if (root.BioUI && typeof root.BioUI.copyText === 'function') {
      root.BioUI.copyText(text, { successText: '已复制回答（Markdown 原文）' });
      return;
    }
    try {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      doc.body.appendChild(ta);
      ta.select();
      doc.execCommand('copy');
      doc.body.removeChild(ta);
      toast('已复制回答', 'ok');
    } catch (e) {
      toast('复制失败，请手动选择文本', 'err');
    }
  }

  /**
   * 收藏本轮问答（BioStore 可选）。
   * @param {Object} rec 本轮记录
   */
  function favAnswer(rec) {
    if (!root.BioStore || typeof root.BioStore.addFavorite !== 'function') {
      toast('收藏功能暂不可用', 'warn');
      return;
    }
    try {
      root.BioStore.addFavorite({
        type: 'qa',
        refId: uid('qa'),
        title: String(rec.userText || '').slice(0, 60),
        snippet: String(rec.text || '').slice(0, 300)
      });
      toast('已收藏到「我的学习」', 'ok');
    } catch (e) {
      toast('收藏失败', 'err');
    }
  }

  /**
   * 停止当前生成（用户点击「停止生成」）。
   * @param {boolean} silent 是否静默（不提示）
   */
  function stopCurrent(silent) {
    if (!current) return;
    var rec = current;
    if (rec.handle && typeof rec.handle.abort === 'function') rec.handle.abort();
    else finishTurn(rec, { note: '已手动停止' });
    if (!silent) toast('已停止生成', 'warn');
  }

  /**
   * 重新生成上一轮回答。
   * @param {Object} rec 本轮记录
   */
  function regenerate(rec) {
    if (current) { toast('正在生成中，请先停止', 'warn'); return; }
    // 去掉上一轮的 assistant 记录，避免污染 history
    if (chatLog.length && chatLog[chatLog.length - 1].role === 'assistant') chatLog.pop();
    if (!rec.userText) return;
    // reuse：复用同一个气泡，且不再重复推 user（history 中已存在）
    startTurn(rec.userText, { category: rec.category, reuse: rec, skipUserPush: true });
  }

  /* ==========================================================
   * 八、追问建议
   * ========================================================== */
  /**
   * 生成本轮追问建议（KB 命中 + getRelated + 规则模板 + 推荐问题兜底）。
   * @param {string} text 本轮提问
   * @returns {Array<string>} 2~4 条追问
   */
  function buildFollowups(text) {
    var out = [];
    var seen = {};
    var self = String(text || '').trim();

    /**
     * 去重追加。
     * @param {string} q 候选问题
     */
    function add(q) {
      q = String(q == null ? '' : q).trim();
      if (!q || seen[q] || q === self || out.length >= FOLLOWUP_MAX + 4) return;
      seen[q] = 1;
      out.push(q);
    }

    if (root.BioKB && typeof root.BioKB.retrieve === 'function') {
      var r = root.BioKB.retrieve(text, 5);
      var hits = (r && r.hits ? r.hits : []).filter(function (h) { return h.score >= 3; });
      hits.slice(0, 2).forEach(function (h) { add(h.entry.question); });
      var top = hits[0];
      if (top && typeof root.BioKB.getRelated === 'function') {
        root.BioKB.getRelated(top.entry.id, 3).forEach(function (e) { add(e.question); });
      }
      if (top) { // 规则化追问：围绕命中知识点的核心词构造
        var topic = (top.entry.keywords && top.entry.keywords[0]) ||
          String(top.entry.question || '').replace(/[？?。]$/, '');
        add(topic + ' 的具体过程是怎样的？');
        add('能举一个' + topic + ' 的应用实例吗？');
        add('学习' + topic + ' 有哪些常见误区？');
      }
    }
    if (root.BioKB && typeof root.BioKB.getSuggest === 'function') {
      root.BioKB.getSuggest().forEach(function (q) { add(q); });
    }
    return out.slice(0, Math.max(FOLLOWUP_MIN, FOLLOWUP_MAX));
  }

  /**
   * 渲染追问建议 chips。
   * @param {Object} rec 本轮记录
   */
  function renderFollowups(rec) {
    var list = buildFollowups(rec.userText);
    if (!list.length) return;
    var wrap = doc.createElement('div');
    wrap.className = 'followup-list';
    wrap.innerHTML = '<span class="chat-cat-tip">你可能还想问：</span>' + list.map(function (q) {
      return '<button type="button" class="chip" data-q="' + esc(q) + '">' + esc(q) + '</button>';
    }).join('');
    Array.prototype.forEach.call(wrap.querySelectorAll('button[data-q]'), function (b) {
      b.addEventListener('click', function () { ask(b.getAttribute('data-q')); });
    });
    rec.followEl = wrap;
    rec.bubble.appendChild(wrap);
  }

  /* ==========================================================
   * 九、分类快捷入口
   * ========================================================== */
  /**
   * 取分类中文名。
   * @param {string} id 分类 id
   * @returns {string} 名称
   */
  function catName(id) {
    if (!root.BioKB || !root.BioKB.getCats) return id;
    var hit = root.BioKB.getCats().filter(function (c) { return c.id === id; })[0];
    return hit ? hit.name : id;
  }

  /**
   * 构建 13 分类 chip 栏（插入到输入框上方）。
   */
  function buildCats() {
    if (!chatContainer) return;
    var inputRow = chatContainer.querySelector('.chat-input-row');
    catsWrap = doc.createElement('div');
    catsWrap.className = 'chat-cats';
    catsWrap.innerHTML =
      '<div class="chat-cats-row" id="chatCats"></div>' +
      '<div class="chat-cat-q" id="chatCatQuestions"><span class="chat-cat-tip">选一个分类，查看推荐提问 👆</span></div>';
    if (inputRow) chatContainer.insertBefore(catsWrap, inputRow);
    else chatContainer.appendChild(catsWrap);

    var row = el('chatCats');
    var cats = (root.BioKB && root.BioKB.getCats) ? root.BioKB.getCats() : [];
    row.innerHTML = cats.map(function (c) {
      return '<button type="button" class="chip" data-cat="' + esc(c.id) + '" title="' + esc(c.name) + '">' +
        esc(c.icon) + ' ' + esc(c.short) + '</button>';
    }).join('') + '<button type="button" class="chip" data-act="new">🆕 新对话</button>';

    row.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!btn) return;
      if (btn.getAttribute('data-act') === 'new') { newSession(); return; }
      var cat = btn.getAttribute('data-cat');
      if (!cat) return;
      setCategory(activeCategory === cat ? '' : cat); // 再次点击取消选中
    });
  }

  /**
   * 设置当前分类并展示该分类推荐提问。
   * @param {string} cat 分类 id，空串表示不限
   */
  function setCategory(cat) {
    activeCategory = cat || '';
    var row = el('chatCats');
    if (row) {
      Array.prototype.forEach.call(row.querySelectorAll('button[data-cat]'), function (b) {
        b.classList.toggle('active', b.getAttribute('data-cat') === activeCategory);
      });
    }
    var q = el('chatCatQuestions');
    if (!q) return;
    if (!activeCategory) {
      q.innerHTML = '<span class="chat-cat-tip">选一个分类，查看推荐提问 👆</span>';
      return;
    }
    var qs = (root.BioKB && root.BioKB.getCatQuestions) ? root.BioKB.getCatQuestions(activeCategory) : [];
    if (!qs.length) {
      q.innerHTML = '<span class="chat-cat-tip">' + esc(catName(activeCategory)) + '：暂无推荐提问</span>';
      return;
    }
    q.innerHTML = '<span class="chat-cat-tip">' + esc(catName(activeCategory)) + ' · 推荐提问：</span>' +
      qs.slice(0, 6).map(function (t) {
        return '<button type="button" class="chip" data-q="' + esc(t) + '">' + esc(t) + '</button>';
      }).join('');
    Array.prototype.forEach.call(q.querySelectorAll('button[data-q]'), function (b) {
      b.addEventListener('click', function () { ask(b.getAttribute('data-q')); });
    });
    scrollFollow();
  }

  /* ==========================================================
   * 十、一轮问答的主流程
   * ========================================================== */
  /**
   * 开启一轮问答（新建或复用气泡）。
   * @param {string} userText 提问
   * @param {Object=} opts {category, reuse, skipUserPush}
   * @returns {Object} 本轮记录
   */
  function startTurn(userText, opts) {
    opts = opts || {};
    var rec = {
      userText: userText,
      category: opts.category || activeCategory || '',
      text: '',
      source: 'llm',
      localHtml: '',
      finished: false,
      handle: null,
      waitEl: null,
      waitTimer: null,
      startAt: Date.now(),
      bubble: null,
      renderer: null,
      actionsEl: null,
      followEl: null
    };

    if (opts.reuse && opts.reuse.bubble) {
      rec.bubble = opts.reuse.bubble;
      rec.bubble.innerHTML = '';
    } else {
      rec.bubble = addBubble('bot', '');
    }

    if (!opts.skipUserPush) {
      chatLog.push({ role: 'user', content: userText });
      persistMessage('user', userText, rec.category, 'llm');
      if (root.BioStore && typeof root.BioStore.bumpUsage === 'function') {
        try { root.BioStore.bumpUsage('ask', rec.category); } catch (e) { /* 埋点失败忽略 */ }
      }
    }

    rec.renderer = new StreamRenderer(rec.bubble);
    current = rec;
    setGenerating(true);
    refreshActions(rec);
    startWait(rec);

    if (!isOnline()) { finishWithLocal(rec, '本地打开'); return rec; }
    runStream(rec);
    return rec;
  }

  /**
   * 第一级：SSE 真流式。
   * @param {Object} rec 本轮记录
   */
  function runStream(rec) {
    var canStream = root.BioStream &&
      typeof root.BioStream.open === 'function' &&
      root.BioStream.isAvailable();
    if (root.BioStore && typeof root.BioStore.getSettings === 'function') {
      try { if (root.BioStore.getSettings().stream === false) canStream = false; } catch (e) { /* 忽略 */ }
    }
    if (!canStream) { runOnce(rec); return; }

    rec.handle = root.BioStream.open({
      message: rec.userText,
      history: chatLog.slice(0, -1).slice(-HISTORY_MAX),
      category: rec.category,
      onMeta: function () { /* 模型信息暂不展示 */ },
      onDelta: function (piece) {
        if (rec.finished) return;       // 已被用户停止，忽略后续增量
        clearWait(rec);                 // 首字到达即撤掉等待提示
        rec.text += piece;
        rec.renderer.push(piece);
      },
      onReasoning: function () { /* showReasoning 默认关闭 */ },
      onDone: function (info) {
        if (info && info.aborted) { finishTurn(rec, { note: '已手动停止' }); return; }
        if (info && info.finish === 'length') { finishTurn(rec, { note: '回答已达长度上限，可能被截断' }); return; }
        finishTurn(rec, {});
      },
      onError: function (err) { handleStreamError(rec, err); }
    });
  }

  /**
   * 流式失败处理：已出字则保留内容，否则降级到一次性接口。
   * @param {Object} rec 本轮记录
   * @param {{code:string, message:string, status:number}} err 错误
   */
  function handleStreamError(rec, err) {
    if (rec.finished) return;
    clearWait(rec);
    var msg = (err && err.message) || (err && err.code) || '生成失败';
    if (rec.text && rec.text.length >= PARTIAL_KEEP) {
      finishTurn(rec, { note: '生成中断（' + msg + '），已保留已生成内容' });
      return;
    }
    rec.renderer.reset();
    rec.text = '';
    runOnce(rec, msg);
  }

  /**
   * 第二级：一次性 /api/chat。
   * @param {Object} rec 本轮记录
   * @param {string=} prevMsg 上一级失败原因
   */
  function runOnce(rec, prevMsg) {
    if (rec.finished) return;
    if (!isOnline()) { finishWithLocal(rec, '本地打开'); return; }
    startWait(rec, '正在改用一次性接口…'); // 复用等待反馈
    root.fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: rec.userText,                              // 生物技术对话走后端代理端点
        history: chatLog.slice(0, -1).slice(-HISTORY_MAX),
        category: rec.category
      })
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, j: j }; },
        function () { return { ok: false, j: null }; });
    }).then(function (o) {
      if (rec.finished) return;
      if (o.ok && o.j && o.j.reply) {
        clearWait(rec);
        rec.text = o.j.reply;
        rec.renderer.push(o.j.reply);
        finishTurn(rec, { note: prevMsg ? '流式通道不可用，已改用一次性接口（' + prevMsg + '）' : '' });
      } else {
        finishWithLocal(rec, (o.j && o.j.error) || prevMsg || '一次性接口不可用');
      }
    }).catch(function () {
      if (rec.finished) return;
      finishWithLocal(rec, prevMsg || '网络不可用');
    });
  }

  /**
   * 结束本轮：渲染收尾（来源徽章 / 提示 / 追问 / 操作条）并落库。
   * @param {Object} rec 本轮记录
   * @param {Object=} opts {note}
   */
  function finishTurn(rec, opts) {
    opts = opts || {};
    if (rec.finished) return;
    rec.finished = true;
    clearWait(rec);
    rec.renderer.finish();

    if (rec.localHtml) rec.bubble.insertAdjacentHTML('beforeend', rec.localHtml);

    // 来源徽章
    var badge = doc.createElement('span');
    var isKb = rec.source === 'kb';
    badge.className = 'src-badge' + (isKb ? ' offline' : '');
    badge.textContent = isKb ? '📚 本地知识库（离线兜底）' : '🧠 大模型生成';
    rec.bubble.appendChild(badge);
    rec.badgeEl = badge;

    // 备注（降级 / 中断说明）
    if (opts.note) {
      var note = doc.createElement('div');
      note.className = 'bubble-note';
      note.textContent = opts.note;
      rec.bubble.appendChild(note);
    }

    renderFollowups(rec);
    refreshActions(rec);

    if (rec.text) {
      chatLog.push({ role: 'assistant', content: rec.text });
      persistMessage('assistant', rec.text, rec.category, rec.source);
    }
    if (current === rec) current = null;
    setGenerating(false);
    scrollFollow(true);
  }

  /* ==========================================================
   * 十一、对外行为
   * ========================================================== */
  /**
   * 发送输入框内容。
   */
  function sendMessage() {
    if (!chatInput) return;
    var text = chatInput.value.trim();
    if (!text) return;
    if (current) { toast('正在生成回答，请稍候或点「停止生成」', 'warn'); return; }
    hideWelcome();
    addBubble('user', renderMarkdown(esc(text)));
    chatInput.value = '';
    startTurn(text, {});
  }

  /**
   * 编程式提问（app.js 与思维导图「问智能体」调用）。
   * @param {string} text 提问内容
   */
  function ask(text) {
    if (!text) return;
    if (!chatBox || !chatInput) return;
    if (current) stopCurrent(true); // 先静默停止上一轮，避免两条流交织
    hideWelcome();
    chatInput.value = text;
    sendMessage();
  }

  /**
   * 初始化：绑定事件、渲染推荐问题、分类入口、恢复历史。
   */
  function init() {
    chatBox = el('chatBox');
    chatInput = el('chatInput');
    sendBtn = el('sendBtn');
    welcome = el('chatWelcome');
    suggestList = el('suggestList');
    if (!chatBox || !chatInput) return;
    chatContainer = chatBox.parentNode;

    ensureStyle();

    if (sendBtn) sendBtn.addEventListener('click', sendMessage);
    chatInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') sendMessage(); });

    // 推荐问题（沿用原有行为）
    var qs = (root.BioKB && root.BioKB.getSuggest) ? root.BioKB.getSuggest() : [];
    if (suggestList) {
      suggestList.innerHTML = qs.slice(0, 6).map(function (q) {
        return '<li data-q="' + esc(q) + '">' + esc(q) + '</li>';
      }).join('');
      Array.prototype.forEach.call(suggestList.querySelectorAll('li'), function (li) {
        li.addEventListener('click', function () { ask(li.getAttribute('data-q')); });
      });
    }

    // 13 分类快捷入口
    buildCats();
    setCategory('');

    // 滚动跟随与「回到底部」
    chatBox.addEventListener('scroll', function () {
      var near = chatBox.scrollHeight - chatBox.scrollTop - chatBox.clientHeight < 80;
      autoScroll = near;
      if (jumpBtn) jumpBtn.classList.toggle('show', !near);
    });
    if (chatContainer && !el('chatJump')) {
      jumpBtn = doc.createElement('button');
      jumpBtn.id = 'chatJump';
      jumpBtn.type = 'button';
      jumpBtn.className = 'chat-jump';
      jumpBtn.title = '回到底部';
      jumpBtn.setAttribute('aria-label', '回到底部');
      jumpBtn.textContent = '↓';
      jumpBtn.addEventListener('click', function () {
        autoScroll = true;
        jumpBtn.classList.remove('show');
        scrollFollow(true);
      });
      chatContainer.appendChild(jumpBtn);
    }

    // 恢复上次会话（可选能力）
    restoreHistory();
  }

  root.BioChat = {
    init: init,
    ask: ask,
    stop: function () { stopCurrent(false); },
    newSession: newSession,
    setCategory: setCategory,
    getLog: function () { return chatLog.slice(); }
  };
})(window);
