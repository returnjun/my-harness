// ═══════════════════════════════════════════
// P2: 目录选择器（Finder 式浏览：可编辑路径 + 上级/主目录/刷新 + 面包屑）
// 说明：纯浏览器环境下无法拿到原生文件夹对话框所选目录的绝对路径（安全限制），
// 因此以服务端目录浏览 + 路径直接跳转的方式达到同等体验。
// ═══════════════════════════════════════════
function showDirectoryPicker(callback) {
  const existing = $('.modal-overlay');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal dir-picker-modal', style: 'width:520px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '选择目录'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });

  let currentPath = normalizePickerPath(state.currentWorkspace || '');
  let homePath = '';
  const listEl = el('div', { class: 'dir-picker-list' });

  function normalizePickerPath(p) {
    let t = (p || '').trim();
    if (!t) return '';
    while (t.length > 1 && t.charAt(t.length - 1) === '/') t = t.slice(0, -1);
    return t;
  }

  // 路径输入 + 导航按钮行
  const navRow = el('div', { class: 'dir-picker-nav' });
  const pathInput = el('input', {
    class: 'dir-picker-path dir-picker-input',
    value: currentPath,
    placeholder: '输入绝对路径后回车，如 /Users/xxx/projects',
    autocomplete: 'off',
    spellcheck: 'false'
  });
  pathInput.onkeydown = function(e) {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      navigate(normalizePickerPath(pathInput.value) || '/');
    }
  };
  navRow.appendChild(pathInput);
  function navBtn(label, title, fn) {
    return el('button', { class: 'dir-picker-nav-btn', title: title,
      onclick: function(e) { e.stopPropagation(); fn(); } }, label);
  }
  navRow.appendChild(navBtn('⬆', '上级目录', function() {
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    navigate('/' + parts.join('/'));
  }));
  navRow.appendChild(navBtn('🏠', '用户主目录', function() { if (homePath) navigate(homePath); }));
  navRow.appendChild(navBtn('⟳', '刷新', function() { loadDirs(currentPath); }));
  body.appendChild(navRow);

  // 面包屑：点击任一段直接跳到该层级
  const crumbEl = el('div', { class: 'dir-picker-crumbs' });
  body.appendChild(crumbEl);

  function renderCrumbs(path) {
    crumbEl.innerHTML = '';
    crumbEl.appendChild(el('button', { class: 'dir-picker-crumb', onclick: function() { navigate('/'); } }, '根目录'));
    let acc = '';
    path.split('/').filter(Boolean).forEach(function(seg) {
      acc += '/' + seg;
      const target = acc;
      crumbEl.appendChild(el('span', { class: 'dir-picker-crumb-sep' }, '/'));
      crumbEl.appendChild(el('button', { class: 'dir-picker-crumb', onclick: function() { navigate(target); } }, seg));
    });
  }

  body.appendChild(listEl);
  modal.appendChild(body);

  async function loadDirs(path) {
    currentPath = path;
    pathInput.value = path;
    renderCrumbs(path);
    listEl.innerHTML = '';
    listEl.appendChild(el('div', { class: 'dir-picker-loading' }, '加载中…'));
    try {
      const info = await apiRequest(API + '/workspaces/list?path=' + encodeURIComponent(path));
      listEl.innerHTML = '';
      if (info && info.home) homePath = info.home;
      if (info && info.current) currentPath = normalizePickerPath(info.current);
      const dirs = (info && info.dirs) || [];
      if (info && info.error) {
        listEl.appendChild(el('div', { class: 'dir-picker-empty' }, info.error));
      }
      if (dirs.length === 0 && !(info && info.error)) {
        listEl.appendChild(el('div', { class: 'dir-picker-empty' }, '无子目录'));
      }
      for (const name of dirs) {
        const item = el('button', { class: 'dir-picker-item', onclick: function() { navigate(currentPath === '/' ? '/' + name : currentPath + '/' + name); } },
          el('span', { class: 'dir-picker-item-icon' }, '📁'), name);
        listEl.appendChild(item);
      }
    } catch (e) {
      listEl.innerHTML = '';
      listEl.appendChild(el('div', { class: 'dir-picker-empty' }, '读取失败: ' + e.message));
    }
  }

  function navigate(path) {
    loadDirs(normalizePickerPath(path) || '/');
  }

  loadDirs(currentPath || '/');

  const footerEl = el('div', { class: 'modal-footer' });
  footerEl.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { overlay.remove(); } }, '取消'));
  footerEl.appendChild(el('button', { class: 'btn btn-primary', onclick: function() {
    const target = normalizePickerPath(pathInput.value) || currentPath;
    if (callback) callback(target);
    overlay.remove();
  } }, '选择当前目录'));
  modal.appendChild(footerEl);

  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  pathInput.focus();
}

// ═══════════════════════════════════════════
// P2: 侧边面板
// ═══════════════════════════════════════════
function renderSidePanel() {
  let sess = getCurrentSession();
  // 信息/预览面板不依赖具体会话，无会话时用占位对象
  if (!sess && state.activePanel !== 'info' && state.activePanel !== 'preview') return el('div', { class: 'side-panel' });
  if (!sess) sess = { deliverables: [], messages: [], stats: {} };

  const panel = el('div', { class: 'side-panel' + (state.activePanel === 'preview' ? ' preview-panel' : '') });
  // 应用持久化的自定义宽度
  if (state.panelWidth) panel.style.width = state.panelWidth + 'px';

  // 左侧拖拽手柄：拖动调整面板宽度
  const dragHandle = el('div', { class: 'side-panel-resizer', title: '拖动调整宽度' });
  dragHandle.addEventListener('mousedown', function(e) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = panel.getBoundingClientRect().width;
    document.body.classList.add('side-panel-resizing');
    function onMove(ev) {
      // 向左拖（clientX 变小）→ 面板变宽
      const delta = startX - ev.clientX;
      let w = startW + delta;
      const minW = 320, maxW = Math.floor(window.innerWidth * 0.9);
      w = Math.max(minW, Math.min(maxW, w));
      panel.style.width = w + 'px';
      state.panelWidth = w;
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.classList.remove('side-panel-resizing');
      localStorage.setItem('panelWidth', String(state.panelWidth));
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
  panel.appendChild(dragHandle);

  const header = el('div', { class: 'side-panel-header' });
  const titles = {
    todos: '待办列表', plan: '计划', goal: '目标',
    subagents: '子代理', deliverables: '交付物',
    jobs: '后台任务', trajectory: '轨迹', recall: '会话回忆',
    info: '信息', preview: '预览'
  };
  // 预览面板：标题显示文件名
  const titleText = state.activePanel === 'preview' && state.previewFile
    ? state.previewFile.name
    : (titles[state.activePanel] || '');
  const titleEl = el('div', { class: 'side-panel-title', title: state.activePanel === 'preview' && state.previewFile ? state.previewFile.path : '' }, titleText);
  header.appendChild(titleEl);

  // 放大 / 缩小按钮（调整面板宽度，步进 120px）
  function resizePanel(delta) {
    const cur = panel.getBoundingClientRect().width;
    const minW = 320, maxW = Math.floor(window.innerWidth * 0.9);
    const w = Math.max(minW, Math.min(maxW, Math.round(cur + delta)));
    panel.style.width = w + 'px';
    state.panelWidth = w;
    localStorage.setItem('panelWidth', String(w));
  }
  header.appendChild(el('button', { class: 'side-panel-resize-btn', onclick: function() { resizePanel(-120); }, title: '缩小面板' }, '−'));
  header.appendChild(el('button', { class: 'side-panel-resize-btn', onclick: function() { resizePanel(120); }, title: '放大面板' }, '+'));

  // 预览面板头部：下载按钮
  if (state.activePanel === 'preview' && state.previewFile) {
    header.appendChild(el('a', {
      class: 'artifact-card-btn side-panel-dl',
      href: workspaceFileUrl(state.previewFile.path, true),
      download: state.previewFile.name,
      title: '下载'
    }, '下载'));
  }
  // 所有面板都提供关闭按钮（×），点击彻底关闭右侧面板
  header.appendChild(el('button', {
    class: 'side-panel-close',
    onclick: function() { state.activePanel = null; state.previewFile = null; localStorage.setItem('activePanel', ''); updateSidePanel(); },
    title: '关闭面板'
  }, '×'));
  panel.appendChild(header);

  // 预览面板：右侧内嵌展示文件内容（复用 loadArtifactPreview 的渲染逻辑）
  if (state.activePanel === 'preview') {
    const body = el('div', { class: 'side-panel-body preview-body' });
    if (state.previewFile) {
      body.appendChild(el('div', { class: 'artifact-modal-loading' }, '加载中…'));
      // 异步填充内容
      setTimeout(function() {
        body.innerHTML = '';
        loadArtifactPreview(body, state.previewFile.path);
      }, 0);
    } else {
      body.appendChild(el('div', { class: 'empty' }, '未选择文件'));
    }
    panel.appendChild(body);
    return panel;
  }

  // 信息面板：桌面端同款「运行信息 / 产出文件」双 Tab
  if (state.activePanel === 'info') {
    const tabBar = el('div', { class: 'side-panel-tabs' });
    tabBar.appendChild(el('button', {
      class: 'side-panel-tab' + (state.infoTab === 'runinfo' ? ' active' : ''),
      onclick: function() { state.infoTab = 'runinfo'; render(); }
    }, '运行信息'));
    tabBar.appendChild(el('button', {
      class: 'side-panel-tab' + (state.infoTab === 'deliverables' ? ' active' : ''),
      onclick: function() { state.infoTab = 'deliverables'; render(); }
    }, '产出文件'));
    panel.appendChild(tabBar);
    const infoBody = el('div', { class: 'side-panel-body' });
    if (state.infoTab === 'runinfo') renderRunInfoPanel(infoBody, sess);
    else renderDeliverablesPanel(infoBody, sess);
    panel.appendChild(infoBody);
    return panel;
  }

  const body = el('div', { class: 'side-panel-body' });

  switch (state.activePanel) {
    case 'todos': renderTodosPanel(body, sess); break;
    case 'plan': renderPlanPanel(body, sess); break;
    case 'goal': renderGoalPanel(body, sess); break;
    case 'subagents': renderSubagentsPanel(body, sess); break;
    case 'deliverables': renderDeliverablesPanel(body, sess); break;
    case 'jobs': renderJobsPanel(body, sess); break;
    case 'trajectory': renderTrajectoryPanel(body, sess); break;
    case 'recall': renderRecallPanel(body, sess); break;
  }

  panel.appendChild(body);
  return panel;
}

// 打开/关闭信息面板
function toggleInfoPanel() {
  // 点「信息」按钮切换开/关：已在信息面板 → 关闭；否则打开并加载文件树
  if (state.activePanel === 'info') {
    state.activePanel = null;
    localStorage.setItem('activePanel', '');
    render();
    return;
  }
  state.activePanel = 'info';
  state.infoTab = 'runinfo';
  localStorage.setItem('activePanel', 'info');
  render();
  loadWorkspaceFileTree(false);
}

// ── 运行信息面板（当前工作区 + 工程文件树，对齐桌面端）──────
function renderRunInfoPanel(body, sess) {
  const wsPath = state.currentWorkspace || '';
  const wsName = wsPath ? wsPath.split('/').filter(Boolean).pop() : '默认';

  // 当前工作区卡片（紧凑：图标 + 名称 + 路径，路径单行省略）
  const wsCard = el('div', { class: 'runinfo-ws-card' });
  const wsHead = el('div', { class: 'runinfo-ws-head' });
  wsHead.appendChild(treeIconSvg('dir', false));
  const wsText = el('div', { class: 'runinfo-ws-text' });
  wsText.appendChild(el('div', { class: 'runinfo-ws-name' }, wsName));
  if (wsPath) wsText.appendChild(el('div', { class: 'runinfo-ws-path', title: wsPath }, wsPath));
  wsHead.appendChild(wsText);
  wsCard.appendChild(wsHead);
  body.appendChild(wsCard);

  // 文件树工具条
  const treeBar = el('div', { class: 'runinfo-tree-bar' });
  treeBar.appendChild(el('span', { class: 'runinfo-tree-label' }, '工程文件'));
  const refreshBtn = el('button', { class: 'runinfo-icon-btn', title: '刷新', onclick: function() { loadWorkspaceFileTree(true); } }, '⟳');
  treeBar.appendChild(refreshBtn);
  body.appendChild(treeBar);

  // 文件树容器
  const treeWrap = el('div', { class: 'runinfo-tree' });
  if (state.fileTreeLoading) {
    treeWrap.appendChild(el('div', { class: 'empty' }, '加载文件树…'));
  } else if (state.fileTreeError) {
    // 加载失败：展示原因 + 手动重试（不自动重试，避免死循环闪烁）
    const errWrap = el('div', { class: 'empty' });
    errWrap.appendChild(el('div', { style: 'margin-bottom:8px;word-break:break-all;' }, '文件树加载失败：' + state.fileTreeError));
    errWrap.appendChild(el('button', {
      class: 'btn btn-primary',
      onclick: function() { loadWorkspaceFileTree(true); }
    }, '重试'));
    treeWrap.appendChild(errWrap);
  } else if (!state.fileTree) {
    treeWrap.appendChild(el('div', { class: 'empty' }, '暂无文件（点击 ⟳ 加载）'));
  } else {
    renderTreeChildren(treeWrap, state.fileTree.children || [], 0);
  }
  body.appendChild(treeWrap);
}

// 递归渲染文件树子节点
function renderTreeChildren(container, children, depth) {
  // v30: 文件树迁移至 Shoelace sl-tree / sl-tree-item（缩进/展开/折叠/选中由组件管理）
  // v31: 懒构建——折叠目录不创建子节点 DOM，只有首次展开时才构建，避免大目录一次性渲染卡死 UI
  let tree = container.querySelector('sl-tree');
  if (!tree) {
    tree = document.createElement('sl-tree');
    tree.className = 'ws-tree';
    tree.addEventListener('sl-selection-change', function(e) {
      const item = e.detail.selection && e.detail.selection[0];
      if (item && item.dataset && item.dataset.path) openArtifactPreview(item.dataset.path);
    });
    // 展开/折叠状态持久化到原 state.fileTreeCollapsed，保证全量 render 重建后不丢
    tree.addEventListener('sl-expand', function(e) {
      const target = e.target;
      if (target && target.dataset && target.dataset.path) {
        state.fileTreeCollapsed[target.dataset.path] = false;
        // 懒构建：首次展开时才创建子节点（替换掉占位节点）
        if (target._treeChildren && !target._treeBuilt) {
          target._treeBuilt = true;
          Array.from(target.querySelectorAll(':scope > sl-tree-item')).forEach(function(c) { c.remove(); });
          appendTreeItems(target, target._treeChildren);
        }
      }
    });
    tree.addEventListener('sl-collapse', function(e) {
      if (e.target.dataset && e.target.dataset.path) state.fileTreeCollapsed[e.target.dataset.path] = true;
    });
    container.appendChild(tree);
  }
  tree.innerHTML = '';
  appendTreeItems(tree, children || []);
}

// 把一批节点追加为 sl-tree-item（目录子节点懒构建：折叠时只放占位节点，展开时再建）
function appendTreeItems(parent, nodes) {
  for (const node of nodes || []) {
    const isDir = node.type === 'directory';
    const open = isDir && !state.fileTreeCollapsed[node.path];
    const item = document.createElement('sl-tree-item');
    item.dataset.path = node.path;
    item.title = node.path;
    const iconWrap = el('span', { class: 'tree-icon' });
    iconWrap.appendChild(treeIconSvg(isDir ? 'dir' : node.name, isDir ? open : false));
    item.appendChild(iconWrap);
    item.appendChild(el('span', { class: 'tree-name' }, node.name));
    if (!isDir && node.size != null) {
      item.appendChild(el('span', { class: 'tree-size' }, formatBytes(node.size)));
    }
    if (node.truncated) {
      item.appendChild(el('span', { class: 'tree-size', title: '内容过多，已截断' }, '…'));
    }
    if (isDir) {
      item._treeChildren = node.children || [];
      if (open) {
        // 初始就展开的目录：先标记已构建再设置 expanded，避免 sl-expand 事件触发重复构建
        item._treeBuilt = true;
        item.expanded = true;
        appendTreeItems(item, item._treeChildren);
      } else {
        // 折叠目录：放一个占位子节点，让 Shoelace 渲染出展开箭头
        item.expanded = false;
        item.appendChild(document.createElement('sl-tree-item'));
      }
    }
    parent.appendChild(item);
  }
}

// 统一 SVG 文件/目录图标（key 为 'dir' 或文件名）
function treeIconSvg(key, isOpen) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  const meta = treeIconMeta(key);
  svg.setAttribute('class', 'tree-svg-icon');
  const p = document.createElementNS(svgNS, 'path');
  p.setAttribute('fill', meta.color);
  p.setAttribute('d', isOpen && meta.openD ? meta.openD : meta.d);
  svg.appendChild(p);
  return svg;
}

// 图标路径与配色（精简专业风，按类型着色）
function treeIconMeta(key) {
  const DIR = 'M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z';
  const FILE = 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm0 0v6h6';
  if (key === 'dir') return { color: '#7aa2f7', d: DIR };
  const ext = (key.split('.').pop() || '').toLowerCase();
  const colors = {
    md: '#4b9fff', markdown: '#4b9fff',
    docx: '#2b6cb0', doc: '#2b6cb0', pdf: '#e53e3e',
    xlsx: '#2f9e44', xls: '#2f9e44', csv: '#2f9e44',
    html: '#e8590c', htm: '#e8590c', drawio: '#f08c00', xml: '#f08c00',
    java: '#d9480f', js: '#eab308', ts: '#3178c6', py: '#3776ab', sh: '#4b5563',
    json: '#9c6b1f', yml: '#9c6b1f', yaml: '#9c6b1f', css: '#7c3aed',
    png: '#12b886', jpg: '#12b886', jpeg: '#12b886', gif: '#12b886', svg: '#12b886',
    txt: '#6b7280', log: '#6b7280'
  };
  return { color: colors[ext] || '#94a3b8', d: FILE };
}

function formatBytes(n) {
  if (n == null) return '';
  if (n < 1024) return n + 'B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + 'K';
  return (n / 1024 / 1024).toFixed(1) + 'M';
}

// 加载当前工作区文件树
async function loadWorkspaceFileTree(force) {
  const wsPath = state.currentWorkspace || '';
  if (!force && state.fileTree && state.fileTreePath === wsPath) { render(); return; }
  state.fileTreeLoading = true;
  state.fileTreeError = null; // 手动重试或切换工作区时清掉上次失败标记
  state.fileTreeErrorWs = null;
  if (state.activePanel === 'info') render();
  try {
    const qs = wsPath ? ('?path=' + encodeURIComponent(wsPath) + '&depth=6') : '?depth=6';
    const apiKey = getApiKey();
    const headers = apiKey ? { 'X-API-Key': apiKey } : {};
    const resp = await fetch('/api/agent/workspace/tree' + qs, { headers: headers });
    if (!resp.ok) {
      let msg = 'HTTP ' + resp.status;
      try { const j = await resp.json(); if (j && j.info) msg = j.info; } catch (_) {}
      throw new Error(msg);
    }
    state.fileTree = await resp.json();
    state.fileTreePath = wsPath;
  } catch (e) {
    state.fileTree = null;
    state.fileTreeError = e.message; // 记录失败原因：渲染层据此停止自动重试
    state.fileTreeErrorWs = wsPath;
    if (state.activePanel === 'info') showToast('文件树加载失败：' + e.message);
  } finally {
    state.fileTreeLoading = false;
    if (state.activePanel === 'info') render();
  }
}

// ── To-do 面板 ─────────────────────────────
function renderTodosPanel(body, sess) {
  if (!sess.todos || sess.todos.length === 0) {
    body.appendChild(el('div', { class: 'empty' }, '暂无待办'));
  } else {
    for (let i = 0; i < sess.todos.length; i++) {
      const todo = sess.todos[i];
      const item = el('div', { class: 'todo-item' });
      const checkbox = el('input', { type: 'checkbox', checked: todo.done, onchange: function(e) { todo.done = e.target.checked; render(); } });
      item.appendChild(checkbox);
      item.appendChild(el('span', { class: 'todo-text' + (todo.done ? ' done' : '') }, todo.text));
      item.appendChild(el('span', { class: 'todo-status ' + (todo.done ? 'done' : 'pending') }, todo.done ? '完成' : '待处理'));
      item.appendChild(el('button', { class: 'todo-remove', onclick: function() { sess.todos.splice(i, 1); render(); } }, '×'));
      body.appendChild(item);
    }
  }
  // 添加
  const addArea = el('div', { class: 'todo-add' });
  const input = el('input', { class: 'form-input', placeholder: '添加待办…', style: 'flex:1' });
  addArea.appendChild(input);
  addArea.appendChild(el('button', { class: 'btn btn-primary', onclick: function() {
    const text = input.value.trim();
    if (text) { sess.todos.push({ text, done: false }); render(); }
  } }, '添加'));
  body.appendChild(addArea);
}

// ── Plan 面板 ──────────────────────────────
function renderPlanPanel(body, sess) {
  if (!sess.plan || !sess.plan.steps || sess.plan.steps.length === 0) {
    body.appendChild(el('div', { class: 'empty' }, '暂无计划。使用对话让 Agent 生成计划。'));
  } else {
    for (let i = 0; i < sess.plan.steps.length; i++) {
      const step = sess.plan.steps[i];
      const item = el('div', { class: 'plan-step' });
      item.appendChild(el('div', { class: 'plan-step-num' }, i + 1));
      item.appendChild(el('div', { class: 'plan-step-content' },
        el('div', { class: 'plan-step-title' }, step.title),
        el('div', { class: 'plan-step-status ' + (step.status || 'pending') }, step.status || 'pending')
      ));
      body.appendChild(item);
    }
  }
}

// ── Goal 面板 ──────────────────────────────
function renderGoalPanel(body, sess) {
  if (!sess.goal) {
    body.appendChild(el('div', { class: 'empty' }, '暂无目标。使用对话设定目标。'));
  } else {
    const goal = sess.goal;
    const card = el('div', { class: 'goal-item' });
    card.appendChild(el('div', { class: 'goal-text' }, goal.text || '未命名目标'));
    card.appendChild(el('div', { class: 'goal-status ' + (goal.status || 'active') }, goal.status || 'active'));
    if (goal.progress != null) {
      const progressEl = el('div', { class: 'goal-progress' });
      const bar = el('div', { class: 'goal-progress-bar', style: 'width:' + goal.progress + '%' });
      progressEl.appendChild(bar);
      card.appendChild(progressEl);
      card.appendChild(el('span', { class: 'goal-progress-text' }, goal.progress + '%'));
    }
    body.appendChild(card);
  }
}

// ── Subagents 面板 ─────────────────────────
function renderSubagentsPanel(body, sess) {
  if (!sess.subagents || sess.subagents.length === 0) {
    body.appendChild(el('div', { class: 'empty' }, '暂无子代理'));
  } else {
    for (const sa of sess.subagents) {
      const card = el('div', { class: 'subagent-card' });
      card.appendChild(el('div', { class: 'subagent-avatar' }, '🤖'));
      card.appendChild(el('div', { class: 'subagent-info' },
        el('div', { class: 'subagent-name' }, sa.name || sa.id),
        el('div', { class: 'subagent-status ' + (sa.status || 'idle') }, sa.status || 'idle')
      ));
      if (sa.preview) {
        card.appendChild(el('div', { class: 'subagent-preview' }, sa.preview));
      }
      body.appendChild(card);
    }
  }
}

// ── Deliverables 面板 ──────────────────────
function renderDeliverablesPanel(body, sess) {
  if (!sess.deliverables || sess.deliverables.length === 0) {
    body.appendChild(el('div', { class: 'empty' }, '暂无交付物'));
  } else {
    for (const d of sess.deliverables) {
      const card = el('div', { class: 'deliverable-card' });
      const icon = d.type === 'file' ? '📄' : d.type === 'image' ? '🖼' : '📦';
      card.appendChild(el('span', { class: 'deliverable-icon' }, icon));
      card.appendChild(el('div', { class: 'deliverable-info' },
        el('div', { class: 'deliverable-name' }, d.name),
        el('div', { class: 'deliverable-type' }, d.type || 'file')
      ));
      if (d.url) {
        card.appendChild(el('a', { href: d.url, download: d.name, class: 'deliverable-download' }, '下载'));
      }
      body.appendChild(card);
    }
  }
}

// ── Jobs 面板 ──────────────────────────────
function renderJobsPanel(body, sess) {
  if (!sess.jobs || sess.jobs.length === 0) {
    body.appendChild(el('div', { class: 'empty' }, '暂无后台任务'));
  } else {
    for (const job of sess.jobs) {
      const item = el('div', { class: 'job-item' });
      item.appendChild(el('div', { class: 'job-info' },
        el('div', { class: 'job-name' }, job.name),
        el('div', { class: 'job-status ' + (job.status || 'running') }, job.status || 'running')
      ));
      if (job.progress != null) {
        const progressEl = el('div', { class: 'job-progress' });
        const bar = el('div', { class: 'job-progress-bar', style: 'width:' + job.progress + '%' });
        progressEl.appendChild(bar);
        item.appendChild(progressEl);
      }
      if (job.duration) {
        item.appendChild(el('span', { class: 'job-duration' }, job.duration));
      }
      body.appendChild(item);
    }
  }
}

// ── Trajectory 面板 ────────────────────────
// v29: 轨迹视图 — 统计条 + 三泳道时间线（Input/Model/Tools）+ 搜索 + 步骤明细列表
function renderTrajectoryPanel(body, sess) {
  const log = sess.trajectoryLog || [];
  if (log.length === 0) {
    body.appendChild(el('div', { class: 'trajectory-empty' }, '暂无轨迹数据，发送消息后将自动记录完整执行日志。'));
    return;
  }

  // ── 顶部统计条（时长 / Turn / 工具数 / 记录数 + 搜索框）──────────────
  const startTs = log[0].t0 || 0;
  const endTs = log.reduce(function(mx, e) { return Math.max(mx, e.t1 || e.t0 || 0); }, startTs);
  const totalMs = Math.max(1, endTs - startTs);
  const userCount = log.filter(function(e) { return e.kind === 'user'; }).length;
  const msgCount = log.filter(function(e) { return e.kind === 'message'; }).length;
  const toolCount = log.filter(function(e) { return e.kind === 'tool'; }).length;
  const sysCount = log.filter(function(e) { return e.kind === 'system'; }).length;
  const errCount = log.filter(function(e) { return e.kind === 'error'; }).length;
  const maxTurn = log.reduce(function(mx, e) { return Math.max(mx, e.turn || 0); }, 0);

  const summary = el('div', { class: 'traj-summary' });
  summary.appendChild(el('div', { class: 'traj-summary-item', title: '会话总耗时' },
    el('span', { class: 'traj-summary-ico', text: '⏱' }),
    el('span', { class: 'traj-summary-num', text: (totalMs / 1000).toFixed(1) + 's' }),
    el('span', { class: 'traj-summary-lbl', text: 'Duration' })));
  summary.appendChild(el('div', { class: 'traj-summary-item', title: '对话轮次' },
    el('span', { class: 'traj-summary-ico', text: '🔁' }),
    el('span', { class: 'traj-summary-num', text: String(maxTurn) }),
    el('span', { class: 'traj-summary-lbl', text: 'Turns' })));
  summary.appendChild(el('div', { class: 'traj-summary-item', title: '工具调用次数' },
    el('span', { class: 'traj-summary-ico', text: '🛠' }),
    el('span', { class: 'traj-summary-num', text: String(toolCount) }),
    el('span', { class: 'traj-summary-lbl', text: 'Tools' })));
  summary.appendChild(el('div', { class: 'traj-summary-item', title: '总事件数（用户 ' + userCount + ' · 模型 ' + msgCount + ' · 工具 ' + toolCount + ' · 系统 ' + sysCount + ' · 错误 ' + errCount + '）' },
    el('span', { class: 'traj-summary-ico', text: '📋' }),
    el('span', { class: 'traj-summary-num', text: String(log.length) }),
    el('span', { class: 'traj-summary-lbl', text: 'Events' })));

  const searchBox = el('input', {
    class: 'traj-search',
    type: 'search',
    placeholder: '搜索轨迹…',
    oninput: function(e) {
      state.trajSearch = e.target.value || '';
      // 只刷新列表区，避免输入框失焦
      renderTrajectoryList(sess);
    },
  });
  searchBox.value = state.trajSearch || '';
  summary.appendChild(searchBox);
  body.appendChild(summary);

  // ── 时间线（甘特图）────────────────────────────────────────────
  const timeline = el('div', { class: 'traj-timeline' });
  const tlHead = el('div', { class: 'traj-tl-head' });
  tlHead.appendChild(el('span', { class: 'traj-tl-title', text: '⏱ 执行时间线' }));
  const legend = el('div', { class: 'traj-tl-legend' });
  legend.appendChild(el('span', { class: 'traj-tl-legend-item' }, el('i', { class: 'traj-tl-swatch traj-tl-swatch-input' }), 'Input'));
  legend.appendChild(el('span', { class: 'traj-tl-legend-item' }, el('i', { class: 'traj-tl-swatch traj-tl-swatch-model' }), 'Model'));
  legend.appendChild(el('span', { class: 'traj-tl-legend-item' }, el('i', { class: 'traj-tl-swatch traj-tl-swatch-tool' }), 'Tools'));
  tlHead.appendChild(legend);
  timeline.appendChild(tlHead);

  // 时间刻度（0 / 25% / 50% / 75% / 100%）
  const tlTicks = el('div', { class: 'traj-tl-ticks' });
  const tickLabels = ['0s', (totalMs / 4000).toFixed(1) + 's', (totalMs / 2000).toFixed(1) + 's', (totalMs / 4 * 3 / 1000).toFixed(1) + 's', (totalMs / 1000).toFixed(1) + 's'];
  for (var ti = 0; ti < tickLabels.length; ti++) {
    tlTicks.appendChild(el('span', { class: 'traj-tl-tick', text: tickLabels[ti] }));
  }
  timeline.appendChild(tlTicks);

  // 三泳道：Input / Model / Tools
  const lanes = [
    { key: 'input', label: 'Input', events: log.filter(function(e) { return e.kind === 'user' || e.kind === 'system'; }) },
    { key: 'model', label: 'Model', events: log.filter(function(e) { return e.kind === 'message' || e.kind === 'error'; }) },
    { key: 'tool', label: 'Tools', events: log.filter(function(e) { return e.kind === 'tool'; }) },
  ];
  for (var li = 0; li < lanes.length; li++) {
    var lane = lanes[li];
    var laneEl = el('div', { class: 'traj-tl-lane traj-tl-lane-' + lane.key });
    laneEl.appendChild(el('div', { class: 'traj-tl-lane-label', text: lane.label }));
    var bars = el('div', { class: 'traj-tl-lane-bars' });
    for (var ei = 0; ei < lane.events.length; ei++) {
      var ev = lane.events[ei];
      var left = Math.max(0, Math.min(100, ((ev.t0 - startTs) / totalMs) * 100));
      var width = Math.max(1.5, Math.min(100 - left, (((ev.t1 || ev.t0) - ev.t0) / totalMs) * 100));
      var barCls = 'traj-tl-bar traj-tl-bar-' + lane.key;
      if (ev.status === 'running') barCls += ' traj-tl-bar-running';
      if (ev.status === 'error' || ev.kind === 'error' || ev.error) barCls += ' traj-tl-bar-error';
      var tipText = (ev.kind === 'tool' ? (ev.toolName || 'tool') : (KIND_LABELS[ev.kind] || ev.kind)) +
        (ev.duration ? ' · ' + ev.duration : '') +
        ' · ' + ((ev.t1 - ev.t0) / 1000).toFixed(1) + 's' +
        (ev.error ? '\n❌ ' + ev.error : '');
      var bar = el('div', {
        class: barCls,
        style: 'left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%',
        title: tipText,
      });
      bars.appendChild(bar);
    }
    laneEl.appendChild(bars);
    timeline.appendChild(laneEl);
  }
  body.appendChild(timeline);

  // ── 步骤明细列表（含搜索过滤）───────────────────────────────────
  const listWrap = el('div', { class: 'traj-list-wrap', id: 'traj-list-wrap' });
  body.appendChild(listWrap);
  renderTrajectoryListInto(listWrap, sess);
}

const KIND_LABELS = { user: 'USER', message: 'ASSISTANT', tool: 'TOOL', system: 'SYSTEM', error: 'ERROR' };

function renderTrajectoryList(sess) {
  var wrap = document.getElementById('traj-list-wrap');
  if (wrap) renderTrajectoryListInto(wrap, sess);
}

function renderTrajectoryListInto(listWrap, sess) {
  listWrap.innerHTML = '';
  const log = sess.trajectoryLog || [];
  const q = (state.trajSearch || '').toLowerCase();
  var matched = q ? log.filter(function(e) {
    return (e.text || '').toLowerCase().indexOf(q) !== -1 ||
           (e.toolName || '').toLowerCase().indexOf(q) !== -1 ||
           (KIND_LABELS[e.kind] || '').toLowerCase().indexOf(q) !== -1 ||
           (e.error || '').toLowerCase().indexOf(q) !== -1;
  }) : log;
  // v29.1: 倒序优先（最新在最上面，免滚动）；正序模式保持事件顺序
  var desc = state.trajDesc !== false;
  var filtered = desc ? matched.slice().reverse() : matched;

  if (matched.length === 0) {
    listWrap.appendChild(el('div', { class: 'trajectory-empty' }, '没有匹配「' + (state.trajSearch || '') + '」的记录。'));
    return;
  }

  const listHead = el('div', { class: 'traj-list-head' });
  listHead.appendChild(el('span', { class: 'traj-list-head-title' }, '📋 执行步骤明细' + (q ? '（' + matched.length + ' / ' + log.length + '）' : '')));
  listHead.appendChild(el('button', {
    class: 'traj-order-btn',
    title: '切换正序/倒序',
    onclick: function() {
      state.trajDesc = !desc;
      renderTrajectoryList(sess);
    },
  }, desc ? '最新在上 ↓' : '最早在上 ↑'));
  listWrap.appendChild(listHead);

  const table = el('div', { class: 'traj-table' });
  let lastTurn = -1;

  for (const entry of filtered) {
    // Turn 分隔线（倒序时轮次自然降序排列，切换条件不变）
    if (entry.turn !== lastTurn && entry.turn > 0) {
      const turnDivider = el('div', { class: 'traj-turn-divider' });
      turnDivider.appendChild(el('span', { class: 'traj-turn-label' }, 'Turn ' + entry.turn));
      table.appendChild(turnDivider);
      lastTurn = entry.turn;
    }

    const rowCls = 'traj-row traj-kind-' + (entry.kind || 'unknown') + (entry.status === 'running' ? ' traj-row-running' : '');
    const row = el('div', { class: rowCls });

    // 左侧指示点 + 序号
    row.appendChild(el('div', { class: 'traj-td traj-td-seq' },
      el('span', { class: 'traj-dot traj-dot-' + (entry.kind || 'unknown') }),
      el('span', { text: String(entry.seq) })));

    // Turn 列
    row.appendChild(el('div', { class: 'traj-td traj-td-turn' }, entry.turn > 0 ? String(entry.turn) : ''));

    // 类型列
    const kindCell = el('div', { class: 'traj-td traj-td-kind' });
    kindCell.appendChild(el('span', { class: 'traj-kind-badge traj-kind-' + (entry.kind || 'unknown') }, KIND_LABELS[entry.kind] || entry.kind));
    if (entry.toolName) kindCell.appendChild(el('span', { class: 'traj-tool-name' }, entry.toolName));
    row.appendChild(kindCell);

    // 内容列（可展开）
    const textCell = el('div', { class: 'traj-td traj-td-text' });
    const previewText = (entry.text || '').replace(/\s+/g, ' ').trim();
    const hasMore = previewText.length > 120 || (entry.result && entry.result.length > 120);
    const preview = el('span', { class: 'traj-text-preview' }, previewText.slice(0, 200) || '—');
    textCell.appendChild(preview);
    if (entry.error) textCell.appendChild(el('span', { class: 'traj-error' }, entry.error));
    if (entry.status && entry.status !== 'success' && entry.status !== 'completed') {
      textCell.appendChild(el('span', { class: 'traj-status' }, entry.status));
    }
    if (hasMore) {
      const expandBtn = el('button', {
        class: 'traj-expand-btn',
        title: '展开/收起完整内容',
        onclick: function() {
          var detail = textCell.querySelector('.traj-detail');
          if (detail) { detail.remove(); return; }
          var fullText = entry.kind === 'tool' && entry.result ? entry.result : (entry.text || '');
          var detail = el('pre', { class: 'traj-detail' }, fullText);
          textCell.appendChild(detail);
        },
      }, '⋯');
      textCell.appendChild(expandBtn);
    }
    row.appendChild(textCell);

    // 时间列
    row.appendChild(el('div', { class: 'traj-td traj-td-time', title: entry.time || '' }, formatTime(entry.time)));

    // 耗时列
    row.appendChild(el('div', { class: 'traj-td traj-td-duration' }, entry.duration || (entry.status === 'running' ? '…' : '—')));

    // Tokens 列
    const tokensCell = el('div', { class: 'traj-td traj-td-tokens' });
    if (entry.input != null) tokensCell.appendChild(el('span', { class: 'traj-token-in', title: '输入' }, '↑' + entry.input));
    if (entry.output != null) tokensCell.appendChild(el('span', { class: 'traj-token-out', title: '输出' }, '↓' + entry.output));
    if (entry.input == null && entry.output == null) tokensCell.appendChild(el('span', null, '—'));
    row.appendChild(tokensCell);

    table.appendChild(row);
  }
  listWrap.appendChild(table);
}

// ── Recall 面板 ────────────────────────────
function renderRecallPanel(body, sess) {
  if (!sess.recalls || sess.recalls.length === 0) {
    body.appendChild(el('div', { class: 'empty' }, '暂无会话回忆'));
  } else {
    for (const r of sess.recalls) {
      const item = el('div', { class: 'recall-item' });
      item.appendChild(el('div', { class: 'recall-info' },
        el('div', { class: 'recall-session' }, r.sessionLabel || r.sessionId),
        el('div', { class: 'recall-summary' }, r.summary || '')
      ));
      body.appendChild(item);
    }
  }
}

// ═══════════════════════════════════════════
// Markdown 解析
// ═══════════════════════════════════════════
// 仅重绘右侧边栏面板（对话区不动）。若面板未挂载则先挂到 .main-area。
function updateSidePanel() {
  const mainArea = document.querySelector('.main-area');
  if (!mainArea) { render(); return; }
  const existing = mainArea.querySelector('.side-panel');
  if (state.activePanel) {
    const panel = renderSidePanel();
    if (existing) mainArea.replaceChild(panel, existing);
    else mainArea.appendChild(panel);
  } else if (existing) {
    existing.remove();
  }
}
