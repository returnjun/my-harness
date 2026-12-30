// ── 加载数据 ───────────────────────────────
async function loadWorkspaces() {
  try {
    const data = await apiRequest(API + '/workspaces');
      state.workspaces = Array.isArray(data)
        ? data.map(function(w) { return (typeof w === 'string') ? { name: w.split('/').filter(Boolean).pop(), path: w } : w; })
        : [];
      localStorage.setItem('workspaces', JSON.stringify(state.workspaces));
      // 首次进入才选择首个项目；显式选择的空路径仍代表未分组。
      if (!state.currentWorkspace && localStorage.getItem('currentWorkspace') === null) {
        state.currentWorkspace = wsEntryPath(state.workspaces[0]) || '';
        localStorage.setItem('currentWorkspace', state.currentWorkspace);
      }
      reconcileSessionWorkspaces();
  } catch (e) { /* ignore */ }
}

/**
 * 工作区路径对账：会话记录的 workspace 路径在当前工作区列表中不存在时
 * （工作区被重命名/调整），归入名为「默认」的工作区；没有则置空落到默认分组，保证会话不丢失。
 */
function reconcileSessionWorkspaces() {
  var known = {};
  var defaultPath = '';
  state.workspaces.forEach(function(w) {
    var p = wsEntryPath(w);
    if (p) known[p] = true;
    if (!defaultPath && wsEntryName(w) === '默认') defaultPath = p;
  });
  var changed = false;
  state.sessions.forEach(function(s) {
    if (s.workspace && !known[s.workspace]) {
      s.workspace = defaultPath;
      changed = true;
    }
  });
  // 当前工作区指针同样可能指向失效路径（cwd 每次请求都随消息发送）
  if (state.currentWorkspace && !known[state.currentWorkspace]) {
    state.currentWorkspace = defaultPath;
    try { localStorage.setItem('currentWorkspace', state.currentWorkspace); } catch (_) {}
    changed = true;
  }
  if (changed) saveSessionsToStorage();
}

async function loadModelSettings() {
  try {
    const data = await apiRequest(SETTINGS_API);
      state.modelSettings = Array.isArray(data) ? data : [];
  } catch (e) { /* ignore */ }
}

async function refreshModelSettingsUI() {
  await Promise.all([loadModelSettings(), loadAvailableModels()]);
  openSettingsPage();
}

function getAvailableChannelCodes() {
  return state.availableModels.map(m => m.channelCode).filter(Boolean);
}

function getPreferredChannel() {
  const availableCodes = getAvailableChannelCodes();
  return availableCodes.length > 0 ? availableCodes[0] : DEFAULT_CHANNEL;
}

function syncCurrentChannel() {
  const saved = localStorage.getItem('currentChannel');
  const availableCodes = getAvailableChannelCodes();
  if (availableCodes.length === 0) {
    state.currentChannel = DEFAULT_CHANNEL;
  } else if (saved && availableCodes.includes(saved)) {
    state.currentChannel = saved;
  } else {
    state.currentChannel = getPreferredChannel();
  }
  localStorage.setItem('currentChannel', state.currentChannel);
}

async function loadAvailableModels() {
  try {
    const data = await apiRequest(MODEL_CATALOG_API);
      state.availableModels = Array.isArray(data) ? data : [];
      syncCurrentChannel();
  } catch (e) { /* ignore */ }
}

async function loadPlugins() {
  try {
    const data = await apiRequest(PLUGIN_API);
      state.plugins = Array.isArray(data) ? data : [];
  } catch (e) { /* ignore */ }
}

async function loadPluginConfig(pluginId) {
  try {
    const data = await apiRequest(PLUGIN_API + '/' + encodeURIComponent(pluginId) + '/config');
    state.pluginConfigs[pluginId] = Array.isArray(data) ? data : [];
  } catch (e) {
    state.pluginConfigs[pluginId] = [];
    showToast('读取插件配置失败');
  }
}

// v11: 加载审批列表
async function loadPendingApprovals() {
  try {
      const data = await apiRequest(APPROVAL_API + '/runtime/pending');
      const next = Array.isArray(data) ? data : [];
      const prevIds = state.pendingApprovals.map(function(a) { return a.approvalId; }).join(',');
      const nextIds = next.map(function(a) { return a.approvalId; }).join(',');
      state.pendingApprovals = next;
      const current = getCurrentSession();
      const pending = state.pendingApprovals.find(function(item) {
        return current && (item.sessionId || '') === (current.sessionId || current.agentId);
      });
      if (current) {
        current.currentStage = pending
          ? '等待审批 · ' + (pending.toolName || 'unknown')
          : current.currentStage;
      }
      // 仅当待审批集合「出现新项」时才整页 render（把审批弹窗呈现给用户）；
      // 集合未变时不 render —— 避免 700ms 轮询反复重建 DOM，
      // 导致用户正在操作的审批弹窗/问答卡被刷掉（表现为页面一直刷新）。
      if (pending && current && state.currentSessionId === current.agentId && nextIds !== prevIds) render();
  } catch (e) { /* ignore */ }
}

// v11: 加载会话历史 — P1: 恢复会话列表
async function loadSessionHistory() {
  try {
    const limit = state.sessionHistoryLimit || 20;
    const offset = state.sessionHistory.length;
    const data = await apiRequest(CONSOLE_API + '/sessions?limit=' + limit + '&offset=' + offset);
      const page = Array.isArray(data) ? data : [];
      const known = new Set(state.sessionHistory.map(function(item) {
        return item.sessionId || item.agentId;
      }));
      state.sessionHistory = state.sessionHistory.concat(page.filter(function(item) {
        return !known.has(item.sessionId || item.agentId);
      }));
      state.hasMoreSessions = page.length === limit;
      // P1: 将历史会话恢复到 state.sessions 中
      for (const hist of page) {
        // 避免重复添加已存在的会话：本地 agentId（'agent-<ts>'）与后端生成的 sessionId 不同源，
        // 必须再用本地记录的 sessionId（done 事件回填）对账，否则同一次对话会在侧边栏出现两条
        // ——本地一条留在原工作区分组，后端恢复的一条落进「默认」分组。
        const histSessionId = hist.sessionId || null;
        const existing = state.sessions.find(s =>
          s.agentId === hist.agentId
          || s.agentId === hist.sessionId
          || (histSessionId && s.sessionId === histSessionId)
        );
        if (!existing) {
          const sess = new ChatSession(hist.agentId || hist.sessionId || ('agent-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)));
          sess.sessionId = hist.sessionId || null;
          sess.title = hist.title || hist.lastMessage || '历史对话';
          sess.lastMessage = hist.lastMessage || '';
          sess.createdAt = hist.createdAt || hist.startTime || new Date().toISOString();
          // 后端恢复的会话按 cwd（workspaceId）还原工作区分组，避免全部落进「默认」分组；
          // 后端默认工作区 id（default）归一化为空串，与「不属于任何项目」的会话一起进「默认分组」
          sess.workspace = (hist.workspaceId === 'default') ? '' : (hist.workspaceId || '');
          sess.messages = []; // 历史消息按需懒加载（见 selectSession）
          state.sessions.push(sess);
        } else if (histSessionId && !existing.sessionId) {
          existing.sessionId = histSessionId;
        }
      }
      // 按创建时间倒序
      state.sessions.sort(function(a, b) {
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
  } catch (e) { /* ignore */ }
}

async function loadMoreSessions() {
  if (state.loadingMoreSessions) return;
  state.loadingMoreSessions = true;
  state.sidebarSessionLimit += 10;
  render();
  if (state.hasMoreSessions) {
    await loadSessionHistory();
  }
  state.loadingMoreSessions = false;
  render();
}

