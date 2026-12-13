/* ============================================================
 * js/store.js —— localStorage 持久化层（v2）
 * ------------------------------------------------------------
 * 全局导出：window.BioStore
 *
 * 契约（对齐《设计-v2-增量升级.md》§3.3 / §6.4）：
 *   1. 统一命名空间前缀 `bio.v2.`（BioStore.NS）；
 *   2. 全项目**只有本文件**允许直接访问 window.localStorage，
 *      唯一例外是 index.html <head> 的防闪烁内联脚本（见 §6.4 说明）；
 *   3. 写入失败（配额满 / Safari 无痕 / 隐私模式）自动降级为内存模式，
 *      页面功能不受影响，绝不抛错、不静默丢数据（会派发 bio:store-quota）。
 *
 * 降级优先级：localStorage → LRU 裁剪重试 → 内存 Map → （提示用户导出备份）
 * ============================================================ */
(function (root) {
  'use strict';

  /* ---------------------------------------------------------
   * 一、常量：命名空间、Key 表、容量上限、字节预算
   * --------------------------------------------------------- */
  var NS = 'bio.v2.';

  /** 唯一允许的 Key 常量表；其它模块禁止出现 localStorage 字面量 */
  var KEYS = {
    meta: NS + 'meta',
    settings: NS + 'settings',
    sessions: NS + 'sessions',
    notes: NS + 'notes',
    favorites: NS + 'favorites',
    quizRecords: NS + 'quiz.records',
    wrongBook: NS + 'quiz.wrongBook',
    reportCache: NS + 'report.cache',
    usage: NS + 'usage',
    theme: NS + 'theme'
  };

  /** 反向索引：完整 Key → 短名（供容灾备份与裁剪策略定位） */
  var SHORT_OF = {};
  Object.keys(KEYS).forEach(function (short) { SHORT_OF[KEYS[short]] = short; });

  /** schema 版本：与 meta.version 不一致时触发 migrate() */
  var SCHEMA_VERSION = 2;

  /** 条数上限：超出保留最新（0 表示不限制） */
  var CAPS = {
    sessions: 50,
    notes: 300,
    favorites: 300,
    quizRecords: 100,
    wrongBook: 500,
    usageDays: 90
  };

  /** 每会话最多保留的消息条数 */
  var MSG_CAP_PER_SESSION = 40;

  /** 字节预算（分组总计），超预算按时间裁剪到 80% */
  var BUDGET = {
    sessions: 1.5 * 1024 * 1024,
    notes: 1 * 1024 * 1024,
    quizRecords: 1 * 1024 * 1024,
    wrongBook: 1 * 1024 * 1024,
    misc: 0.5 * 1024 * 1024
  };

  /** Key → 所属预算组 */
  var GROUP_OF = {
    sessions: 'sessions',
    notes: 'notes',
    favorites: 'notes',
    quizRecords: 'quizRecords',
    wrongBook: 'wrongBook',
    usage: 'misc',
    settings: 'misc',
    meta: 'misc',
    reportCache: 'misc',
    theme: 'misc'
  };

  /** 默认设置（settings 缺字段时按此补齐） */
  var DEFAULT_SETTINGS = {
    theme: 'auto',        // 'auto' | 'light' | 'dark'
    stream: true,         // 是否走 SSE 流式
    showReasoning: false, // 是否展示模型思考过程
    autoScroll: true,     // 问答自动滚动跟随
    reduceMotion: false   // 减少动效（预留，与 prefers-reduced-motion 取或）
  };

  var VALID_THEMES = ['auto', 'light', 'dark'];

  /* ---------------------------------------------------------
   * 二、运行时状态
   * --------------------------------------------------------- */
  /** 是否可持久化；false 表示已降级为内存模式 */
  var persistent = probe();
  /** 降级后的内存存储；刷新即失效，但页面内功能完整 */
  var memoryFallback = new Map();
  /** 元数据缓存（避免每次读写都序列化） */
  var metaCache = null;

  /**
   * 探测 localStorage 可用性（隐私模式 / 禁用 Cookie 会抛错）。
   * @returns {boolean} 可用返回 true
   */
  function probe() {
    try {
      if (!root.localStorage) return false;
      var probeKey = NS + '__probe__';
      root.localStorage.setItem(probeKey, '1');
      root.localStorage.removeItem(probeKey);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------------------------------------------------
   * 三、底层读写（唯一直接触碰 localStorage 的地方）
   * --------------------------------------------------------- */

  /**
   * 原始字符串读取。
   * @param {string} full 完整 Key
   * @returns {string|null} 原始字符串，不存在返回 null
   */
  function rawGet(full) {
    try {
      return root.localStorage.getItem(full);
    } catch (e) {
      persistent = false;
      return null;
    }
  }

  /**
   * 原始字符串写入。
   * @param {string} full 完整 Key
   * @param {string} str 待写入字符串
   */
  function rawSet(full, str) {
    root.localStorage.setItem(full, str);
  }

  /**
   * 原始删除。
   * @param {string} full 完整 Key
   */
  function rawRemove(full) {
    try {
      root.localStorage.removeItem(full);
    } catch (e) { /* 忽略：删除失败不影响业务 */ }
  }

  /**
   * 判断异常是否为「存储配额溢出」。
   * @param {Error} e 异常对象
   * @returns {boolean} 是配额异常返回 true
   */
  function isQuotaError(e) {
    if (!e) return false;
    return e.name === 'QuotaExceededError' ||
      e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      e.code === 22 || e.code === 1014;
  }

  /**
   * 统一事件派发（document 上的 CustomEvent，前缀 bio:）。
   * @param {string} name 事件名
   * @param {Object} detail 事件负载
   */
  function fire(name, detail) {
    try {
      root.document.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (e) {
      /* CustomEvent 不可用时静默降级，不影响业务 */
    }
  }

  /**
   * 深拷贝（优先 JSON 往返，避免外部修改内部数据）。
   * @param {*} v 任意值
   * @returns {*} 拷贝结果
   */
  function clone(v) {
    if (v === null || typeof v !== 'object') return v;
    try {
      return JSON.parse(JSON.stringify(v));
    } catch (e) {
      return v;
    }
  }

  /* ---------------------------------------------------------
   * 四、Key 解析与容量工具
   * --------------------------------------------------------- */

  /**
   * 把「短名」或「完整 Key」统一解析为完整 Key。
   * @param {string} key 'notes' 或 'bio.v2.notes'
   * @returns {string|null} 完整 Key，非法返回 null
   */
  function resolveKey(key) {
    if (!key || typeof key !== 'string') return null;
    if (SHORT_OF[key]) return key;               // 已经是完整 Key
    if (Object.prototype.hasOwnProperty.call(KEYS, key)) return KEYS[key];
    return null;
  }

  /**
   * 取短名（用于容灾备份 Key 与裁剪策略）。
   * @param {string} full 完整 Key
   * @returns {string} 短名
   */
  function shortKeyOf(full) {
    return SHORT_OF[full] || String(full).replace(NS, '');
  }

  /**
   * 估算对象占用字节数（UTF-16：每字符约 2 字节）。
   * @param {*} v 任意可序列化值
   * @returns {number} 估算字节数
   */
  function estimateBytes(v) {
    try {
      return JSON.stringify(v == null ? '' : v).length * 2;
    } catch (e) {
      return 0;
    }
  }

  /**
   * 取条目用于排序的时间戳（优先 updatedAt，其次 createdAt）。
   * @param {Object} item 数据条目
   * @returns {number} 毫秒时间戳，缺省为 0
   */
  function timeOf(item) {
    if (!item) return 0;
    var t = item.updatedAt || item.createdAt || item.lastWrongAt || 0;
    return typeof t === 'number' ? t : 0;
  }

  /**
   * 按条数上限裁剪（保留最新的）。
   * @param {string} short 短名
   * @param {Array} list 数据列表
   * @returns {Array} 裁剪后的列表
   */
  function applyCap(short, list) {
    if (!Array.isArray(list)) return list;
    var cap = CAPS[short];
    if (!cap || list.length <= cap) return list;
    var sorted = list.slice().sort(function (a, b) { return timeOf(a) - timeOf(b); });
    return sorted.slice(sorted.length - cap);
  }

  /**
   * 按时间升序裁剪，只保留末尾 ratio 比例（LRU）。
   * @param {Array} list 数据列表
   * @param {number} ratio 保留比例 0~1
   * @returns {Array} 裁剪后的列表
   */
  function prune(list, ratio) {
    if (!Array.isArray(list)) return list;
    var keep = Math.floor(list.length * (ratio > 0 && ratio < 1 ? ratio : 0.8));
    if (keep < 1) keep = 1;
    if (list.length <= keep) return list;
    var sorted = list.slice().sort(function (a, b) { return timeOf(a) - timeOf(b); });
    return sorted.slice(sorted.length - keep);
  }

  /**
   * 取 Key 所属预算（字节）。
   * @param {string} short 短名
   * @returns {number} 预算字节数
   */
  function budgetOf(short) {
    return BUDGET[GROUP_OF[short]] || BUDGET.misc;
  }

  /**
   * 脏数据容灾：把解析失败的原始串备份到 bio.v2.__corrupt_<key>，不覆盖用户数据。
   * @param {string} short 短名
   * @param {string} str 原始字符串
   */
  function backupCorrupt(short, str) {
    try {
      if (!persistent) return;
      rawSet(NS + '__corrupt_' + short, String(str).slice(0, 65536));
    } catch (e) { /* 备份失败不阻断主流程 */ }
  }

  /* ---------------------------------------------------------
   * 五、通用读写 API（对齐类图 BioStore.get/set/remove）
   * --------------------------------------------------------- */

  /**
   * 读取一个 Key。
   * @param {string} key 'notes' 或 'bio.v2.notes'
   * @param {*} def 缺省值
   * @returns {*} 解析后的数据；脏数据或缺省时返回 def
   */
  function get(key, def) {
    var full = resolveKey(key);
    if (!full) return def;
    if (!persistent) {
      return memoryFallback.has(full) ? clone(memoryFallback.get(full)) : def;
    }
    var str = rawGet(full);
    if (str === null || str === undefined) return def;
    try {
      return JSON.parse(str);
    } catch (e) {
      backupCorrupt(shortKeyOf(full), str);
      console.warn('[BioStore] 数据损坏已备份：' + full, e);
      return def;
    }
  }

  /**
   * 写入一个 Key（自动套用条数上限、字节预算、配额重试、内存降级）。
   * @param {string} key 'notes' 或 'bio.v2.notes'
   * @param {*} val 待写入数据
   * @returns {boolean} 成功落盘返回 true；降级或失败返回 false
   */
  function set(key, val) {
    var full = resolveKey(key);
    if (!full) {
      console.warn('[BioStore] 未知 Key：' + key);
      return false;
    }
    var short = shortKeyOf(full);
    var data = applyCap(short, val);

    // ① 超字节预算：按时间裁到 80%
    if (Array.isArray(data) && estimateBytes(data) > budgetOf(short)) {
      data = prune(data, 0.8);
    }

    if (!persistent) {
      memoryFallback.set(full, clone(data));
      return false;
    }

    try {
      rawSet(full, JSON.stringify(data));
      return true;
    } catch (e) {
      if (!isQuotaError(e)) {
        persistent = false;
        memoryFallback.set(full, clone(data));
        return false;
      }
      // ② 配额溢出：再裁到 60% 后重试一次
      try {
        var trimmed = Array.isArray(data) ? prune(data, 0.6) : data;
        rawSet(full, JSON.stringify(trimmed));
        fire('bio:store-quota', { key: full, level: 'warn' });
        return true;
      } catch (e2) {
        fire('bio:store-quota', { key: full, level: 'fail' });
        persistent = false;
        memoryFallback.set(full, clone(data));
        return false;
      }
    }
  }

  /**
   * 删除一个 Key。
   * @param {string} key 'notes' 或 'bio.v2.notes'
   * @returns {boolean} 是否执行成功
   */
  function remove(key) {
    var full = resolveKey(key);
    if (!full) return false;
    memoryFallback.delete(full);
    if (!persistent) return true;
    rawRemove(full);
    return true;
  }

  /* ---------------------------------------------------------
   * 六、mate / 版本迁移
   * --------------------------------------------------------- */

  /**
   * 读取（并按需初始化）meta。
   * @returns {Object} {version, createdAt, lastMigratedAt}
   */
  function getMeta() {
    if (metaCache) return metaCache;
    var meta = get('meta', null);
    var now = Date.now();
    if (!meta || typeof meta !== 'object') {
      meta = { version: SCHEMA_VERSION, createdAt: now, lastMigratedAt: now };
      set('meta', meta);
    } else if (meta.version !== SCHEMA_VERSION) {
      migrate(meta.version || 1);
      meta.version = SCHEMA_VERSION;
      meta.lastMigratedAt = now;
      set('meta', meta);
    }
    metaCache = meta;
    return meta;
  }

  /**
   * schema 迁移骨架（当前 1→2 为空迁移，仅保留结构供未来扩展）。
   * @param {number} fromVersion 迁移前版本号
   * @returns {boolean} 是否完成迁移
   */
  function migrate(fromVersion) {
    // v1 → v2：仅为命名空间由无前缀迁移到 bio.v2.*，数据已由新 Key 接管，无需搬运
    console.info('[BioStore] schema 迁移 ' + fromVersion + ' → ' + SCHEMA_VERSION + '（空迁移）');
    return true;
  }

  /* ---------------------------------------------------------
   * 七、设置（settings）与主题模式
   * --------------------------------------------------------- */

  /**
   * 读取全局设置（自动与默认值合并）。
   * @returns {Object} 设置对象
   */
  function getSettings() {
    var s = get('settings', {});
    if (!s || typeof s !== 'object') s = {};
    var out = {};
    Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
      out[k] = Object.prototype.hasOwnProperty.call(s, k) ? s[k] : DEFAULT_SETTINGS[k];
    });
    // 主题值合法性兜底
    if (VALID_THEMES.indexOf(out.theme) < 0) out.theme = 'auto';
    return out;
  }

  /**
   * 增量更新设置。
   * @param {Object} patch 待合并字段
   * @returns {Object} 更新后的完整设置
   */
  function updateSettings(patch) {
    var cur = getSettings();
    if (patch && typeof patch === 'object') {
      Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
    }
    if (VALID_THEMES.indexOf(cur.theme) < 0) cur.theme = 'auto';
    set('settings', cur);
    return cur;
  }

  /**
   * 读取主题模式（三态）。
   * 优先取 settings.theme，缺失时回退独立键 bio.v2.theme（防闪烁脚本写入的键）。
   * @returns {'auto'|'light'|'dark'} 主题模式
   */
  function getThemeMode() {
    var mode = getSettings().theme;
    if (VALID_THEMES.indexOf(mode) >= 0 && mode !== 'auto') return mode;
    var standalone = get('theme', null);
    if (VALID_THEMES.indexOf(standalone) >= 0) return standalone;
    return 'auto';
  }

  /**
   * 写入主题模式：同时更新 settings 与独立键 bio.v2.theme。
   * 说明：独立键是 §6.4 允许的唯一例外，用于 <head> 内联防闪烁脚本在 CSS 加载前直读。
   * @param {'auto'|'light'|'dark'} mode 主题模式
   * @returns {boolean} 是否落盘成功
   */
  function setThemeMode(mode) {
    if (VALID_THEMES.indexOf(mode) < 0) mode = 'auto';
    updateSettings({ theme: mode });
    return set('theme', mode);
  }

  /* ---------------------------------------------------------
   * 八、笔记（notes）
   * --------------------------------------------------------- */

  /**
   * 生成局部唯一 id。
   * @param {string} prefix 前缀
   * @returns {string} 形如 note_lz3k1a_8fj2 的 id
   */
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  /**
   * 获取全部笔记（按更新时间倒序）。
   * @returns {Array<Object>} 笔记列表
   */
  function getNotes() {
    var list = get('notes', []);
    if (!Array.isArray(list)) return [];
    return list.slice().sort(function (a, b) { return timeOf(b) - timeOf(a); });
  }

  /**
   * 按 id 获取单条笔记。
   * @param {string} id 笔记 id
   * @returns {Object|null} 笔记对象
   */
  function getNote(id) {
    var list = getNotes();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }

  /**
   * 新增笔记。
   * @param {{title:string, content:string, tags?:string[], sourceType?:string, sourceId?:string}} note 笔记字段
   * @returns {Object} 落库后的完整笔记（含 id / 时间戳）
   */
  function addNote(note) {
    var now = Date.now();
    var item = {
      id: uid('note'),
      title: (note && note.title) ? String(note.title).slice(0, 120) : '未命名笔记',
      content: (note && note.content) ? String(note.content) : '',
      tags: Array.isArray(note && note.tags) ? note.tags.slice(0, 12) : [],
      sourceType: (note && note.sourceType) || 'qa',
      sourceId: (note && note.sourceId) || '',
      createdAt: now,
      updatedAt: now
    };
    var list = get('notes', []);
    if (!Array.isArray(list)) list = [];
    list.push(item);
    set('notes', list);
    return item;
  }

  /**
   * 更新笔记（局部字段）。
   * @param {string} id 笔记 id
   * @param {Object} patch 待更新字段
   * @returns {Object|null} 更新后的笔记，不存在返回 null
   */
  function updateNote(id, patch) {
    var list = get('notes', []);
    if (!Array.isArray(list)) return null;
    var hit = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        hit = list[i];
        if (patch && typeof patch === 'object') {
          Object.keys(patch).forEach(function (k) {
            if (k !== 'id' && k !== 'createdAt') hit[k] = patch[k];
          });
        }
        hit.updatedAt = Date.now();
      }
    }
    if (hit) set('notes', list);
    return hit;
  }

  /**
   * 删除笔记。
   * @param {string} id 笔记 id
   * @returns {boolean} 是否删除成功
   */
  function removeNote(id) {
    var list = get('notes', []);
    if (!Array.isArray(list)) return false;
    var next = list.filter(function (n) { return n.id !== id; });
    if (next.length === list.length) return false;
    set('notes', next);
    return true;
  }

  /* ---------------------------------------------------------
   * 九、收藏（favorites）：统一索引
   * --------------------------------------------------------- */

  /**
   * 获取全部收藏（按时间倒序）。
   * @param {string=} type 可选类型过滤：qa|kb|image|3d|video|mindmap
   * @returns {Array<Object>} 收藏列表
   */
  function getFavorites(type) {
    var list = get('favorites', []);
    if (!Array.isArray(list)) return [];
    list = list.slice().sort(function (a, b) { return timeOf(b) - timeOf(a); });
    if (type) list = list.filter(function (f) { return f.type === type; });
    return list;
  }

  /**
   * 判断是否已收藏。
   * @param {string} type 收藏类型
   * @param {string} refId 被引对象 id
   * @returns {boolean} 已收藏返回 true
   */
  function isFavorite(type, refId) {
    var list = get('favorites', []);
    if (!Array.isArray(list)) return false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].type === type && list[i].refId === refId) return true;
    }
    return false;
  }

  /**
   * 新增收藏（同 type+refId 视为重复，直接返回已有项）。
   * @param {{type:string, refId:string, title:string, snippet?:string, url?:string}} fav 收藏字段
   * @returns {Object} 收藏对象
   */
  function addFavorite(fav) {
    var list = get('favorites', []);
    if (!Array.isArray(list)) list = [];
    var exist = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].type === fav.type && list[i].refId === fav.refId) { exist = list[i]; break; }
    }
    if (exist) return exist;
    var item = {
      id: uid('fav'),
      type: fav.type || 'qa',
      refId: String(fav.refId || ''),
      title: String(fav.title || '').slice(0, 160),
      snippet: String(fav.snippet || '').slice(0, 400),
      url: fav.url || '',
      createdAt: Date.now()
    };
    list.push(item);
    set('favorites', list);
    fire('bio:fav-change', { type: item.type, refId: item.refId, added: true });
    return item;
  }

  /**
   * 按 id 或 type+refId 移除收藏。
   * @param {string} idOrRefId 收藏 id / refId
   * @param {string=} type 传 type 时按 type+refId 匹配
   * @returns {boolean} 是否删除成功
   */
  function removeFavorite(idOrRefId, type) {
    var list = get('favorites', []);
    if (!Array.isArray(list)) return false;
    var removed = null;
    var next = list.filter(function (f) {
      var hit = type ? (f.type === type && f.refId === idOrRefId) : (f.id === idOrRefId || f.refId === idOrRefId);
      if (hit) removed = f;
      return !hit;
    });
    if (!removed) return false;
    set('favorites', next);
    fire('bio:fav-change', { type: removed.type, refId: removed.refId, added: false });
    return true;
  }

  /* ---------------------------------------------------------
   * 十、会话（sessions）
   * --------------------------------------------------------- */

  /**
   * 获取会话列表（按更新时间倒序）。
   * @returns {Array<Object>} 会话列表
   */
  function getSessions() {
    var list = get('sessions', []);
    if (!Array.isArray(list)) return [];
    return list.slice().sort(function (a, b) { return timeOf(b) - timeOf(a); });
  }

  /**
   * 获取单个会话。
   * @param {string} id 会话 id
   * @returns {Object|null} 会话对象
   */
  function getSession(id) {
    var list = get('sessions', []);
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }

  /**
   * 新建会话。
   * @param {string=} title 会话标题，缺省用首条消息前 20 字
   * @returns {Object} 新会话对象
   */
  function createSession(title) {
    var now = Date.now();
    var s = { id: uid('sess'), title: title || '新对话', createdAt: now, updatedAt: now, messages: [] };
    var list = get('sessions', []);
    if (!Array.isArray(list)) list = [];
    list.push(s);
    set('sessions', list);
    fire('bio:session-change', { sessionId: s.id });
    return s;
  }

  /**
   * 保存（upsert）会话；消息数超过 40 条时保留最近 40 条。
   * @param {Object} session 会话对象（含 id）
   * @returns {Object} 保存后的会话
   */
  function saveSession(session) {
    if (!session || !session.id) return null;
    var list = get('sessions', []);
    if (!Array.isArray(list)) list = [];
    session.updatedAt = Date.now();
    if (!Array.isArray(session.messages)) session.messages = [];
    if (session.messages.length > MSG_CAP_PER_SESSION) {
      session.messages = session.messages.slice(session.messages.length - MSG_CAP_PER_SESSION);
    }
    if (!session.title && session.messages.length) {
      var first = session.messages[0];
      session.title = String(first.content || '').slice(0, 20) || '新对话';
    }
    var found = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === session.id) { list[i] = session; found = true; break; }
    }
    if (!found) {
      session.createdAt = session.createdAt || session.updatedAt;
      list.push(session);
    }
    set('sessions', list);
    fire('bio:session-change', { sessionId: session.id });
    return session;
  }

  /**
   * 追加一条消息到指定会话。
   * @param {string} sessionId 会话 id
   * @param {{role:string, content:string, source?:string, category?:string}} msg 消息
   * @returns {Object|null} 更新后的会话
   */
  function appendMessage(sessionId, msg) {
    var s = getSession(sessionId);
    if (!s) return null;
    s.messages.push({
      role: msg.role || 'user',
      content: String(msg.content || ''),
      ts: Date.now(),
      source: msg.source || 'kb',
      category: msg.category || ''
    });
    return saveSession(s);
  }

  /**
   * 删除会话。
   * @param {string} id 会话 id
   * @returns {boolean} 是否删除成功
   */
  function removeSession(id) {
    var list = get('sessions', []);
    if (!Array.isArray(list)) return false;
    var next = list.filter(function (s) { return s.id !== id; });
    if (next.length === list.length) return false;
    set('sessions', next);
    return true;
  }

  /* ---------------------------------------------------------
   * 十一、测验记录（quiz.records）与错题本（quiz.wrongBook）
   * --------------------------------------------------------- */

  /**
   * 获取测验记录（按时间倒序）。
   * @param {number=} limit 返回条数上限
   * @returns {Array<Object>} 测验记录列表
   */
  function getQuizRecords(limit) {
    var list = get('quizRecords', []);
    if (!Array.isArray(list)) return [];
    list = list.slice().sort(function (a, b) { return timeOf(b) - timeOf(a); });
    return limit > 0 ? list.slice(0, limit) : list;
  }

  /**
   * 写入一条测验记录，并同步更新 usage 埋点。
   * @param {Object} record 记录字段 {category, total, correct, durationMs, items, mode}
   * @returns {Object} 落库后的记录（含 id / createdAt）
   */
  function addQuizRecord(record) {
    var list = get('quizRecords', []);
    if (!Array.isArray(list)) list = [];
    var item = {
      id: uid('quiz'),
      mode: (record && record.mode) || 'kb',
      category: (record && record.category) || '',
      total: Number(record && record.total) || 0,
      correct: Number(record && record.correct) || 0,
      durationMs: Number(record && record.durationMs) || 0,
      items: Array.isArray(record && record.items) ? record.items : [],
      createdAt: Date.now()
    };
    list.push(item);
    set('quizRecords', list);
    invalidateReportCache();
    bumpUsage('quiz', item.category);
    fire('bio:quiz-done', { recordId: item.id, correct: item.correct, total: item.total });
    return item;
  }

  /**
   * 获取错题本（按最近错误时间倒序）。
   * @param {string=} category 可选分类过滤
   * @returns {Array<Object>} 错题列表
   */
  function getWrongBook(category) {
    var list = get('wrongBook', []);
    if (!Array.isArray(list)) return [];
    list = list.slice().sort(function (a, b) { return (b.lastWrongAt || 0) - (a.lastWrongAt || 0); });
    if (category) list = list.filter(function (w) { return w.category === category; });
    return list;
  }

  /**
   * 写入/合并一条错题（按 key 去重，累加 wrongCount）。
   * @param {{key:string, q:string, options:string[], answer:number, explain:string, category:string, sourceId?:string}} item 错题
   * @returns {Object} 合并后的错题对象
   */
  function addWrong(item) {
    var list = get('wrongBook', []);
    if (!Array.isArray(list)) list = [];
    var exist = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === item.key) { exist = list[i]; break; }
    }
    if (exist) {
      exist.wrongCount = (exist.wrongCount || 1) + 1;
      exist.lastWrongAt = Date.now();
      set('wrongBook', list);
      return exist;
    }
    var w = {
      key: String(item.key || uid('wrong')),
      q: String(item.q || ''),
      options: Array.isArray(item.options) ? item.options : [],
      answer: Number(item.answer) || 0,
      explain: String(item.explain || ''),
      category: item.category || '',
      sourceId: item.sourceId || '',
      wrongCount: 1,
      lastWrongAt: Date.now()
    };
    list.push(w);
    set('wrongBook', list);
    return w;
  }

  /**
   * 从错题本移除（答对后调用）。
   * @param {string} key 错题 key
   * @returns {boolean} 是否删除成功
   */
  function removeWrong(key) {
    var list = get('wrongBook', []);
    if (!Array.isArray(list)) return false;
    var next = list.filter(function (w) { return w.key !== key; });
    if (next.length === list.length) return false;
    set('wrongBook', next);
    return true;
  }

  /**
   * 更新错题字段（如减少 wrongCount）。
   * @param {string} key 错题 key
   * @param {Object} patch 待更新字段
   * @returns {Object|null} 更新后的错题
   */
  function updateWrong(key, patch) {
    var list = get('wrongBook', []);
    if (!Array.isArray(list)) return null;
    var hit = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) {
        hit = list[i];
        if (patch && typeof patch === 'object') {
          Object.keys(patch).forEach(function (k) { hit[k] = patch[k]; });
        }
      }
    }
    if (hit) set('wrongBook', list);
    return hit;
  }

  /* ---------------------------------------------------------
   * 十二、学习埋点（usage）与报告缓存（report.cache）
   * --------------------------------------------------------- */

  /**
   * 取「天」字符串（本地时区 YYYY-MM-DD）。
   * @param {number=} ts 时间戳，缺省取当前时间
   * @returns {string} 形如 2025-10-06
   */
  function dayKey(ts) {
    var d = ts ? new Date(ts) : new Date();
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
  }

  /**
   * 获取本地行为埋点（保证结构完整）。
   * @returns {{days: Object, streak: {cur:number, max:number, lastDay:string}}} 埋点数据
   */
  function getUsage() {
    var u = get('usage', null);
    if (!u || typeof u !== 'object') u = { days: {}, streak: { cur: 0, max: 0, lastDay: '' } };
    if (!u.days || typeof u.days !== 'object') u.days = {};
    if (!u.streak || typeof u.streak !== 'object') u.streak = { cur: 0, max: 0, lastDay: '' };
    return u;
  }

  /**
   * 累加一次行为计数（ask / quiz / fav / note …）并维护连续天数。
   * @param {string} action 行为名
   * @param {string=} category 可选分类
   * @returns {Object} 更新后的埋点数据
   */
  function bumpUsage(action, category) {
    var u = getUsage();
    var today = dayKey();
    var d = u.days[today] || { ask: 0, quiz: 0, categories: {} };
    d[action] = (Number(d[action]) || 0) + 1;
    if (category) {
      d.categories = d.categories || {};
      d.categories[category] = (Number(d.categories[category]) || 0) + 1;
    }
    u.days[today] = d;

    // 连续学习天数：昨天有记录则累加，同天不动，断天重置为 1
    var last = u.streak.lastDay;
    if (last !== today) {
      var yesterday = dayKey(Date.now() - 86400000);
      u.streak.cur = (last === yesterday) ? (Number(u.streak.cur) || 0) + 1 : 1;
      u.streak.max = Math.max(Number(u.streak.max) || 0, u.streak.cur);
      u.streak.lastDay = today;
    }

    // 仅保留最近 90 天
    var keys = Object.keys(u.days).sort();
    if (keys.length > CAPS.usageDays) {
      keys.slice(0, keys.length - CAPS.usageDays).forEach(function (k) { delete u.days[k]; });
    }
    set('usage', u);
    invalidateReportCache();
    return u;
  }

  /**
   * 读取报告缓存（派生数据，非权威源）。
   * @param {'7d'|'30d'} range 统计区间
   * @returns {Object|null} 缓存对象 {range, stats, updatedAt}，无缓存返回 null
   */
  function getReportCache(range) {
    var c = get('reportCache', null);
    if (!c || c.range !== range) return null;
    return c;
  }

  /**
   * 写入报告缓存。
   * @param {'7d'|'30d'} range 统计区间
   * @param {Object} stats 统计结果
   * @returns {boolean} 是否落盘成功
   */
  function setReportCache(range, stats) {
    return set('reportCache', { range: range, stats: stats, updatedAt: Date.now() });
  }

  /**
   * 失效报告缓存（任何写操作后都应调用，保证派生数据不过期）。
   * @returns {boolean} 是否执行成功
   */
  function invalidateReportCache() {
    return remove('reportCache');
  }

  /* ---------------------------------------------------------
   * 十三、导出 / 导入（唯一的跨设备迁移手段）
   * --------------------------------------------------------- */

  /** 参与导出的业务 Key（不含 theme 与 reportCache 这类派生/引导数据） */
  var EXPORT_KEYS = ['meta', 'settings', 'sessions', 'notes', 'favorites', 'quizRecords', 'wrongBook', 'usage'];

  /**
   * 导出全量数据。
   * @returns {{app:string, version:number, exportedAt:string, counts:Object, data:Object}} 可序列化的备份对象
   */
  function exportAll() {
    getMeta();
    var data = {};
    var counts = {};
    EXPORT_KEYS.forEach(function (k) {
      var v = get(k, null);
      data[k] = v;
      counts[k] = Array.isArray(v) ? v.length : (v ? 1 : 0);
    });
    return {
      app: 'biotech-agents',
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      counts: counts,
      data: data
    };
  }

  /**
   * 统计一个备份对象中的条数（供导入前预览确认）。
   * @param {Object} backup 由 exportAll() 产出的对象
   * @returns {Object|null} {key: number} 条数预览，非法输入返回 null
   */
  function previewImport(backup) {
    if (!backup || typeof backup !== 'object' || !backup.data) return null;
    var out = {};
    EXPORT_KEYS.forEach(function (k) {
      var v = backup.data[k];
      out[k] = Array.isArray(v) ? v.length : (v ? 1 : 0);
    });
    return out;
  }

  /**
   * 导入全量数据（覆盖式）。
   * @param {Object} backup 由 exportAll() 产出的对象
   * @returns {number} 成功导入的 Key 数量
   */
  function importAll(backup) {
    if (!backup || typeof backup !== 'object' || !backup.data) return 0;
    var n = 0;
    EXPORT_KEYS.forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(backup.data, k)) {
        set(k, backup.data[k]);
        n++;
      }
    });
    metaCache = null;
    if (backup.data.meta) getMeta();
    return n;
  }

  /**
   * 清空全部业务数据（危险操作，调用方需先确认）。
   * @returns {number} 清理的 Key 数量
   */
  function clearAll() {
    var n = 0;
    Object.keys(KEYS).forEach(function (short) {
      remove(short);
      n++;
    });
    metaCache = null;
    return n;
  }

  /**
   * 估算当前已占用字节数（按 Key 汇总）。
   * @returns {{total:number, detail:Object}} 占用详情
   */
  function usageBytes() {
    var detail = {};
    var total = 0;
    Object.keys(KEYS).forEach(function (short) {
      var v = get(short, null);
      var b = estimateBytes(v);
      detail[short] = b;
      total += b;
    });
    return { total: total, detail: detail };
  }

  /* ---------------------------------------------------------
   * 十四、对外导出
   * --------------------------------------------------------- */
  root.BioStore = {
    /* 常量 */
    NS: NS,
    SCHEMA_VERSION: SCHEMA_VERSION,
    get keys() { return Object.assign({}, KEYS); },
    get caps() { return Object.assign({}, CAPS); },

    /* 通用读写 */
    get: get,
    set: set,
    remove: remove,
    getMeta: getMeta,
    migrate: migrate,
    estimateBytes: estimateBytes,
    prune: prune,
    exportAll: exportAll,
    previewImport: previewImport,
    importAll: importAll,
    clearAll: clearAll,
    usageBytes: usageBytes,

    /* 存储能力 */
    get persistent() { return persistent; },
    set persistent(v) {
      // 允许外部（如控制台调试 / 验收用例 ④）手动切换到内存模式。
      // 顺序很关键：必须先把现有数据读进内存，再切断持久化开关，否则读到的将是空值。
      if (persistent && !v) {
        var snapshot = {};
        Object.keys(KEYS).forEach(function (short) {
          if (short === 'theme') return;
          var val = get(short, null);
          if (val !== null && val !== undefined) snapshot[KEYS[short]] = clone(val);
        });
        persistent = false;
        Object.keys(snapshot).forEach(function (full) { memoryFallback.set(full, snapshot[full]); });
      } else {
        persistent = !!v;
      }
    },
    get memoryFallback() { return memoryFallback; },

    /* 设置与主题 */
    getSettings: getSettings,
    updateSettings: updateSettings,
    getThemeMode: getThemeMode,
    setThemeMode: setThemeMode,

    /* 笔记 */
    getNotes: getNotes,
    getNote: getNote,
    addNote: addNote,
    updateNote: updateNote,
    removeNote: removeNote,

    /* 收藏 */
    getFavorites: getFavorites,
    isFavorite: isFavorite,
    addFavorite: addFavorite,
    removeFavorite: removeFavorite,

    /* 会话 */
    getSessions: getSessions,
    getSession: getSession,
    createSession: createSession,
    saveSession: saveSession,
    appendMessage: appendMessage,
    removeSession: removeSession,

    /* 测验与错题 */
    getQuizRecords: getQuizRecords,
    addQuizRecord: addQuizRecord,
    getWrongBook: getWrongBook,
    addWrong: addWrong,
    removeWrong: removeWrong,
    updateWrong: updateWrong,

    /* 埋点与报告缓存 */
    getUsage: getUsage,
    bumpUsage: bumpUsage,
    getReportCache: getReportCache,
    setReportCache: setReportCache,
    invalidateReportCache: invalidateReportCache,

    /* 工具 */
    uid: uid,
    dayKey: dayKey
  };

  // 启动即初始化 meta（触发版本迁移），后续模块可直接读到干净数据
  try { getMeta(); } catch (e) { /* 忽略：不影响业务 */ }
})(window);
