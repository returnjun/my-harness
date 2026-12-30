// ── 初始化 ─────────────────────────────────
// 全局键盘快捷键
document.addEventListener('keydown', function(e) {
  // Esc 关闭模态框
  if (e.key === 'Escape') {
    closeSessionMenu();
    const overlay = $('.modal-overlay');
    if (overlay) { overlay.remove(); return; }
    const slash = $('#slash-suggestions');
    if (slash) { slash.remove(); return; }
  }
  // Cmd/Ctrl+K 新建对话
  if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
    e.preventDefault();
    newChat();
  }
});

async function init() {
  initTheme();
  loadSessionsFromStorage(); // v28: 先从 localStorage 恢复
  await loadWorkspaces();
  await loadAvailableModels();
  await loadModelSettings();
  await loadPlugins();
  await loadPendingApprovals();
  await loadPendingQuestions(); // 恢复挂起中的问答（ask_user_question）
  await loadSessionHistory(); // P1: 恢复会话列表
  render();
  // IM 统一登录回跳落地：hash 带 collabToken 时存 token 并切到协同页
  consumeCollabReturn().then(function(logged) {
    if (logged) { render(); loadCollabConversations(); loadCollabProjects(); subscribeCollabUserEvents(); }
  });
  // 异步恢复协同登录态：登录后刷新侧边栏（头像 + 昵称），并订阅用户级事件流（列表级实时同步）
  collabCheckLogin().then(function(logged) {
    if (logged) { render(); loadCollabConversations(); loadCollabProjects(); subscribeCollabUserEvents(); }
  });
  if ($('#composer-input')) $('#composer-input').focus();
}

init();

