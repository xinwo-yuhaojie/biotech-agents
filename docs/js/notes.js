/* ============================================================
 * js/notes.js —— 笔记 CRUD + 收藏统一索引
 * ------------------------------------------------------------
 * 全局导出：window.BioNotes
 *
 * 契约（对齐《设计-v2-增量升级.md》§3.1 / T05-5.4）：
 *   · init(container)   首次进入 learning/notes 或 learning/favs 时调用一次
 *   · show(tab)         'notes' | 'favs' 两个子标签共享同一实例
 *   · addFav(type, refId, title, snippet, url)
 *   · addNote(note)
 *   · removeFav(id)
 *   · addFromQA(question, answer)   供 chat.js 一键存入笔记（全局方法）
 *   · refresh()         切回子标签时刷新
 *
 * 数据流：全部走 BioStore（notes / favorites），不自建 localStorage key。
 * 依赖：BioStore / BioUI / BioApp（运行时延迟取用）。
 * ============================================================ */
(function (root) {
  'use strict';

  var doc = root.document;

  /* ---------------------------------------------------------
   * 零、依赖访问器与常量
   * --------------------------------------------------------- */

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
   * 收藏类型字典（与 store.js 的 favorites.type 约定一致）。
   */
  var TYPES = [
    { id: 'qa', name: '问答', icon: '💬', view: 'chat' },
    { id: 'kb', name: '知识点', icon: '📚', view: 'chat' },
    { id: 'image', name: '图片', icon: '🖼️', view: 'images' },
    { id: '3d', name: '3D 结构', icon: '🧊', view: '3d' },
    { id: 'video', name: '视频', icon: '🎬', view: 'videos' },
    { id: 'mindmap', name: '导图', icon: '🗺️', view: 'mindmap' },
    { id: 'kaoyan', name: '考研资料', icon: '🎓', view: 'learning', sub: 'kaoyan' }
  ];

  /** 收藏筛选的「全部」值 */
  var ALL = '__all__';

  /* ---------------------------------------------------------
   * 一、模块状态
   * --------------------------------------------------------- */
  var state = {
    inited: false,
    tab: 'notes',                 // 当前子标签
    rendered: { notes: false, favs: false },
    dirty: { notes: true, favs: true },
    kw: { notes: '', favs: '' },
    favType: ALL,
    editing: null                 // null=未编辑；{} = 新建；否则为笔记对象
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
   */
  function tip(text, type) { if (U() && U().toast) U().toast(text, type || 'info'); }

  /**
   * 取收藏类型元信息。
   * @param {string} id 类型 id
   * @returns {Object} 类型字典项（未知返回通用项）
   */
  function typeOf(id) {
    for (var i = 0; i < TYPES.length; i++) { if (TYPES[i].id === id) return TYPES[i]; }
    return { id: id || 'other', name: id || '其它', icon: '🔖', view: 'chat' };
  }

  /**
   * 时间格式化。
   * @param {number} ts 时间戳
   * @returns {string} 可读时间
   */
  function tText(ts) {
    if (!ts) return '';
    if (U() && typeof U().formatTime === 'function') return U().formatTime(ts);
    var d = new Date(Number(ts));
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  /**
   * 取容器节点。
   * @param {string} id 元素 id
   * @returns {HTMLElement|null} 节点
   */
  function byId(id) { return doc.getElementById(id); }

  /* ---------------------------------------------------------
   * 三、骨架构建
   * --------------------------------------------------------- */

  /**
   * 构建「笔记」面板骨架（工具栏 + 编辑器容器 + 列表）。
   * @returns {void}
   */
  function buildNotesShell() {
    var box = byId('noteList');
    if (!box) return;
    box.innerHTML =
      '<div class="lrn-bar">' +
      '<input class="lrn-input lrn-grow" id="noteSearch" type="search" placeholder="搜索笔记标题 / 正文 / 标签…" aria-label="搜索笔记" />' +
      '<button type="button" class="btn btn-primary" id="noteNewBtn">＋ 新建笔记</button>' +
      '<select class="lrn-select" id="noteExportFmt" aria-label="导出格式">' +
      '<option value="md">Markdown</option><option value="txt">TXT</option><option value="json">JSON</option>' +
      '</select>' +
      '<button type="button" class="lrn-btn-mini" id="noteExportBtn">导出</button>' +
      '</div>' +
      '<div id="noteEditor" hidden></div>' +
      '<div id="noteItems"></div>';
    bindNotesShell();
  }

  /**
   * 构建「收藏」面板骨架（工具栏 + 类型筛选 + 列表）。
   * @returns {void}
   */
  function buildFavsShell() {
    var box = byId('favList');
    if (!box) return;
    box.innerHTML =
      '<div class="lrn-bar">' +
      '<input class="lrn-input lrn-grow" id="favSearch" type="search" placeholder="搜索收藏标题 / 摘要…" aria-label="搜索收藏" />' +
      '<select class="lrn-select" id="favExportFmt" aria-label="导出格式">' +
      '<option value="md">Markdown</option><option value="txt">TXT</option><option value="json">JSON</option>' +
      '</select>' +
      '<button type="button" class="lrn-btn-mini" id="favExportBtn">导出</button>' +
      '</div>' +
      '<div class="fav-hint" id="favHint">' +
      '<b>怎么收藏：</b>① 在 AI 问答的回答下方点「⭐ 收藏」；② 在考研专区的' +
      '<b>教材 / 考点 / 资源 / 渠道</b>卡片上点「⭐ 收藏」。收藏后自动汇总到这里，可一键打开、存入笔记或导出。' +
      '</div>' +
      '<div class="lrn-row" id="favTypeBar" style="margin-bottom:var(--sp-4)"></div>' +
      '<div id="favItems"></div>';
    renderFavTypeBar();
    bindFavsShell();
  }

  /**
   * 渲染收藏类型筛选 chip 栏。
   * @returns {void}
   */
  function renderFavTypeBar() {
    var bar = byId('favTypeBar');
    if (!bar) return;
    var st = S();
    var all = st ? st.getFavorites() : [];
    var chips = ['<button type="button" class="lrn-seg-btn' + (state.favType === ALL ? ' active' : '') +
      '" data-type="' + ALL + '">全部 ' + all.length + '</button>'];
    TYPES.forEach(function (t) {
      var n = all.filter(function (f) { return f.type === t.id; }).length;
      chips.push('<button type="button" class="lrn-seg-btn' + (state.favType === t.id ? ' active' : '') +
        '" data-type="' + esc(t.id) + '">' + esc(t.icon + ' ' + t.name) + ' ' + n + '</button>');
    });
    bar.innerHTML = '<span class="lrn-seg" id="favTypeSeg" role="group" aria-label="收藏类型筛选">' + chips.join('') + '</span>';
  }

  /* ---------------------------------------------------------
   * 四、事件绑定（骨架只建一次，全部走委托）
   * --------------------------------------------------------- */

  /**
   * 绑定笔记面板事件。
   * @returns {void}
   */
  function bindNotesShell() {
    var box = byId('noteList');
    if (!box || box.dataset.bound === '1') return;
    box.dataset.bound = '1';

    box.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;

      if (t.id === 'noteNewBtn') { openEditor(null); return; }
      if (t.id === 'noteExportBtn') {
        var fmtSel = byId('noteExportFmt');
        doExportNotes(fmtSel ? fmtSel.value : 'md');
        return;
      }
      var tagEl = t.closest ? t.closest('[data-tag]') : null;
      if (tagEl) {
        var tag = tagEl.getAttribute('data-tag') || '';
        var nsearch = byId('noteSearch');
        var cur = String(state.kw.notes || '').trim();
        state.kw.notes = (cur === tag) ? '' : tag;
        if (nsearch) nsearch.value = state.kw.notes;
        renderNotes();
        return;
      }
      var card = t.closest ? t.closest('[data-note]') : null;
      if (card) {
        var id = card.getAttribute('data-note');
        var actBtn = t.closest ? t.closest('[data-act]') : null;
        var act = actBtn ? actBtn.getAttribute('data-act') : '';
        if (act === 'edit') { editNote(id); return; }
        if (act === 'del') { deleteNote(id); return; }
        if (act === 'copy') { copyNote(id); return; }
        if (act === 'ask') { askNote(id); return; }
        return;
      }
      var edBtn = t.closest ? t.closest('[data-ed]') : null;
      if (edBtn) {
        var ed = edBtn.getAttribute('data-ed');
        if (ed === 'save') { saveEditor(); return; }
        if (ed === 'cancel') { closeEditor(); return; }
      }
    });

    var search = byId('noteSearch');
    if (search) {
      var timer = null;
      search.addEventListener('input', function () {
        if (timer) clearTimeout(timer);
        timer = setTimeout(function () {
          state.kw.notes = String(search.value || '').trim();
          renderNotes();
        }, 200);
      });
    }
  }

  /**
   * 绑定收藏面板事件。
   * @returns {void}
   */
  function bindFavsShell() {
    var box = byId('favList');
    if (!box || box.dataset.bound === '1') return;
    box.dataset.bound = '1';

    box.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;

      var typeBtn = t.closest ? t.closest('#favTypeSeg [data-type]') : null;
      if (typeBtn) {
        state.favType = typeBtn.getAttribute('data-type') || ALL;
        renderFavTypeBar();
        renderFavs();
        return;
      }
      if (t.id === 'favExportBtn') {
        var fmtSel = byId('favExportFmt');
        doExportFavs(fmtSel ? fmtSel.value : 'md');
        return;
      }
      var card = t.closest ? t.closest('[data-fav]') : null;
      if (!card) return;
      var id = card.getAttribute('data-fav');
      var actBtn = t.closest ? t.closest('[data-act]') : null;
      var act = actBtn ? actBtn.getAttribute('data-act') : '';
      if (act === 'open') { jumpFav(id); return; }
      if (act === 'del') { removeFav(id); return; }
      if (act === 'copy') { copyFav(id); return; }
      if (act === 'note') { favToNote(id); return; }
    });

    var fsearch = byId('favSearch');
    if (fsearch) {
      var ftimer = null;
      fsearch.addEventListener('input', function () {
        if (ftimer) clearTimeout(ftimer);
        ftimer = setTimeout(function () {
          state.kw.favs = String(fsearch.value || '').trim();
          renderFavs();
        }, 200);
      });
    }
  }

  /* ---------------------------------------------------------
   * 五、笔记：列表 / 编辑器 / CRUD
   * --------------------------------------------------------- */

  /**
   * 渲染笔记列表。
   * @returns {void}
   */
  function renderNotes() {
    var box = byId('noteItems');
    var st = S();
    if (!box || !st) return;
    var kw = String(state.kw.notes || '').toLowerCase();
    var list = st.getNotes().filter(function (n) {
      if (!kw) return true;
      var hay = ((n.title || '') + ' ' + (n.content || '') + ' ' + (n.tags || []).join(' ')).toLowerCase();
      return hay.indexOf(kw) >= 0;
    });

    if (!list.length) {
      var isSearch = !!kw;
      if (U() && U().empty) {
        U().empty(box, '', {
          title: isSearch ? '没有匹配的笔记' : '还没有笔记',
          desc: isSearch ? '换个关键词试试，或清空搜索框查看全部笔记。'
            : '可以在问答区把回答一键存入笔记，也可以点右上角「＋ 新建笔记」手动记录。'
        });
      } else {
        box.innerHTML = '<div class="panel-desc">暂无笔记。</div>';
      }
      state.rendered.notes = true;
      state.dirty.notes = false;
      return;
    }

    box.innerHTML = list.map(function (n) {
      var tags = (n.tags || []).map(function (g) {
        var on = (String(state.kw.notes || '').trim() === g) ? ' active' : '';
        return '<span class="lrn-tag lrn-tag-click' + on + '" data-tag="' + esc(g) + '" role="button" tabindex="0" title="按「' + esc(g) + '」筛选笔记">' + esc(g) + '</span>';
      }).join('');
      var src = typeOf(n.sourceType);
      return '<div class="lrn-card" data-note="' + esc(n.id) + '">' +
        '<div class="lrn-row lrn-between">' +
        '<h4 class="lrn-title" style="margin:0;flex:1 1 auto">' + esc(n.title) + '</h4>' +
        '<span class="lrn-meta">' + esc(tText(n.updatedAt || n.createdAt)) + '</span>' +
        '</div>' +
        '<div class="lrn-row" style="margin:var(--sp-2) 0">' +
        '<span class="lrn-tag accent">' + esc(src.icon + ' ' + src.name) + '</span>' + tags +
        '</div>' +
        '<div class="lrn-body lrn-clamp">' + esc(n.content || '（空内容）') + '</div>' +
        '<div class="lrn-row lrn-actions">' +
        '<button type="button" class="lrn-btn-mini" data-act="edit">编辑</button>' +
        '<button type="button" class="lrn-btn-mini" data-act="copy">复制</button>' +
        '<button type="button" class="lrn-btn-mini" data-act="ask">问智能体</button>' +
        '<button type="button" class="lrn-btn-mini danger" data-act="del">删除</button>' +
        '</div></div>';
    }).join('');
    state.rendered.notes = true;
    state.dirty.notes = false;
  }

  /**
   * 打开编辑器（新建或编辑）。
   * @param {Object|null} note 笔记对象；null 表示新建
   * @returns {void}
   */
  function openEditor(note) {
    var box = byId('noteEditor');
    if (!box) return;
    state.editing = note || {};
    var n = state.editing;
    box.hidden = false;
    box.innerHTML =
      '<div class="lrn-card" style="margin-bottom:var(--sp-4)">' +
      '<h4 class="lrn-title">' + (note ? '编辑笔记' : '新建笔记') + '</h4>' +
      '<div class="lrn-field">' +
      '<input class="lrn-input" id="edTitle" type="text" placeholder="笔记标题" aria-label="笔记标题" value="' + esc(n.title || '') + '" />' +
      '</div>' +
      '<div class="lrn-field">' +
      '<input class="lrn-input" id="edTags" type="text" placeholder="标签，用空格或逗号分隔（选填）" aria-label="笔记标签" value="' + esc((n.tags || []).join(' ')) + '" />' +
      '</div>' +
      '<div class="lrn-field">' +
      '<textarea class="lrn-textarea" id="edContent" placeholder="笔记正文…" aria-label="笔记正文">' + esc(n.content || '') + '</textarea>' +
      '</div>' +
      '<div class="lrn-row lrn-actions">' +
      '<button type="button" class="btn btn-primary" data-ed="save">保存</button>' +
      '<button type="button" class="btn btn-soft" data-ed="cancel">取消</button>' +
      '</div></div>';
    var first = byId('edTitle');
    if (first) first.focus();
  }

  /**
   * 关闭编辑器。
   * @returns {void}
   */
  function closeEditor() {
    var box = byId('noteEditor');
    state.editing = null;
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }

  /**
   * 保存编辑器内容（新增或更新）。
   * @returns {void}
   */
  function saveEditor() {
    var st = S();
    if (!st) return;
    var titleEl = byId('edTitle');
    var tagsEl = byId('edTags');
    var contentEl = byId('edContent');
    var title = String(titleEl ? titleEl.value : '').trim();
    var content = String(contentEl ? contentEl.value : '');
    var tags = String(tagsEl ? tagsEl.value : '')
      .split(/[\s,，、;；]+/)
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return !!s; })
      .slice(0, 12);
    if (!title && !content) { tip('标题和正文至少填一项', 'warn'); return; }
    var srcType = (state.editing && state.editing.sourceType) || 'qa';
    var srcId = (state.editing && state.editing.sourceId) || '';

    if (state.editing && state.editing.id) {
      st.updateNote(state.editing.id, { title: title || '未命名笔记', content: content, tags: tags });
      tip('笔记已更新', 'ok');
    } else {
      addNote({
        title: title || '未命名笔记',
        content: content,
        tags: tags,
        sourceType: srcType,
        sourceId: srcId
      });
    }
    invalidate();
    closeEditor();
    renderNotes();
  }

  /**
   * 编辑指定笔记。
   * @param {string} id 笔记 id
   * @returns {void}
   */
  function editNote(id) {
    var st = S();
    if (!st) return;
    var n = st.getNote(id);
    if (!n) { tip('笔记不存在', 'warn'); return; }
    show('notes');
    openEditor(n);
  }

  /**
   * 删除指定笔记（带确认）。
   * @param {string} id 笔记 id
   * @returns {void}
   */
  function deleteNote(id) {
    var st = S();
    if (!st) return;
    var n = st.getNote(id);
    var run = function () {
      if (st.removeNote(id)) {
        invalidate();
        renderNotes();
        tip('笔记已删除', 'ok');
      }
    };
    if (U() && U().confirm) {
      U().confirm('确定删除笔记「' + ((n && n.title) || '未命名') + '」吗？删除后不可恢复。', {
        title: '删除笔记', okText: '删除', danger: true
      }).then(function (ok) { if (ok) run(); });
    } else {
      run();
    }
  }

  /**
   * 复制笔记正文。
   * @param {string} id 笔记 id
   * @returns {void}
   */
  function copyNote(id) {
    var st = S();
    if (!st) return;
    var n = st.getNote(id);
    if (!n) return;
    var text = '#' + (n.title || '') + '\n\n' + (n.content || '');
    if (U() && U().copyText) U().copyText(text);
  }

  /**
   * 用笔记标题向智能体提问。
   * @param {string} id 笔记 id
   * @returns {void}
   */
  function askNote(id) {
    var st = S();
    if (!st) return;
    var n = st.getNote(id);
    if (!n) return;
    if (root.BioApp && typeof root.BioApp.openChatWith === 'function') root.BioApp.openChatWith(n.title || '');
  }

  /**
   * 新增笔记（对外 API）。
   * @param {{title:string, content:string, tags?:string[], sourceType?:string, sourceId?:string}} note 笔记字段
   * @returns {Object|null} 落库后的笔记
   */
  function addNote(note) {
    var st = S();
    if (!st) return null;
    var item = st.addNote(note || {});
    invalidate();
    tip('已保存到笔记', 'ok');
    return item;
  }

  /**
   * 从问答一键存入笔记（供 chat.js 调用的全局方法）。
   * @param {string} question 问题
   * @param {string} answer 回答
   * @param {{category?:string}=} opts 可选附加信息
   * @returns {Object|null} 落库后的笔记
   */
  function addFromQA(question, answer, opts) {
    var o = opts || {};
    var q = String(question || '').trim();
    var a = String(answer || '').trim();
    if (!q && !a) { tip('内容为空，未存入笔记', 'warn'); return null; }
    var tags = [];
    if (o.category) tags.push(String(o.category));
    var note = addNote({
      title: q.slice(0, 60) || '问答摘录',
      content: '**问：** ' + q + '\n\n**答：**\n' + a,
      tags: tags,
      sourceType: 'qa',
      sourceId: o.sourceId || ''
    });
    state.dirty.notes = true;
    // 当前正停在「笔记」子标签时立即刷新列表（跨板块调用也能即时可见）
    if (state.tab === 'notes') renderNotes();
    return note;
  }

  /* ---------------------------------------------------------
   * 六、收藏：列表 / 跳转 / 取消
   * --------------------------------------------------------- */

  /**
   * 渲染收藏列表（按类型分组）。
   * @returns {void}
   */
  function renderFavs() {
    var box = byId('favItems');
    var st = S();
    if (!box || !st) return;
    var kw = String(state.kw.favs || '').toLowerCase();
    var list = st.getFavorites().filter(function (f) {
      if (state.favType !== ALL && f.type !== state.favType) return false;
      if (!kw) return true;
      var hay = ((f.title || '') + ' ' + (f.snippet || '')).toLowerCase();
      return hay.indexOf(kw) >= 0;
    });

    if (!list.length) {
      var isSearch = !!kw || state.favType !== ALL;
      if (U() && U().empty) {
        U().empty(box, '', {
          title: isSearch ? '没有匹配的收藏' : '还没有收藏',
          desc: isSearch ? '换个关键词或切换到「全部」类型看看。'
            : '在 AI 问答的回答下方点「⭐ 收藏」，或在考研专区的教材 / 考点 / 资源 / 渠道卡片上点「⭐ 收藏」，都会汇总到这里。'
        });
      } else {
        box.innerHTML = '<div class="panel-desc">暂无收藏。</div>';
      }
      state.rendered.favs = true;
      state.dirty.favs = false;
      return;
    }

    var groups = {};
    list.forEach(function (f) {
      var key = f.type || 'other';
      if (!groups[key]) groups[key] = [];
      groups[key].push(f);
    });
    var html = '';
    Object.keys(groups).forEach(function (key) {
      var t = typeOf(key);
      html += '<div class="lrn-group">' +
        '<div class="lrn-group-title">' + esc(t.icon + ' ' + t.name) + ' · ' + groups[key].length + '</div>' +
        groups[key].map(function (f) {
          return '<div class="lrn-card" data-fav="' + esc(f.id) + '">' +
            '<div class="lrn-row lrn-between">' +
            '<h4 class="lrn-title" style="margin:0;flex:1 1 auto">' + esc(f.title) + '</h4>' +
            '<span class="lrn-meta">' + esc(tText(f.createdAt)) + '</span>' +
            '</div>' +
            (f.snippet ? '<div class="lrn-body lrn-clamp" style="margin-top:var(--sp-2)">' + esc(f.snippet) + '</div>' : '') +
            '<div class="lrn-row lrn-actions">' +
            '<button type="button" class="lrn-btn-mini" data-act="open">打开 / 跳转</button>' +
            '<button type="button" class="lrn-btn-mini" data-act="note">存入笔记</button>' +
            '<button type="button" class="lrn-btn-mini" data-act="copy">复制摘要</button>' +
            '<button type="button" class="lrn-btn-mini danger" data-act="del">取消收藏</button>' +
            '</div></div>';
        }).join('') +
        '</div>';
    });
    box.innerHTML = html;
    state.rendered.favs = true;
    state.dirty.favs = false;
  }

  /**
   * 跳转到收藏来源板块。
   * @param {string} id 收藏 id
   * @returns {void}
   */
  function jumpFav(id) {
    var st = S();
    if (!st) return;
    var hit = null;
    var list = st.getFavorites();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { hit = list[i]; break; } }
    if (!hit) return;
    var t = typeOf(hit.type);
    var safeUrl = safeHttpUrl(hit.url); // 跳转前二次校验，仅放行 http/https
    // 考研专区类收藏：优先开外链直达，否则跳回考研专区对应板块
    if (t && t.sub) {
      if (safeUrl) { root.open(safeUrl, '_blank', 'noopener'); return; }
      if (root.BioApp) { root.BioApp.go(t.view, t.sub); tip('已跳转到「' + t.name + '」', 'info'); return; }
    }
    if ((hit.type === 'qa' || hit.type === 'kb') && root.BioApp) {
      root.BioApp.openChatWith(hit.title || '');
      return;
    }
    if (safeUrl) {
      root.open(safeUrl, '_blank', 'noopener');
      return;
    }
    if (t && root.BioApp) { root.BioApp.go(t.view); tip('已跳转到「' + t.name + '」板块', 'info'); }
  }

  /**
   * 取消收藏（对外 API）。
   * @param {string} id 收藏 id
   * @returns {boolean} 是否成功
   */
  function removeFav(id) {
    var st = S();
    if (!st) return false;
    var ok = st.removeFavorite(id);
    if (ok) {
      invalidate();
      renderFavTypeBar();
      renderFavs();
      tip('已取消收藏', 'ok');
    }
    return ok;
  }

  /**
   * 复制收藏摘要。
   * @param {string} id 收藏 id
   * @returns {void}
   */
  function copyFav(id) {
    var st = S();
    if (!st) return;
    var hit = null;
    var list = st.getFavorites();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { hit = list[i]; break; } }
    if (!hit) return;
    if (U() && U().copyText) U().copyText((hit.title || '') + '\n' + (hit.snippet || ''));
  }

  /**
   * 收藏 → 笔记。
   * @param {string} id 收藏 id
   * @returns {void}
   */
  function favToNote(id) {
    var st = S();
    if (!st) return;
    var hit = null;
    var list = st.getFavorites();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { hit = list[i]; break; } }
    if (!hit) return;
    var t = typeOf(hit.type);
    addNote({
      title: hit.title || '收藏摘录',
      content: (hit.snippet || '') + (hit.url ? '\n\n来源链接：' + hit.url : ''),
      tags: [t.name],
      sourceType: hit.type || 'qa',
      sourceId: hit.refId || ''
    });
    state.dirty.notes = true;
  }

  /**
   * 只放行 http/https 链接，阻断 javascript:、data: 等伪协议
   * （用于入库净化与跳转前校验，覆盖导入备份等异常数据来源）。
   * @param {string} url 原始链接
   * @returns {string} 安全链接；非法则返回空串
   */
  function safeHttpUrl(url) {
    var s = String(url || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  /**
   * 新增收藏（对外 API，供 images/mol3d/videos/mindmap/keywords/chat 调用）。
   * @param {string} type 类型：qa|kb|image|3d|video|mindmap
   * @param {string} refId 被引对象 id
   * @param {string} title 标题
   * @param {string=} snippet 摘要
   * @param {string=} url 外链
   * @returns {Object|null} 收藏对象
   */
  function addFav(type, refId, title, snippet, url) {
    var st = S();
    if (!st) return null;
    if (!refId) { tip('缺少引用 id，无法收藏', 'warn'); return null; }
    var item = st.addFavorite({
      type: type || 'qa',
      refId: String(refId),
      title: String(title || ''),
      snippet: String(snippet || ''),
      url: safeHttpUrl(url)
    });
    invalidate();
    state.dirty.favs = true;
    // 若当前正停在「收藏」子标签，立即反映到界面（类型计数 + 列表）
    if (state.tab === 'favs') {
      renderFavTypeBar();
      renderFavs();
    }
    tip('已收藏', 'ok');
    return item;
  }

  /* ---------------------------------------------------------
   * 七、导出
   * --------------------------------------------------------- */

  /**
   * 导出笔记。
   * @param {string} fmt md|txt|json
   * @returns {void}
   */
  function doExportNotes(fmt) {
    if (!root.BioExport) { tip('导出模块未加载', 'warn'); return; }
    var st = S();
    if (!st || !st.getNotes().length) { tip('还没有笔记可导出', 'info'); return; }
    root.BioExport.exportNotes(fmt || 'md');
  }

  /**
   * 导出收藏。
   * @param {string} fmt md|txt|json
   * @returns {void}
   */
  function doExportFavs(fmt) {
    if (!root.BioExport) { tip('导出模块未加载', 'warn'); return; }
    var st = S();
    if (!st || !st.getFavorites().length) { tip('还没有收藏可导出', 'info'); return; }
    root.BioExport.exportFavorites(fmt || 'md', state.favType === ALL ? undefined : state.favType);
  }

  /* ---------------------------------------------------------
   * 八、缓存失效与生命周期
   * --------------------------------------------------------- */

  /**
   * 数据变更后失效报告缓存。
   * @returns {void}
   */
  function invalidate() {
    var st = S();
    if (st && typeof st.invalidateReportCache === 'function') st.invalidateReportCache();
  }

  /**
   * 初始化（app.js 首次进入 learning/notes 或 learning/favs 时调用一次）。
   * @param {HTMLElement=} container 容器节点（#learning-notes 或 #learning-favs）
   * @returns {boolean} 是否成功
   */
  function init(container) {
    // 幂等：app.js 对 learning/notes 与 learning/favs 各持一个 inited 标记，
    // 共享同一实例时 init 可能被调到两次，这里只在首次真正建骨架。
    if (state.inited) {
      var t0 = 'notes';
      if (container && container.id && String(container.id).indexOf('favs') >= 0) t0 = 'favs';
      show(t0);
      return true;
    }
    buildNotesShell();
    buildFavsShell();
    state.inited = true;
    // 容器决定首次展示哪个子标签（深链 #learning/favs 直达时 container 为 learning-favs）
    var tab = 'notes';
    if (container && container.id && String(container.id).indexOf('favs') >= 0) tab = 'favs';
    show(tab);
    return true;
  }

  /**
   * 切换子标签（notes / favs 共享同一实例）。
   * @param {string} tab 'notes' | 'favs'
   * @returns {void}
   */
  function show(tab) {
    var t = (tab === 'favs') ? 'favs' : 'notes';
    state.tab = t;
    if (!state.inited) { buildNotesShell(); buildFavsShell(); state.inited = true; }
    if (!state.dirty[t] && state.rendered[t]) return;
    if (t === 'notes') renderNotes();
    else renderFavs();
  }

  /**
   * 每次切回子标签时调用：标记脏并刷新当前面板。
   * @returns {void}
   */
  function refresh() {
    state.dirty.notes = true;
    state.dirty.favs = true;
    if (state.tab === 'favs') { renderFavTypeBar(); renderFavs(); }
    else { renderNotes(); }
  }

  /**
   * 主题变更回调（本模块全部走 CSS 变量，无需重绘）。
   * @returns {void}
   */
  function onThemeChange() { /* 无需处理：DOM 全部使用 CSS 变量 */ }

  root.BioNotes = {
    init: init,
    show: show,
    refresh: refresh,
    onThemeChange: onThemeChange,
    /* 对外数据 API */
    addNote: addNote,
    addFromQA: addFromQA,
    addFav: addFav,
    removeFav: removeFav,
    /* 供其它模块查询当前收藏态（可配合 BioStore.isFavorite） */
    TYPES: TYPES
  };
})(window);
