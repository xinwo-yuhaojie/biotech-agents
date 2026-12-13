/* ============================================================
 * js/export.js —— 学习记录导出 / 导入（纯前端）
 * ------------------------------------------------------------
 * 全局导出：window.BioExport
 *
 * 契约（对齐《设计-v2-增量升级.md》§3.1 / T05-5.6）：
 *   · toMarkdown(items, opts) String   标准条目 → Markdown
 *   · toTxt(items, opts)     String   标准条目 → 纯文本
 *   · toJson(items, opts)    String   标准条目 → JSON
 *   · download(name, text, mime)       纯前端落盘（Blob + a[download]）
 *   · importFile(file)       Promise<backup>  读取并校验备份文件
 *   · applyImport(backup)    Number   确认后写入 BioStore
 *
 * 标准条目（item）形状：
 *   { title, body, category?, sourceType?, tags?:string[],
 *     createdAt?, updatedAt?, meta?:[{k, v}] }
 *
 * 说明：全部数据取自 BioStore，**不自建任何 localStorage key**；
 *       不依赖后端，file:// 下同样可用。
 * ============================================================ */
(function (root) {
  'use strict';

  var doc = root.document;
  var APP = 'biotech-agents';

  /* ---------------------------------------------------------
   * 零、依赖访问器（延迟取用，避免脚本加载顺序问题）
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
   * 数字补零。
   * @param {number} n 数字
   * @returns {string} 两位字符串
   */
  function pad2(n) {
    var v = Number(n) || 0;
    return v < 10 ? '0' + v : String(v);
  }

  /**
   * 时间戳 → 可读字符串（优先复用 BioUI.formatTime）。
   * @param {number|string} ts 时间戳
   * @returns {string} 可读时间
   */
  function fmt(ts) {
    if (!ts) return '';
    if (U() && typeof U().formatTime === 'function') return U().formatTime(ts);
    var d = new Date(Number(ts));
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /**
   * 生成带时间戳的文件名。
   * @param {string} prefix 业务前缀
   * @param {string} ext 扩展名（不含点）
   * @returns {string} 文件名
   */
  function stampName(prefix, ext) {
    var d = new Date();
    var s = d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) +
      '-' + pad2(d.getHours()) + pad2(d.getMinutes());
    return APP + '-' + prefix + '-' + s + '.' + ext;
  }

  /**
   * 取条目的附加元信息数组（统一为 [{k, v}]）。
   * @param {Object} it 条目
   * @returns {Array<Object>} 元信息
   */
  function metaOf(it) {
    var out = [];
    if (!it) return out;
    if (it.category) out.push({ k: '分类', v: it.category });
    if (it.sourceType) out.push({ k: '来源', v: it.sourceType });
    if (it.createdAt) out.push({ k: '创建', v: fmt(it.createdAt) });
    if (it.updatedAt) out.push({ k: '更新', v: fmt(it.updatedAt) });
    if (Array.isArray(it.tags) && it.tags.length) out.push({ k: '标签', v: it.tags.join(' / ') });
    if (Array.isArray(it.meta)) {
      it.meta.forEach(function (m) { if (m && m.k) out.push({ k: m.k, v: m.v == null ? '' : m.v }); });
    }
    return out;
  }

  /* ---------------------------------------------------------
   * 一、三种序列化器
   * --------------------------------------------------------- */

  /**
   * 标准条目 → Markdown。
   * @param {Array<Object>} items 条目列表
   * @param {{title?:string, type?:string}=} opts 选项
   * @returns {string} Markdown 文本
   */
  function toMarkdown(items, opts) {
    var o = opts || {};
    var list = Array.isArray(items) ? items : [];
    var lines = [];
    lines.push('# ' + (o.title || '导出记录'));
    lines.push('');
    lines.push('> 应用：' + APP + ' ｜ 导出时间：' + fmt(Date.now()) + ' ｜ 共 ' + list.length + ' 条');
    lines.push('');
    if (!list.length) {
      lines.push('_（暂无数据）_');
      lines.push('');
      return lines.join('\n');
    }
    list.forEach(function (it, i) {
      lines.push('## ' + (i + 1) + '. ' + String(it && it.title ? it.title : '（无标题）'));
      lines.push('');
      var ms = metaOf(it);
      if (ms.length) {
        lines.push('- ' + ms.map(function (m) { return m.k + '：' + m.v; }).join(' ｜ '));
        lines.push('');
      }
      if (it && it.body) {
        lines.push(String(it.body));
        lines.push('');
      }
      lines.push('---');
      lines.push('');
    });
    return lines.join('\n');
  }

  /**
   * 标准条目 → 纯文本。
   * @param {Array<Object>} items 条目列表
   * @param {{title?:string, type?:string}=} opts 选项
   * @returns {string} 纯文本
   */
  function toTxt(items, opts) {
    var o = opts || {};
    var list = Array.isArray(items) ? items : [];
    var lines = [];
    lines.push(String(o.title || '导出记录'));
    lines.push('应用：' + APP + ' ｜ 导出时间：' + fmt(Date.now()) + ' ｜ 共 ' + list.length + ' 条');
    lines.push('========================================');
    lines.push('');
    if (!list.length) {
      lines.push('（暂无数据）');
      return lines.join('\n');
    }
    list.forEach(function (it, i) {
      lines.push((i + 1) + '. ' + String(it && it.title ? it.title : '（无标题）'));
      var ms = metaOf(it);
      if (ms.length) {
        lines.push('   ' + ms.map(function (m) { return m.k + '：' + m.v; }).join(' ｜ '));
      }
      if (it && it.body) {
        lines.push('');
        lines.push(String(it.body));
      }
      lines.push('');
      lines.push('----------------------------------------');
      lines.push('');
    });
    return lines.join('\n');
  }

  /**
   * 标准条目 → JSON 字符串。
   * @param {Array<Object>} items 条目列表
   * @param {{title?:string, type?:string}=} opts 选项
   * @returns {string} JSON 文本
   */
  function toJson(items, opts) {
    var o = opts || {};
    var list = Array.isArray(items) ? items : [];
    return JSON.stringify({
      app: APP,
      type: o.type || 'items',
      title: o.title || '导出记录',
      exportedAt: new Date().toISOString(),
      count: list.length,
      items: list
    }, null, 2);
  }

  /* ---------------------------------------------------------
   * 二、落盘（Blob + a[download]，无需后端）
   * --------------------------------------------------------- */

  /**
   * 触发浏览器下载。
   * @param {string} name 文件名
   * @param {string} text 文件内容
   * @param {string=} mime MIME 类型，默认 text/plain
   * @returns {boolean} 是否触发成功
   */
  function download(name, text, mime) {
    try {
      var blob = new Blob([String(text == null ? '' : text)], { type: (mime || 'text/plain') + ';charset=utf-8' });
      var url = (root.URL || root.webkitURL).createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      doc.body.appendChild(a);
      a.click();
      setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        try { (root.URL || root.webkitURL).revokeObjectURL(url); } catch (e) { /* 忽略 */ }
      }, 0);
      return true;
    } catch (e) {
      if (U()) U().toast('导出失败：' + (e && e.message ? e.message : '浏览器不支持下载'), 'err');
      return false;
    }
  }

  /**
   * 按格式序列化并落盘。
   * @param {string} title 导出标题
   * @param {string} type 业务类型（用于文件名与 JSON type 字段）
   * @param {Array<Object>} items 条目列表
   * @param {'md'|'txt'|'json'=} kind 格式，默认 md
   * @returns {string} 实际写出的文本
   */
  function dump(title, type, items, kind) {
    var k = (kind === 'txt' || kind === 'json') ? kind : 'md';
    var text = '';
    var ext = 'md';
    var mime = 'text/markdown';
    if (k === 'txt') {
      text = toTxt(items, { title: title, type: type });
      ext = 'txt';
      mime = 'text/plain';
    } else if (k === 'json') {
      text = toJson(items, { title: title, type: type });
      ext = 'json';
      mime = 'application/json';
    } else {
      text = toMarkdown(items, { title: title, type: type });
    }
    download(stampName(type, ext), text, mime);
    if (U()) U().toast('已导出 ' + items.length + ' 条 · ' + ext.toUpperCase(), 'ok');
    return text;
  }

  /* ---------------------------------------------------------
   * 三、业务数据 → 标准条目
   * --------------------------------------------------------- */

  /**
   * 笔记 → 条目。
   * @returns {Array<Object>} 条目列表
   */
  function noteItems() {
    var st = S();
    if (!st) return [];
    return st.getNotes().map(function (n) {
      return {
        title: n.title || '未命名笔记',
        body: n.content || '',
        tags: n.tags || [],
        sourceType: n.sourceType || 'qa',
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        meta: [{ k: '笔记ID', v: n.id }]
      };
    });
  }

  /**
   * 收藏 → 条目。
   * @param {string=} type 可选类型过滤
   * @returns {Array<Object>} 条目列表
   */
  function favItems(type) {
    var st = S();
    if (!st) return [];
    return st.getFavorites(type).map(function (f) {
      return {
        title: f.title || '（无标题）',
        body: f.snippet || '',
        sourceType: f.type || '',
        createdAt: f.createdAt,
        meta: [
          { k: '类型', v: f.type || '' },
          { k: '引用ID', v: f.refId || '' },
          { k: '链接', v: f.url || '' }
        ]
      };
    });
  }

  /**
   * 测验记录 → 条目（每条记录一个条目，正文为逐题明细）。
   * @returns {Array<Object>} 条目列表
   */
  function quizItems() {
    var st = S();
    if (!st) return [];
    return st.getQuizRecords().map(function (r) {
      var lines = [];
      lines.push('正确 ' + (r.correct || 0) + ' / ' + (r.total || 0) +
        '，正确率 ' + pctText(r.correct, r.total) + '，用时 ' +
        ((U() && U().formatDuration) ? U().formatDuration(r.durationMs) : Math.round((r.durationMs || 0) / 1000) + 's'));
      lines.push('');
      (r.items || []).forEach(function (it, i) {
        lines.push((it && it.ok ? '✅' : '❌') + ' ' + (i + 1) + '. ' + (it && it.q ? it.q : ''));
        if (it && it.category) lines.push('   分类：' + it.category);
        lines.push('   你的选择：' + optText(it));
        lines.push('');
      });
      return {
        title: '测验 · ' + pctText(r.correct, r.total) + '（' + (r.correct || 0) + '/' + (r.total || 0) + '）',
        body: lines.join('\n'),
        category: r.category || '',
        sourceType: 'quiz',
        createdAt: r.createdAt,
        meta: [{ k: '模式', v: r.mode || 'kb' }, { k: '记录ID', v: r.id }]
      };
    });
  }

  /**
   * 会话（问答记录）→ 条目。
   * @returns {Array<Object>} 条目列表
   */
  function sessionItems() {
    var st = S();
    if (!st) return [];
    return st.getSessions().map(function (s) {
      var lines = [];
      (s.messages || []).forEach(function (m) {
        lines.push((m.role === 'user' ? '🙋 我：' : '🤖 智能体：') + (m.content || ''));
        lines.push('');
      });
      return {
        title: s.title || '新对话',
        body: lines.join('\n'),
        sourceType: 'session',
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        meta: [{ k: '消息数', v: (s.messages || []).length }, { k: '会话ID', v: s.id }]
      };
    });
  }

  /**
   * 全量备份 → 条目（用于 Markdown / TXT 形态的可读导出）。
   * @param {Object=} backup 由 BioStore.exportAll() 产出；缺省时现取
   * @returns {Array<Object>} 条目列表
   */
  function backupItems(backup) {
    var st = S();
    var b = backup || (st ? st.exportAll() : null);
    if (!b || !b.data) return [];
    var out = [];
    var d = b.data;
    out.push({
      title: '笔记（' + ((d.notes || []).length) + ' 条）',
      body: (d.notes || []).map(function (n, i) {
        return (i + 1) + '. ' + (n.title || '') + '\n' + (n.content || '');
      }).join('\n\n'),
      sourceType: 'backup'
    });
    out.push({
      title: '收藏（' + ((d.favorites || []).length) + ' 条）',
      body: (d.favorites || []).map(function (f, i) {
        return (i + 1) + '. [' + (f.type || '') + '] ' + (f.title || '');
      }).join('\n'),
      sourceType: 'backup'
    });
    out.push({
      title: '测验记录（' + ((d.quizRecords || []).length) + ' 条）',
      body: (d.quizRecords || []).map(function (r, i) {
        return (i + 1) + '. 正确 ' + (r.correct || 0) + '/' + (r.total || 0) + ' · ' + fmt(r.createdAt);
      }).join('\n'),
      sourceType: 'backup'
    });
    out.push({
      title: '错题本（' + ((d.wrongBook || []).length) + ' 条）',
      body: (d.wrongBook || []).map(function (w, i) {
        return (i + 1) + '. ' + (w.q || '') + '（错 ' + (w.wrongCount || 1) + ' 次）';
      }).join('\n'),
      sourceType: 'backup'
    });
    out.push({
      title: '问答会话（' + ((d.sessions || []).length) + ' 个）',
      body: (d.sessions || []).map(function (s, i) {
        return (i + 1) + '. ' + (s.title || '新对话') + '（' + ((s.messages || []).length) + ' 条消息）';
      }).join('\n'),
      sourceType: 'backup'
    });
    return out;
  }

  /**
   * 正确率文本。
   * @param {number} c 正确数
   * @param {number} t 总数
   * @returns {string} 形如 80%
   */
  function pctText(c, t) {
    var total = Number(t) || 0;
    if (!total) return '0%';
    return Math.round((Number(c) || 0) / total * 100) + '%';
  }

  /**
   * 取用户作答的可读文本（按题型容错：下标 / 下标数组 / 字符串 / 字符串数组）。
   * @param {Object} it 题目明细
   * @returns {string} 作答文本
   */
  function optText(it) {
    if (!it) return '';
    var v = it.picked;
    if (v === null || v === undefined || v === '') return '（未作答）';
    var opts = Array.isArray(it.options) ? it.options : [];
    if (Array.isArray(v)) {
      if (!v.length) return '（未作答）';
      return v.map(function (x) {
        var t = opts[Number(x)];
        return (t !== undefined && t !== null && t !== '') ? t : String(x);
      }).join('、');
    }
    if (typeof v === 'number') {
      return (opts[v] !== undefined && opts[v] !== null && opts[v] !== '') ? opts[v] : String(v);
    }
    /* 主观题 / 填空题：直接截断作答文本 */
    var s = String(v).trim();
    if (!s) return '（未作答）';
    return s.length > 60 ? s.slice(0, 60) + '…' : s;
  }

  /* ---------------------------------------------------------
   * 四、导入（FileReader → 校验 → BioStore.importAll）
   * --------------------------------------------------------- */

  /**
   * 读取文件为文本。
   * @param {File} file 文件对象
   * @returns {Promise<string>} 文本内容
   */
  function readAsText(file) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('未选择文件')); return; }
      if (typeof root.FileReader === 'function') {
        var fr = new root.FileReader();
        fr.onload = function () { resolve(String(fr.result || '')); };
        fr.onerror = function () { reject(new Error('文件读取失败')); };
        fr.readAsText(file, 'utf-8');
        return;
      }
      if (file && typeof file.text === 'function') {
        file.text().then(resolve)['catch'](reject);
        return;
      }
      reject(new Error('当前浏览器不支持读取本地文件'));
    });
  }

  /**
   * 读取并校验备份文件。
   * @param {File} file 文件对象
   * @returns {Promise<Object>} 解析后的备份对象（含 .data）
   */
  function importFile(file) {
    return readAsText(file).then(function (text) {
      var obj = null;
      try {
        obj = JSON.parse(text);
      } catch (e) {
        throw new Error('不是合法的 JSON 备份文件');
      }
      if (!obj || typeof obj !== 'object' || !obj.data) {
        throw new Error('备份文件结构不正确（缺少 data 字段）');
      }
      return obj;
    });
  }

  /**
   * 校验备份并给出条数预览对象。
   * @param {Object} backup 备份对象
   * @returns {Object|null} {key: number} 条数预览，非法返回 null
   */
  function preview(backup) {
    var st = S();
    if (!st || !st.previewImport) return null;
    return st.previewImport(backup);
  }

  /**
   * 确认后写入 BioStore（覆盖式导入）。
   * @param {Object} backup 备份对象
   * @returns {number} 成功写入的 Key 数量
   */
  function applyImport(backup) {
    var st = S();
    if (!st) return 0;
    var n = st.importAll(backup);
    if (U()) U().toast('已导入 ' + n + ' 类数据，页面将刷新统计', 'ok', 2600);
    return n;
  }

  /* ---------------------------------------------------------
   * 五、对外导出
   * --------------------------------------------------------- */
  root.BioExport = {
    /* 序列化器 */
    toMarkdown: toMarkdown,
    toTxt: toTxt,
    toJson: toJson,
    /* 落盘 */
    download: download,
    fileName: stampName,
    /* 导入 */
    importFile: importFile,
    preview: preview,
    applyImport: applyImport,
    /* 条目构造器（供其它模块复用） */
    noteItems: noteItems,
    favItems: favItems,
    quizItems: quizItems,
    sessionItems: sessionItems,
    backupItems: backupItems,
    /* 便捷导出：fmt ∈ 'md' | 'txt' | 'json' */
    exportNotes: function (fmt) { return dump('我的笔记', 'notes', noteItems(), fmt); },
    exportFavorites: function (fmt, type) { return dump('我的收藏', 'favorites', favItems(type), fmt); },
    exportQuiz: function (fmt) { return dump('测验记录', 'quiz', quizItems(), fmt); },
    exportSessions: function (fmt) { return dump('问答记录', 'sessions', sessionItems(), fmt); },
    exportBackup: function (fmt) {
      var st = S();
      var kind = fmt || 'json';
      if (kind === 'json') {
        var data = st ? st.exportAll() : { app: APP, data: {} };
        download(stampName('backup', 'json'), JSON.stringify(data, null, 2), 'application/json');
        if (U()) U().toast('已导出全量备份 · JSON（可用于导入恢复）', 'ok');
        return JSON.stringify(data);
      }
      return dump('全量备份', 'backup', backupItems(), kind);
    }
  };
})(window);
