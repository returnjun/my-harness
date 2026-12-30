// ═══════════════════════════════════════════
// RENDER 层
// ═══════════════════════════════════════════
function render() {
  const root = $('#app') || document.body;
  // 保存当前消息区滚动状态，重建后瞬时恢复，避免"从顶部滚到底部"的可见闪烁
  const oldMsgs = root.querySelector('.messages');
  const wasNearBottom = oldMsgs ? (oldMsgs.scrollHeight - oldMsgs.scrollTop - oldMsgs.clientHeight < 120) : true;
  const oldScrollTop = oldMsgs ? oldMsgs.scrollTop : 0;

  root.innerHTML = '';
  root.appendChild(
    state.activeMainTab === 'settings' ? renderSettingsPage() :
    renderLayout());

  // 瞬时定位（auto，无动画）：本来在底部则贴底，否则恢复原位置
  const newMsgs = root.querySelector('.messages');
  if (newMsgs) {
    newMsgs.scrollTop = wasNearBottom ? newMsgs.scrollHeight : oldScrollTop;
  }
}

function renderLayout() {
  const app = el('div', { class: 'app' });
  app.appendChild(renderSidebar());
  const mainArea = el('div', { class: 'main-area' });
  mainArea.appendChild(renderMain());
  // 右侧面板与 .main 平级（.main-area 为横向 flex），避免被 .main 纵向 flex 压成 0 宽
  if (state.activePanel) {
    mainArea.appendChild(renderSidePanel());
    // 信息面板常驻：首次挂载时若无文件树缓存且上次未失败，则异步加载一次
    // （失败后不自动重试：否则工作区目录不存在时会陷入「失败→重载→再失败」的渲染死循环；
    //   切换到别的工作区则允许重新加载）
    if (state.activePanel === 'info' && !state.fileTree && !state.fileTreeLoading
        && (!state.fileTreeError || state.fileTreeErrorWs !== (state.currentWorkspace || ''))) {
      setTimeout(function() { loadWorkspaceFileTree(false); }, 0);
    }
  }
  app.appendChild(mainArea);
  return app;
}

// P1: 会话搜索过滤 + 置顶排序（置顶始终在最前，组内保持原有时序）
function filterSessionsBySearch(list) {
  const q = (state.sessionSearch || '').trim().toLowerCase();
  const filtered = q
    ? list.filter(function(s) {
        return ((s.title || '') + ' ' + (s.displayName || '') + ' ' + (s.lastMessage || '')).toLowerCase().indexOf(q) !== -1;
      })
    : list.slice();
  return filtered.sort(function(a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0); });
}

// ── 侧边栏 ─────────────────────────────────
// ── 主区域 ─────────────────────────────────
function renderMain() {
  const main = el('main', { class: 'main' });

  // 协同对话视图：主区域内直接渲染协同聊天（侧边栏点协同对话进入）
  if (state.collabOpen && collabUser && collabActiveConv) {
    main.classList.add('collab-mode');
    main.appendChild(renderCollabChat());
    return main;
  }

  const sess = getCurrentSession();

  const header = el('div', { class: 'main-header' });
  const titleWrap = el('div', { class: 'main-header-meta' });
  titleWrap.appendChild(el('div', { class: 'main-header-title' }, sess ? (sess.title || sess.displayName) : '新对话'));
  const headerSub = el('div', { class: 'main-header-sub' });
  if (sess && sess.messages.length > 0) {
    headerSub.appendChild(el('span', { class: 'main-header-model' }, state.currentChannel || '当前激活渠道'));
  }
  if (sess && sess.currentStage) {
    headerSub.appendChild(el('span', { class: 'process-stage', id: 'process-stage' },
      el('span', { class: 'process-stage-dot' }),
      sess.currentStage
    ));
  }
  titleWrap.appendChild(headerSub);
  header.appendChild(titleWrap);

  const tabs = el('div', { class: 'main-header-tabs' });
  tabs.appendChild(el('button', {
    class: 'main-tab' + (state.activeMainTab === 'chat' ? ' active' : ''),
    onclick: function() { state.activeMainTab = 'chat'; render(); }
  }, '对话'));
  tabs.appendChild(el('button', {
    class: 'main-tab' + (state.activeMainTab === 'trajectory' ? ' active' : ''),
    onclick: function() { state.activeMainTab = 'trajectory'; render(); }
  }, '轨迹'));
  header.appendChild(tabs);

  const headerRight = el('div', { class: 'main-header-right' });

  if (sess && sess.messages.length > 0) {
    headerRight.appendChild(el('button', { class: 'main-header-session', onclick: () => exportSession(sess), title: '导出当前对话' }, 'Session log ⬇'));
  }
  // 信息面板开关（对齐桌面端右上角「信息」）
  headerRight.appendChild(el('button', {
    class: 'main-header-info-btn' + (state.activePanel === 'info' ? ' active' : ''),
    onclick: function() { toggleInfoPanel(); },
    title: '信息'
  }, 'ℹ 信息'));

  header.appendChild(headerRight);
  main.appendChild(header);

  // Messages or Welcome
  if (state.activeMainTab === 'trajectory' && sess) {
    main.appendChild(renderTrajectoryView(sess));
  } else if (!sess || sess.messages.length === 0) {
    main.appendChild(renderWelcome(sess));
  } else {
    const messages = el('div', { class: 'messages' });
    const inner = el('div', { class: 'messages-inner' });

    // v11: 加载更多按钮
    if (sess.messages.length > 50) {
      const loadMore = el('button', { class: 'load-earlier', onclick: () => loadEarlierMessages(sess) }, '加载更多消息');
      inner.appendChild(loadMore);
    }

    for (const m of sess.messages) {
      inner.appendChild(renderMessage(m));
    }

    // v11: 队列区域
    if (sess.queue && sess.queue.length > 0) {
      inner.appendChild(renderQueueDock(sess));
    }

    // v11: 错误卡片
    if (sess.error) {
      inner.appendChild(renderErrorCard(sess));
    }

    messages.appendChild(inner);
    
    // Scroll-to-bottom button
    const scrollBtn = el('button', { class: 'scroll-bottom-btn', onclick: scrollToBottom, title: '回到底部' }, '↓');
    messages.appendChild(scrollBtn);
    
    // Scroll detection for scroll-to-bottom button visibility
    messages.addEventListener('scroll', function() {
      const isNearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 100;
      if (isNearBottom) {
        scrollBtn.classList.remove('visible');
      } else {
        scrollBtn.classList.add('visible');
      }
    });
    
    main.appendChild(messages);
    // 滚动位置由 render() 统一瞬时恢复/贴底，此处不再重复 smooth 滚动（避免重建后二次滚动动画）
  }

  // Composer
  // 只挂载属于当前会话的审批（圈聊等其他会话的审批在各自视图内处理，不在首页弹出）
  if (state.pendingApprovals.length > 0 && sessionPendingApprovals().length > 0) {
    main.appendChild(renderApprovalBanner());
  }
  // 运行期问答卡（ask_user_question）：挂在 Composer 上方，与审批横幅同级
  for (const q of state.pendingQuestions) {
    main.appendChild(renderQuestionCard(q));
  }
  main.appendChild(renderComposer(sess));

  return main;
}

// ── Welcome ────────────────────────────────
function renderWelcome(sess) {
  const welcome = el('div', { class: 'welcome' });
  if (sess && sess.messages.length === 0 && state.sessions.length > 0) {
    // 空会话引导
    welcome.appendChild(el('div', { class: 'welcome-icon' }, '💬'));
    welcome.appendChild(el('div', { class: 'welcome-title' }, '开始新对话'));
    welcome.appendChild(el('div', { class: 'welcome-subtitle' }, '在下方输入框中输入消息，按 Enter 发送，Shift+Enter 换行。'));
  } else {
    welcome.appendChild(el('div', { class: 'welcome-icon' }, '👋'));
    welcome.appendChild(el('div', { class: 'welcome-title' }, 'My Harness · Java Edition'));
    welcome.appendChild(el('div', { class: 'welcome-subtitle' }, '保留核心对话能力，减少侧栏和工具区干扰。'));
  }
  const hints = el('div', { class: 'welcome-hints' });
  const items = ['Markdown 渲染', '图片附件', '工具调用', '代码复制'];
  for (const item of items) {
    hints.appendChild(el('div', { class: 'welcome-hint' }, item));
  }
  welcome.appendChild(hints);

  return welcome;
}

function renderTrajectoryView(sess) {
  const container = el('div', { class: 'messages trajectory-view' });
  const inner = el('div', { class: 'messages-inner trajectory-view-inner' });
  renderTrajectoryPanel(inner, sess);
  container.appendChild(inner);
  return container;
}

