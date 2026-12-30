function collabToken() {
  try { return localStorage.getItem('mhAuthToken') || ''; } catch (_) { return ''; }
}
function collabSetToken(token) {
  try { localStorage.setItem('mhAuthToken', token); } catch (_) {}
}
function collabClearToken() {
  collabStopUserEvents(); // 登出即断开用户级事件流
  try {
    localStorage.removeItem('mhAuthToken');
    localStorage.removeItem('mhCollabUser');
  } catch (_) {}
}

/* 显示名兜底：IM 联合登录早期回跳的用户没有目录记录，name 可能是 null/'null'/空串 */
function collabCleanName(s) {
  if (s == null) return '';
  var t = String(s).trim();
  if (!t || t === 'null' || t === 'undefined') return '';
  return t;
}
/** 成员/用户显示名：nickname || username || 用户+id尾号 */
function collabMemberName(m) {
  var name = collabCleanName(m && (m.nickname || m.username));
  if (name) return name;
  var id = collabCleanName(m && (m.userId || m.senderId || m.id));
  return '用户' + (id ? id.slice(-4) : '');
}
/** 本地缓存的回跳用户信息（IM 登录页 handoff 带回） */
function collabCachedUser() {
  try { return JSON.parse(localStorage.getItem('mhCollabUser') || 'null'); } catch (_) { return null; }
}
function collabSaveCachedUser(u) {
  try { localStorage.setItem('mhCollabUser', JSON.stringify(u || {})); } catch (_) {}
}

/** 回跳落地后把用户信息同步到后端用户目录（缺失字段由后端合并保留） */
async function collabSyncProfile() {
  try {
    var cached = collabCachedUser() || {};
    var resp = await fetch(COLLAB_AUTH_API + '/profile-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + collabToken() },
      body: JSON.stringify({ username: collabCleanName(cached.username) || null, nickname: collabCleanName(cached.nickname) || null })
    });
    var json = await resp.json().catch(function() { return null; });
    if (json && json.code === '00000' && json.data) {
      collabUser = json.data;
      collabSaveCachedUser({ userId: collabUser.userId, username: collabUser.username, nickname: collabUser.nickname, avatar: collabUser.avatar || '' });
    }
  } catch (_) { /* 同步失败不影响使用，显示名有本地兜底 */ }
}

async function collabApi(path, options) {
  options = options || {};
  var headers = Object.assign({}, options.headers || {});
  if (collabToken()) headers['Authorization'] = 'Bearer ' + collabToken();
  if (options.body) headers['Content-Type'] = 'application/json';
  var resp = await fetch(COLLAB_API + path, Object.assign({}, options, { headers: headers }));
  var json = null;
  try { json = await resp.json(); } catch (_) {}
  if (!resp.ok || !json || (json.code && json.code !== '00000')) {
    throw new Error((json && json.info) || ('HTTP ' + resp.status));
  }
  return json.data;
}

async function collabAuthProxy(path, body) {
  var resp = await fetch(COLLAB_AUTH_API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  var json = null;
  try { json = await resp.json(); } catch (_) {}
  if (!resp.ok || !json || (json.code && json.code !== '00000')) {
    throw new Error((json && json.info) || ('HTTP ' + resp.status));
  }
  return json.data;
}

async function collabCheckLogin() {
  if (!collabToken()) { collabUser = null; return false; }
  try {
    var resp = await fetch(COLLAB_AUTH_API + '/me', { headers: { 'Authorization': 'Bearer ' + collabToken() } });
    var json = await resp.json();
    if (json && json.code === '00000' && json.data && json.data.userId) {
      collabUser = json.data;
      // 目录缺资料（走联合登录不经代理登录，或旧账号缺头像）：用 IM 回跳缓存兜底显示名，并异步补齐目录
      var needSync = false;
      if (!collabCleanName(collabUser.nickname) && !collabCleanName(collabUser.username)) {
        var cached = collabCachedUser();
        if (cached && (collabCleanName(cached.nickname) || collabCleanName(cached.username))) {
          collabUser.nickname = collabCleanName(cached.nickname) || '';
          collabUser.username = collabCleanName(cached.username) || collabUser.nickname;
        }
        needSync = true;
      }
      // 目录里没有头像（GitHub 头像等）：也同步一次，落库后永久缓存；每次页面加载最多尝试一次
      if (!collabUser.avatar && !collabProfileSyncTried) {
        needSync = true;
      }
      if (needSync) {
        collabProfileSyncTried = true;
        collabSyncProfile().then(function() {
          // 同步拿到了头像/昵称 → 重渲染底部用户区
          if (collabUser && (collabUser.avatar || collabCleanName(collabUser.nickname))) {
            try { if (typeof render === 'function') render(); } catch (_) {}
          }
        });
      }
      return true;
    }
  } catch (_) {}
  collabUser = null;
  return false;
}

function collabLogout() {
  collabClearToken();
  collabUser = null;
  collabStopEvents();
  collabProjects = [];
  collabProjectMembers = {};
  state.collabOpen = false;
  collabActiveConv = null;
  collabActiveConvId = '';
  render(); // 回主界面，侧边栏恢复未登录协同入口
}

function collabStopEvents() {
  if (collabEventSource) { collabEventSource.close(); collabEventSource = null; }
}

/* ---------- 登录（复用 IM 统一登录页） ---------- */

/** 跳转 IM 统一登录页：登录成功后 IM 页面回跳并携带 token（见 IM index.html collabReturnHandoff）。
 *  用新标签页打开：内嵌预览面板里当前页做跨域跳转会把应用页带走，新标签登录后原页面刷新即可同步登录态 */
async function gotoImLogin() {
  var imPage = 'http://localhost:8091/web/im/index.html';
  try {
    var resp = await fetch(COLLAB_AUTH_API + '/im-url');
    var json = await resp.json();
    if (json && json.code === '00000' && json.data && json.data.url) imPage = json.data.url;
  } catch (_) { /* 回退默认地址 */ }
  // 关键：域名跟随当前页面（localStorage 按域名+端口隔离，localhost 与 127.0.0.1 互不相通；
  // 若固定用配置里的 127.0.0.1，用户平时在 localhost:8091 登录过的 IM 会话永远命中不了）
  try {
    var u = new URL(imPage);
    u.hostname = location.hostname;
    imPage = u.toString();
  } catch (_) {}
  var ret = location.origin + location.pathname + '?collabAuth=1';
  var target = imPage + '?collabReturn=' + encodeURIComponent(ret);
  var win = null;
  try { win = window.open(target, '_blank'); } catch (_) {}
  if (!win) {
    location.href = target; // 弹窗被拦截时退回当前页跳转
  } else {
    showToast('已在新标签页打开 IM 登录，登录成功后自动返回协同页');
  }
}

/** 回跳落地：URL hash 带 collabToken(+用户信息) → 存 token、同步用户目录、清理地址、恢复登录态 */
async function consumeCollabReturn() {
  var hash = '';
  try { hash = location.hash || ''; } catch (_) { return false; }
  var m = hash.match(/collabToken=([^&]+)/);
  if (!m) return false;
  var token = decodeURIComponent(m[1]);
  function hashVal(key) {
    var mm = hash.match(new RegExp('[?&]' + key + '=([^&]+)'));
    return mm ? decodeURIComponent(mm[1]) : '';
  }
  // IM 登录页 handoff 同时带回 userId/username/nickname，缓存用于目录同步与显示名兜底
  var info = {
    userId: hashVal('userId'),
    username: collabCleanName(hashVal('username')),
    nickname: collabCleanName(hashVal('nickname'))
  };
  if (info.userId || info.username || info.nickname) {
    collabSaveCachedUser(info);
  }
  try { history.replaceState(null, '', location.origin + location.pathname); } catch (_) {}
  collabSetToken(token);
  var logged = await collabCheckLogin();
  if (logged) {
    showToast('登录成功：' + collabMemberName(collabUser));
    // 回主界面（不跳全屏协同页）：侧边栏展示协同项目，点协同对话即可进入
    state.activeMainTab = 'chat';
    state.collabOpen = false;
  } else {
    collabClearToken();
    showToast('IM 登录态校验失败（可能已过期），请重新登录');
  }
  return logged;
}

/* ---------- 页面主渲染 ---------- */

/** 协同入口：未登录弹登录窗；已登录在主区域打开协同对话视图（整体重渲染） */
function renderCollabPage() {
  if (!collabUser) { openCollabLoginModal(); return; }
  state.collabOpen = true;
  state.activeMainTab = 'chat';
  render();
}

/** 通用小弹窗（v30: 基于 sl-dialog；返回的 overlay 提供 remove()/appendChild() 兼容旧调用方） */
function collabModal(title) {
  var dlg = document.createElement('sl-dialog');
  dlg.label = title;
  var dialog = el('div', { class: 'collab-member-dialog', style: 'box-shadow:none;padding:0;' });
  dlg.appendChild(dialog);
  /* overlay 为真实 DOM 节点（display:contents），兼容旧调用方三件套：
     overlay.appendChild(dialog) → 转发进 sl-dialog；document.body.appendChild(overlay) → 正常挂载；overlay.remove() → 隐藏并清理 */
  var overlay = document.createElement('div');
  overlay.style.display = 'contents';
  overlay.appendChild(dlg);
  overlay.appendChild = function(node) { dlg.appendChild(node); };
  var removed = false;
  overlay.remove = function() {
    if (removed) return;
    removed = true;
    if (dlg.hide) dlg.hide();
    setTimeout(function() { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 300);
  };
  document.body.appendChild(overlay);
  customElements.whenDefined('sl-dialog').then(function() { if (!removed) dlg.show(); });
  return { overlay: overlay, dialog: dialog };
}

/** 未登录问号说明弹窗：介绍协同对话与 IM 的对接关系及配置使用方式 */
function openCollabAboutModal() {
  var m = collabModal('协同对话 · 使用说明');
  var card = el('div', { class: 'collab-about-card' });

  function section(iconText, title, bodyNodes) {
    var row = el('div', { class: 'collab-about-row' });
    row.appendChild(el('span', { class: 'collab-about-icon' }, iconText));
    var txt = el('div', { class: 'collab-about-text' });
    txt.appendChild(el('div', { class: 'collab-about-title' }, title));
    bodyNodes.forEach(function(n) { txt.appendChild(n); });
    row.appendChild(txt);
    card.appendChild(row);
  }
  function line(html) {
    var d = el('div', { class: 'collab-about-line' });
    d.innerHTML = html;
    return d;
  }

  section('🤝', '这是什么', [
    line('协同对话是与 <b>IM 项目</b>（另外一套独立服务）对接的多人会话能力：'),
    line('你和伙伴在同一对话里发言，<b>Agent 全程参与</b>，自动阅读上下文并执行、回复。')
  ]);
  section('🔑', '账号从哪来', [
    line('协同对话<b>复用 IM 统一登录</b>，不单独注册账号：'),
    line('支持 IM 的密码 / 邮箱验证码 / GitHub 登录；没有账号在 IM 登录页切到「注册」即可创建。')
  ]);
  section('⚙️', '怎么配置', [
    line('服务端通过 <b>harness.yml</b> 的 <code>im-base-url</code> 对接 IM（可用环境变量 <code>IM_BASE_URL</code> 覆盖，默认 <code>http://127.0.0.1:8091</code>）。'),
    line('使用前请先<b>启动 IM 服务</b>（默认 8091 端口），否则无法跳转登录。')
  ]);
  section('🚀', '怎么使用', [
    line('① 点击下方「前往 IM 登录」完成登录，会自动返回本页；'),
    line('② 侧边栏出现协同区域，点「＋」新建项目 / 对话；'),
    line('③ 在项目分组上点 👥 添加参与人，项目内对话全员自动可见；@对方即可圈人沟通。')
  ]);

  var actions = el('div', { class: 'collab-about-actions' });
  var goLogin = el('button', { class: 'collab-auth-submit' }, '前往 IM 登录');
  goLogin.onclick = function() { m.overlay.remove(); gotoImLogin(); };
  var later = el('button', { class: 'collab-about-later', onclick: function() { m.overlay.remove(); } }, '稍后再说');
  actions.appendChild(goLogin);
  actions.appendChild(later);
  card.appendChild(actions);

  m.dialog.appendChild(card);
  m.overlay.appendChild(m.dialog);
  document.body.appendChild(m.overlay);
}

/** 登录弹窗：跳转 IM 统一登录 */
function openCollabLoginModal() {
  var m = collabModal('登录协同对话');
  var card = el('div', { class: 'collab-login-card', style: 'box-shadow:none;border:none;padding:0;' });
  card.appendChild(el('div', { class: 'collab-login-sub' }, '复用 IM 统一登录：跳转到 IM 登录页，使用 IM 账号（支持密码 / 邮箱验证码 / GitHub）完成登录后自动返回'));
  var submit = el('button', { class: 'collab-auth-submit' }, '前往 IM 登录');
  submit.onclick = function() {
    submit.disabled = true;
    submit.textContent = '跳转中…';
    gotoImLogin();
  };
  card.appendChild(submit);
  card.appendChild(el('div', { class: 'collab-new-conv-hint' }, '没有 IM 账号？在 IM 登录页切换到「注册」即可创建。'));
  m.dialog.appendChild(card);
  m.overlay.appendChild(m.dialog);
  document.body.appendChild(m.overlay);
}

/* 头像圆点：昵称/用户名首字符 */
function collabAvatar(name, size, avatarUrl) {
  var avatar = el('span', { class: 'collab-avatar' });
  if (avatarUrl && collabCleanName(avatarUrl)) {
    avatar.appendChild(el('img', { src: avatarUrl, alt: '' }));
  } else {
    avatar.textContent = (name || '?').charAt(0).toUpperCase();
  }
  if (size) avatar.style.cssText = 'width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.44) + 'px;';
  return avatar;
}

/* ---------- 协同：行内融入会话列表（复用工作区分组样式） + 通用创建菜单 ---------- */

/** 协同项目以分组形式追加到会话列表（未登录不渲染，登录入口在底部用户行） */
function appendCollabInlineGroups(list) {
  if (!collabUser) return;
  collabProjects.forEach(function(p) {
    var isOwner = p.ownerUserId === collabUser.userId;
    var convs = collabConversations.filter(function(c) { return c.projectId === p.projectId; });
    var members = collabProjectMembers[p.projectId] || [];
    var collapsed = !!collabCollapsed[p.projectId];
    var wrap = el('div', { class: 'ws-session-wrap collab-ws-wrap' + (collapsed ? ' collapsed' : '') });
    var header = el('div', { class: 'ws-session-header collab-ws-header', title: '协同项目：' + p.name + '（点击折叠/展开）',
      onclick: function() {
        collabCollapsed[p.projectId] = !collapsed;
        try { localStorage.setItem('mhCollabCollapsed', JSON.stringify(collabCollapsed)); } catch (_) {}
        render();
      } });
    // 折叠箭头（▾，收起时旋转 -90°）
    header.appendChild(el('span', { class: 'collab-fold-caret' + (collapsed ? ' closed' : '') },
      icon('caret', 'collab-fold-caret-icon')));
    header.appendChild(icon('folder', 'ws-session-header-icon collab-folder-icon'));
    header.appendChild(el('span', { class: 'ws-session-header-name' }, p.name));
    // 参与人头像堆叠（精致小尺寸，重叠 + 描边）
    var stack = el('div', { class: 'collab-avatar-stack collab-avatar-stack-sm', title: members.map(function(m) { return collabMemberName(m); }).join('、') || '暂无参与人' });
    members.slice(0, 3).forEach(function(m) { stack.appendChild(collabAvatar(collabMemberName(m), 16, m.avatar)); });
    if (members.length > 3) stack.appendChild(el('span', { class: 'collab-avatar-more' }, '+' + (members.length - 3)));
    if (members.length) header.appendChild(stack);
    var actions = el('div', { class: 'ws-session-header-actions' });
    var memberBtn = el('button', { class: 'workspace-item-btn collab-item-btn collab-member-btn', title: '添加/管理协同人员（' + members.length + ' 人）',
      onclick: function(e) { e.stopPropagation(); collabManageProjectMembers(p.projectId); } });
    memberBtn.appendChild(icon('users', 'workspace-item-btn-icon'));
    actions.appendChild(memberBtn);
    var addBtn = el('button', { class: 'workspace-item-btn collab-item-btn', title: '在此项目下新建协同对话',
      onclick: function(e) { e.stopPropagation(); createCollabConvDirect(p.projectId); } });
    addBtn.appendChild(icon('plusPlain', 'workspace-item-btn-icon'));
    actions.appendChild(addBtn);
    // 项目操作「⋯」菜单：设置工作区目录 / 清空对话 / 删除项目（Owner）
    var menuBtn = el('button', { class: 'workspace-item-btn collab-item-btn', title: '项目操作',
      onclick: function(e) { e.stopPropagation(); showCollabProjectMenu(e, p, convs, isOwner); } });
    menuBtn.appendChild(el('span', { class: 'workspace-item-btn-icon ws-dots' }, '⋯'));
    actions.appendChild(menuBtn);
    header.appendChild(actions);
    wrap.appendChild(header);
    if (!collapsed) {
      var group = el('div', { class: 'ws-session-group' });
      if (!convs.length) {
        group.appendChild(el('div', { class: 'ws-session-empty collab-side-empty' }, '暂无协同对话，点 ＋ 新建'));
      }
      convs.forEach(function(c) { group.appendChild(renderCollabSideConv(c)); });
      wrap.appendChild(group);
    }
    list.appendChild(wrap);
    // 项目成员懒加载（异步补齐头像）
    if (!collabProjectMembers[p.projectId]) {
      collabApi('/projects/' + p.projectId + '/members').then(function(ms) {
        collabProjectMembers[p.projectId] = ms || [];
        render();
      }).catch(function() { collabProjectMembers[p.projectId] = []; });
    }
  });
  // 未归属项目的协同对话：分组头与协同项目分组完全同款（折叠箭头 + 加粗名称 + 计数徽标）
  var orphans = collabConversations.filter(function(c) { return !c.projectId; });
  if (orphans.length) {
    var UNGROUPED_KEY = '__ungrouped__';
    var uCollapsed = !!collabCollapsed[UNGROUPED_KEY];
    var wrap2 = el('div', { class: 'ws-session-wrap collab-ws-wrap' + (uCollapsed ? ' collapsed' : '') });
    var h2 = el('div', { class: 'ws-session-header collab-ws-header', title: '未归属项目的协同对话（点击折叠/展开）',
      onclick: function() {
        collabCollapsed[UNGROUPED_KEY] = !uCollapsed;
        try { localStorage.setItem('mhCollabCollapsed', JSON.stringify(collabCollapsed)); } catch (_) {}
        render();
      } });
    h2.appendChild(el('span', { class: 'collab-fold-caret' + (uCollapsed ? ' closed' : '') },
      icon('caret', 'collab-fold-caret-icon')));
    h2.appendChild(icon('folder', 'ws-session-header-icon collab-folder-icon'));
    h2.appendChild(el('span', { class: 'ws-session-header-name' }, '协同·未分组'));
    wrap2.appendChild(h2);
    if (!uCollapsed) {
      var g2 = el('div', { class: 'ws-session-group' });
      orphans.forEach(function(c) { g2.appendChild(renderCollabSideConv(c)); });
      wrap2.appendChild(g2);
    }
    list.appendChild(wrap2);
  }
}

/** 点击「+」直接创建新项目（默认名「新项目」，不弹窗；后续可重命名） */
async function createCollabProjectDirect() {
  try {
    await collabApi('/projects', { method: 'POST', body: JSON.stringify({ name: '新项目' }) });
    showToast('项目已创建');
    await loadCollabProjects();
    loadCollabConversations();
  } catch (e) {
    showToast('创建失败：' + e.message);
  }
}

/** 重命名协同项目（仅 Owner）：prompt 输入新名称，成功后刷新项目列表 */
async function collabRenameProject(p) {
  var name = prompt('重命名项目：', p.name);
  if (!name || !name.trim() || name.trim() === p.name) return;
  try {
    await collabApi('/projects/' + p.projectId, {
      method: 'PUT', body: JSON.stringify({ name: name.trim() }) });
    showToast('项目已重命名');
    await loadCollabProjects();
    render();
  } catch (e) {
    showToast('重命名失败：' + e.message);
  }
}

/** 删除协同项目（对话保留，回到未分组） */
async function deleteCollabProject(p) {
  if (!confirm('删除项目「' + p.name + '」？项目下的对话会保留（回到未分组）。')) return;
  try {
    await collabApi('/projects/' + p.projectId, { method: 'DELETE' });
    showToast('项目已删除');
    await loadCollabProjects();
    await loadCollabConversations();
  } catch (e) { showToast('删除失败：' + e.message); }
}

/** 协同项目分组头「⋯」菜单：设置工作区目录 / 清空对话 / 删除项目（仅 Owner） */
function showCollabProjectMenu(event, p, isOwner) {
  closeSessionMenu();
  var menu = el('div', { class: 'session-context-menu workspace-context-menu' });
  function item(label, fn, danger) {
    menu.appendChild(el('button', { class: 'session-context-item' + (danger ? ' danger' : ''),
      onclick: function() { closeSessionMenu(); fn(); } }, label));
  }
  // 设置工作区目录：目录选择器选定后切换到该目录（与普通项目 ⋯ 菜单一致）
  item('📁 设置工作区目录', function() {
    showDirectoryPicker(function(path) {
      state.currentWorkspace = path;
      try { localStorage.setItem('currentWorkspace', path); } catch (_) {}
      render();
    });
  });
  menu.appendChild(el('div', { class: 'session-context-divider' }));
  if (isOwner) {
    item('✎ 重命名', function() { collabRenameProject(p); });
    item('🗑 删除项目', function() { deleteCollabProject(p); }, true);
  }
  item('🧹 清空对话', function() { clearCollabProjectConvs(p); }, true);
  document.body.appendChild(menu);
  var rect = event.currentTarget.getBoundingClientRect();
  var width = menu.offsetWidth || 170;
  var left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
  var top = Math.min(window.innerHeight - menu.offsetHeight - 8, rect.bottom + 6);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  setTimeout(function() { document.addEventListener('click', closeSessionMenu, { once: true }); }, 0);
}

/** 清空协同项目下全部对话（逐个删除，消息与参与人一并删除，不可恢复） */
async function clearCollabProjectConvs(p) {
  // 点击时实时取该项目对话，避免菜单引用的渲染时快照过期
  var convs = collabConversations.filter(function(c) { return c.projectId === p.projectId; });
  if (!convs.length) { showToast('该项目暂无可清空的对话'); return; }
  if (!confirm('清空项目「' + p.name + '」下的 ' + convs.length + ' 个协同对话？消息与参与人会一并删除，不可恢复。')) return;
  var ok = 0, fail = 0;
  for (var i = 0; i < convs.length; i++) {
    try {
      await collabApi('/conversations/' + convs[i].conversationId, { method: 'DELETE' });
      if (collabActiveConvId === convs[i].conversationId) {
        collabStopEvents();
        collabHideAgentPending();
        collabActiveConvId = null;
        collabActiveConv = null;
        state.collabOpen = false;
      }
      ok++;
    } catch (e) { fail++; }
  }
  render();
  await loadCollabConversations();
  showToast(fail ? ('已清空 ' + ok + ' 个对话，' + fail + ' 个失败') : ('已清空 ' + ok + ' 个对话'));
}

/** 协同对话创建者显示名（ownerName 可能缺目录记录） */
function collabOwnerName(c) {
  return collabCleanName(c && c.ownerName) || collabMemberName({ userId: c && c.ownerUserId });
}

/** 侧边栏协同对话行（复用会话行样式，融入列表） */
function renderCollabSideConv(c) {
  var isOwner = c.ownerUserId === collabUser.userId;
  var item = el('div', {
    class: 'session-item collab-side-conv' + (c.conversationId === collabActiveConvId && state.collabOpen ? ' active' : ''),
    role: 'button',
    tabindex: '0',
    onclick: function() { openCollabConv(c.conversationId); },
    onkeydown: function(e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCollabConv(c.conversationId); }
    },
    title: (isOwner ? '[我创建] ' : '') + c.title + (c.agentId ? ' · 🤖 Agent 已绑定' : '') + ' · 创建者 ' + collabOwnerName(c)
  });
  var row = el('div', { class: 'session-item-row' });
  // 不加机器人图标：Agent 绑定信息保留在行 tooltip 中，标题靠左对齐
  row.appendChild(el('div', { class: 'session-item-title' }, c.title));
  // 右侧展示创建时间（悬停自动淡出，让位给三点操作按钮，与普通会话行一致）
  row.appendChild(el('span', { class: 'session-item-time' }, formatSessionAge(c.createdAt)));
  // 对话操作按钮（与普通会话行一致的三个点）
  var actions = el('div', { class: 'session-item-actions' });
  actions.appendChild(el('button', {
    class: 'session-item-menu-btn',
    title: '对话操作',
    'aria-label': '对话操作',
    onclick: function(e) {
      e.stopPropagation();
      showCollabConvMenu(e, c);
    }
  }, el('span', { class: 'session-item-dots' })));
  row.appendChild(actions);
  item.appendChild(row);
  return item;
}

/** 协同对话行操作菜单：参与人（仅未分组对话，项目内对话随项目共享）/ 重命名（Owner）/ 归属项目（Owner）/ 删除（Owner） */
function showCollabConvMenu(event, c) {
  closeSessionMenu();
  var isOwner = c.ownerUserId === collabUser.userId;
  var menu = el('div', { class: 'session-context-menu' });
  if (!c.projectId) {
    menu.appendChild(el('button', { class: 'session-context-item', onclick: function() {
      closeSessionMenu();
      collabManageMembers(c.conversationId);
    } }, '👥 参与人'));
  }
  if (isOwner) {
    menu.appendChild(el('button', { class: 'session-context-item', onclick: function() {
      closeSessionMenu();
      collabRenameConv(c);
    } }, '✎ 重命名'));
    menu.appendChild(el('button', { class: 'session-context-item', onclick: function(ev) {
      ev.stopPropagation();
      showCollabProjectChooser(ev, c);
    } }, '📁 归属项目'));
    menu.appendChild(el('button', { class: 'session-context-item danger', onclick: function() {
      closeSessionMenu();
      collabDeleteConv(c);
    } }, '🗑 删除'));
  }
  document.body.appendChild(menu);
  var item = event.currentTarget;
  var rect = item.getBoundingClientRect();
  var width = menu.offsetWidth || 152;
  var left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width));
  var top = Math.min(window.innerHeight - menu.offsetHeight - 8, rect.bottom + 6);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  setTimeout(function() {
    document.addEventListener('click', closeSessionMenu, { once: true });
  }, 0);
}

async function collabRenameConv(c) {
  var title = prompt('重命名对话：', c.title);
  if (!title || !title.trim() || title.trim() === c.title) return;
  try {
    await collabApi('/conversations/' + c.conversationId, {
      method: 'PUT', body: JSON.stringify({ title: title.trim() }) });
    c.title = title.trim();
    if (collabActiveConvId === c.conversationId && collabActiveConv) collabActiveConv.title = c.title;
    render();
    showToast('已重命名');
  } catch (e) {
    showToast('重命名失败：' + e.message);
  }
}

async function collabDeleteConv(c) {
  if (!confirm('删除协同对话「' + c.title + '」？消息与参与人会一并删除，不可恢复。')) return;
  try {
    await collabApi('/conversations/' + c.conversationId, { method: 'DELETE' });
    showToast('对话已删除');
    collabConversations = collabConversations.filter(function(x) { return x.conversationId !== c.conversationId; });
    if (collabActiveConvId === c.conversationId) {
      collabStopEvents();
      collabHideAgentPending();
      collabActiveConvId = null;
      collabActiveConv = null;
      state.collabOpen = false;
    }
    render();
    await loadCollabConversations();
  } catch (e) {
    showToast('删除失败：' + e.message);
  }
}

/** 新建项目弹窗 */
function openCollabNewProjectModal() {
  var m = collabModal('新建项目');
  var nameInput = el('input', { class: 'collab-auth-input', placeholder: '项目名称，如：商城重构' });
  var err = el('div', { class: 'collab-auth-error', style: 'display:none' });
  var btn = el('button', { class: 'collab-auth-submit' }, '创建项目');
  btn.onclick = async function() {
    try {
      err.style.display = 'none';
      var name = nameInput.value.trim();
      if (!name) {
        err.textContent = '请填写项目名称';
        err.style.display = 'block';
        nameInput.focus();
        return;
      }
      await collabApi('/projects', { method: 'POST', body: JSON.stringify({ name: name }) });
      m.overlay.remove();
      showToast('项目已创建');
      await loadCollabProjects();
    } catch (e) {
      err.textContent = e.message;
      err.style.display = 'block';
    }
  };
  nameInput.onkeydown = function(e) { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); btn.onclick(); } };
  m.dialog.appendChild(nameInput);
  m.dialog.appendChild(err);
  m.dialog.appendChild(btn);
  m.overlay.appendChild(m.dialog);
  document.body.appendChild(m.overlay);
  nameInput.focus();
}

/** 新建协同对话弹窗（可选归属项目 / 绑定 Agent；presetProjectId 用于从项目行直接创建） */
/** 直接创建协同对话（不弹窗）：标题默认「新对话」，首条消息后自动从内容提取命名；可随时在 ··· 菜单重命名 */
async function createCollabConvDirect(projectId) {
  try {
    var conv = await collabApi('/conversations', {
      method: 'POST',
      body: JSON.stringify({ title: '新对话', workspaceId: state.currentWorkspace || '',
        agentId: '', projectId: projectId || '' })
    });
    showToast('已创建协同对话');
    await loadCollabConversations();
    openCollabConv(conv.conversationId);
  } catch (e) { showToast('创建失败：' + e.message); }
}

function renderCollabChat() {
  var wrap = el('div', { class: 'collab-chat-wrap' });

  var header = el('div', { class: 'collab-chat-header' });
  header.appendChild(el('button', { class: 'c-btn collab-chat-back', title: '返回普通对话', onclick: function() {
    state.collabOpen = false;
    collabStopEvents();
    render();
  } }, '←'));
  header.appendChild(el('div', { class: 'collab-chat-title', title: collabActiveConv.title }, collabActiveConv.title));
  var membersChip = el('span', { class: 'collab-user-chip' },
    collabMembers.length + ' 名成员 · ' + collabMembers.map(collabMemberName).join('、'));
  header.appendChild(membersChip);
  var isOwner = collabActiveConv.ownerUserId === collabUser.userId;
  if (isOwner && collabActiveConv.projectId) {
    // 项目内对话随项目共享：参与人在项目上统一管理，不再单独配置对话参与人
    header.appendChild(el('button', { class: 'c-btn', title: '项目内对话随项目共享，点击管理项目参与人', onclick: function() {
      collabManageProjectMembers(collabActiveConv.projectId);
    } }, '项目参与人'));
  } else if (isOwner) {
    header.appendChild(el('button', { class: 'c-btn', onclick: collabManageMembers }, '参与人'));
  }
  wrap.appendChild(header);

  var msgsBox = el('div', { class: 'collab-msgs', id: 'collab-msgs' });
  if (!collabMessages.length) {
    msgsBox.appendChild(el('div', { class: 'collab-empty' }, '发送第一条消息吧（' + (collabActiveConv.agentId ? 'Agent 会自动回复' : '伙伴实时可见') + '）'));
  }
  collabMessages.forEach(function(m) { msgsBox.appendChild(renderCollabMsgRow(m)); });
  // render 重建消息区会丢滚动位置：贴底则回到底部，翻历史则保留原位置（对齐主视图 render 的处理）
  var oldMsgsBox = document.getElementById('collab-msgs');
  var wasNearBottom = oldMsgsBox ? (oldMsgsBox.scrollHeight - oldMsgsBox.scrollTop - oldMsgsBox.clientHeight < 120) : true;
  var oldCollabScrollTop = oldMsgsBox ? oldMsgsBox.scrollTop : 0;
  wrap.appendChild(msgsBox);
  requestAnimationFrame(function() {
    if (wasNearBottom) msgsBox.scrollTop = msgsBox.scrollHeight;
    else msgsBox.scrollTop = oldCollabScrollTop;
  });

  // 输入框：与普通对话 composer 同构（审批模式 + 渠道选择 + ↑ 发送）
  var approvalModes = [
    { value: 'REQUEST_APPROVAL', label: '请求审批', desc: '工具执行前会请求审批，敏感操作需要手动允许。' },
    { value: 'AUTO_APPROVE', label: '帮我审批', desc: '自动允许普通工具调用，请确认当前会话可信任。' },
    { value: 'FULL_OPEN', label: '完全开放·沙箱外', desc: '自动审批并允许在沙箱外执行读写、命令与网络等全部操作。' }
  ];
  var collabApprovalKey = 'collabApproval_' + collabActiveConvId;
  var currentApprovalMode = localStorage.getItem(collabApprovalKey) || 'REQUEST_APPROVAL';
  var approvalInfo = approvalModes.find(function(m) { return m.value === currentApprovalMode; }) || approvalModes[0];

  var box = el('div', { class: 'composer-box collab-composer-box' });
  var textarea = el('textarea', {
    class: 'composer-input', id: 'collab-composer-input',
    placeholder: '给智能体发送消息（@成员名 可圈人沟通，Agent 不参与）…', rows: '1',
    oninput: function(e) { autoResize(e); collabUpdateMention(textarea); },
    onkeydown: function(e) {
      // @ 提及弹层的键盘导航优先
      if (collabMentionState) {
        if (e.key === 'ArrowDown') { e.preventDefault(); collabMentionMove(1); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); collabMentionMove(-1); return; }
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 || e.key === 'Tab') { e.preventDefault(); collabMentionPick(textarea); return; }
        if (e.key === 'Escape') { collabCloseMention(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        sendCollabMessage(textarea, approvalSelect.value, channelSelect.value,
          (document.querySelector('.collab-input-bar .composer-reasoning-select select') || {}).value);
      }
    },
    onclick: function() { collabUpdateMention(textarea); }
  });
  box.appendChild(textarea);

  var toolbar = el('div', { class: 'composer-toolbar' });
  var left = el('div', { class: 'composer-left' });
  // 选择分组（项目归属）：仅展示当前对话归属项目，切换不搬移对话（移动走对话行菜单「📁 归属项目」，避免误操作）
  var projItem = el('div', { class: 'composer-sub-item project-item' });
  projItem.appendChild(el('span', { class: 'sub-ico' }, '📁'));
  var projSel = el('select', { class: 'collab-project-select', 'aria-label': '对话归属项目', disabled: 'disabled',
    title: '对话归属项目（移动请用对话行右侧菜单「📁 归属项目」）' });
  projSel.appendChild(el('option', { value: '' }, '未分组'));
  (collabProjects || []).forEach(function(pr) {
    projSel.appendChild(el('option', { value: pr.projectId }, pr.name));
  });
  projSel.value = (collabActiveConv && collabActiveConv.projectId) || '';
  projItem.appendChild(projSel);
  left.appendChild(projItem);
  var approvalInline = el('div', { class: 'composer-approval-selector', title: 'Agent 审批模式 · ' + approvalInfo.desc });
  var approvalSelect = el('select', {
    'aria-label': '审批模式',
    onchange: function(e) {
      try { localStorage.setItem(collabApprovalKey, e.target.value); } catch (_) {}
      var mi = approvalModes.find(function(m) { return m.value === e.target.value; });
      approvalInline.title = mi ? mi.desc : '';
    }
  });
  approvalModes.forEach(function(mode) {
    approvalSelect.appendChild(el('option', { value: mode.value, selected: mode.value === currentApprovalMode }, mode.label));
  });
  approvalSelect.value = currentApprovalMode;
  approvalInline.appendChild(approvalSelect);
  left.appendChild(approvalInline);
  toolbar.appendChild(left);

  var right = el('div', { class: 'composer-right' });
  var modelSel = el('div', { class: 'composer-model-selector' });
  modelSel.appendChild(el('span', { class: 'dot' }));
  var channelSelect = el('select', { 'aria-label': 'Agent 模型渠道' });
  if (state.availableModels.length === 0) {
    channelSelect.appendChild(el('option', { value: '' }, '默认渠道'));
  } else {
    for (var _i = 0; _i < state.availableModels.length; _i++) {
      (function(ms) {
        var val = ms.channelCode || ms.modelCode || 'unknown';
        var label = (ms.displayName || ms.channelCode || '默认渠道') + ' · ' + (ms.modelCode || 'unknown');
        channelSelect.appendChild(el('option', { value: val }, label));
      })(state.availableModels[_i]);
    }
    channelSelect.value = state.currentChannel || (state.availableModels[0] ? (state.availableModels[0].channelCode || state.availableModels[0].modelCode || '') : '');
  }
  modelSel.appendChild(channelSelect);
  right.appendChild(modelSel);
  // 推理级别 + 上下文用量（对齐桌面端）
  var collabReasoningSel = renderReasoningSelector('reasoningEffort');
  right.appendChild(collabReasoningSel);
  right.appendChild(renderContextUsageRing({ stats: null, messages: collabMessages }));
  var collabSendBtn = el('button', { class: 'composer-send-btn', id: 'collab-send-btn', title: '发送',
    onclick: function() {
      // 执行中点击 = 停止生成；空闲点击 = 发送
      if (collabLiveRun) { cancelCollabAgent(); return; }
      sendCollabMessage(textarea, approvalSelect.value, channelSelect.value, collabReasoningSel.querySelector('select').value);
    } }, '↑');
  right.appendChild(collabSendBtn);
  toolbar.appendChild(right);

  box.appendChild(toolbar);
  var inputBar = el('div', { class: 'collab-input-bar' });
  // 状态胶囊：Agent 执行时悬浮在输入框上方，只提示「正在做什么」（细节由实时轨迹块展示，点击回到底部）
  var capsule = el('div', { class: 'collab-status-capsule', id: 'collab-status-capsule', title: 'Agent 正在执行，点击查看实时轨迹', onclick: function() {
    var liveRow = document.getElementById('collab-agent-pending');
    if (liveRow) {
      liveRow.scrollIntoView({ behavior: 'smooth', block: 'end' });
      return;
    }
    scrollCollabToBottom();
  } },
    el('span', { class: 'collab-status-dot' }),
    el('span', { class: 'collab-status-label' }, '正在准备'));
  capsule.style.display = 'none';
  inputBar.appendChild(capsule);
  inputBar.appendChild(box);
  wrap.appendChild(inputBar);
  // 构建期元素未挂载，getElementById 命中的是旧视图元素：直接传引用同步执行中状态（红色停止按钮/状态胶囊）
  collabSyncSendBtn(collabSendBtn);
  if (collabLiveRun && !collabLiveRun.row.isConnected) {
    msgsBox.appendChild(collabBuildLiveRow(collabLiveRun)); // render 重建消息区时恢复执行中的实时轨迹行
    collabLiveTick(collabLiveRun); // 重建后立即校正计时显示（startedAt 不变）
  }
  collabUpdateStatusCapsule(capsule);
  return wrap;
}

/* ---------- 协同对话 @ 提及：输入 @ 弹出成员圈人弹层 ---------- */

var collabMentionState = null;

function collabCloseMention() {
  if (collabMentionState && collabMentionState.pop) collabMentionState.pop.remove();
  collabMentionState = null;
}

/** 解析光标前的 @token：(^|\s)@xxx$ 命中返回 {start, end, items}，未命中返回 null */
function collabMentionHit(textarea) {
  var before = (textarea.value || '').slice(0, textarea.selectionStart || 0);
  var m = /(^|\s)@([^\s@]*)$/.exec(before);
  if (!m) return null;
  var token = m[2].toLowerCase();
  var items = (collabMembers || []).filter(function(mem) {
    // 圈人只针对其他成员，排除自己
    if (mem.userId && collabUser && collabUser.userId && mem.userId === collabUser.userId) return false;
    var name = (collabMemberName(mem) || '').toLowerCase();
    var uname = String(mem.username || '').toLowerCase();
    return !token || name.indexOf(token) >= 0 || uname.indexOf(token) >= 0;
  });
  if (!items.length) return null;
  return { start: textarea.selectionStart - m[2].length - 1, end: textarea.selectionStart, items: items };
}

function collabUpdateMention(textarea) {
  var hit = collabMentionHit(textarea);
  if (!hit) { collabCloseMention(); return; }
  var prev = collabMentionState;
  var active = (prev && prev.token === textarea.value) ? prev.active : 0;
  if (prev && prev.pop) prev.pop.remove();
  var pop = el('div', { class: 'collab-mention-pop' });
  hit.items.forEach(function(mem, idx) {
    var row = el('div', { class: 'collab-mention-item' + (idx === active ? ' active' : '') },
      collabMemberAvatar(mem, 22, ''),
      el('span', { class: 'collab-mention-name' }, collabMemberName(mem)),
      mem.username && collabMemberName(mem) !== mem.username
        ? el('span', { class: 'collab-mention-username' }, '@' + mem.username) : null);
    row.onclick = function() { collabMentionPick(textarea, idx); };
    pop.appendChild(row);
  });
  textarea.parentElement.appendChild(pop);
  collabMentionState = { pop: pop, items: hit.items, start: hit.start, end: hit.end, active: active, token: textarea.value };
}

function collabMentionMove(delta) {
  var st = collabMentionState;
  if (!st || !st.items.length) return;
  st.active = (st.active + delta + st.items.length) % st.items.length;
  var rows = st.pop.querySelectorAll('.collab-mention-item');
  rows.forEach(function(row, idx) { row.classList.toggle('active', idx === st.active); });
}

function collabMentionPick(textarea, forcedIdx) {
  var st = collabMentionState;
  if (!st || !textarea) { collabCloseMention(); return; }
  var mem = st.items[forcedIdx != null ? forcedIdx : st.active];
  collabCloseMention();
  if (!mem) return;
  var name = collabMemberName(mem);
  var value = textarea.value;
  var caret = textarea.selectionStart || value.length;
  var replaced = value.slice(0, st.start) + '@' + name + ' ' + value.slice(caret);
  textarea.value = replaced;
  var pos = st.start + name.length + 2;
  textarea.setSelectionRange(pos, pos);
  textarea.focus();
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

/** 调整对话归属项目：成功后刷新项目/对话列表与当前对话详情 */
async function collabMoveConvProject(convId, projectId) {
  if (!convId) return;
  try {
    await collabApi('/conversations/' + convId + '/project', {
      method: 'PUT',
      body: JSON.stringify({ projectId: projectId || '' })
    });
    showToast(projectId ? '已移入项目' : '已移到未分组');
    await loadCollabProjects();
    await loadCollabConversations();
    if (collabActiveConvId === convId) {
      var detail = await collabApi('/conversations/' + convId);
      collabActiveConv = detail.conversation;
      collabMembers = detail.members || collabMembers;
      render();
    }
  } catch (e) {
    showToast('调整失败：' + e.message);
    loadCollabConversations(); // 回滚下拉显示
  }
}

/** 归属项目选择菜单：从对话行菜单「📁 归属项目」进入，显式搬移（避免输入框下拉误触发） */
function showCollabProjectChooser(event, c) {
  closeSessionMenu();
  var menu = el('div', { class: 'session-context-menu' });
  menu.appendChild(el('div', { class: 'session-context-item', style: 'pointer-events:none;color:var(--mh-alias-label-tertiary);font-size:11px;' },
    '移到：' + c.title));
  var current = c.projectId || '';
  menu.appendChild(el('button', {
    class: 'session-context-item' + (current === '' ? ' active' : ''),
    style: current === '' ? 'font-weight:600;' : '',
    onclick: function() { closeSessionMenu(); if (current !== '') collabMoveConvProject(c.conversationId, ''); }
  }, '未分组'));
  (collabProjects || []).forEach(function(pr) {
    if (pr.projectId === current) {
      menu.appendChild(el('button', { class: 'session-context-item', style: 'font-weight:600;pointer-events:none;' }, pr.name + '（当前）'));
    } else {
      menu.appendChild(el('button', { class: 'session-context-item', onclick: function() {
        closeSessionMenu();
        collabMoveConvProject(c.conversationId, pr.projectId);
      } }, pr.name));
    }
  });
  document.body.appendChild(menu);
  var item = event.currentTarget;
  var rect = item.getBoundingClientRect();
  var width = menu.offsetWidth || 160;
  menu.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.right - width)) + 'px';
  menu.style.top = Math.min(window.innerHeight - menu.offsetHeight - 8, rect.bottom + 6) + 'px';
  setTimeout(function() {
    document.addEventListener('click', closeSessionMenu, { once: true });
  }, 0);
}

/** 发送按钮执行中状态同步：Agent 跑动时变为红色停止按钮（点击停止生成），空闲时为 ↑ 发送。
 *  btn 可选：renderCollabChat 构建期按钮尚未挂载，getElementById 会命中旧视图的按钮，
 *  必须传入新按钮引用同步（2026-12-13 截图反馈：执行中红色停止按钮闪一下就变回 ↑）。 */
function collabSyncSendBtn(btn) {
  btn = btn || document.getElementById('collab-send-btn');
  if (!btn) return;
  var running = !!collabLiveRun;
  btn.classList.toggle('running', running);
  btn.textContent = running ? '■' : '↑';
  btn.title = running ? '停止生成' : '发送';
  collabUpdateStatusCapsule();
}

/** 输入框上方状态胶囊：只提示「Agent 正在做什么」，细节看上方实时轨迹块，不重复展示。
 *  cap 可选：renderCollabChat 构建期胶囊尚未挂载，需传入新胶囊引用（同 collabSyncSendBtn）。 */
function collabUpdateStatusCapsule(cap) {
  cap = cap || document.getElementById('collab-status-capsule');
  if (!cap) return;
  if (!collabLiveRun) { cap.style.display = 'none'; return; }
  cap.style.display = 'inline-flex';
  cap.querySelector('.collab-status-label').textContent = collabPendingApproval
    ? ('等待审批 · ' + (collabPendingApproval.toolName || '工具'))
    : (collabLiveRun.activity || '正在准备');
}

/** 消息发送者展示信息：优先对话成员，其次项目参与人，兜底消息自带字段；AGENT 用固定身份 */
function collabSenderInfo(m) {
  if (m.senderType === 'AGENT') {
    return { name: 'Agent', avatar: null, robot: true };
  }
  var member = collabMembers.find(function(x) { return x.userId === m.senderId; });
  if (!member && collabActiveConv && collabActiveConv.projectId) {
    var pm = collabProjectMembers[collabActiveConv.projectId] || [];
    member = pm.find(function(x) { return x.userId === m.senderId; });
  }
  var name = collabCleanName(member && member.nickname) || collabCleanName(member && member.username) ||
    collabCleanName(m.senderName) || collabCleanName(m.senderId) || '成员';
  return { name: name, avatar: (member && collabCleanName(member.avatar)) || null, robot: false };
}

/** 成员小头像：有 avatar 用 img，否则首字母圆形 */
function collabMemberAvatar(member, size, extraClass) {
  var s = size || 30;
  var av = el('span', { class: 'collab-msg-avatar' + (extraClass ? ' ' + extraClass : '') });
  av.style.cssText = 'width:' + s + 'px;height:' + s + 'px;font-size:' + Math.round(s * 0.44) + 'px;';
  if (member && collabCleanName(member.avatar)) {
    var img = el('img', { src: member.avatar, alt: '' });
    av.appendChild(img);
  } else {
    av.textContent = (collabMemberName(member) || '?').charAt(0).toUpperCase();
  }
  return av;
}

function renderCollabMsgRow(m) {
  if (m.senderType === 'SYSTEM') {
    return el('div', { class: 'collab-msg-row system' }, el('div', { class: 'collab-system-tip' }, m.content));
  }
  var isSelf = m.senderId === collabUser.userId;
  var isAgent = m.senderType === 'AGENT';
  var info = collabSenderInfo(m);
  var row = el('div', { class: 'collab-msg-row' + (isSelf ? ' self' : '') + (isAgent ? ' agent' : '') });
  // 头像（Agent 用机器人身份）
  var avatar;
  if (isAgent) {
    avatar = el('span', { class: 'collab-msg-avatar collab-msg-avatar-agent', title: 'Agent' }, '🤖');
  } else {
    avatar = collabMemberAvatar({ userId: m.senderId, username: info.name, nickname: info.name, avatar: info.avatar },
      30, isSelf ? ' self' : '');
  }
  row.appendChild(avatar);
  var main = el('div', { class: 'collab-msg-main' });
  main.appendChild(el('div', { class: 'collab-msg-head' }, info.name));
  var bubble = el('div', { class: 'collab-bubble' });
  // Agent 消息：结构化 agent-run 内容按桌面端（My Harness Desktop）的 agent 方式渲染执行轨迹；旧消息回退 Markdown
  var agentRun = isAgent ? parseAgentRunEnvelope(m.content) : null;
  if (agentRun) {
    bubble.classList.add('agent-run');
    bubble.appendChild(renderCollabAgentRun(agentRun));
  } else {
    try {
      var processed = marked.parse(m.content || '');
      bubble.innerHTML = DOMPurify ? DOMPurify.sanitize(processed) : processed;
    } catch (_) {
      bubble.textContent = m.content;
    }
    collabRenderMentionTags(bubble);
  }
  main.appendChild(bubble);
  row.appendChild(main);
  return row;
}

/** 消息气泡内 @成员 渲染成标签：遍历文本节点，命中成员昵称/用户名则替换为提及标签 */
function collabRenderMentionTags(bubble) {
  if (!bubble) return;
  var tokens = [];
  (collabMembers || []).forEach(function(mem) {
    var name = collabMemberName(mem);
    if (name) tokens.push(name);
    if (mem.username && mem.username !== name) tokens.push(String(mem.username));
  });
  if (!tokens.length) return;
  // 长名优先匹配，避免短名前缀误命中
  tokens.sort(function(a, b) { return b.length - a.length; });
  var patterns = tokens.filter(function(t) { return t.indexOf('@') < 0; }).map(function(t) {
    var esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return { name: t, re: new RegExp('@' + esc + '(?=$|[\\s，。！？,.!?;；、：:])') };
  });
  if (!patterns.length) return;
  var walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT, null);
  var nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(function(node) {
    var text = node.nodeValue;
    if (!text || text.indexOf('@') < 0) return;
    if (node.parentElement && node.parentElement.closest('pre, code')) return;
    var frag = document.createDocumentFragment();
    var rest = text, changed = false;
    while (rest && rest.indexOf('@') >= 0) {
      var hit = null, hitIdx = -1;
      for (var i = 0; i < patterns.length; i++) {
        var m = patterns[i].re.exec(rest);
        if (m && (hitIdx < 0 || m.index < hitIdx)) { hit = patterns[i]; hitIdx = m.index; }
      }
      if (!hit) break;
      var before = rest.slice(0, hitIdx);
      if (before) frag.appendChild(document.createTextNode(before));
      var tag = el('span', { class: 'collab-mention-tag' }, '@' + hit.name);
      frag.appendChild(tag);
      rest = rest.slice(hitIdx + 1 + hit.name.length);
      changed = true;
    }
    if (!changed) return;
    if (rest) frag.appendChild(document.createTextNode(rest));
    node.parentNode.replaceChild(frag, node);
  });
}

/* ---------- 协同 Agent 回复：agent-run 执行轨迹渲染（设计标准：My Harness Desktop） ---------- */

/** 解析 agent-run 结构化内容；非 JSON 或非 agent-run 返回 null（走旧 Markdown 渲染） */
function parseAgentRunEnvelope(content) {
  if (!content || typeof content !== 'string' || content.charAt(0) !== '{') return null;
  try {
    var obj = JSON.parse(content);
    if (obj && obj.kind === 'agent-run' && Array.isArray(obj.messages)) return obj;
  } catch (_) {}
  return null;
}

function collabRenderMarkdown(text) {
  try {
    var processed = marked.parse(text || '');
    return DOMPurify ? DOMPurify.sanitize(processed) : processed;
  } catch (_) {
    return null;
  }
}

/** 助手文本块：<think> 推理折叠为「思考过程」，正文渲染 Markdown（对齐桌面端 asThought 处理） */
function collabAgentText(text) {
  var wrap = el('div', { class: 'collab-agent-text' });
  var body = text || '';
  var think = '';
  var match = /^<think>([\s\S]*?)<\/think>\s*/.exec(body);
  if (match) {
    think = match[1];
    body = body.slice(match[0].length);
  }
  if (think.trim()) {
    var details = el('details', { class: 'collab-think' });
    details.appendChild(el('summary', null, '思考过程'));
    var thinkBody = el('div', { class: 'collab-think-body' });
    var thinkHtml = collabRenderMarkdown(think);
    if (thinkHtml !== null) thinkBody.innerHTML = thinkHtml; else thinkBody.textContent = think;
    details.appendChild(thinkBody);
    wrap.appendChild(details);
  }
  if (body.trim()) {
    var md = el('div', { class: 'collab-agent-md' });
    var html = collabRenderMarkdown(body);
    if (html !== null) md.innerHTML = html; else md.textContent = body;
    wrap.appendChild(md);
  }
  return wrap;
}

function collabParseToolArgs(args) {
  if (args && typeof args === 'object') return args;
  if (typeof args === 'string' && args.charAt(0) === '{') {
    try { return JSON.parse(args); } catch (_) {}
  }
  return {};
}

function collabIsEditTool(toolName) {  return /^(fs_write|str_replace_editor|edit_file|write_file)$/i.test(toolName || '');
}

/** 工具执行中的「正在做」动词短语（状态胶囊展示用） */
function collabToolRunningLabel(toolName) {
  var name = String(toolName || '').toLowerCase();
  if (collabIsEditTool(toolName)) return '正在编辑文件';
  if (name === 'fs_read') return '正在读取文件';
  if (name === 'fs_list' || name === 'fs_tree') return '正在查看目录';
  if (name === 'shell_execute') return '正在执行命令';
  if (name === 'web_search') return '正在搜索';
  if (name === 'web_fetch') return '正在读取网页';
  if (name === 'ask_user_question') return '等待用户回答';
  return '正在执行 ' + (toolName || '工具');
}

function collabToolFilePath(args) {
  var raw = args.path ?? args.file_path ?? args.file ?? args.target ?? args.filename;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  var segments = raw.trim().split(/[\\/]/).filter(Boolean);
  return {
    base: segments[segments.length - 1] || raw.trim(),
    dir: segments.length > 1 ? segments.slice(0, -1).join('/') : ''
  };
}

function collabToolDetail(args) {
  var argument = args.path ?? args.command ?? args.query ?? args.url;
  return (typeof argument === 'string' && argument.trim()) ? argument.trim() : '';
}

/** 工具行动作短标签（对齐桌面端 toolActionLabel） */
function collabToolActionLabel(toolName, status) {
  var running = status === 'running';
  var failed = status === 'error' || status === 'failed';
  var name = String(toolName || '').toLowerCase();
  if (collabIsEditTool(toolName)) return '编辑';
  if (name === 'fs_read') return '已读取';
  if (name === 'fs_list' || name === 'fs_tree') return '查看目录';
  if (name === 'shell_execute') return failed ? '命令失败' : running ? '执行命令' : '已执行命令';
  if (name === 'web_search') return '搜索';
  if (name === 'web_fetch') return '读取网页';
  if (name === 'ask_user_question') return failed ? '提问失败' : running ? '等待回答' : '已回答';
  return (failed ? '执行失败' : running ? '正在' : '已') + '执行 ' + (toolName || '工具');
}

/** 工具全称标签（对齐桌面端 toolTitle）：已读取文件 / 已执行命令 / 已查看目录… */
function collabToolTitle(toolName, status) {
  var running = status === 'running';
  var failed = status === 'error' || status === 'failed';
  var prefix = failed ? '执行失败' : running ? '正在' : '已';
  var name = String(toolName || '').toLowerCase();
  if (name === 'fs_read') return prefix + '读取文件';
  if (name === 'fs_write') return prefix + '修改文件';
  if (name === 'fs_list' || name === 'fs_tree') return prefix + '查看目录';
  if (name === 'shell_execute') return prefix + '执行命令';
  if (name === 'web_search') return prefix + '搜索网络';
  if (name === 'web_fetch') return prefix + '读取网页';
  if (name === 'ask_user_question') return failed ? '提问失败' : running ? '等待回答' : '已回答';
  return prefix + '执行 ' + (toolName || '工具');
}

/** 聚合头标题（对齐桌面端 activitySummary）：已执行命令 ×2 · 已读取文件 3 */
function collabActivitySummary(group) {
  var counts = {};
  group.forEach(function(m) {
    var key = m.toolName || 'tool';
    counts[key] = (counts[key] || 0) + 1;
  });
  return Object.keys(counts).map(function(toolName) {
    var label = collabToolTitle(toolName, 'success');
    return counts[toolName] > 1 ? label + ' ×' + counts[toolName] : label;
  }).join(' · ');
}

/** 从工具结果解析 diff 统计（对齐桌面端 toolDiffStats） */
function collabToolDiffStats(result) {
  var text = result || '';
  if (!text) return null;
  var plusMinus = text.match(/\+(\d+)\s*[-−]\s*(\d+)/);
  if (plusMinus) return { add: Number(plusMinus[1]), del: Number(plusMinus[2]) };
  var added = text.match(/(?:added|新增|inserted)[^\d]*(\d+)/i);
  var removed = text.match(/(?:removed|deleted|删除)[^\d]*(\d+)/i);
  if (added || removed) return { add: added ? Number(added[1]) : 0, del: removed ? Number(removed[1]) : 0 };
  return null;
}

var COLLAB_TOOL_ICONS = {
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m4 20h4L20 8l-4-4L4 16v4Z"/><path d="m14 6 4 4"/></svg>',
  read: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  command: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 14.5H17"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.3 4.3"/></svg>',
  web: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.9 5.3 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.3-3.9-8.5s1.3-6.1 3.9-8.5Z"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.2l2 2.4H18a2.5 2.5 0 0 1 2.5 2.5v6.6A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5z"/></svg>',
  tool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.8 2.8-2.4-.7-.7-2.4z"/></svg>'
};

function collabToolIcon(toolName) {
  var name = String(toolName || '').toLowerCase();
  if (collabIsEditTool(toolName)) return COLLAB_TOOL_ICONS.edit;
  if (name === 'fs_read') return COLLAB_TOOL_ICONS.read;
  if (name === 'fs_list' || name === 'fs_tree') return COLLAB_TOOL_ICONS.list;
  if (name === 'shell_execute') return COLLAB_TOOL_ICONS.command;
  if (name === 'web_search') return COLLAB_TOOL_ICONS.search;
  if (name === 'web_fetch') return COLLAB_TOOL_ICONS.web;
  return COLLAB_TOOL_ICONS.tool;
}

/** 单步工具行：图标 + 动作 + 文件名/命令 + diff；展开显示结果（对齐桌面端 ToolStep） */
function collabToolStep(m) {
  var args = collabParseToolArgs(m.args);
  var failed = m.status === 'error' || m.status === 'failed';
  var running = m.status === 'running';
  var file = collabToolFilePath(args);
  var detail = file ? '' : collabToolDetail(args);
  var diff = collabIsEditTool(m.toolName) ? collabToolDiffStats(m.result) : null;
  var details = el('details', { class: 'collab-tool-step' + (failed ? ' failed' : '') + (running ? ' running' : '') });
  var summary = el('summary', null);
  var icon = el('span', { class: 'collab-tool-step-icon' });
  icon.innerHTML = collabToolIcon(m.toolName);
  summary.appendChild(icon);
  summary.appendChild(el('span', { class: 'collab-tool-step-action' }, collabToolActionLabel(m.toolName, m.status)));
  if (file) {
    var fileSpan = el('span', { class: 'collab-tool-step-file', title: file.dir ? file.dir + '/' + file.base : file.base });
    if (file.dir) fileSpan.appendChild(el('span', { class: 'collab-tool-step-dir' }, file.dir + '/'));
    fileSpan.appendChild(el('span', { class: 'collab-tool-step-base' }, file.base));
    summary.appendChild(fileSpan);
  } else if (detail) {
    summary.appendChild(el('span', { class: 'collab-tool-step-file', title: detail },
      el('span', { class: 'collab-tool-step-base dim' }, detail)));
  }
  if (diff && (diff.add > 0 || diff.del > 0)) {
    var diffSpan = el('span', { class: 'collab-tool-step-diff' });
    if (diff.add > 0) diffSpan.appendChild(el('span', { class: 'diff-add' }, '+' + diff.add));
    if (diff.del > 0) diffSpan.appendChild(el('span', { class: 'diff-del' }, '-' + diff.del));
    summary.appendChild(diffSpan);
  }
  if (failed) summary.appendChild(el('span', { class: 'collab-tool-status' }, '失败'));
  details.appendChild(summary);
  var pre = el('pre', null);
  pre.textContent = m.result || (typeof args.command === 'string' && args.command.trim()
    ? '$ ' + args.command.trim() : (m.args ? String(m.args) : ''));
  details.appendChild(pre);
  return details;
}

/** 执行轨迹块：单步平铺，多步聚合为可折叠头（对齐桌面端 ActivityItem） */
function collabActivityBlock(group) {
  var anyFailed = group.some(function(m) { return m.status === 'error' || m.status === 'failed'; });
  var anyRunning = group.some(function(m) { return m.status === 'running'; });
  if (group.length === 1 && !anyRunning) {
    var flat = el('article', { class: 'collab-activity flat' });
    flat.appendChild(collabToolStep(group[0]));
    return flat;
  }
  var details = el('details', { class: 'collab-activity-detail' });
  var summary = el('summary', null);
  summary.appendChild(el('span', { class: 'collab-activity-state ' + (anyRunning ? 'running' : anyFailed ? 'error' : 'done') }));
  summary.appendChild(el('span', { class: 'collab-activity-title' },
    anyRunning ? '正在执行 ' + group.length + ' 步' : collabActivitySummary(group)));
  summary.appendChild(el('span', { class: 'collab-activity-count' }, group.length));
  var chevron = el('span', { class: 'collab-activity-chevron' });
  chevron.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
  summary.appendChild(chevron);
  details.appendChild(summary);
  var list = el('div', { class: 'collab-activity-list' });
  group.forEach(function(m) { list.appendChild(collabToolStep(m)); });
  details.appendChild(list);
  return details;
}

/** 耗时格式化：1200→「1.2s」，65000→「1m05s」 */
function collabFormatDuration(ms) {
  if (!ms || ms <= 0) return '';
  var sec = Math.round(ms / 1000);
  if (sec < 60) return sec + 's';
  return Math.floor(sec / 60) + 'm' + String(sec % 60).padStart(2, '0') + 's';
}

/** token 数格式化：1234→「1.2k」，1204500→「1.2M」，小数值原样 */
function collabFormatTokens(n) {
  if (n == null || n <= 0) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(n);
}

/** 复制降级：clipboard API 不可用时用隐藏 textarea + execCommand */
function collabCopyFallback(text) {
  try {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
    document.body.appendChild(ta);
    ta.select();
    var ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (_) { return false; }
}

/** agent-run 时间线渲染：已完成摘要（含耗时，可点击展开过程）+ 工具轨迹（聚合）+ 思考过程 + 助手叙述 + 文件产物 + 错误 + 元信息（模型/Token/复制） */
function renderCollabAgentRun(env) {
  var root = el('div', { class: 'collab-agent-run' });
  var msgs = env.messages || [];

  // 过程信息（工具轨迹 + 思考过程）与最终回复分离：过程默认收起，点击摘要行展开
  var processEls = [];
  var textEls = [];
  var i = 0;
  while (i < msgs.length) {
    if (msgs[i].role === 'tool' && msgs[i].toolName) {
      var group = [];
      while (i < msgs.length && msgs[i].role === 'tool' && msgs[i].toolName) {
        group.push(msgs[i]);
        i++;
      }
      processEls.push(collabActivityBlock(group));
    } else if (msgs[i].role === 'assistant') {
      var txt = msgs[i].content || '';
      var mThink = /^<think>([\s\S]*?)<\/think>\s*/.exec(txt);
      if (mThink && mThink[1].trim()) {
        // 思考过程归入折叠区，正文照常渲染
        var thinkDetails = el('details', { class: 'collab-think' });
        thinkDetails.appendChild(el('summary', null, '思考过程'));
        var thinkBody = el('div', { class: 'collab-think-body' });
        var thinkHtml = collabRenderMarkdown(mThink[1]);
        if (thinkHtml !== null) thinkBody.innerHTML = thinkHtml; else thinkBody.textContent = mThink[1];
        thinkDetails.appendChild(thinkBody);
        processEls.push(thinkDetails);
        textEls.push(collabAgentText(txt.slice(mThink[0].length)));
      } else {
        textEls.push(collabAgentText(txt));
      }
      i++;
    } else {
      i++;
    }
  }

  // 摘要行：状态点 + 已完成/执行出错 + 耗时；有过程信息时右侧出现箭头，点击展开/收起
  var hasProcess = processEls.length > 0;
  var summary = el('div', { class: 'collab-run-summary' + (hasProcess ? ' toggleable' : '') });
  summary.appendChild(el('span', { class: 'collab-activity-state ' + (env.error ? 'error' : 'done') }));
  summary.appendChild(el('span', { class: 'collab-run-title' }, env.error ? '执行出错' : '已完成'));
  summary.appendChild(el('span', { class: 'collab-run-time' }, collabFormatDuration(env.durationMs)));
  if (hasProcess) {
    summary.appendChild(el('span', { class: 'collab-run-steps-hint' },
      (env.error ? '过程异常' : '查看过程 · ' + processEls.length + ' 项')));
    var chevron = el('span', { class: 'collab-run-chevron' });
    chevron.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
    summary.appendChild(chevron);
    summary.setAttribute('role', 'button');
    summary.setAttribute('tabindex', '0');
    summary.title = '点击展开/收起执行过程（工具调用、思考）';
    var detail = el('div', { class: 'collab-run-detail collapsed' });
    processEls.forEach(function(p) { detail.appendChild(p); });
    var toggleRunDetail = function() {
      var open = !detail.classList.contains('collapsed');
      detail.classList.toggle('collapsed', open);
      summary.classList.toggle('expanded', !open);
    };
    summary.onclick = toggleRunDetail;
    summary.onkeydown = function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleRunDetail(); } };
    root.appendChild(summary);
    root.appendChild(detail);
  } else {
    root.appendChild(summary);
  }
  textEls.forEach(function(t) { root.appendChild(t); });
  var arts = Array.isArray(env.artifacts) ? env.artifacts : [];
  if (arts.length) {
    var artRow = el('div', { class: 'collab-agent-artifacts' });
    artRow.appendChild(el('span', { class: 'collab-agent-artifacts-label' }, '产出文件'));
    arts.forEach(function(p) {
      var segments = String(p).split(/[\\/]/).filter(Boolean);
      artRow.appendChild(el('span', { class: 'collab-agent-artifact', title: p },
        segments[segments.length - 1] || String(p)));
    });
    root.appendChild(artRow);
  }
  if (env.error) {
    root.appendChild(el('div', { class: 'collab-agent-error' }, '⚠ ' + env.error));
  }

  // 元信息页脚：复制结果（图标按钮，最左） · 使用的模型 · Token 消耗
  var lastText = '';
  msgs.forEach(function(m) { if (m.role === 'assistant' && m.content) lastText = m.content; });
  var clean = lastText.replace(/^<think>[\s\S]*?<\/think>\s*/, '').trim();
  var meta = el('div', { class: 'collab-run-meta' });
  if (clean) {
    var copyBtn = el('button', {
      class: 'collab-run-copy',
      title: '复制回复内容',
      'aria-label': '复制回复内容',
      onclick: function() {
        var done = function() { showToast('已复制回复内容'); };
        var fail = function() { showToast('复制失败'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(clean).then(done).catch(function() { collabCopyFallback(clean) ? done() : fail(); });
        } else {
          collabCopyFallback(clean) ? done() : fail();
        }
      }
    });
    copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
    meta.appendChild(copyBtn);
  }
  if (env.model) {
    meta.appendChild(el('span', { class: 'collab-run-chip', title: '本次执行的模型' }, '⚡ ' + env.model));
  }
  if (env.usage && env.usage.totalTokens > 0) {
    meta.appendChild(el('span', { class: 'collab-run-chip', title: 'Token 消耗（输入 ↑ / 输出 ↓）' },
      'Token ' + collabFormatTokens(env.usage.inputTokens) + '↑ / ' + collabFormatTokens(env.usage.outputTokens) + '↓ · 共 ' + collabFormatTokens(env.usage.totalTokens)));
  }
  if (meta.childNodes.length) root.appendChild(meta);

  if (!root.querySelector('.collab-agent-text, .collab-activity, .collab-activity-detail, .collab-agent-artifacts, .collab-agent-error')) {
    root.appendChild(el('span', { class: 'collab-agent-plain' }, '(Agent 已执行，无文本回复)'));
  }
  return root;
}

/**
 * Agent 执行中的实时轨迹块（SSE agent-status + agent-progress 驱动，对齐桌面端执行中体验）：
 * 摘要行（状态点 + 「Agent 正在执行…」+ 计时）、思考流式展开、工具步逐条出现（running→完成态）、文本流式渲染；
 * 最终 agent-run 消息广播到达后整体移除，替换为折叠的正式渲染。
 */
var collabLiveRun = null;   // 当前打开对话的实时轨迹块
var collabLiveRuns = {};    // convId -> 实时轨迹（切走对话时分离暂存，切回恢复；执行结束才销毁）

/** 构建实时轨迹行 DOM（首建与 render 重建共用；从 live 状态恢复思考/工具/文本缓冲） */
function collabBuildLiveRow(live) {
  var row = el('div', { class: 'collab-msg-row agent', id: 'collab-agent-pending' },
    el('span', { class: 'collab-msg-avatar collab-msg-avatar-agent', title: 'Agent' }, '🤖'));
  var main = el('div', { class: 'collab-msg-main' });
  main.appendChild(el('div', { class: 'collab-msg-head' }, 'Agent'));
  var bubble = el('div', { class: 'collab-bubble agent-run' });
  var run = el('div', { class: 'collab-agent-run collab-live' });
  var summary = el('div', { class: 'collab-live-summary' },
    el('span', { class: 'collab-activity-state running' }),
    el('span', { class: 'collab-live-title' }, 'Agent 正在执行…'),
    el('span', { class: 'collab-live-time' }, '0s'));
  var steps = el('div', { class: 'collab-activity-list collab-live-steps' });
  var approvalSlot = el('div', { class: 'collab-approval-slot' });
  run.appendChild(summary);
  run.appendChild(steps);
  run.appendChild(approvalSlot);
  bubble.appendChild(run);
  main.appendChild(bubble);
  row.appendChild(main);
  live.row = row; live.run = run; live.stepsEl = steps;
  live.timeEl = summary.querySelector('.collab-live-time');
  // 从状态缓冲恢复已流式内容（render 重建场景）
  live.thinkEl = null; live.thinkBody = null;
  if (live.thinkBuf) {
    live.thinkEl = el('details', { class: 'collab-think collab-live-think', open: '' });
    live.thinkEl.appendChild(el('summary', null, '思考中…'));
    live.thinkBody = el('div', { class: 'collab-think-body' });
    live.thinkBody.textContent = live.thinkBuf.length > 2000 ? live.thinkBuf.slice(-2000) : live.thinkBuf;
    live.thinkEl.appendChild(live.thinkBody);
    run.insertBefore(live.thinkEl, steps);
  }
  live.stepRows = {};
  Object.keys(live.stepData || {}).forEach(function(callId) {
    var stepEl = collabToolStep(live.stepData[callId]);
    live.stepRows[callId] = { data: live.stepData[callId], el: stepEl };
    steps.appendChild(stepEl);
  });
  live.textEl = null; live.textMd = null;
  if (live.textBuf) {
    live.textEl = el('div', { class: 'collab-agent-text collab-live-text' });
    live.textMd = el('div', { class: 'collab-agent-md' });
    var body = live.textBuf.replace(/^<think>[\s\S]*?<\/think>\s*/, '');
    var html = collabRenderMarkdown(body);
    if (html !== null) live.textMd.innerHTML = html; else live.textMd.textContent = body;
    live.textEl.appendChild(live.textMd);
    run.appendChild(live.textEl);
  }
  live.approvalSlot = approvalSlot;
  collabSyncApprovalCard(live);
  return row;
}

function collabShowAgentPending(boxArg) {
  var box = boxArg || document.getElementById('collab-msgs');
  if (!box) return;
  var convId = collabActiveConvId;
  // 异常兜底：当前轨迹属于别的对话（未走正常分离路径），先分离暂存
  if (collabLiveRun && collabLiveRun.convId !== convId) collabDetachLiveRun();
  // Agent 运行即开始轮询本对话的待审批（审批卡渲染在实时轨迹块内）
  collabStartApprovalPolling();
  if (collabLiveRun) {
    // render() 重建了消息区：行被换掉，按缓冲重建
    if (!collabLiveRun.row.isConnected) {
      box.appendChild(collabBuildLiveRow(collabLiveRun));
      collabLiveTick(collabLiveRun);
    }
    return;
  }
  // 同一对话曾打开过且 Agent 仍在执行：从暂存恢复（计时与已流式内容均保留）
  var stashed = convId ? collabLiveRuns[convId] : null;
  if (stashed) {
    collabLiveRun = stashed;
    box.appendChild(collabBuildLiveRow(collabLiveRun));
    collabLiveTick(collabLiveRun);
    collabSyncSendBtn();
    scrollCollabToBottom();
    return;
  }
  collabLiveRun = {
    convId: convId,
    row: null, run: null, stepsEl: null, timeEl: null,
    activity: '正在执行',
    startedAt: Date.now(),
    thinkEl: null, thinkBody: null, thinkBuf: '',
    textEl: null, textMd: null, textBuf: '',
    stepData: {}, stepRows: {},
    timer: null, renderTimer: null
  };
  if (convId) collabLiveRuns[convId] = collabLiveRun;
  box.appendChild(collabBuildLiveRow(collabLiveRun));
  collabLiveTick(collabLiveRun);
  collabSyncSendBtn();
  scrollCollabToBottom();
}

/** 计时显示刷新 + 秒表定时器：从 startedAt 计算（分离/重挂/重建后复用，时间不重置） */
function collabLiveTick(live) {
  var sec = Math.floor((Date.now() - live.startedAt) / 1000);
  live.timeEl.textContent = sec >= 60
    ? Math.floor(sec / 60) + 'm' + String(sec % 60).padStart(2, '0') + 's'
    : sec + 's';
  if (live.timer) return;
  live.timer = setInterval(function() {
    // 轨迹已被销毁（执行结束/对话删除）则自动停止
    if (!live.convId || collabLiveRuns[live.convId] !== live) {
      clearInterval(live.timer); live.timer = null; return;
    }
    collabLiveTick(live);
  }, 1000);
}

/** 切走对话时分离实时轨迹：缓冲与 startedAt 留在暂存，行移出 DOM，秒表暂停 */
function collabDetachLiveRun() {
  var live = collabLiveRun;
  if (!live) return;
  if (live.timer) { clearInterval(live.timer); live.timer = null; }
  if (live.row && live.row.isConnected) live.row.remove();
  collabLiveRun = null;
  collabStopApprovalPolling();
  collabSyncSendBtn();
}

/** 会话执行已结束但暂存仍在（切走期间结束）：清理暂存与计时 */
function collabDropStash(convId) {
  var live = collabLiveRuns[convId];
  if (!live) return;
  if (live === collabLiveRun) { collabHideAgentPending(); return; }
  if (live.timer) clearInterval(live.timer);
  if (live.renderTimer) clearTimeout(live.renderTimer);
  delete collabLiveRuns[convId];
}

/** 执行结束/失败/终止/对话删除：销毁当前轨迹并清掉对应会话的暂存 */
function collabHideAgentPending() {
  collabStopApprovalPolling();
  var live = collabLiveRun;
  if (!live) return;
  if (live.timer) clearInterval(live.timer);
  if (live.renderTimer) clearTimeout(live.renderTimer);
  if (live.row) live.row.remove();
  if (live.convId) delete collabLiveRuns[live.convId];
  collabLiveRun = null;
  collabSyncSendBtn();
}

/** 用户贴着底部时才自动跟随滚动，翻历史时不打扰。
 *  阈值取 150：工具步骤卡/审批卡一次插入的高度可能远超 90px，
 *  错过一次就永远追不上，后续流式输出便不再跟随（2026-12-13 截图反馈）。 */
function collabLiveAutoScroll() {
  var box = document.getElementById('collab-msgs');
  if (!box) return;
  if (box.scrollHeight - box.scrollTop - box.clientHeight < 150) {
    scrollCollabToBottom();
  }
}

/* ---------- 运行期审批：圈聊会话内弹出审批卡（与主视图审批横幅共用样式与接口） ---------- */

var collabApprovalTimer = null;
var collabPendingApproval = null; // 当前对话可操作的待审批（已按会话归属过滤）

/** 当前对话的审批归属 sessionId：绑定 agentId 优先，否则与后端 resolveAgentId 同构 collab-<conversationId> */
function collabApprovalSessionIds() {
  var ids = [];
  if (collabActiveConvId) {
    if (collabActiveConv && collabActiveConv.agentId) ids.push(collabActiveConv.agentId);
    ids.push('collab-' + collabActiveConvId);
    ids.push(collabActiveConvId);
  }
  return ids;
}

/** Agent 运行期间轮询待审批（800ms），按会话过滤后同步审批卡显示 */
function collabStartApprovalPolling() {
  collabStopApprovalPolling();
  collabPollApprovals();
  collabApprovalTimer = setInterval(collabPollApprovals, 800);
}

function collabStopApprovalPolling() {
  if (collabApprovalTimer) { clearInterval(collabApprovalTimer); collabApprovalTimer = null; }
  var had = !!collabPendingApproval;
  collabPendingApproval = null;
  if (had) collabSyncApprovalCard();
}

async function collabPollApprovals() {
  if (!collabActiveConvId) return;
  try {
    var all = await apiRequest(APPROVAL_API + '/runtime/pending');
    var ids = collabApprovalSessionIds();
    var next = (Array.isArray(all) ? all : []).filter(function(a) {
      return a.sessionId && ids.indexOf(a.sessionId) >= 0;
    });
    var prevId = collabPendingApproval ? collabPendingApproval.approvalId : '';
    collabPendingApproval = next.length ? next[0] : null;
    var curId = collabPendingApproval ? collabPendingApproval.approvalId : '';
    if (prevId !== curId) {
      collabSyncApprovalCard();
      collabUpdateStatusCapsule();
    }
  } catch (_) {}
}

/** 把当前待审批渲染进实时轨迹块（无审批时清空插槽） */
function collabSyncApprovalCard(live) {
  live = live || collabLiveRun;
  if (!live || !live.approvalSlot) return;
  live.approvalSlot.innerHTML = '';
  var a = collabPendingApproval;
  if (!a) return;
  var command = a.displayCommand
    || (a.arguments && (a.arguments.command || a.arguments.path || a.arguments.directory))
    || a.toolName;
  var actions = el('div', { class: 'approval-actions' });
  actions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { collabResolveApproval(a, 'DENY'); } }, '拒绝'));
  actions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { collabResolveApproval(a, 'ALLOW_ONCE'); } }, '允许一次'));
  actions.appendChild(el('button', { class: 'btn btn-primary', onclick: function() { collabResolveApproval(a, 'ALLOW_SESSION'); } }, '本会话允许'));
  live.approvalSlot.appendChild(el('div', { class: 'approval-card' },
    el('div', { class: 'approval-head' },
      el('span', { class: 'approval-icon' }, '⚠️'),
      el('div', { class: 'approval-copy' },
        el('div', { class: 'approval-title-row' },
          el('strong', null, '运行审批'),
          el('span', { class: 'approval-tool' }, a.toolName || '')),
        el('div', { class: 'approval-command', title: command }, command || ''))),
    actions));
  collabLiveAutoScroll(); // 审批卡插入会明显撑高轨迹块，贴底时跟随滚动
}

/** 圈聊内裁决审批：与主视图 resolveRuntimeApproval 同接口，成功后同步清理主视图状态 */
async function collabResolveApproval(approval, verdict) {
  try {
    await apiRequest(APPROVAL_API + '/runtime/' + approval.approvalId + '/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verdict: verdict })
    });
    showToast(verdict === 'DENY' ? '已拒绝本次执行' : '已允许执行');
  } catch (e) {
    showToast('审批失败：' + e.message);
    return;
  }
  state.pendingApprovals = state.pendingApprovals.filter(function(x) { return x.approvalId !== approval.approvalId; });
  collabPendingApproval = null;
  collabSyncApprovalCard();
  collabUpdateStatusCapsule();
  if (typeof loadPendingApprovals === 'function') loadPendingApprovals();
}

/** agent-progress 事件：推理增量 / 文本增量 / 工具调用与结果 */
function collabOnAgentProgress(data) {
  var live = collabLiveRun;
  if (!live || !data || !data.type) return;
  if (data.type === 'tool_call') {
    var callKey = data.callId || ('step-' + live.stepsEl.childNodes.length);
    // 同一 callId 可能重复推送 call 相位事件（approval→running），已跟踪则跳过
    if (live.stepRows[callKey]) return;
    live.activity = data.status === 'requires_approval' ? '等待审批' : collabToolRunningLabel(data.toolName);
    var stepData = { role: 'tool', toolName: data.toolName, callId: data.callId, args: data.args, status: 'running' };
    var stepEl = collabToolStep(stepData);
    live.stepData[callKey] = stepData;
    live.stepRows[callKey] = { data: stepData, el: stepEl };
    live.stepsEl.appendChild(stepEl);
    collabUpdateStatusCapsule();
    collabLiveAutoScroll();
  } else if (data.type === 'tool_result') {
    var key = data.callId;
    var tracked = key ? live.stepRows[key] : null;
    if (!tracked) {
      var keys = Object.keys(live.stepRows);
      tracked = live.stepRows[keys[keys.length - 1]];
    }
    if (tracked) {
      tracked.data.status = data.status || 'success';
      tracked.data.result = data.result;
      if (key) live.stepData[key] = tracked.data;
      var fresh = collabToolStep(tracked.data);
      tracked.el.replaceWith(fresh);
      if (key) live.stepRows[key] = { data: tracked.data, el: fresh };
      collabUpdateStatusCapsule();
      collabLiveAutoScroll();
    }
  } else if (data.type === 'reasoning') {
    // 胶囊语义：正文尚未开始 → 「正在思考」；正文已开始 → 「思考下一步」。
    // 多轮任务里模型常在两段正文之间穿插思考增量（DeepSeek interleaved thinking），
    // 胶囊若无条件显示「正在思考」，会与屏幕上正在流式输出的答案矛盾，
    // 用户会误读为「答案都输出一半了还卡在思考」（2026-12-12 截图反馈）。
    live.activity = live.textBuf ? '思考下一步' : '正在思考';
    live.thinkBuf += data.content || '';
    if (!live.thinkEl) {
      live.thinkEl = el('details', { class: 'collab-think collab-live-think', open: '' });
      live.thinkEl.appendChild(el('summary', null, '思考中…'));
      live.thinkBody = el('div', { class: 'collab-think-body' });
      live.thinkEl.appendChild(live.thinkBody);
      live.run.insertBefore(live.thinkEl, live.stepsEl);
    }
    // 只保留可视尾部：超长推理截断展示最后一段，避免 DOM 无限膨胀
    var tail = live.thinkBuf.length > 2000 ? live.thinkBuf.slice(-2000) : live.thinkBuf;
    live.thinkBody.textContent = tail;
    live.thinkBody.scrollTop = live.thinkBody.scrollHeight;
    collabLiveAutoScroll();
  } else if (data.type === 'text') {
    live.activity = '正在回答';
    live.textBuf += data.content || '';
    if (!live.textEl) {
      live.textEl = el('div', { class: 'collab-agent-text collab-live-text' });
      live.textMd = el('div', { class: 'collab-agent-md' });
      live.textEl.appendChild(live.textMd);
      live.run.appendChild(live.textEl);
    }
    if (!live.renderTimer) {
      live.renderTimer = setTimeout(function() {
        live.renderTimer = null;
        if (!collabLiveRun) return;
        // 流式期间剥掉未闭合的 <think> 前缀，正文增量渲染
        var body = live.textBuf.replace(/^<think>[\s\S]*?<\/think>\s*/, '');
        var html = collabRenderMarkdown(body);
        if (html !== null) live.textMd.innerHTML = html; else live.textMd.textContent = body;
        collabLiveAutoScroll();
      }, 150);
    }
  }
}

/* ---------- 数据操作 ---------- */

async function loadCollabConversations() {
  if (!collabUser) return;
  try {
    collabConversations = (await collabApi('/conversations')) || [];
    render();
  } catch (e) {
    if (String(e.message).indexOf('登录') >= 0) { collabUser = null; render(); }
  }
}

async function loadCollabProjects() {
  if (!collabUser) return;
  try {
    collabProjects = (await collabApi('/projects')) || [];
    collabProjectMembers = {}; // 重新懒加载
    render();
  } catch (_) {}
}

async function openCollabConv(convId) {
  collabStopEvents();
  // 切走时不销毁实时轨迹：分离暂存，Agent 仍在执行时切回可恢复（计时与内容保留）
  collabDetachLiveRun();
  collabActiveConvId = convId;
  localStorage.setItem('collabActiveConvId', convId);
  collabMessages = [];
  collabLastMessageId = 0;
  state.collabOpen = true;
  state.activeMainTab = 'chat';
  try {
    var detail = await collabApi('/conversations/' + convId);
    collabActiveConv = detail.conversation;
    collabMembers = detail.members || [];
  } catch (e) {
    showToast('打开对话失败：' + e.message);
    state.collabOpen = false;
    render();
    return;
  }
  try {
    var msgs = (await collabApi('/conversations/' + convId + '/messages?limit=100')) || [];
    collabMessages = msgs;
    collabLastMessageId = msgs.length ? msgs[msgs.length - 1].id : 0;
  } catch (_) {}
  render();
  subscribeCollabEvents(convId);
  scrollCollabToBottom();
}

function subscribeCollabEvents(convId) {
  if (collabEventSource) collabEventSource.close();
  var url = COLLAB_API + '/conversations/' + convId + '/events?afterId=' + collabLastMessageId +
    (collabToken() ? '&collabToken=' + encodeURIComponent(collabToken()) : '');
  collabEventSource = new EventSource(url);
  collabEventSource.addEventListener('message', function(ev) {
    try {
      var m = JSON.parse(ev.data);
      if (m.id && m.id > collabLastMessageId) {
        collabLastMessageId = m.id;
        collabMessages.push(m);
        if (m.senderType === 'AGENT' || m.senderType === 'SYSTEM') collabHideAgentPending();
        var box = document.getElementById('collab-msgs');
        if (box) {
          var empty = box.querySelector('.collab-empty');
          if (empty) empty.remove();
          box.appendChild(renderCollabMsgRow(m));
          scrollCollabToBottom();
        }
      }
    } catch (_) {}
  });
  collabEventSource.addEventListener('connected', function(ev) {
    try {
      var d = JSON.parse(ev.data);
      // 中途打开对话的成员：服务端带上当前运行态，立即恢复实时轨迹块（优先从暂存恢复，计时与内容保留）
      if (d.agentRunning) collabShowAgentPending();
      else if (collabLiveRuns[convId]) collabDropStash(convId); // 切走期间已执行结束：清理过期暂存
    } catch (_) {}
  });
  collabEventSource.addEventListener('agent-status', function(ev) {
    try {
      var data = JSON.parse(ev.data);
      if (data.status === 'running') collabShowAgentPending();
      else collabHideAgentPending();
    } catch (_) {}
  });
  collabEventSource.addEventListener('agent-progress', function(ev) {
    try { collabOnAgentProgress(JSON.parse(ev.data)); } catch (_) {}
  });
  collabEventSource.addEventListener('conversation-deleted', function(ev) {
    var convId = null;
    try { convId = JSON.parse(ev.data).conversationId; } catch (_) {}
    collabConversations = collabConversations.filter(function(x) { return x.conversationId !== convId; });
    if (convId && convId === collabActiveConvId) {
      collabStopEvents();
      collabHideAgentPending();
      collabActiveConvId = null;
      collabActiveConv = null;
      state.collabOpen = false;
      showToast('该对话已被创建者删除');
    }
    render();
  });
  collabEventSource.addEventListener('conversation-changed', function() {
    loadCollabConversations();
    // 标题变更（如首条消息自动命名）同步刷新当前打开对话的头部
    if (collabActiveConvId) {
      collabApi('/conversations/' + collabActiveConvId).then(function(detail) {
        collabActiveConv = detail.conversation;
        if (state.collabOpen) render();
      }).catch(function() {});
    }
  });
  collabEventSource.addEventListener('member-changed', function() {
    collabApi('/conversations/' + convId).then(function(detail) {
      collabMembers = detail.members || [];
      if (state.collabOpen) render();
    }).catch(function() {});
  });
  collabEventSource.onerror = function() { /* EventSource 自动重连 */ };
}

/** 用户级事件流：登录即订阅一次，所有可见对话的列表级变更（新消息/改名/删除/成员变动）实时刷新侧边栏 */
var collabUserEventSource = null;
var collabListRefreshTimer = null;
var collabListFallbackTimer = null;
var collabVisibilityBound = false;
function subscribeCollabUserEvents() {
  if (collabUserEventSource) return; // 已订阅（页面生命周期内保持，不随对话切换断开）
  var url = COLLAB_API + '/events' + (collabToken() ? '?collabToken=' + encodeURIComponent(collabToken()) : '');
  collabUserEventSource = new EventSource(url);
  // 列表刷新节流：多条消息同时到达只触发一次拉取
  collabUserEventSource.addEventListener('list-changed', function(ev) {
    var reason = '';
    try { reason = (JSON.parse(ev.data) || {}).reason || ''; } catch (_) {}
    if (collabListRefreshTimer) return;
    collabListRefreshTimer = setTimeout(function() {
      collabListRefreshTimer = null;
      loadCollabConversations();
      // 项目级变更（加/移项目参与人、项目下新建对话）：同步刷新项目分组与参与人头像
      if (reason === 'projects' || reason === 'conversation' || reason === 'joined' || reason === 'removed') {
        loadCollabProjects();
      }
    }, 300);
  });
  collabUserEventSource.addEventListener('conversation-deleted', function(ev) {
    var convId = null;
    try { convId = JSON.parse(ev.data).conversationId; } catch (_) {}
    collabConversations = collabConversations.filter(function(x) { return x.conversationId !== convId; });
    if (convId && convId === collabActiveConvId) {
      collabStopEvents();
      collabHideAgentPending();
      collabActiveConvId = null;
      collabActiveConv = null;
      state.collabOpen = false;
      showToast('该对话已被创建者删除');
    }
    render();
  });
  collabUserEventSource.onerror = function() { /* EventSource 自动重连 */ };
  // 兜底对齐：SSE 半开断连时客户端无感知（不会重连），SSE 是尽力推送而非可靠传输，
  // 页面可见期间每 30s 对齐一次项目与对话列表；切回前台立即对齐一次。
  if (!collabListFallbackTimer) {
    collabListFallbackTimer = setInterval(function() {
      if (!collabUser || document.hidden) return;
      loadCollabConversations();
      loadCollabProjects();
    }, 30000);
  }
  if (!collabVisibilityBound) {
    collabVisibilityBound = true;
    document.addEventListener('visibilitychange', function() {
      if (document.hidden || !collabUser) return;
      loadCollabConversations();
      loadCollabProjects();
    });
  }
}

function collabStopUserEvents() {
  if (collabUserEventSource) { collabUserEventSource.close(); collabUserEventSource = null; }
}

function scrollCollabToBottom() {
  requestAnimationFrame(function() {
    var box = document.getElementById('collab-msgs');
    if (box) box.scrollTop = box.scrollHeight;
  });
}

/** 停止生成：请求后端取消当前会话 Agent，输入态由 agent-status=idle SSE 事件收敛 */
async function cancelCollabAgent() {
  if (!collabActiveConvId) return;
  try {
    await collabApi('/conversations/' + collabActiveConvId + '/cancel-agent', { method: 'POST' });
    showToast('正在停止…');
  } catch (e) {
    showToast('停止失败：' + e.message);
  }
}

async function sendCollabMessage(inputEl, approvalMode, channelCode, reasoningEffort) {
  var content = (inputEl.value || '').trim();
  if (!content || !collabActiveConvId) return;
  inputEl.value = '';
  try {
    await collabApi('/conversations/' + collabActiveConvId + '/messages', {
      method: 'POST',
      body: JSON.stringify({ content: content,
        approvalMode: approvalMode || undefined,
        channelCode: channelCode || undefined,
        reasoningEffort: reasoningEffort || undefined })
    });
    // SSE 会推送回来；发送后立即拉一次增量兜底
    await loadCollabIncrement();
  } catch (e) {
    inputEl.value = content;
    showToast('发送失败：' + e.message);
  }
}

async function loadCollabIncrement() {
  if (!collabActiveConvId) return;
  try {
    var msgs = (await collabApi('/conversations/' + collabActiveConvId + '/messages?afterId=' + collabLastMessageId)) || [];
    if (msgs.length) {
      msgs.forEach(function(m) {
        if (m.id > collabLastMessageId) {
          collabLastMessageId = m.id;
          collabMessages.push(m);
          if (m.senderType === 'AGENT' || m.senderType === 'SYSTEM') collabHideAgentPending();
          var box = document.getElementById('collab-msgs');
          if (box) {
            var empty = box.querySelector('.collab-empty');
            if (empty) empty.remove();
            box.appendChild(renderCollabMsgRow(m));
          }
        }
      });
      scrollCollabToBottom();
    }
  } catch (_) {}
}

/* ---------- 参与人管理（Owner）：按 id/用户名/昵称搜索用户目录 ---------- */

/**
 * 通用参与人管理弹窗。
 * opts: { title, listMembers(): Promise<[member]>, addMember(user): Promise, removeMember(userId): Promise }
 * member: {userId, username, nickname, role}
 */
function collabMemberDialog(opts) {
  var m = collabModal(opts.title);
  var overlay = m.overlay;
  var dialog = m.dialog;

  var list = el('div', { class: 'collab-member-list' });
  var currentMemberIds = {};
  function renderMembers(members) {
    list.innerHTML = '';
    currentMemberIds = {};
    (members || []).forEach(function(m) { currentMemberIds[m.userId] = true; });
    (members || []).forEach(function(m) {
      var row = el('div', { class: 'collab-member-row' });
      row.appendChild(collabAvatar(collabMemberName(m), 26));
      row.appendChild(el('div', { class: 'collab-member-name' },
        collabMemberName(m) + (m.role === 'OWNER' ? ' · 创建者' : (collabCleanName(m.username) ? ' · ' + m.username : '')),
        el('div', { class: 'collab-member-id' }, m.userId)));
      if (m.role !== 'OWNER') {
        row.appendChild(el('button', { class: 'c-btn', onclick: async function() {
          if (!confirm('移除 ' + collabMemberName(m) + '？')) return;
          try {
            await opts.removeMember(m.userId);
            await refresh();
          } catch (e) { showToast('移除失败：' + e.message); }
        } }, '移除'));
      }
      list.appendChild(row);
    });
    if (!members || !members.length) {
      list.appendChild(el('div', { class: 'collab-project-empty' }, '暂无参与人，从好友勾选或搜索添加。'));
    }
  }

  async function refresh() {
    var members = await opts.listMembers();
    renderMembers(members);
    renderFriends(); // 成员变化后刷新好友区（过滤已是成员的）
    // 成员变化同步回侧边栏等外部缓存，避免头像堆叠要整页刷新才更新
    if (opts.onChanged) opts.onChanged(members || []);
  }

  // ---------- 好友勾选区：当前登录用户在 IM 的好友列表，勾选批量添加 ----------
  var selectedFriends = {};
  var friendBox = el('div', { class: 'collab-friend-box' });
  var friendList = el('div', { class: 'collab-friend-list' });
  var addSelBtn = el('button', { class: 'c-btn collab-btn-primary collab-friend-add-btn', onclick: batchAddFriends }, '添加所选（0）');
  function updateAddBtn() {
    var n = Object.keys(selectedFriends).length;
    addSelBtn.textContent = '添加所选（' + n + '）';
    addSelBtn.disabled = n === 0 ? 'disabled' : null;
  }
  async function batchAddFriends() {
    var ids = Object.keys(selectedFriends);
    if (!ids.length) return;
    var ok = 0, fail = 0;
    for (var i = 0; i < ids.length; i++) {
      try { await opts.addMember(selectedFriends[ids[i]]); ok++; }
      catch (e) { fail++; }
    }
    selectedFriends = {};
    updateAddBtn();
    if (fail) showToast('已添加 ' + ok + ' 人，' + fail + ' 人失败');
    else showToast('已添加 ' + ok + ' 位好友');
    await refresh();
  }
  function renderFriends() {
    if (!friendBox.dataset.loaded) return; // 尚未加载完成由 loadFriends 渲染
    friendList.innerHTML = '';
    var friends = friendBox._friends || [];
    var visible = friends.filter(function(f) { return !currentMemberIds[f.userId]; });
    if (!visible.length) {
      friendList.appendChild(el('div', { class: 'collab-project-empty' },
        friends.length ? '好友都已在参与人里' : '还没有 IM 好友（去 IM 页面加好友后回来刷新）'));
      addSelBtn.style.display = 'none';
      return;
    }
    addSelBtn.style.display = '';
    visible.forEach(function(f) {
      var row = el('div', { class: 'collab-friend-row' + (selectedFriends[f.userId] ? ' selected' : ''),
        onclick: function() {
          if (selectedFriends[f.userId]) delete selectedFriends[f.userId];
          else selectedFriends[f.userId] = f;
          row.classList.toggle('selected');
          updateAddBtn();
        } });
      var check = el('span', { class: 'collab-friend-check' }, selectedFriends[f.userId] ? '✓' : '');
      row.appendChild(check);
      var av = collabAvatar(collabMemberName(f), 26);
      if (f.avatar) {
        var img = el('img', { src: f.avatar, alt: '' });
        av.innerHTML = '';
        av.appendChild(img);
      }
      row.appendChild(av);
      row.appendChild(el('div', { class: 'collab-member-name' },
        collabMemberName(f) + (collabCleanName(f.username) ? ' · ' + f.username : ''),
        el('div', { class: 'collab-member-id' }, f.userId)));
      friendList.appendChild(row);
    });
  }
  async function loadFriends() {
    friendBox.dataset.loaded = '';
    friendList.innerHTML = '';
    friendList.appendChild(el('div', { class: 'collab-project-empty' }, '好友加载中…'));
    try {
      var resp = await fetch(COLLAB_AUTH_API + '/im-friends', { headers: { 'Authorization': 'Bearer ' + collabToken() } });
      var json = await resp.json();
      if (json && json.code === '00000' && json.data) {
        friendBox._friends = json.data;
        friendBox.dataset.loaded = '1';
        renderFriends();
      } else {
        friendList.innerHTML = '';
        friendList.appendChild(el('div', { class: 'collab-project-empty' }, '好友列表获取失败：' + ((json && json.info) || '未知错误')));
      }
    } catch (e) {
      friendList.innerHTML = '';
      friendList.appendChild(el('div', { class: 'collab-project-empty' }, '好友列表获取失败：' + e.message));
    }
  }
  friendBox.appendChild(el('div', { class: 'collab-group-label collab-friend-label' }, '从 IM 好友中选择（勾选后批量添加）'));
  friendBox.appendChild(friendList);
  friendBox.appendChild(el('div', { class: 'collab-friend-footer' }, addSelBtn));
  updateAddBtn();
  dialog.appendChild(friendBox);
  loadFriends();

  // 搜索区：输入 id / 用户名 / 昵称，实时检索用户目录
  var searchBox = el('div', { class: 'collab-member-search' });
  var searchInput = el('input', { class: 'collab-auth-input', placeholder: '或搜索用户 ID / 用户名 / 昵称…' });
  var results = el('div', { class: 'collab-member-results' });
  var searchTimer = null;
  searchInput.oninput = function() {
    clearTimeout(searchTimer);
    var kw = searchInput.value.trim();
    searchTimer = setTimeout(async function() {
      results.innerHTML = '';
      if (!kw) return;
      try {
        var users = (await collabApi('/users?q=' + encodeURIComponent(kw))) || [];
        if (!users.length) {
          results.appendChild(el('div', { class: 'collab-project-empty' }, '未找到匹配用户（对方需先在 harness 登录过一次）'));
          return;
        }
        users.forEach(function(u) {
          var r = el('div', { class: 'collab-member-row result' });
          r.appendChild(collabAvatar(collabMemberName(u), 26));
          r.appendChild(el('div', { class: 'collab-member-name' },
            collabMemberName(u) + (collabCleanName(u.username) ? ' · ' + u.username : ''),
            el('div', { class: 'collab-member-id' }, u.userId)));
          r.appendChild(el('button', { class: 'c-btn collab-btn-primary', onclick: async function() {
            try {
              await opts.addMember(u);
              showToast('已添加 ' + collabMemberName(u));
              searchInput.value = '';
              results.innerHTML = '';
              await refresh();
            } catch (e) { showToast('添加失败：' + e.message); }
          } }, '添加'));
          results.appendChild(r);
        });
      } catch (e) {
        results.appendChild(el('div', { class: 'collab-project-empty' }, '搜索失败：' + e.message));
      }
    }, 250);
  };
  searchBox.appendChild(searchInput);
  searchBox.appendChild(results);
  dialog.appendChild(searchBox);

  dialog.appendChild(el('div', { class: 'collab-group-label' }, '当前参与人'));
  dialog.appendChild(list);
  refresh();
}

/** 对话参与人管理（Owner） */
function collabManageMembers(convId) {
  convId = convId || collabActiveConvId;
  collabMemberDialog({
    title: '对话参与人',
    listMembers: function() { return collabApi('/conversations/' + convId).then(function(d) { return d.members || []; }); },
    addMember: function(u) {
      return collabApi('/conversations/' + convId + '/members', {
        method: 'POST', body: JSON.stringify({ username: u.username }) });
    },
    removeMember: function(userId) {
      return collabApi('/conversations/' + convId + '/members/' + userId, { method: 'DELETE' });
    },
    onChanged: function(members) {
      // 同步会话成员缓存，头部参与人徽标即时更新
      if (convId === collabActiveConvId) {
        collabMembers = members;
        if (collabActiveConv) collabActiveConv.members = members;
        render();
      }
    }
  });
}

/** 项目参与人管理（Owner） */
function collabManageProjectMembers(projectId) {
  collabMemberDialog({
    title: '项目参与人（项目内对话对其全部可见）',
    listMembers: function() { return collabApi('/projects/' + projectId + '/members'); },
    addMember: function(u) {
      return collabApi('/projects/' + projectId + '/members', {
        method: 'POST', body: JSON.stringify({ userId: u.userId, username: u.username || '', nickname: u.nickname || '', avatar: u.avatar || '' }) });
    },
    removeMember: function(userId) {
      return collabApi('/projects/' + projectId + '/members/' + userId, { method: 'DELETE' });
    },
    onChanged: function(members) {
      // 回写侧边栏项目成员缓存并重渲染，项目名旁头像堆叠即时更新
      collabProjectMembers[projectId] = members;
      render();
    }
  });
}

async function refreshCollabDetail() {
  var detail = await collabApi('/conversations/' + collabActiveConvId);
  collabActiveConv = detail.conversation;
  collabMembers = detail.members || [];
}
