/*
 * js/stream.js —— SSE 流式客户端（fetch + ReadableStream Reader）
 * ---------------------------------------------------------------------------
 * 全局导出：window.BioStream
 *
 * 为什么不用 EventSource：EventSource 只支持 GET，无法携带 JSON 请求体（message /
 * history / category），也无法自定义超时与中断语义；因此这里用 fetch + Reader 手工
 * 解析 SSE 文本流。
 *
 * 后端真实协议（严格按 server.js 的 callLLMStream 实现，勿凭文档臆测）：
 *   请求：POST /api/chat/stream  { message, history, category }
 *   响应：Content-Type: text/event-stream
 *     · 首帧为注释帧  `: bio-stream-open`（需忽略）
 *     · 心跳为注释帧  `: ping`（每 15s，需忽略）
 *     · 数据帧一律为  `data: <json>\n\n`，json 的 type 取值：
 *         - meta      { type:'meta', model, ts, category }
 *         - delta     { type:'delta', v: '<增量文本>' }        ← 字段名是 v
 *         - reasoning { type:'reasoning', v: '<思考过程>' }    ← 仅 LLM_THINKING=on 时下发
 *         - error     { type:'error', code, message, status? }
 *         - done      { type:'done', source:'llm', finish:'stop'|'length'|'timeout',
 *                       elapsedMs, usage? }
 *     · 结束标记：`data: [DONE]\n\n`（done 事件之后补发，二者都可能单独出现）
 *   注意：部分错误（LLM_NOT_CONFIGURED / FIRST_TOKEN_TIMEOUT / LLM_HTTP_* 等）服务端
 *         只发 error 帧后直接 res.end()，不会再发 done / [DONE]，客户端必须兼容。
 *
 * 回调契约：
 *   onMeta(meta)              收到 meta 帧
 *   onDelta(piece, fullText)  收到增量文本（piece 为本次增量，fullText 为累计）
 *   onReasoning(piece)        收到思考过程（默认不展示，由上层决定）
 *   onDone(info)              正常结束或被用户中断
 *                            info = {text, source, finish, usage, elapsedMs, aborted, meta}
 *   onError(err)              失败（与 onDone 互斥，一次请求只会触发其中一个）
 *                            err  = {code, message, status, retriable, text}
 */
(function (root) {
  'use strict';

  /** 默认端点 */
  var ENDPOINT = '/api/chat/stream';

  /** 默认参数 */
  var DEFAULTS = {
    endpoint: ENDPOINT,
    firstTokenTimeout: 30000,   // 首字超时（服务端 25s，客户端略宽，让服务端错误先到达）
    totalTimeout: 95000,        // 整体超时（服务端 90s，客户端略宽）
    maxTextLength: 40000,       // 单轮正文长度硬上限，防止失控
    maxBufferLength: 1048576    // 分帧缓冲上限（1MB），异常时丢弃避免内存膨胀
  };

  /** 空实现，避免到处判空 */
  function noop() {}

  /**
   * 能力探测：fetch + AbortController + TextDecoder 三者齐备才认为可用。
   * @returns {boolean} 是否支持流式
   */
  function isAvailable() {
    try {
      return typeof root.fetch === 'function' &&
        typeof root.AbortController === 'function' &&
        typeof root.TextDecoder === 'function';
    } catch (e) {
      return false;
    }
  }

  /**
   * 安全 JSON 解析（失败返回 null）。
   * @param {string} text 待解析文本
   * @returns {Object|null} 解析结果
   */
  function safeJson(text) {
    if (!text) return null;
    try {
      var v = JSON.parse(text);
      return v && typeof v === 'object' ? v : null;
    } catch (e) {
      return null;
    }
  }

  /**
   * 取响应头的 Content-Type（兼容 headers.get 缺失的老浏览器）。
   * @param {Object} resp fetch Response
   * @returns {string} 小写 content-type，取不到返回空串
   */
  function getContentType(resp) {
    try {
      if (resp && resp.headers && typeof resp.headers.get === 'function') {
        return String(resp.headers.get('content-type') || '').toLowerCase();
      }
    } catch (e) { /* 忽略 */ }
    return '';
  }

  /**
   * 解析单个 SSE 帧（形如 "data: {...}" 的多行文本）。
   * 规则：以 ':' 开头的行为注释（心跳），'event:' 取事件名，'data:' 多行用 \n 拼接。
   * @param {string} frameText 帧原文
   * @returns {{event:string, raw:string, json:Object|null}} 解析结果；坏帧 json 为 null
   */
  function parseFrame(frameText) {
    var lines = String(frameText == null ? '' : frameText).split('\n');
    var eventName = '';
    var dataLines = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line) continue;
      var ch = line.charAt(0);
      if (ch === ':') continue;                                   // 注释帧 / 心跳
      if (line.indexOf('event:') === 0) { eventName = line.slice(6).trim(); continue; }
      if (line.indexOf('data:') === 0) { dataLines.push(line.slice(5).trim()); continue; }
      // id: / retry: 等字段本后端不下发，直接忽略
    }
    var raw = dataLines.join('\n');
    var json = null;
    if (raw) {
      try { json = JSON.parse(raw); } catch (e) { json = null; }  // 单个坏帧丢弃，不拖垮整条流
    }
    return { event: eventName, raw: raw, json: json };
  }

  /**
   * SSE 分帧解码器：按 \n\n 切帧，跨 chunk 的半行数据留在缓冲里等下一包。
   * @param {Function} onFrame 帧回调，接收 parseFrame() 的结果
   * @constructor
   */
  function SSEDecoder(onFrame) {
    this.buffer = '';
    this.onFrame = typeof onFrame === 'function' ? onFrame : noop;
  }

  /**
   * 喂入一段原始文本（可由任意边界的 chunk 拼接而来）。
   * @param {string} raw 原始文本
   */
  SSEDecoder.prototype.feed = function (raw) {
    if (!raw) return;
    // JSON 内部的换行已被转义，统一换行符是安全的
    this.buffer += String(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var idx = this.buffer.indexOf('\n\n');
    while (idx >= 0) {
      var frame = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      if (frame.replace(/\n/g, '').length) this.onFrame(parseFrame(frame));
      idx = this.buffer.indexOf('\n\n');
    }
    if (this.buffer.length > DEFAULTS.maxBufferLength) this.buffer = ''; // 极端异常兜底
  };

  /**
   * 流结束时冲刷尾部（服务端可能不发最后的空行）。
   */
  SSEDecoder.prototype.flush = function () {
    var rest = this.buffer;
    this.buffer = '';
    if (rest && rest.trim()) this.onFrame(parseFrame(rest));
  };

  /**
   * 从事件对象中取文本：后端字段为 v，这里兼容 delta/content/text 便于后端演进。
   * @param {Object} obj 事件对象
   * @returns {string} 文本，非字符串返回空串
   */
  function pickText(obj) {
    if (!obj) return '';
    var v = obj.v;
    if (typeof v !== 'string') v = obj.delta;
    if (typeof v !== 'string') v = obj.content;
    if (typeof v !== 'string') v = obj.text;
    return typeof v === 'string' ? v : '';
  }

  /**
   * 发起一次 SSE 流式问答。
   * @param {Object} options 配置
   * @param {string} options.message 本轮提问
   * @param {Array=} options.history 多轮历史 [{role, content}]
   * @param {string=} options.category 领域限定（后端白名单）
   * @param {string=} options.endpoint 端点，默认 /api/chat/stream
   * @param {number=} options.firstTokenTimeout 首字超时(ms)
   * @param {number=} options.totalTimeout 整体超时(ms)
   * @param {AbortSignal=} options.signal 外部中断信号
   * @param {Function=} options.onMeta / onDelta / onReasoning / onDone / onError
   * @returns {{abort:Function, state:Object, isActive:Function, getText:Function, endpoint:string}} 句柄
   */
  function open(options) {
    var o = options || {};
    var endpoint = o.endpoint || DEFAULTS.endpoint;
    var firstTokenTimeout = Number(o.firstTokenTimeout) > 0 ? Number(o.firstTokenTimeout) : DEFAULTS.firstTokenTimeout;
    var totalTimeout = Number(o.totalTimeout) > 0 ? Number(o.totalTimeout) : DEFAULTS.totalTimeout;
    var maxTextLength = Number(o.maxTextLength) > 0 ? Number(o.maxTextLength) : DEFAULTS.maxTextLength;

    var onMeta = typeof o.onMeta === 'function' ? o.onMeta : noop;
    var onDelta = typeof o.onDelta === 'function' ? o.onDelta : noop;
    var onReasoning = typeof o.onReasoning === 'function' ? o.onReasoning : noop;
    var onDone = typeof o.onDone === 'function' ? o.onDone : noop;
    var onError = typeof o.onError === 'function' ? o.onError : noop;

    var state = {
      text: '',
      startedAt: Date.now(),
      firstTokenAt: 0,
      meta: null,
      usage: null,
      aborted: false,
      errored: false,
      done: false,
      stopped: false,
      reader: null
    };

    var controller = new root.AbortController();
    var firstTimer = null;
    var totalTimer = null;
    var decoder = null;

    /** 清理全部定时器 */
    function clearTimers() {
      if (firstTimer) { clearTimeout(firstTimer); firstTimer = null; }
      if (totalTimer) { clearTimeout(totalTimer); totalTimer = null; }
    }

    /**
     * 终止本次请求：清理定时器、断开连接（释放服务端上游）。
     */
    function terminal() {
      state.stopped = true;
      clearTimers();
      if (state.reader && typeof state.reader.cancel === 'function') {
        try { state.reader.cancel(); } catch (e) { /* 忽略 */ }
        state.reader = null;
      }
      try { controller.abort(); } catch (e) { /* 忽略 */ }
    }

    /**
     * 成功结束（含用户中断）。与 onError 互斥。
     * @param {Object=} info {source, finish}
     */
    function emitDone(info) {
      if (state.done || state.errored) return;
      state.done = true;
      terminal();
      var src = (info && info.source) || 'llm';
      onDone({
        text: state.text,
        source: src,
        finish: (info && info.finish) || 'stop',
        usage: state.usage,
        elapsedMs: Date.now() - state.startedAt,
        aborted: !!state.aborted,
        meta: state.meta
      });
    }

    /**
     * 失败结束（含超时、HTTP 错误、断流）。与 onDone 互斥。
     * @param {Object} err {code, message, status, retriable}
     */
    function emitError(err) {
      if (state.done || state.errored) return;
      state.errored = true;
      terminal();
      onError({
        code: (err && err.code) || 'STREAM_ERROR',
        message: (err && err.message) || '流式生成失败',
        status: (err && err.status) || 0,
        retriable: !err || err.retriable !== false,
        text: state.text
      });
    }

    /** 用户（或外部信号）中断：视为正常结束，保留已生成文本 */
    function abort() {
      if (state.done || state.errored) return;
      state.aborted = true;
      emitDone({ source: 'local', finish: 'aborted' });
    }

    /**
     * 处理一个已解析的帧。
     * @param {{event:string, raw:string, json:Object|null}} frame 帧
     */
    function handleFrame(frame) {
      if (!frame) return;
      if (frame.raw === '[DONE]') { emitDone({ source: 'llm', finish: 'stop' }); return; }
      var obj = frame.json;
      if (!obj || typeof obj !== 'object') return;
      var type = obj.type;

      if (type === 'meta') {
        state.meta = obj;
        onMeta(obj);
        return;
      }
      if (type === 'delta') {
        var piece = pickText(obj);
        if (!piece) return;
        if (!state.firstTokenAt) state.firstTokenAt = Date.now();
        if (firstTimer) { clearTimeout(firstTimer); firstTimer = null; }
        state.text += piece;
        onDelta(piece, state.text);
        if (state.text.length > maxTextLength) emitDone({ source: 'llm', finish: 'length' });
        return;
      }
      if (type === 'reasoning') {
        var rp = pickText(obj);
        if (rp) onReasoning(rp);
        return;
      }
      if (type === 'error') {
        emitError({
          code: obj.code || 'SERVER_ERROR',
          message: obj.message || '服务端流式错误',
          status: obj.status || 0
        });
        return;
      }
      if (type === 'done') {
        if (obj.usage) state.usage = obj.usage;
        emitDone({ source: obj.source || 'llm', finish: obj.finish || 'stop' });
        return;
      }
      // 未知类型：向后兼容直接忽略
    }

    decoder = new SSEDecoder(handleFrame);

    /**
     * 循环读取响应流。
     * @param {Object} reader ReadableStreamDefaultReader
     * @returns {Promise} 读取完成
     */
    function pump(reader) {
      var dec = new root.TextDecoder('utf-8');
      state.reader = reader;
      function step() {
        if (state.stopped) return Promise.resolve();
        return reader.read().then(function (part) {
          if (state.stopped) return null;
          if (part.done) {
            decoder.flush();
            if (!state.done && !state.errored) {
              if (state.text) emitDone({ source: 'llm', finish: 'stop' });
              else emitError({ code: 'EMPTY_STREAM', message: '服务端未返回有效内容', status: 200 });
            }
            return null;
          }
          decoder.feed(dec.decode(part.value, { stream: true }));
          return step();
        });
      }
      return step();
    }

    /**
     * 发起请求并接管整条流。
     */
    function run() {
      if (state.aborted) { emitDone({ source: 'local', finish: 'aborted' }); return; }

      firstTimer = setTimeout(function () {
        emitError({ code: 'FIRST_TOKEN_TIMEOUT', message: '模型首字响应超时', status: 0 });
      }, firstTokenTimeout);
      totalTimer = setTimeout(function () {
        emitError({ code: 'TOTAL_TIMEOUT', message: '模型生成超时，已停止本次请求', status: 504 });
      }, totalTimeout);

      root.fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
        body: JSON.stringify({
          message: String(o.message == null ? '' : o.message),
          history: Array.isArray(o.history) ? o.history.slice(-12) : [],
          category: String(o.category == null ? '' : o.category)
        }),
        signal: controller.signal
      }).then(function (resp) {
        if (state.stopped) return null;

        if (!resp.ok) {
          // 429 / 400 / 404 等：服务端返回的是 JSON，不是事件流
          return resp.text().catch(function () { return ''; }).then(function (t) {
            var info = safeJson(t);
            emitError({
              code: 'HTTP_' + resp.status,
              message: (info && (info.error || info.message)) || String(t || '').slice(0, 200) || ('服务端返回 HTTP ' + resp.status),
              status: resp.status
            });
            return null;
          });
        }

        if (getContentType(resp).indexOf('text/event-stream') < 0) {
          // 代理 / 网关改写为一次性 JSON：能取到 reply 就直接当整段结果
          return resp.text().catch(function () { return ''; }).then(function (t) {
            var info = safeJson(t);
            if (info && typeof info.reply === 'string' && info.reply) {
              state.text += info.reply;
              state.firstTokenAt = state.firstTokenAt || Date.now();
              if (firstTimer) { clearTimeout(firstTimer); firstTimer = null; }
              onDelta(info.reply, state.text);
              emitDone({ source: info.source || 'llm', finish: 'stop' });
            } else {
              emitError({
                code: 'NOT_SSE',
                message: (info && (info.error || info.message)) || '服务端未返回事件流',
                status: 200
              });
            }
            return null;
          });
        }

        if (!resp.body || typeof resp.body.getReader !== 'function') {
          // 极老浏览器没有 ReadableStream：整包解析后结束
          return resp.text().catch(function () { return ''; }).then(function (t) {
            decoder.feed(t);
            decoder.flush();
            if (!state.done && !state.errored) {
              if (state.text) emitDone({ source: 'llm', finish: 'stop' });
              else emitError({ code: 'EMPTY_STREAM', message: '服务端未返回有效内容', status: 200 });
            }
            return null;
          });
        }

        return pump(resp.body.getReader());
      }).catch(function (err) {
        if (state.done || state.errored) return;
        if (err && err.name === 'AbortError') return; // 用户中断 / 超时中断，已回调过
        emitError({
          code: 'NETWORK_ERROR',
          message: '网络请求失败：' + ((err && err.message) || '未知原因'),
          status: 0
        });
      });
    }

    // 外部中断信号桥接
    if (o.signal && typeof o.signal.addEventListener === 'function') {
      if (o.signal.aborted) state.aborted = true;
      else o.signal.addEventListener('abort', abort);
    }

    run();

    return {
      endpoint: endpoint,
      state: state,
      abort: abort,
      isActive: function () { return !state.done && !state.errored; },
      getText: function () { return state.text; }
    };
  }

  root.BioStream = {
    ENDPOINT: ENDPOINT,
    DEFAULTS: DEFAULTS,
    isAvailable: isAvailable,
    open: open,
    /* 分帧能力对外暴露，便于 node 侧单测 / 手工构造字节流验证（设计文档 验收⑤） */
    SSEDecoder: SSEDecoder,
    parseFrame: parseFrame
  };
})(typeof window !== 'undefined' ? window : this);
