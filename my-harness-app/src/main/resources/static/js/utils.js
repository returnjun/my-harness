// ── 工具函数 ───────────────────────────────
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

function el(tag, attrs, ...children) {
  const e = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'id') e.id = v;
      else if (k === 'onclick') e.onclick = v;
      else if (k === 'oninput') e.oninput = v;
      else if (k === 'onchange') e.onchange = v;
      else if (k === 'onkeydown') e.onkeydown = v;
      else if (k === 'onkeyup') e.onkeyup = v;
      else if (k === 'onpaste') e.onpaste = v;
      else if (k === 'ondragover') e.ondragover = v;
      else if (k === 'ondrop') e.ondrop = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v);
    }
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    if (typeof c === 'string' || typeof c === 'number') e.appendChild(document.createTextNode(String(c)));
    else if (c instanceof Node) e.appendChild(c);
  }
  return e;
}

function icon(name, className) {
  const icons = {
    brand: "<span class='brand-emoji' aria-hidden='true'>🐳</span>",
    panel: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><rect x='4.5' y='5' width='15' height='14' rx='3' stroke='currentColor' stroke-width='1.7'/><path d='M10 5.8v12.4' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'/></svg>",
    plus: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M12 7v10M7 12h10' stroke='currentColor' stroke-width='1.8' stroke-linecap='round'/><circle cx='12' cy='12' r='8.5' stroke='currentColor' stroke-width='1.5' opacity='.45'/></svg>",
    plusPlain: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M12 7v10M7 12h10' stroke='currentColor' stroke-width='1.8' stroke-linecap='round'/></svg>",
    folder: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M4.5 8.5a2 2 0 0 1 2-2h3l1.7 2H17.5a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-7Z' stroke='currentColor' stroke-width='1.7' stroke-linejoin='round'/></svg>",
    search: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><circle cx='11' cy='11' r='5.5' stroke='currentColor' stroke-width='1.7'/><path d='m16 16 3.5 3.5' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'/></svg>",
    sliders: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M5 7h6M15 7h4M5 17h4M13 17h6M5 12h10M19 12h0' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'/><circle cx='13' cy='7' r='2' stroke='currentColor' stroke-width='1.5'/><circle cx='10' cy='17' r='2' stroke='currentColor' stroke-width='1.5'/><circle cx='18' cy='12' r='2' stroke='currentColor' stroke-width='1.5'/></svg>",
    addWorkspace: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M13.5 6.5h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3' stroke='currentColor' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/><path d='M15.5 5.5v6M12.5 8.5h6' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'/></svg>",
    settings: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M12 8.7a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6Z' stroke='currentColor' stroke-width='1.7'/><path d='M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.4 1a7.5 7.5 0 0 0-1.7-1l-.3-2.5h-4l-.3 2.5a7.5 7.5 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.4-1a7.5 7.5 0 0 0 1.7 1l.3 2.5h4l.3-2.5a7.5 7.5 0 0 0 1.7-1l2.4 1 2-3.4-2-1.5c.1-.3.1-.7.1-1Z' stroke='currentColor' stroke-width='1.4' stroke-linejoin='round'/></svg>",
    pencil: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3Z' stroke='currentColor' stroke-width='1.7' stroke-linejoin='round'/><path d='M14.5 7.5l3 3' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'/></svg>",
    trash: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='M5 7h14M10 7V5h4v2M6.5 7l.7 12a2 2 0 0 0 2 1.9h5.6a2 2 0 0 0 2-1.9L17.5 7' stroke='currentColor' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/></svg>",
    users: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><circle cx='9' cy='9' r='3.2' stroke='currentColor' stroke-width='1.7'/><path d='M3.5 18.5c.6-2.8 2.9-4.3 5.5-4.3s4.9 1.5 5.5 4.3' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'/><path d='M15.5 6.4a3.2 3.2 0 0 1 0 5.2M17.8 14.6c1.5.7 2.5 2 2.9 3.9' stroke='currentColor' stroke-width='1.7' stroke-linecap='round'/></svg>",
    caret: "<svg viewBox='0 0 24 24' fill='none' aria-hidden='true'><path d='m8 10 4 4 4-4' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/></svg>",
  };
  return el('span', { class: 'icon' + (className ? ' ' + className : ''), html: icons[name] || '' });
}

function getCurrentSession() { return state.sessions.find(s => s.agentId === state.currentSessionId) || null; }
function wsEntryPath(w) { return typeof w === 'string' ? w : (w && w.path) || ''; }
function wsEntryName(w) {
  if (typeof w === 'object' && w && w.name) return w.name;
  var p = wsEntryPath(w);
  return p ? p.split('/').filter(Boolean).pop() : '';
}
function getSession(id) { return state.sessions.find(s => s.agentId === id) || null; }

// v28: localStorage 持久化对话记录
function saveSessionsToStorage() {
  try {
    var minimal = state.sessions.map(function(s) {
        return {
        agentId: s.agentId,
        sessionId: s.sessionId || null,
        title: s.title,
        displayName: s.displayName,
        lastMessage: s.lastMessage,
        pinned: !!s.pinned,
        createdAt: s.createdAt,
        workspace: s.workspace,
        messages: (s.messages || []).map(function(m) {
          return {
            role: m.role,
            content: typeof m.content === 'string' ? m.content : '',
            blocks: m.blocks,
            reasoning: m.reasoning,
            time: m.time,
            toolName: m.toolName,
            callId: m.callId,
            args: m.args,
            result: m.result,
            status: m.status,
            streaming: false,
          };
        }),
        trajectoryLog: s.trajectoryLog || [],
        _trajTurn: s._trajTurn || 0,
        _trajSeq: s._trajSeq || 0,
      };
    });
    localStorage.setItem('mhSessions', JSON.stringify(minimal));
  } catch (e) { /* quota */ }
}

function loadSessionsFromStorage() {
  try {
    var raw = localStorage.getItem('mhSessions');
    if (!raw) return;
    var saved = JSON.parse(raw);
    if (!Array.isArray(saved)) return;
    state.sessions = saved.map(function(s) {
      var sess = new ChatSession(s.agentId);
      sess.sessionId = s.sessionId || null;
      sess.title = s.title || '历史对话';
      sess.displayName = s.displayName || sess.title;
      sess.lastMessage = s.lastMessage || '';
      sess.pinned = !!s.pinned;
      sess.unread = 0;
      sess.createdAt = s.createdAt || new Date().toISOString();
      sess.workspace = (s.workspace === 'default') ? '' : (s.workspace || '');
      sess.messages = (s.messages || []).map(function(m) {
        m.streaming = false;
        m.meta = null;
        return m;
      });
      sess.trajectoryLog = s.trajectoryLog || [];
      sess._trajTurn = s._trajTurn || 0;
      sess._trajSeq = s._trajSeq || 0;
      sess.sending = false;
      sess.streaming = false;
      return sess;
    });
  } catch (e) { /* ignore */ }
}

// v29: 轨迹日志记录 — 增加 t0/t1 epoch 毫秒时间戳，驱动时间线甘特图渲染
function trajPush(sess, kind, text, extra) {
  sess.trajectoryLog = sess.trajectoryLog || [];
  sess._trajSeq = (sess._trajSeq || 0) + 1;
  if (kind === 'user') sess._trajTurn = (sess._trajTurn || 0) + 1;
  extra = extra || {};
  var now = Date.now();
  var t0 = extra.t0 != null ? extra.t0 : now;
  var t1 = extra.t1 != null ? extra.t1 : (kind === 'tool' || kind === 'message' ? t0 : t0 + 1);
  const entry = {
    seq: sess._trajSeq,
    turn: sess._trajTurn || 0,
    kind: kind,
    text: (text || ""),
    time: new Date(t0).toISOString(),
    t0: t0,
    t1: t1,
    duration: extra.duration ? extra.duration : null,
    tokens: extra.tokens != null ? extra.tokens : null,
    input: extra.input != null ? extra.input : null,
    output: extra.output != null ? extra.output : null,
    toolName: extra.toolName ? extra.toolName : null,
    status: extra.status ? extra.status : null,
    error: extra.error ? extra.error : null,
  };
  sess.trajectoryLog.push(entry);
  // 侧边面板 / 主区域轨迹实时刷新
  if (state.currentSessionId === sess.agentId && (state.activePanel === 'trajectory' || state.activeMainTab === 'trajectory')) render();
  return entry;
}

// v29: 回填轨迹中 running 状态的工具条目（done 事件到达时补充结果/状态/结束时间）
function trajSettleTools(sess, doneMessages) {
  if (!sess.trajectoryLog || !Array.isArray(doneMessages)) return;
  var running = sess.trajectoryLog.filter(function(e) { return e.kind === 'tool' && e.status === 'running'; });
  if (running.length === 0) return;
  var toolResults = doneMessages.filter(function(m) { return m.role === 'tool'; });
  for (var i = 0; i < running.length && i < toolResults.length; i++) {
    var entry = running[i];
    var tr = toolResults[i];
    entry.status = tr.status || 'success';
    var durMs = typeof tr.duration === 'number' ? tr.duration : (tr.duration ? parseFloat(tr.duration) * 1000 : null);
    if (durMs && isFinite(durMs) && durMs > 0) {
      entry.t1 = entry.t0 + durMs;
      entry.duration = (durMs / 1000).toFixed(1) + 's';
    } else {
      entry.t1 = Date.now();
      entry.duration = ((entry.t1 - entry.t0) / 1000).toFixed(1) + 's';
    }
    if (tr.result != null) {
      var rText = typeof tr.result === 'string' ? tr.result : JSON.stringify(tr.result);
      entry.text = (rText || '').slice(0, 300);
      entry.result = (rText || '').slice(0, 4000);
    }
    if (tr.error) entry.error = String(tr.error).slice(0, 300);
  }
}

// ── 主题 ───────────────────────────────────
function initTheme() { document.documentElement.setAttribute('data-theme', state.theme); }

// ── Toast（v30: 迁移至 Shoelace sl-alert 内置 toast 栈）──
function showToast(msg) {
  if (!window.customElements || !customElements.get('sl-alert')) {
    // ES module 异步注册未完成时兜底重试
    setTimeout(function() { showToast(msg); }, 100);
    return;
  }
  const alert = document.createElement('sl-alert');
  alert.variant = 'primary';
  alert.closable = true;
  alert.duration = 2500;
  alert.textContent = msg;
  document.body.appendChild(alert);
  alert.toast();
}

// ── 通用模态框（v30: sl-dialog 封装，新弹窗优先用它）──
// 返回 { dialog, body, close, show }；Esc / 点遮罩由 sl-dialog 内置处理
function dsModal(title, opts) {
  const dlg = document.createElement('sl-dialog');
  dlg.label = title || '';
  if (opts && opts.width) dlg.style.setProperty('--width', opts.width);
  const body = el('div', { class: 'ds-modal-body' });
  dlg.appendChild(body);
  document.body.appendChild(dlg);
  let dismissed = false;
  const close = function() {
    if (dismissed) return;
    dismissed = true;
    dlg.hide();
    setTimeout(function() { dlg.remove(); }, 300);
  };
  return {
    dialog: dlg,
    body: body,
    close: close,
    show: function() {
      customElements.whenDefined('sl-dialog').then(function() { if (!dismissed) dlg.show(); });
    }
  };
}

// ── 会话操作 ───────────────────────────────
function revealSessionWorkspace(sess) {
  state.currentWorkspace = sess.workspace || '';
  localStorage.setItem('currentWorkspace', state.currentWorkspace);
  try {
    const folded = JSON.parse(localStorage.getItem('mhWsCollapsed') || '{}') || {};
    delete folded[state.currentWorkspace];
    localStorage.setItem('mhWsCollapsed', JSON.stringify(folded));
  } catch (_) {}
  const list = filterSessionsBySearch(state.sessions.filter(s => (s.workspace || '') === state.currentWorkspace));
  state.sidebarSessionLimit = Math.max(state.sidebarSessionLimit, list.indexOf(sess) + 1);
}

function newChat() {
  const sess = new ChatSession('agent-' + Date.now());
  sess.workspace = state.currentWorkspace || '';
  state.sessions.unshift(sess);
  revealSessionWorkspace(sess);
  state.currentSessionId = sess.agentId;
  state.activeMainTab = 'chat';
  if (state.collabOpen) {
    state.collabOpen = false;
    collabStopEvents();
    collabDetachLiveRun(); // 分离暂存协同对话的执行中轨迹，切回时恢复
  }
  render();
  saveSessionsToStorage();
  const input = $('#composer-input');
  if (input) { input.focus(); autoResize({ target: input }); }
}

function quickSend(text) {
  const input = $('#composer-input');
  if (input) { input.value = text; autoResize({ target: input }); sendMessage(); }
}

function selectSession(agentId) {
  state.currentSessionId = agentId;
  state.activeMainTab = 'chat';
  // 从协同对话视图切回普通会话：退出协同视图并断开其 SSE，否则 render 仍渲染协同聊天导致切换失效
  if (state.collabOpen) {
    state.collabOpen = false;
    collabStopEvents();
    collabDetachLiveRun(); // 分离暂存协同对话的执行中轨迹，切回时恢复
  }
  const sess = getSession(agentId);
  if (sess) {
    revealSessionWorkspace(sess);
    sess.unread = 0;
  }
  render();
  saveSessionsToStorage();
  const input = $('#composer-input');
  if (input) { input.focus(); autoResize({ target: input }); }
  // 切换会话：瞬时定位到底部（内容全新，无需滚动动画），render() 已瞬时贴底
  const mc = $('.messages');
  if (mc) mc.scrollTop = mc.scrollHeight;
  // v30: 历史会话懒加载消息
  if (sess && sess.messages.length === 0 && sess.sessionId) {
    loadHistoryMessages(sess);
  }
}

function autoResize(e) {
  const ta = e && e.target ? e.target : (typeof this === 'object' && this.tagName ? this : null);
  if (!ta || !ta.style) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 336) + 'px';
}

// 确保消息列表滚到底部
function scrollToBottom() {
  const messagesContainer = $('.messages');
  if (messagesContainer) {
    messagesContainer.scrollTo({ top: messagesContainer.scrollHeight, behavior: 'smooth' });
  }
}

function formatTime(iso) {
  try {
    const d = new Date(iso);
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return h + ':' + m;
  } catch (_) { return ''; }
}

function formatSessionAge(iso) {
  try {
    const target = new Date(iso);
    const now = new Date();
    const targetStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const days = Math.max(0, Math.floor((todayStart - targetStart) / 86400000));
    if (days === 0) return '今天';
    return days + '天';
  } catch (_) { return ''; }
}

// P2: 统一的时间戳格式化（用于消息 meta 和导出）
function formatTimestamp(iso) {
  try {
    const d = new Date(iso);
    const M = String(d.getMonth() + 1).padStart(2, '0');
    const D = String(d.getDate()).padStart(2, '0');
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return M + '-' + D + ' ' + h + ':' + m;
  } catch (_) { return ''; }
}

function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 3);
}

function copyToClipboard(text) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).catch(function() {});
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
  }
}

function copyCodeBlock(btn) {
  const code = btn.parentElement.querySelector('code');
  if (code) copyToClipboard(code.textContent);
  btn.textContent = '✓';
  setTimeout(function() { btn.textContent = '复制'; }, 2500);
}

