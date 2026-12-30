// ═══════════════════════════════════════════
// P0: 斜杠命令
// ═══════════════════════════════════════════
function handleSlashCommand(input, cursorPos) {
  const text = input.value;
  // 检查是否在输入斜杠命令
  const beforeCursor = text.slice(0, cursorPos);
  const slashMatch = beforeCursor.match(/\/(\w*)$/);
  if (!slashMatch) {
    hideSlashSuggestions();
    return;
  }
  const partial = slashMatch[1].toLowerCase();
  const matches = state.slashCommands.filter(cmd => cmd.name.includes('/' + partial));
  if (matches.length === 0) {
    hideSlashSuggestions();
    return;
  }
  showSlashSuggestions(input, matches);
}

function showSlashSuggestions(input, matches) {
  hideSlashSuggestions();
  const container = el('div', { class: 'slash-command-suggestions' });
  for (const cmd of matches.slice(0, 8)) {
    const item = el('button', {
      class: 'slash-cmd-item',
      onclick: function() {
        input.value = cmd.name + ' ';
        input.focus();
        autoResize({ target: input });
        hideSlashSuggestions();
      }
    });
    item.appendChild(el('span', { class: 'slash-cmd-icon' }, cmd.icon));
    item.appendChild(el('div', { class: 'slash-cmd-info' },
      el('div', { class: 'slash-cmd-name' }, cmd.name),
      el('div', { class: 'slash-cmd-desc' }, cmd.desc)
    ));
    container.appendChild(item);
  }
  // P2: 用 absolute 定位挂载到 composer 内部，避免 fixed 在滚动/transform 上下文中偏移
  const composerEl = input.closest('.composer');
  if (composerEl) {
    container.style.position = 'absolute';
    container.style.bottom = '100%';
    container.style.left = '0';
    container.style.width = '100%';
    container.id = 'slash-suggestions';
    composerEl.style.position = 'relative';
    composerEl.appendChild(container);
  } else {
    // fallback: fixed 定位
    const rect = input.getBoundingClientRect();
    container.style.position = 'fixed';
    container.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
    container.style.left = rect.left + 'px';
    container.style.width = rect.width + 'px';
    container.id = 'slash-suggestions';
    document.body.appendChild(container);
  }
}

function hideSlashSuggestions() {
  const existing = $('#slash-suggestions');
  if (existing) existing.remove();
}

// ═══════════════════════════════════════════
// @ 插件提及
// ═══════════════════════════════════════════
state.mentionState = { items: [], activeIndex: -1 };

function activeMentionPlugins() {
  return state.plugins.filter(function(plugin) {
    return !plugin.status || plugin.status === 'ACTIVE';
  });
}

function handlePluginMention(input, cursorPos) {
  const text = input.value.slice(0, cursorPos);
  const match = text.match(/(?:^|\s)@([A-Za-z0-9._-]*)$/);
  if (!match) {
    hidePluginMentionSuggestions();
    return;
  }

  const partial = match[1].toLowerCase();
  const items = activeMentionPlugins().filter(function(plugin) {
    const id = (plugin.pluginId || '').toLowerCase();
    const name = (plugin.displayName || '').toLowerCase();
    return id.includes(partial) || name.includes(partial);
  }).slice(0, 8);

  if (items.length === 0) {
    hidePluginMentionSuggestions();
    return;
  }
  showPluginMentionSuggestions(input, items);
}

function showPluginMentionSuggestions(input, items) {
  hidePluginMentionSuggestions();
  state.mentionState.items = items;
  state.mentionState.activeIndex = 0;

  const container = el('div', { class: 'slash-command-suggestions', id: 'plugin-mention-suggestions' });
  items.forEach(function(plugin, index) {
    const item = el('button', {
      type: 'button',
      class: 'slash-cmd-item' + (index === 0 ? ' active' : ''),
      onclick: function() {
        applyPluginMention(input, plugin.pluginId);
      }
    });
    item.appendChild(el('span', { class: 'slash-cmd-icon' }, '🧩'));
    item.appendChild(el('div', { class: 'slash-cmd-info' },
      el('div', { class: 'slash-cmd-name' }, '@' + plugin.pluginId),
      el('div', { class: 'slash-cmd-desc' }, plugin.displayName || plugin.pluginId)
    ));
    container.appendChild(item);
  });

  const rect = input.getBoundingClientRect();
  container.style.position = 'fixed';
  container.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
  container.style.left = rect.left + 'px';
  container.style.width = Math.max(rect.width, 260) + 'px';
  document.body.appendChild(container);
}

function hidePluginMentionSuggestions() {
  const existing = $('#plugin-mention-suggestions');
  if (existing) existing.remove();
  state.mentionState.items = [];
  state.mentionState.activeIndex = -1;
}

function handleMentionKeys(input, event) {
  const container = $('#plugin-mention-suggestions');
  if (!container || state.mentionState.items.length === 0) return false;

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const count = state.mentionState.items.length;
    state.mentionState.activeIndex = event.key === 'ArrowDown'
      ? (state.mentionState.activeIndex + 1) % count
      : (state.mentionState.activeIndex - 1 + count) % count;
    Array.from(container.children).forEach(function(item, index) {
      item.classList.toggle('active', index === state.mentionState.activeIndex);
    });
    return true;
  }
  if ((event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 || event.key === 'Tab') && state.mentionState.activeIndex >= 0) {
    event.preventDefault();
    applyPluginMention(input, state.mentionState.items[state.mentionState.activeIndex].pluginId);
    return true;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    hidePluginMentionSuggestions();
    return true;
  }
  return false;
}

function hasActivePluginMention() {
  return !!$('#plugin-mention-suggestions');
}

function applyPluginMention(input, pluginId) {
  const cursorPos = input.selectionStart || input.value.length;
  const before = input.value.slice(0, cursorPos);
  const match = before.match(/@([A-Za-z0-9._-]*)$/);
  if (!match) {
    hidePluginMentionSuggestions();
    return;
  }
  const start = cursorPos - match[0].length;
  const insertion = '@' + pluginId + ' ';
  input.value = input.value.slice(0, start) + insertion + input.value.slice(cursorPos);
  const caret = start + insertion.length;
  input.focus();
  input.setSelectionRange(caret, caret);
  autoResize({ target: input });
  hidePluginMentionSuggestions();
}

async function executeSlashCommand(text, sess) {
  const parts = text.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1).join(' ');

  switch (cmd) {
    case '/help':
      sess.messages.push({ role: 'system', content: '可用命令: ' + state.slashCommands.map(c => c.name).join(', '), icon: '❓' });
      render();
      return true;

    case '/clear':
      sess.messages = [];
      sess.stats = { turns: 0, steps: 0, llmTimeMs: 0, firstTokenMs: 0, inputTokens: 0, outputTokens: 0, cacheHitRate: 0 };
      render();
      return true;

    case '/export':
      exportSession(sess);
      return true;

    case '/compact':
      sess.compactionInfo = { status: 'compacting', timestamp: new Date().toISOString() };
      const compactNotice = { role: 'system', content: '正在压缩上下文…', icon: '📦' };
      sess.messages.push(compactNotice);
      render();
      const recent = sess.messages.slice(-20);
      const saved = Math.max(sess.messages.length - recent.length, 0);
      sess.messages = recent;
      compactNotice.content = '保留最近 20 条，节省 ' + saved + ' 条消息';
      compactNotice.icon = '✅';
      sess.compactionInfo = { status: 'done', saved: saved, timestamp: new Date().toISOString() };
      render();
      return true;

    case '/branch':
      branchConversation(null);
      return true;

    case '/channel':
      if (args) {
        const matchedChannel = (state.availableModels || []).find(function(model) {
          return model.channelCode === args || model.displayName === args;
        });
        state.currentChannel = matchedChannel ? matchedChannel.channelCode : args;
        localStorage.setItem('currentChannel', state.currentChannel);
        showToast('模型渠道已切换: ' + (matchedChannel ? matchedChannel.displayName : args));
        render();
      } else {
        const currentChannel = (state.availableModels || []).find(function(model) {
          return model.channelCode === state.currentChannel;
        });
        showToast('当前模型渠道: ' + (currentChannel ? currentChannel.displayName : (state.currentChannel || '未选择')) + '。用法: /channel <渠道名称>');
      }
      return true;

    case '/workspace':
      if (args) {
        state.currentWorkspace = args;
        localStorage.setItem('currentWorkspace', args);
        render();
      } else {
        showToast('当前工作区: ' + (state.currentWorkspace || '默认') + '。用法: /workspace <名称>');
      }
      return true;

    case '/todo':
      state.activePanel = 'todos';
      render();
      return true;

    case '/plan':
      state.activePanel = 'plan';
      render();
      return true;

    case '/goal':
      state.activePanel = 'goal';
      render();
      return true;

    case '/skills':
      showSkillsModal();
      return true;

    case '/agents':
      state.activePanel = 'subagents';
      render();
      return true;

    case '/jobs':
      state.activePanel = 'jobs';
      render();
      return true;

    case '/feedback':
      showFeedbackModal(sess);
      return true;

    default:
      return false;
  }
}

// ═══════════════════════════════════════════
// P1: 图片附件
// ═══════════════════════════════════════════
function handleFilePaste(e, sess) {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.kind === 'file') {
      e.preventDefault();
      const file = item.getAsFile();
      if (file) addAttachment(sess, file);
    }
  }
}

function handleFileDrop(e, sess) {
  e.preventDefault();
  const files = e.dataTransfer?.files;
  if (!files) return;
  for (const file of files) {
    addAttachment(sess, file);
  }
}

// 上传附件到服务端工作区（.my-harness-attachments/），返回 {path,name,size,mimeType}
async function uploadAttachment(file) {
  const form = new FormData();
  form.append('file', file);
  // 后端 resolveWorkspaceDir 期望工作区「名称」（相对 harness.workspace.root），
  // 而 state.currentWorkspace 存的是绝对路径。在根目录内时提取末段名称传入，
  // 根目录外则原样传（后端会返回可读错误）。
  form.append('workspace', workspaceNameForUpload(state.currentWorkspace));
  const data = await apiRequest(API + '/attachments', { method: 'POST', body: form });
  return data || null;
}

// 从当前工作区绝对路径提取后端可识别的工作区名称（harness.workspace.root 的末段）
function workspaceNameForUpload(wsPath) {
  if (!wsPath) return '';
  const m = String(wsPath).match(/\/workspaces\/([^\/]+)\/?$/);
  if (m) return m[1];
  // 兜底：取路径最后一段
  return String(wsPath).split('/').filter(Boolean).pop() || '';
}

// 对齐桌面端资源模型：
// - 图片：dataURL 内联（多模态识别）+ 上传落盘（工具可读取），双通道；
// - 其他文件：必须先选择工作区，上传落盘后以绝对路径注入消息隐藏上下文。
// 渲染附件预览区容器（始终返回容器元素，无附件时为空容器，便于局部替换）
function renderAttachmentArea(sess) {
  const attArea = el('div', { class: 'attachment-preview-area' });
  if (!sess || !sess.pendingAttachments || sess.pendingAttachments.length === 0) {
    return attArea;
  }
  for (let i = 0; i < sess.pendingAttachments.length; i++) {
    const att = sess.pendingAttachments[i];
    const item = el('div', { class: 'attachment-thumb' + (att.error ? ' error' : '') });
    if (att.type === 'image' && att.url) {
      item.appendChild(el('img', { src: att.url, class: 'attachment-thumb-img', alt: att.name }));
    } else {
      item.appendChild(el('span', { class: 'attachment-thumb-file' }, '📄'));
    }
    const nameEl = el('span', { class: 'attachment-thumb-name' }, att.name);
    if (att.uploading) nameEl.textContent += '（上传中…）';
    else if (att.error) nameEl.textContent += '（' + att.error + '）';
    else if (att.type === 'file' && att.path) nameEl.title = att.path;
    item.appendChild(nameEl);
    (function(idx) {
      item.appendChild(el('button', { class: 'attachment-thumb-remove', onclick: function() { removeAttachment(sess, idx); } }, '×'));
    })(i);
    attArea.appendChild(item);
  }
  return attArea;
}

// 局部刷新附件预览区：只替换 composer-box 内的预览容器，不动对话区/输入框，避免全量 render 闪烁
function refreshAttachmentPreview(sess) {
  const box = document.querySelector('.composer-box');
  if (!box) { render(); return; } // 兜底：找不到 composer 时全量渲染
  const oldArea = box.querySelector('.attachment-preview-area');
  const newArea = renderAttachmentArea(sess || getCurrentSession());
  if (oldArea) box.replaceChild(newArea, oldArea);
  else box.insertBefore(newArea, box.firstChild);
}

function addAttachment(sess, file) {
  if (!sess) return;
  if (!sess.pendingAttachments) sess.pendingAttachments = [];
  const maxSize = 30 * 1024 * 1024; // 30MB（与服务端限制一致）
  if (file.size > maxSize) {
    showToast('附件不能超过 30MB');
    return;
  }
  const isImage = file.type && file.type.startsWith('image/');
  const att = {
    name: file.name,
    type: isImage ? 'image' : 'file',
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    url: null,
    path: null,
    uploading: true,
    error: null,
  };
  sess.pendingAttachments.push(att);
  refreshAttachmentPreview(sess);

  const finish = function() {
    att.uploading = false;
    refreshAttachmentPreview(sess);
  };

  // 落盘：需要工作区。没有工作区时图片仍可内联（纯多模态），其他文件拒绝。
  if (state.currentWorkspace) {
    uploadAttachment(file).then(function(result) {
      if (result && result.path) att.path = result.path;
      else att.error = '上传失败';
      finish();
    }).catch(function(e) {
      att.error = e.message || '上传失败';
      finish();
    });
  } else if (!isImage) {
    att.error = '请先选择工作区再上传文件';
    finish();
  }

  if (isImage) {
    const reader = new FileReader();
    reader.onload = function() {
      att.url = reader.result;
      if (!state.currentWorkspace) { att.uploading = false; }
      refreshAttachmentPreview(sess);
    };
    reader.readAsDataURL(file);
  }
}

function removeAttachment(sess, index) {
  if (sess.pendingAttachments) {
    sess.pendingAttachments.splice(index, 1);
    refreshAttachmentPreview(sess);
  }
}

// ═══════════════════════════════════════════
// 统计栏
// ═══════════════════════════════════════════
function renderStatsBar(sess) {
  const bar = el('div', { class: 'stats-bar' });
  const s = sess.stats;
  bar.appendChild(el('span', null, '轮次 ' + s.turns));
  bar.appendChild(el('span', { class: 'stat-sep' }, '·'));
  bar.appendChild(el('span', null, '步骤 ' + s.steps));
  bar.appendChild(el('span', { class: 'stat-sep' }, '·'));
  bar.appendChild(el('span', null, 'LLM ' + (s.llmTimeMs / 1000).toFixed(1) + 's'));
  if (s.firstTokenMs > 0) {
    bar.appendChild(el('span', { class: 'stat-sep' }, '·'));
    bar.appendChild(el('span', null, '首token ' + (s.firstTokenMs / 1000).toFixed(1) + 's'));
  }
  bar.appendChild(el('span', { class: 'stat-sep' }, '·'));
  bar.appendChild(el('span', null, '↑' + s.inputTokens + ' ↓' + s.outputTokens + ' tok'));
  // v11: 压缩信息
  if (sess.compactionInfo && sess.compactionInfo.status === 'done') {
    bar.appendChild(el('span', { class: 'stat-sep' }, '·'));
    bar.appendChild(el('span', null, '📦 压缩' + (sess.compactionInfo.saved || 0) + '条'));
  }
  return bar;
}

// ═══════════════════════════════════════════
// 输入框 — v11 增强
// ═══════════════════════════════════════════
function renderComposer(sess) {
  const composer = el('div', { class: 'composer' });
  const inner = el('div', { class: 'composer-inner' });
  const approvalModes = [
    {
      value: 'REQUEST_APPROVAL',
      label: '请求审批',
      desc: '工具执行前会请求审批，敏感操作需要手动允许。',
    },
    {
      value: 'AUTO_APPROVE',
      label: '帮我审批',
      desc: '自动允许普通工具调用，请确认当前会话可信任。',
    },
    {
      value: 'FULL_OPEN',
      label: '完全开放·沙箱外',
      desc: '自动审批并允许在沙箱外执行读写、命令与网络等全部操作。',
    },
  ];
  const currentApprovalMode = (sess && sess.approvalMode) || 'REQUEST_APPROVAL';
  const currentApprovalModeInfo = approvalModes.find(function(mode) {
    return mode.value === currentApprovalMode;
  }) || approvalModes[0];

  const approvalInline = el('div', {
    class: 'composer-approval-selector',
    title: '允许本地对话授权 · ' + currentApprovalModeInfo.desc
  });
  const approvalSelect = el('select', {
    'aria-label': '审批模式',
    onchange: function(e) {
      if (!sess) return;
      sess.approvalMode = e.target.value;
      const modeInfo = approvalModes.find(function(mode) { return mode.value === sess.approvalMode; });
      approvalInline.title = modeInfo ? modeInfo.desc : '';
    }
  });
  approvalModes.forEach(function(mode) {
    approvalSelect.appendChild(el('option', {
      value: mode.value,
      selected: mode.value === currentApprovalMode
    }, mode.label));
  });
  approvalInline.appendChild(approvalSelect);

  const box = el('div', { class: 'composer-box' });

  // v11: 附件预览区（始终渲染容器，便于局部刷新）
  box.appendChild(renderAttachmentArea(sess));

  const textarea = el('textarea', {
    class: 'composer-input',
    id: 'composer-input',
    placeholder: '给智能体发送消息',
    rows: '1',
    oninput: function(e) {
      autoResize(e);
      handlePluginMention(this, this.selectionStart);
    },
    onkeydown: function(e) {
      if (handleMentionKeys(this, e)) return;
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        sendMessage();
      }
    },
    onkeyup: function(e) {
      if (hasActivePluginMention() && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
        return;
      }
      if (e.key === '/' || /[a-z]/i.test(e.key)) {
        handleSlashCommand(this, this.selectionStart);
      }
      if (e.key === '@' || /[A-Za-z0-9._-]/i.test(e.key) || e.key === 'Backspace') {
        handlePluginMention(this, this.selectionStart);
      }
    },
    onpaste: function(e) { handleFilePaste(e, sess); },
    ondragover: function(e) { e.preventDefault(); },
    ondrop: function(e) { handleFileDrop(e, sess); }
  });
  box.appendChild(textarea);

  const toolbar = el('div', { class: 'composer-toolbar' });

  const left = el('div', { class: 'composer-left' });
  // 「+」菜单（对齐桌面端）：添加文件/图片 + 插件（产出 Word/Excel/MD/EChart/Draw.io）+ 技能
  const attachBtn = el('button', { class: 'composer-attach-btn', title: '添加资源 / 插件 / 技能', onclick: function(e) {
    e.stopPropagation();
    showAttachMenu(e, sess);
  }   }, '+');
  left.appendChild(attachBtn);
  left.appendChild(approvalInline);

  toolbar.appendChild(left);

  // Right: channel selector + send/cancel
  const right = el('div', { class: 'composer-right' });

  const modelSel = el('div', { class: 'composer-model-selector' });
  modelSel.appendChild(el('span', { class: 'dot' }));
  const select = el('select', {
    onchange: function(e) {
      state.currentChannel = e.target.value;
      localStorage.setItem('currentChannel', e.target.value);
    }
  });
  if (state.availableModels.length === 0) {
    select.appendChild(el('option', { value: '' }, '当前激活渠道'));
  } else {
    for (const ms of state.availableModels) {
      const val = ms.channelCode || ms.modelCode || 'unknown';
      const label = (ms.displayName || ms.channelCode || '默认渠道') + ' · ' + (ms.modelCode || 'unknown');
      const opt = el('option', { value: val, selected: val === state.currentChannel }, label);
      select.appendChild(opt);
    }
  }
  if (state.currentChannel) select.value = state.currentChannel;
  modelSel.appendChild(select);
  right.appendChild(modelSel);

  // 推理级别（对齐桌面端）：低/中/高，本地记忆
  right.appendChild(renderReasoningSelector('reasoningEffort'));

  // v31: 上下文用量指示圈 — hover 显示已用 tokens
  right.appendChild(renderContextUsageRing(sess));

  // Send / Cancel button
  if (sess && sess.sending) {
    right.appendChild(el('button', { class: 'composer-cancel-btn', onclick: cancelAgent, title: '停止生成' }, '■'));
  } else {
    right.appendChild(el('button', { class: 'composer-send-btn', onclick: sendMessage, title: '发送' }, '↑'));
  }
  toolbar.appendChild(right);

  box.appendChild(toolbar);
  inner.appendChild(box);
  composer.appendChild(inner);
  return composer;
}

// ── 「+」附件/插件/技能菜单（对齐桌面端）────────────────────
// 上段：添加文件/图片（走系统选择器，附件上传）。
// 中段：插件 —— 让模型产出指定类型工件（Word/Excel/MD/EChart/Draw.io）。
// 下段：技能 —— 将技能名插入输入框引导模型调用。
function showAttachMenu(event, sess) {
  closeAttachMenu();
  const menu = el('div', { class: 'attach-menu' });

  function insertPrompt(text) {
    closeAttachMenu();
    const ta = $('#composer-input');
    if (!ta) return;
    const cur = ta.value || '';
    ta.value = cur ? (cur + '\n' + text) : text;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus();
  }

  // 添加文件 / 图片 —— 全局单例 <input type=file> 挂在 body（不随菜单销毁），
  // 菜单里的 <label for> 关联触发它。关键设计：
  //  1. input 不放菜单内 → addAttachment→render() 重建 DOM 不会销毁 input；
  //  2. 单例复用 → 避免重复 id 冲突；每次打开菜单只更新 _sess 引用；
  //  3. change 时先拷贝 FileList（活引用）再 addAttachment。
  const hiddenFileInput = getAttachFileInput();
  hiddenFileInput._sess = sess;
  const fileLabel = el('label', { class: 'attach-menu-item attach-file-label', for: 'mh-attach-file-input' },
    el('span', { class: 'attach-menu-icon' }, '📎'), '添加文件 / 图片');
  // 阻止 label 点击冒泡到 document 的 closeAttachMenu
  fileLabel.addEventListener('click', function(e) { e.stopPropagation(); });
  menu.appendChild(fileLabel);
  menu.appendChild(el('div', { class: 'attach-menu-divider' }));
  menu.appendChild(el('div', { class: 'attach-menu-label' }, '插件 · 产出工件'));

  const artifacts = [
    { name: 'Word', icon: '📄', prompt: '请将结果整理成一个 Word 文档（.docx）保存到当前工作区。' },
    { name: 'Excel', icon: '📊', prompt: '请将结果整理成一个 Excel 表格（.xlsx）保存到当前工作区。' },
    { name: 'MD', icon: '📝', prompt: '请将结果整理成一个 Markdown 文档（.md）保存到当前工作区。' },
    { name: 'EChart', icon: '📈', prompt: '请用 ECharts 配置（```echarts 代码块或 .html）把数据可视化出来并保存到当前工作区。' },
    { name: 'Draw.io', icon: '🔀', prompt: '请生成一个 Draw.io 流程图（.drawio）保存到当前工作区。' },
  ];
  for (const a of artifacts) {
    menu.appendChild(el('button', { class: 'attach-menu-item', onclick: (function(p) { return function() { insertPrompt(p); }; })(a.prompt) },
      el('span', { class: 'attach-menu-icon' }, a.icon), a.name));
  }

  // 技能（仅当有可用技能时展示）
  const skills = state.extensionSkills && state.extensionSkills.length ? state.extensionSkills : state.skills;
  if (skills && skills.length > 0) {
    menu.appendChild(el('div', { class: 'attach-menu-divider' }));
    menu.appendChild(el('div', { class: 'attach-menu-label' }, '技能'));
    for (const sk of skills.slice(0, 8)) {
      const nm = sk.name || sk.id || 'skill';
      menu.appendChild(el('button', { class: 'attach-menu-item', onclick: (function(n) { return function() { insertPrompt('请使用 ' + n + ' 技能完成下面的任务。'); }; })(nm) },
        el('span', { class: 'attach-menu-icon' }, '🔧'), nm));
    }
  }

  document.body.appendChild(menu);
  const rect = event.currentTarget.getBoundingClientRect();
  menu.style.left = Math.max(8, rect.left) + 'px';
  menu.style.bottom = (window.innerHeight - rect.top + 8) + 'px';
  setTimeout(function() { document.addEventListener('click', closeAttachMenu, { once: true }); }, 0);
}

function closeAttachMenu() {
  const m = $('.attach-menu');
  if (m) m.remove();
}

// 全局单例附件 file input：挂在 body，生命周期独立于「+」菜单。
// 用 label[for] 触发，避免程序化 click() 被 user-activation 链拦截。
function getAttachFileInput() {
  let inp = document.getElementById('mh-attach-file-input');
  if (inp) return inp;
  inp = el('input', { type: 'file', multiple: 'true', id: 'mh-attach-file-input', class: 'attach-file-input', tabindex: '-1' });
  inp.addEventListener('change', function() {
    try {
      const files = Array.prototype.slice.call(inp.files || []);
      const sess = inp._sess || getCurrentSession();
      closeAttachMenu();
      if (sess) {
        for (const file of files) { addAttachment(sess, file); }
      }
      inp.value = ''; // 允许重复选择同一文件再次触发 change
    } catch (e) {
      console.error('[mh-attach] change handler 抛错:', e && e.stack || e);
    }
  });
  document.body.appendChild(inp);
  return inp;
}

// ── 上下文用量指示圈 ────────────────────────
/** 推理级别选择（对齐桌面端）：低/中/高，选择结果存 localStorage */
function renderReasoningSelector(storageKey) {
  var wrap = el('div', { class: 'composer-reasoning-select', title: '选择推理级别' });
  var saved = 'medium';
  try { saved = localStorage.getItem(storageKey) || 'medium'; } catch (_) {}
  var select = el('select', { 'aria-label': '推理级别', onchange: function(e) {
    try { localStorage.setItem(storageKey, e.target.value); } catch (_) {}
  } });
  [['low', '低'], ['medium', '中'], ['high', '高']].forEach(function(p) {
    select.appendChild(el('option', { value: p[0], selected: p[0] === saved }, p[1]));
  });
  wrap.appendChild(select);
  return wrap;
}

function renderContextUsageRing(sess) {
  const wrap = el('div', { class: 'context-ring-wrap', title: '上下文用量' });

  // 计算用量：优先取 stats，否则从消息内容估算
  const stats = (sess && sess.stats) || { inputTokens: 0, outputTokens: 0 };
  let usedTokens = (stats.inputTokens || 0) + (stats.outputTokens || 0);
  if (usedTokens === 0 && sess && sess.messages && sess.messages.length > 0) {
    usedTokens = sess.messages.reduce(function(sum, m) {
      return sum + estimateTokens(typeof m.content === 'string' ? m.content : '');
    }, 0);
  }
  const maxTokens = 128000; // 默认 128K，可从模型配置获取
  const pct = maxTokens > 0 ? Math.min(100, Math.max(0, (usedTokens / maxTokens) * 100)) : 0;

  // 格式化数字
  function fmtTokens(t) {
    if (t >= 1000000) return (t / 1000000).toFixed(1) + 'M';
    if (t >= 1000) return (t / 1000).toFixed(1) + 'K';
    return String(t);
  }

  // SVG 圆环：周长 ≈ 2πr ≈ 62.8，用 stroke-dasharray 模拟百分比
  const r = 9;
  const circumference = 2 * Math.PI * r; // ≈ 56.5
  const dashLen = (pct / 100) * circumference;
  const dashStr = dashLen + ' ' + circumference;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'context-ring-svg');
  svg.setAttribute('viewBox', '0 0 22 22');

  const bgCircle = document.createElementNS(svgNS, 'circle');
  bgCircle.setAttribute('class', 'context-ring-bg');
  bgCircle.setAttribute('cx', '11');
  bgCircle.setAttribute('cy', '11');
  bgCircle.setAttribute('r', String(r));
  svg.appendChild(bgCircle);

  const fgCircle = document.createElementNS(svgNS, 'circle');
  fgCircle.setAttribute('class', 'context-ring-fg');
  fgCircle.setAttribute('cx', '11');
  fgCircle.setAttribute('cy', '11');
  fgCircle.setAttribute('r', String(r));
  fgCircle.setAttribute('stroke-dasharray', dashStr);
  fgCircle.setAttribute('stroke-dashoffset', '0');
  svg.appendChild(fgCircle);

  wrap.appendChild(svg);

  // 高量警告
  if (pct >= 80) wrap.classList.add('ring-danger');
  else if (pct >= 50) wrap.classList.add('ring-warn');

  // Tooltip
  const tooltip = el('div', { class: 'context-ring-tooltip' },
    pct.toFixed(1) + '% · ' + fmtTokens(usedTokens) + ' / ' + fmtTokens(maxTokens) + ' 上下文已使用'
  );
  wrap.appendChild(tooltip);

  return wrap;
}
