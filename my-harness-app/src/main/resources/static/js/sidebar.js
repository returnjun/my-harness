function renderSidebar() {
  const sidebar = el('aside', { class: 'sidebar' + (state.sidebarCollapsed ? ' collapsed' : '') });
  const firstWs = state.workspaces[0];
  // 空路径代表未归属工作区，不能在渲染时偷偷回退到第一个项目。
  const currentWorkspace = state.currentWorkspace || '';
  const currentWsObj = state.workspaces.find(function(w) { return wsEntryPath(w) === currentWorkspace; }) || firstWs;
  const workspaceName = currentWorkspace ? wsEntryName(currentWsObj) || currentWorkspace.split('/').filter(Boolean).pop() : '切换工作区';

  const collapsedBar = el('div', { class: 'sidebar-collapsed-bar' });
  collapsedBar.appendChild(icon('brand', 'c-logo'));
  const expandBtn = el('button', { class: 'c-btn', onclick: toggleSidebar, title: '展开侧边栏' });
  expandBtn.appendChild(icon('panel'));
  expandBtn.appendChild(el('span', { class: 'c-tooltip' }, '展开'));
  collapsedBar.appendChild(expandBtn);
  collapsedBar.appendChild(el('div', { class: 'c-divider' }));
  const newChatRound = el('button', { class: 'c-btn', onclick: newChat, title: '新会话' });
  newChatRound.appendChild(icon('plusPlain'));
  newChatRound.appendChild(el('span', { class: 'c-tooltip' }, '新会话'));
  collapsedBar.appendChild(newChatRound);
  const wsRound = el('button', { class: 'c-btn', title: workspaceName, onclick: function() { showDirectoryPicker(function(path) { state.currentWorkspace = path; localStorage.setItem('currentWorkspace', path); render(); }); } });
  wsRound.appendChild(icon('folder'));
  wsRound.appendChild(el('span', { class: 'c-tooltip' }, workspaceName));
  collapsedBar.appendChild(wsRound);
  const settingsRound = el('button', { class: 'c-btn', onclick: function() { openSettingsPage(); }, title: '设置' });
  settingsRound.appendChild(icon('settings'));
  settingsRound.appendChild(el('span', { class: 'c-tooltip' }, '设置'));
  collapsedBar.appendChild(settingsRound);
  collapsedBar.appendChild(el('div', { class: 'c-spacer' }));
  collapsedBar.appendChild(el('div', { class: 'c-model-dot', title: state.currentChannel || '当前激活渠道' }));
  // 收窄态底部展示登录头像：点击行为与展开态的用户条一致（已登录进协同页，未登录弹介绍）
  const avatarRound = el('button', {
    class: 'c-avatar' + (collabUser ? '' : ' collab-user-anon'),
    onclick: function() { if (collabUser) { renderCollabPage(); } else { openCollabAboutModal(); } },
    title: collabUser
      ? (collabMemberName(collabUser) + ' · 协同对话')
      : '未登录 · 协同对话'
  });
  if (collabCleanName(collabUser && collabUser.avatar)) {
    avatarRound.appendChild(el('img', { src: collabUser.avatar, alt: '' }));
  } else if (collabUser) {
    avatarRound.textContent = collabMemberName(collabUser).charAt(0).toUpperCase();
  } else {
    avatarRound.textContent = '?';
  }
  collapsedBar.appendChild(avatarRound);
  sidebar.appendChild(collapsedBar);

  const expandSection = el('div', { class: 'sidebar-expand-section' });

  const header = el('div', { class: 'sidebar-header' });
  const brand = el('div', { class: 'sidebar-brand' });
  brand.appendChild(icon('brand', 'sidebar-logo'));
  const wordmark = el('div', { class: 'sidebar-wordmark' });
  wordmark.appendChild(el('span', { class: 'sidebar-title' }, 'My Harness'));
  wordmark.appendChild(el('span', { class: 'sidebar-java-tag' }, 'Java'));
  brand.appendChild(wordmark);
  header.appendChild(brand);
  const toggleBtn = el('button', { class: 'sidebar-toggle', onclick: toggleSidebar, title: '收起侧边栏' });
  toggleBtn.appendChild(icon('panel'));
  header.appendChild(toggleBtn);
  expandSection.appendChild(header);

  const newBtn = el('button', { class: 'sidebar-new-btn', onclick: newChat });
  newBtn.appendChild(icon('plus', 'sidebar-new-btn-icon'));
  newBtn.appendChild(el('span', null, '新会话'));
  expandSection.appendChild(newBtn);

  // 新建项目入口：与原工具行「+」一致（登录后弹协同新建项目弹窗）
  const newProjectBtn = el('button', {
    class: 'sidebar-new-project-btn',
    title: '新建项目',
    onclick: function(e) {
      e.stopPropagation();
      if (!collabUser) { openCollabLoginModal(); return; }
      openCollabNewProjectModal();
    }
  });
  newProjectBtn.appendChild(icon('addWorkspace', 'sidebar-new-project-btn-icon'));
  newProjectBtn.appendChild(el('span', null, '新建项目'));
  expandSection.appendChild(newProjectBtn);

  // P1: 会话搜索框（仅前端过滤，不持久化，刷新即清空）
  const searchWrap = el('div', { class: 'session-search-wrap' });
  const searchInput = el('input', {
    class: 'session-search-input',
    id: 'session-search',
    type: 'text',
    placeholder: '搜索会话…',
    value: state.sessionSearch || '',
    oninput: function(e) {
      state.sessionSearch = e.target.value;
      updateSidebarStatus();
      const box = $('#session-search');
      if (box) { box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch (_) {} }
    }
  });
  searchWrap.appendChild(icon('search', 'session-search-icon'));
  searchWrap.appendChild(searchInput);
  expandSection.appendChild(searchWrap);

  // Unified workspace + session list
  const sessionList = el('div', { class: 'session-list' });
  let dragSrcName = null;

  function renderSessionsForWorkspace(wsPath) {
    const wsSessions = filterSessionsBySearch(state.sessions.filter(function(sess) {
      return (sess.workspace || '') === wsPath;
    }));
    const group = el('div', { class: 'ws-session-group' });
    if (wsSessions.length === 0) {
      group.appendChild(el('div', { class: 'ws-session-empty' }, state.sessionSearch ? '无匹配会话' : '暂无对话'));
    } else {
      const display = wsSessions.slice(0, state.sidebarSessionLimit);
      for (const sess of display) {
        group.appendChild(renderSessionItem(sess));
      }
      const hidden = wsSessions.length - state.sidebarSessionLimit;
      if (hidden > 0 || state.hasMoreSessions) {
        group.appendChild(el('button', {
          class: 'session-expand-btn',
          disabled: state.loadingMoreSessions ? 'disabled' : null,
          onclick: loadMoreSessions
        }, state.loadingMoreSessions ? '加载中…' : '加载更多'));
      }
    }
    return group;
  }

  function renderWorkspaceRow(p, n, isActive) {
    // 普通项目折叠状态（持久化；与协同项目折叠交互一致）
    var wsCollapsedMap = (function() {
      try { return JSON.parse(localStorage.getItem('mhWsCollapsed') || '{}') || {}; } catch (_) { return {}; }
    })();
    var folded = !isActive || !!wsCollapsedMap[p];
    const wrap = el('div', { class: 'ws-session-wrap' + (isActive ? ' active' : '') + (folded ? ' collapsed' : '') });
    const header = el('div', { class: 'ws-session-header', draggable: 'true',
      title: isActive ? (folded ? '项目：' + n + '（点击展开对话）' : '项目：' + n + '（点击折叠对话）') : '项目：' + n + '（点击查看对话）' });
    header.appendChild(el('span', { class: 'collab-fold-caret' + (folded ? ' closed' : '') },
      icon('caret', 'collab-fold-caret-icon')));
    header.appendChild(icon('folder', 'ws-session-header-icon'));
    header.appendChild(el('span', { class: 'ws-session-header-name' }, n));
    // rename + delete + ⋯ 菜单（对齐桌面端项目右键菜单）
    const actions = el('div', { class: 'ws-session-header-actions' });
    const newChatBtn = el('button', { class: 'workspace-item-btn', title: '在此空间新建对话', onclick: function(e) {
      e.stopPropagation();
      state.currentWorkspace = p;
      localStorage.setItem('currentWorkspace', p);
      newChat();
    } });
    newChatBtn.appendChild(icon('plusPlain', 'workspace-item-btn-icon'));
    actions.appendChild(newChatBtn);
    const menuBtn = el('button', { class: 'workspace-item-btn', title: '项目操作', onclick: function(e) { e.stopPropagation(); showWorkspaceMenu(e, p, n); } });
    menuBtn.appendChild(el('span', { class: 'workspace-item-btn-icon ws-dots' }, '⋯'));
    actions.appendChild(menuBtn);
    header.appendChild(actions);
    header.onclick = function() {
      if (isActive) {
        // 已是当前项目：折叠/展开其对话列表
        wsCollapsedMap[p] = !wsCollapsedMap[p];
        try { localStorage.setItem('mhWsCollapsed', JSON.stringify(wsCollapsedMap)); } catch (_) {}
      } else {
        // 未激活：切换到该项目并展开
        delete wsCollapsedMap[p];
        try { localStorage.setItem('mhWsCollapsed', JSON.stringify(wsCollapsedMap)); } catch (_) {}
        state.currentWorkspace = p;
        localStorage.setItem('currentWorkspace', p);
      }
      render();
    };
    header.ondragstart = function(e) { dragSrcName = n; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', n); } catch (_) {} };
    header.ondragover = function(e) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; header.classList.add('drag-over'); };
    header.ondragleave = function() { header.classList.remove('drag-over'); };
    header.ondrop = function(e) {
      e.preventDefault();
      header.classList.remove('drag-over');
      var src = dragSrcName;
      dragSrcName = null;
      if (!src || src === n) return;
      reorderWorkspaces(src, n);
    };
    wrap.appendChild(header);
    if (isActive && !folded) {
      wrap.appendChild(renderSessionsForWorkspace(p));
    }
    return wrap;
  }

  // 协同项目分组置顶（每个项目一个分组，新建项目自然出现在最上面）
  appendCollabInlineGroups(sessionList);
  if (state.workspaces.length === 0) {
    // 没有任何项目：全部会话归入「默认分组」，不再平铺裸列（分组头与项目分组同款）
    sessionList.appendChild(renderDefaultGroup(true));
  } else {
    for (const w of state.workspaces) {
      const p = wsEntryPath(w);
      if (!p) continue;
      const n = wsEntryName(w);
      sessionList.appendChild(renderWorkspaceRow(p, n, p === currentWorkspace));
    }
    // 不属于任何项目的会话（空 workspace、后端 default、或指向已失效路径）归入「默认分组」
    if (state.sessions.some(isOrphanSession)) {
      sessionList.appendChild(renderDefaultGroup(false));
    }
  }
  expandSection.appendChild(sessionList);

  const footer = el('div', { class: 'sidebar-footer' });
  const userRow = el('div', { class: 'sidebar-user-row' });
  const userName = collabUser ? collabMemberName(collabUser) : '';
  const userBtn = el('button', {
    class: 'sidebar-user-chip',
    onclick: function() {
      if (collabUser) { renderCollabPage(); return; }
      openCollabAboutModal();
    },
    title: collabUser
      ? (userName + ' · 协同对话')
      : '协同对话 · 点击了解如何使用'
  });
  var userAvatarEl = el('span', { class: 'sidebar-user-avatar' + (collabUser ? '' : ' collab-user-anon') });
  if (collabCleanName(collabUser && collabUser.avatar)) {
    userAvatarEl.appendChild(el('img', { src: collabUser.avatar, alt: '' }));
  } else if (collabUser) {
    userAvatarEl.textContent = userName.charAt(0).toUpperCase();
  } else {
    userAvatarEl.textContent = '?';
  }
  userBtn.appendChild(userAvatarEl);
  userBtn.appendChild(el('span', { class: 'sidebar-user-name' },
    collabUser ? userName : '未登录'));
  userRow.appendChild(userBtn);
  if (collabUser) {
    userRow.appendChild(el('button', {
      class: 'sidebar-user-logout',
      onclick: function() { collabLogout(); showToast('已退出协同登录'); },
      title: '退出登录（' + userName + '）'
    }, '退出'));
  }
  const settingsBtn = el('button', { class: 'sidebar-settings-link', onclick: function() { openSettingsPage(); }, title: '设置' });
  settingsBtn.appendChild(icon('settings', 'sidebar-settings-icon'));
  userRow.appendChild(settingsBtn);
  footer.appendChild(userRow);
  expandSection.appendChild(footer);

  sidebar.appendChild(expandSection);
  return sidebar;
}

/**
 * 会话是否属于「默认分组」：workspace 为空、后端默认 id（default）、
 * 或指向当前工作区列表里不存在的路径（项目被删/改名后恢复的会话）。
 */
function isOrphanSession(s) {
  if (!s.workspace || s.workspace === 'default') return true;
  return !state.workspaces.some(function(w) { return wsEntryPath(w) === s.workspace; });
}

/**
 * 默认分组：不属于任何项目的会话（workspace 为空，或后端默认 workspaceId=default）。
 * 分组头与会话行复用项目分组的同一套 DOM 结构与样式（ws-session-* / session-item），
 * 保证字体大小、行高、hover 交互与项目内展示完全一致。
 * @param showWhenEmpty true=没有会话也渲染（无项目时的唯一分组）；false=仅在有孤儿会话时渲染
 */
function renderDefaultGroup(showWhenEmpty) {
  const orphans = filterSessionsBySearch(state.sessions.filter(isOrphanSession));
  if (!showWhenEmpty && orphans.length === 0) return null;
  const COLLAPSE_KEY = '__default__';
  const collapsedMap = (function() {
    try { return JSON.parse(localStorage.getItem('mhWsCollapsed') || '{}') || {}; } catch (_) { return {}; }
  })();
  const folded = collapsedMap[COLLAPSE_KEY] === true;
  const wrap = el('div', { class: 'ws-session-wrap' + (folded ? ' collapsed' : '') });
  const header = el('div', { class: 'ws-session-header', title: '默认分组：不属于任何项目的对话（点击折叠/展开）' });
  header.onclick = function() {
    collapsedMap[COLLAPSE_KEY] = !folded;
    try { localStorage.setItem('mhWsCollapsed', JSON.stringify(collapsedMap)); } catch (_) {}
    render();
  };
  header.appendChild(el('span', { class: 'collab-fold-caret' + (folded ? ' closed' : '') },
    icon('caret', 'collab-fold-caret-icon')));
  header.appendChild(icon('folder', 'ws-session-header-icon'));
  header.appendChild(el('span', { class: 'ws-session-header-name' }, '默认分组'));
  const actions = el('div', { class: 'ws-session-header-actions' });
  const newChatBtn = el('button', { class: 'workspace-item-btn', title: '在默认分组新建对话', onclick: function(e) {
    e.stopPropagation();
    state.currentWorkspace = '';
    try { localStorage.setItem('currentWorkspace', ''); } catch (_) {}
    newChat();
  } });
  newChatBtn.appendChild(icon('plusPlain', 'workspace-item-btn-icon'));
  actions.appendChild(newChatBtn);
  header.appendChild(actions);
  wrap.appendChild(header);
  if (!folded) {
    const group = el('div', { class: 'ws-session-group' });
    if (orphans.length === 0) {
      group.appendChild(el('div', { class: 'ws-session-empty' }, state.sessionSearch ? '无匹配会话' : '暂无对话'));
    } else {
      const display = orphans.slice(0, state.sidebarSessionLimit);
      for (const sess of display) {
        group.appendChild(renderSessionItem(sess));
      }
      const hidden = orphans.length - state.sidebarSessionLimit;
      if (hidden > 0 || state.hasMoreSessions) {
        group.appendChild(el('button', {
          class: 'session-expand-btn',
          disabled: state.loadingMoreSessions ? 'disabled' : null,
          onclick: loadMoreSessions
        }, state.loadingMoreSessions ? '加载中…' : '加载更多'));
      }
    }
    wrap.appendChild(group);
  }
  return wrap;
}

function renderSessionItem(sess) {
  const generating = !!(sess.sending || sess.streaming);
  const item = el('div', {
    class: 'session-item'
      + (sess.agentId === state.currentSessionId ? ' active' : '')
      + (sess.pinned ? ' pinned' : '')
      + (generating ? ' generating' : ''),
    role: 'button',
    tabindex: '0',
    onclick: function() { selectSession(sess.agentId); },
    onkeydown: function(e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSession(sess.agentId); }
    }
  });
  const row = el('div', { class: 'session-item-row' });
  if (sess.pinned) {
    row.appendChild(el('span', { class: 'session-item-pin', title: '已置顶' }, '📌'));
  }
  row.appendChild(el('div', {
    class: 'session-item-title',
    title: sess.title || sess.lastMessage || sess.displayName || '新会话'
  }, sess.title || sess.lastMessage || sess.displayName || '新会话'));
  // P1: 后台生成中状态（对齐桌面端多会话并发流式）
  if (generating) {
    row.appendChild(el('span', { class: 'session-item-generating', title: '正在生成回复' },
      el('span', null, '生成中'),
      el('span', { class: 'generating-dot' }, '')));
  } else {
    row.appendChild(el('span', { class: 'session-item-time' }, formatSessionAge(sess.createdAt)));
  }
  // P1: 未读徽标（后台会话有新回复时显示）
  if ((sess.unread || 0) > 0 && sess.agentId !== state.currentSessionId) {
    row.appendChild(el('span', { class: 'session-unread-badge' }, String(sess.unread > 99 ? '99+' : sess.unread)));
  }
  const actions = el('div', { class: 'session-item-actions' });
  actions.appendChild(el('button', {
    class: 'session-item-menu-btn',
    title: '会话操作',
    'aria-label': '会话操作',
    onclick: function(e) {
      e.stopPropagation();
      showSessionMenu(e, sess);
    }
  }, el('span', { class: 'session-item-dots' })));
  row.appendChild(actions);
  item.appendChild(row);
  return item;
}

function showSessionMenu(event, sess) {
  closeSessionMenu();
  const menu = el('div', { class: 'session-context-menu' });
  menu.appendChild(el('button', { class: 'session-context-item', onclick: function() {
    closeSessionMenu();
    togglePinSession(sess);
  } }, sess.pinned ? '📌 取消置顶' : '📌 置顶'));
  menu.appendChild(el('button', { class: 'session-context-item', onclick: function() {
    closeSessionMenu();
    markSessionRead(sess);
  } }, '✓ 标为已读'));
  menu.appendChild(el('button', { class: 'session-context-item', onclick: function() {
    closeSessionMenu();
    renameSession(sess);
  } }, '✎ 重命名'));
  menu.appendChild(el('button', { class: 'session-context-item danger', onclick: function() {
    closeSessionMenu();
    confirmDeleteSession(sess);
  } }, '🗑 删除'));
  document.body.appendChild(menu);
  const item = event.currentTarget;
  const rect = item.getBoundingClientRect();
  const width = menu.offsetWidth || 152;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
  const top = Math.min(window.innerHeight - menu.offsetHeight - 8, rect.bottom + 6);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  setTimeout(function() {
    document.addEventListener('click', closeSessionMenu, { once: true });
  }, 0);
}

function closeSessionMenu() {
  const menu = $('.session-context-menu');
  if (menu) menu.remove();
}

// P1: 置顶 / 已读
function togglePinSession(sess) {
  if (!sess) return;
  sess.pinned = !sess.pinned;
  saveSessionsToStorage();
  render();
  showToast(sess.pinned ? '已置顶' : '已取消置顶');
}

function markSessionRead(sess) {
  if (!sess) return;
  sess.unread = 0;
  saveSessionsToStorage();
  render();
}

function renameSession(sess) {
  const existing = $('.session-rename-modal');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay session-rename-modal', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal', style: 'width:380px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '重命名对话'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });
  const input = el('input', {
    class: 'form-input',
    value: sess.title || sess.displayName || '',
    placeholder: '输入对话名称',
    autocomplete: 'off'
  });
  body.appendChild(input);
  modal.appendChild(body);
  const footer = el('div', { class: 'modal-footer' });
  footer.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { overlay.remove(); } }, '取消'));
  footer.appendChild(el('button', { class: 'btn btn-primary', onclick: function() {
    const value = input.value.trim();
    if (!value) { showToast('名称不能为空'); return; }
    sess.title = value;
    sess.displayName = value;
    saveSessionsToStorage();
    overlay.remove();
    render();
    showToast('对话已重命名');
  } }, '保存'));
  modal.appendChild(footer);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  input.focus();
  input.select();
  input.onkeydown = function(e) {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); footer.querySelector('.btn-primary').click(); }
    if (e.key === 'Escape') overlay.remove();
  };
}

function confirmDeleteSession(sess) {
  const existing = $('.session-delete-modal');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay session-delete-modal', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal', style: 'width:380px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '删除对话'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });
  const label = sess.title || sess.displayName || '该对话';
  body.appendChild(el('div', { style: 'font-size:14px;line-height:22px;' }, '确定删除「' + label + '」？仅从当前界面列表移除。'));
  modal.appendChild(body);
  const footer = el('div', { class: 'modal-footer' });
  footer.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { overlay.remove(); } }, '取消'));
  footer.appendChild(el('button', { class: 'btn btn-danger', onclick: function() {
    state.sessions = state.sessions.filter(function(item) { return item.agentId !== sess.agentId; });
    if (state.currentSessionId === sess.agentId) {
      state.currentSessionId = state.sessions[0] ? state.sessions[0].agentId : null;
    }
    saveSessionsToStorage();
    overlay.remove();
    render();
    showToast('对话已删除');
  } }, '删除'));
  modal.appendChild(footer);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

function toggleSidebar() {
  // P1: 移动端用 overlay 模式，不改变 grid
  if (window.innerWidth <= 768) {
    document.body.classList.toggle('sidebar-overlay-open');
    return;
  }
  state.sidebarCollapsed = !state.sidebarCollapsed;
  localStorage.setItem('sidebarCollapsed', JSON.stringify(state.sidebarCollapsed));
  
  // Animate: add phase class, then swap to collapsed/expanded after fade
  const sidebar = $('.sidebar');
  if (sidebar) {
    if (state.sidebarCollapsed) {
      // Collapsing: fade out wide content first
      sidebar.classList.add('collapsing');
      setTimeout(function() {
        sidebar.classList.remove('collapsing');
        sidebar.classList.add('collapsed');
      }, 150);
    } else {
      // Expanding: remove collapsed, fade in wide content
      sidebar.classList.remove('collapsed');
      sidebar.classList.add('expanding');
      setTimeout(function() {
        sidebar.classList.remove('expanding');
      }, 200);
    }
  } else {
    render();
  }
}

function showRenameWorkspaceForm(currentName) {
  const existing = $('.ws-rename-modal');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay ws-rename-modal', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal', style: 'width:400px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '重命名工作区'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });
  const formGroup = el('div', { class: 'form-group' });
  formGroup.appendChild(el('label', { class: 'form-label' }, '工作区名称'));
  const input = el('input', { class: 'form-input', value: currentName, autocomplete: 'off' });
  formGroup.appendChild(input);
  body.appendChild(formGroup);
  const errorEl = el('div', { class: 'error-banner', style: 'display:none;margin-top:8px' });
  body.appendChild(errorEl);
  modal.appendChild(body);
  const footerEl = el('div', { class: 'modal-footer' });
  footerEl.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { overlay.remove(); } }, '取消'));
  const saveBtn = el('button', { class: 'btn btn-primary' }, '保存');
  footerEl.appendChild(saveBtn);
  modal.appendChild(footerEl);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  input.focus();
  input.select();
  async function doRename() {
    const name = input.value.trim();
    if (!name || name === currentName) { overlay.remove(); return; }
    saveBtn.textContent = '保存中…';
    saveBtn.disabled = true;
    errorEl.style.display = 'none';
    try {
      // 会话记录存的是工作区「路径」，重命名前先取旧路径，改名后统一重映射
      var oldEntry = state.workspaces.find(function(w) { return wsEntryName(w) === currentName; });
      var oldPath = oldEntry ? wsEntryPath(oldEntry) : '';
      await apiRequest(API + '/workspaces/' + encodeURIComponent(currentName), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name })
      });
      await loadWorkspaces();
      var renamed = state.workspaces.find(function(w) { return wsEntryName(w) === name || wsEntryName(w) === name.replace(/[^\p{L}\p{N}._-]/gu, '_'); });
      if (renamed) {
        state.currentWorkspace = wsEntryPath(renamed);
        localStorage.setItem('currentWorkspace', state.currentWorkspace);
        state.sessions.forEach(function(s) { if (oldPath && (s.workspace || '') === oldPath) s.workspace = state.currentWorkspace; });
        saveSessionsToStorage();
      }
      overlay.remove();
      render();
      showToast('工作区已重命名');
    } catch (e) {
      errorEl.textContent = '重命名失败: ' + e.message;
      errorEl.style.display = 'flex';
      saveBtn.textContent = '保存';
      saveBtn.disabled = false;
    }
  }
  saveBtn.onclick = doRename;
  input.onkeydown = function(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); doRename(); }
    if (e.key === 'Escape') overlay.remove();
  };
}

function confirmDeleteWorkspace(name) {
  const existing = $('.ws-delete-modal');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay ws-delete-modal', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal', style: 'width:380px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '删除工作区'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });
  body.appendChild(el('div', { style: 'font-size:14px;line-height:22px;' }, '确定删除工作区「' + name + '」？该工作区目录及其下文件将被删除，且不可恢复。'));
  modal.appendChild(body);
  const footerEl = el('div', { class: 'modal-footer' });
  footerEl.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { overlay.remove(); } }, '取消'));
  const delBtn = el('button', { class: 'btn btn-danger' }, '删除');
  footerEl.appendChild(delBtn);
  modal.appendChild(footerEl);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  delBtn.onclick = async function() {
    delBtn.textContent = '删除中…';
    delBtn.disabled = true;
    try {
      await apiRequest(API + '/workspaces/' + encodeURIComponent(name), { method: 'DELETE' });
      await loadWorkspaces();
      state.sessions = state.sessions.filter(function(s) { return (s.workspace || '') !== name; });
      saveSessionsToStorage();
      if (state.currentWorkspace && state.currentWorkspace.indexOf(name) !== -1) {
        state.currentWorkspace = '';
        localStorage.removeItem('currentWorkspace');
      }
      overlay.remove();
      render();
      showToast('工作区已删除');
    } catch (e) {
      delBtn.textContent = '删除';
      delBtn.disabled = false;
      alert('删除失败: ' + e.message);
    }
  };
}

// ── 项目（工作区）⋯ 菜单（对齐桌面端）────────────────────
// 新建对话 / 编辑项目 / 设置工作区目录 / 清空非今日对话 / 清空全部对话 / 删除项目
function showWorkspaceMenu(event, wsPath, wsName) {
  closeWorkspaceMenu();
  const menu = el('div', { class: 'session-context-menu workspace-context-menu' });

  function item(label, fn, danger) {
    menu.appendChild(el('button', { class: 'session-context-item' + (danger ? ' danger' : ''), onclick: function() { closeWorkspaceMenu(); fn(); } }, label));
  }

  item('＋ 新建对话', function() {
    state.currentWorkspace = wsPath;
    localStorage.setItem('currentWorkspace', wsPath);
    newChat();
  });
  item('✎ 编辑项目', function() { showRenameWorkspaceForm(wsName); });
  // 设置工作区目录：目录选择器选定后切换到该目录（原工具行「选择目录」入口迁入项目设置）
  item('📁 设置工作区目录', function() {
    showDirectoryPicker(function(path) {
      state.currentWorkspace = path;
      localStorage.setItem('currentWorkspace', path);
      render();
    });
  });
  menu.appendChild(el('div', { class: 'session-context-divider' }));
  item('🧹 清空非今日对话', function() { clearWorkspaceSessions(wsPath, false); });
  item('🗑 清空全部对话', function() { clearWorkspaceSessions(wsPath, true); }, true);
  menu.appendChild(el('div', { class: 'session-context-divider' }));
  item('🗑 删除项目', function() { confirmDeleteWorkspace(wsName); }, true);

  document.body.appendChild(menu);
  const rect = event.currentTarget.getBoundingClientRect();
  const width = menu.offsetWidth || 170;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
  const top = Math.min(window.innerHeight - menu.offsetHeight - 8, rect.bottom + 6);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  setTimeout(function() { document.addEventListener('click', closeWorkspaceMenu, { once: true }); }, 0);
}

function closeWorkspaceMenu() {
  const m = $('.workspace-context-menu');
  if (m) m.remove();
}

// 按项目清空对话（all=true 清空全部，否则只清非今日）。仅前端列表移除。
function clearWorkspaceSessions(wsPath, all) {
  const today = new Date();
  const ymd = today.getFullYear() + '-' + today.getMonth() + '-' + today.getDate();
  function isToday(sess) {
    const d = new Date(sess.createdAt || 0);
    return (d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate()) === ymd;
  }
  const before = state.sessions.length;
  state.sessions = state.sessions.filter(function(s) {
    if ((s.workspace || '') !== wsPath) return true; // 非本项目保留
    if (all) return false;                            // 清空全部
    return isToday(s);                                // 清空非今日 → 只留今日
  });
  const removed = before - state.sessions.length;
  if (state.currentSessionId && !state.sessions.find(function(s) { return s.agentId === state.currentSessionId; })) {
    state.currentSessionId = state.sessions[0] ? state.sessions[0].agentId : null;
  }
  saveSessionsToStorage();
  render();
  showToast(removed > 0 ? ('已清空 ' + removed + ' 个对话') : '该项目暂无可清空的对话');
}

// 添加工程（新建工作区目录）
function showAddWorkspaceForm() {
  const existing = $('.ws-add-modal');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay ws-add-modal', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal', style: 'width:400px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '添加工程'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });
  const formGroup = el('div', { class: 'form-group' });
  formGroup.appendChild(el('label', { class: 'form-label' }, '工程名称'));
  const input = el('input', { class: 'form-input', placeholder: '例如：my-project', autocomplete: 'off' });
  formGroup.appendChild(input);
  body.appendChild(formGroup);
  const errorEl = el('div', { class: 'error-banner', style: 'display:none;margin-top:8px' });
  body.appendChild(errorEl);
  modal.appendChild(body);
  const footerEl = el('div', { class: 'modal-footer' });
  footerEl.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { overlay.remove(); } }, '取消'));
  const saveBtn = el('button', { class: 'btn btn-primary' }, '创建');
  footerEl.appendChild(saveBtn);
  modal.appendChild(footerEl);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  input.focus();
  async function doCreate() {
    const name = input.value.trim();
    if (!name) { overlay.remove(); return; }
    saveBtn.textContent = '创建中…';
    saveBtn.disabled = true;
    errorEl.style.display = 'none';
    try {
      await apiRequest(API + '/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name })
      });
      await loadWorkspaces();
      const created = state.workspaces.find(function(w) { return wsEntryName(w) === name; });
      if (created) {
        state.currentWorkspace = wsEntryPath(created);
        localStorage.setItem('currentWorkspace', state.currentWorkspace);
      }
      overlay.remove();
      render();
      showToast('工程已创建');
    } catch (e) {
      errorEl.textContent = '创建失败: ' + e.message;
      errorEl.style.display = 'flex';
      saveBtn.textContent = '创建';
      saveBtn.disabled = false;
    }
  }
  saveBtn.onclick = doCreate;
  input.onkeydown = function(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); doCreate(); }
    if (e.key === 'Escape') overlay.remove();
  };
}

async function reorderWorkspaces(srcName, targetName) {
  var names = state.workspaces.map(function(w) { return wsEntryName(w); });
  var from = names.indexOf(srcName);
  var to = names.indexOf(targetName);
  if (from === -1 || to === -1 || from === to) return;
  names.splice(to, 0, names.splice(from, 1)[0]);
  var optimistic = names.map(function(n) {
    var w = state.workspaces.find(function(x) { return wsEntryName(x) === n; }) || {};
    return { name: n, path: wsEntryPath(w) };
  });
  state.workspaces = optimistic;
  render();
  try {
    await apiRequest(API + '/workspaces/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: names })
    });
    await loadWorkspaces();
    render();
  } catch (e) { /* ignore — order kept locally */ }
}

