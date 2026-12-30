// ── 消息渲染 ───────────────────────────────
function renderMessage(m) {
  const msgEl = el('div', { class: 'msg ' + m.role });

  // v11: 工具调用消息
  if (m.role === 'tool') {
    return renderToolCall(m);
  }

  // v11: 系统消息（审批请求等）
  if (m.role === 'system') {
    return renderSystemMessage(m);
  }

  const bubble = el('div', { class: 'msg-bubble' });

  // Copy button (assistant only) — streaming 期间也显示，方便随时复制当前内容
  if (m.role === 'assistant' && m.content) {
    const copyBtn = el('button', {
      class: 'msg-copy-btn',
      onclick: function(e) {
        copyToClipboard(m.content);
        e.target.classList.add('copied');
        e.target.textContent = '✓';
        setTimeout(function() { e.target.classList.remove('copied'); e.target.textContent = '⎘'; }, 1500);
      },
      title: '复制'
    }, '⎘');
    bubble.appendChild(copyBtn);
  }

  // v11: 编辑按钮 (user messages, not streaming)
  if (m.role === 'user' && !m.streaming && !m.editing) {
    const editBtn = el('button', {
      class: 'msg-edit-btn',
      onclick: function() { startEditMessage(m); },
      title: '编辑'
    }, '✎');
    bubble.appendChild(editBtn);
  }

  // v11: 编辑模式（同样套「头像 + 用户名」行式布局）
  if (m.editing) {
    return wrapSenderRow(renderEditMessage(m), 'user');
  }

  const contentEl = el('div', { class: 'msg-content' });
  if (m.streaming && !m.content && !m.reasoning) {
    // 简洁等待指示器
    const waitContainer = el('div', { class: 'waiting-indicator' });
    const dotsEl = el('span', { class: 'waiting-dots' });
    for (let i = 0; i < 3; i++) {
      dotsEl.appendChild(el('span', { class: 'waiting-dot', style: `animation-delay:${(i * 0.16).toFixed(2)}s` }));
    }
    waitContainer.appendChild(dotsEl);
    const sess = getCurrentSession();
    const elapsed = sess && sess.waitStartTime ? formatElapsedDuration((Date.now() - sess.waitStartTime) / 1000) : '0.0s';
    waitContainer.appendChild(el('span', { class: 'waiting-text', id: 'wait-text' }, '正在思考… ' + elapsed));
    contentEl.appendChild(waitContainer);
  } else if (m.streaming) {
    startStreamReveal(m);
    contentEl.innerHTML = renderAssistantContent(visibleAssistantMessage(m, m._revealLength), true);
    contentEl.appendChild(el('span', { class: 'streaming-cursor' }, '▋'));
  } else {
    contentEl.innerHTML = renderAssistantContent(m, false);
    // P1: 挂载正文中的 ```echarts 图表块
    mountEchartsBlocks(contentEl);
  }
  bubble.appendChild(contentEl);

  // P1: 工件卡片（仅最终 assistant 消息，流式中不渲染）
  if (m.role === 'assistant' && !m.streaming && m.content) {
    const artifactCards = renderArtifactCards(m);
    if (artifactCards) bubble.appendChild(artifactCards);
  }

  // v11: 附件预览
  if (m.attachments && m.attachments.length > 0) {
    const attEl = el('div', { class: 'attachment-area' });
    for (const att of m.attachments) {
      const item = el('div', { class: 'attachment-item' });
      if (att.type === 'image') {
        item.appendChild(el('img', { src: att.url, class: 'attachment-preview', alt: att.name }));
      } else {
        item.appendChild(el('span', { class: 'attachment-icon' }, '📄'));
      }
      item.appendChild(el('span', { class: 'attachment-name' }, att.name));
      bubble.appendChild(attEl);
      attEl.appendChild(item);
    }
  }

  // v11: 引用
  if (m.references && m.references.length > 0) {
    const refEl = el('div', { class: 'reference-list' });
    for (const ref of m.references) {
      const refCard = el('div', { class: 'reference-card' });
      refCard.appendChild(el('span', { class: 'reference-icon' }, '🔗'));
      refCard.appendChild(el('span', { class: 'reference-text' }, ref.text || ref.url || ''));
      if (ref.url) {
        refCard.appendChild(el('a', { href: ref.url, target: '_blank', class: 'reference-link' }, '打开'));
      }
      refEl.appendChild(refCard);
    }
    bubble.appendChild(refEl);
  }

  // Meta
  if (m.meta && !m.streaming) {
    const metaEl = el('div', { class: 'msg-meta' });
    if (m.meta.time) metaEl.appendChild(el('span', { class: 'msg-meta-item' }, '⏱ ' + formatTimestamp(m.meta.time)));
    if (m.meta.duration) metaEl.appendChild(el('span', { class: 'msg-meta-item' }, '⏳ ' + m.meta.duration));
    if (m.meta.firstToken && m.meta.firstToken !== '-') metaEl.appendChild(el('span', { class: 'msg-meta-item' }, '⚡ ' + m.meta.firstToken));
    if (m.meta.tokens) metaEl.appendChild(el('span', { class: 'msg-meta-item' }, '📝 ' + m.meta.tokens));
    bubble.appendChild(metaEl);
  }

  msgEl.appendChild(bubble);
  // 与协同对话保持一致：user/assistant 消息统一「头像 + 用户名」行式展示（未登录用默认头像 + 默认用户名）
  if (m.role === 'user' || m.role === 'assistant') {
    return wrapSenderRow(msgEl, m.role);
  }
  return msgEl;
}

/** 本地消息发送者信息（对齐协同对话）：Agent 固定身份；已登录用协同账号；未登录用默认头像 + 默认用户名 */
function localSenderInfo(role) {
  if (role === 'assistant') return { name: 'Agent', avatar: null, robot: true };
  if (collabUser && collabCleanName(collabMemberName(collabUser))) {
    return { name: collabMemberName(collabUser), avatar: collabCleanName(collabUser.avatar) || null, robot: false };
  }
  return { name: '默认用户', avatar: null, robot: false };
}

/** 把消息包装成与协同对话一致的行式布局：头像 + 发送者名 + 内容 */
function wrapSenderRow(msgEl, role) {
  var info = localSenderInfo(role);
  var avatar;
  if (info.robot) {
    avatar = el('span', { class: 'collab-msg-avatar collab-msg-avatar-agent', title: 'Agent' }, '🤖');
  } else {
    avatar = el('span', { class: 'collab-msg-avatar', title: info.name });
    avatar.style.cssText = 'width:30px;height:30px;font-size:13px;';
    if (info.avatar) {
      avatar.appendChild(el('img', { src: info.avatar, alt: '' }));
    } else {
      avatar.textContent = info.name.charAt(0).toUpperCase();
    }
  }
  var row = el('div', { class: 'collab-msg-row ' + (info.robot ? 'agent' : 'self') });
  row.appendChild(avatar);
  var main = el('div', { class: 'collab-msg-main' });
  main.appendChild(el('div', { class: 'collab-msg-head' }, info.name));
  main.appendChild(msgEl);
  row.appendChild(main);
  return row;
}
function renderToolCall(m) {
  const args = normalizeToolArgs(m.args || m.argsRaw);
  const model = toolRowModel(m.toolName || 'unknown', args, m.result, m.status || 'running');
  const card = el('div', { class: 'tool-call', 'data-tool': m.toolName || 'unknown', 'data-state': model.state });
  if (m.expanded) card.classList.add('expanded');
  const header = el('div', {
    class: 'tool-call-header',
    role: 'button', tabindex: '0',
    onclick: function() { m.expanded = !m.expanded; card.classList.toggle('expanded'); },
    onkeydown: function(e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); header.click(); } }
  });
  header.appendChild(el('span', { class: 'tool-call-icon' }, model.icon));
  header.appendChild(el('span', { class: 'tool-call-name' }, model.title));
  header.appendChild(el('span', { class: 'tool-call-dot', 'aria-hidden': 'true' }));
  header.appendChild(el('span', { class: 'tool-call-summary' }, model.summary));
  header.appendChild(el('span', { class: 'tool-call-chevron' }, '▸'));
  card.appendChild(header);

  const body = el('div', { class: 'tool-call-body' });
  if (model.body !== null) {
    const inputSection = el('div', { class: 'tool-call-io' });
    inputSection.appendChild(el('div', { class: 'tool-call-section-label' }, 'IN'));
    inputSection.appendChild(el('pre', { class: 'tool-call-json' }, model.body));
    body.appendChild(inputSection);
  }
  if (model.output !== null) {
    const outputSection = el('div', { class: 'tool-call-io' });
    outputSection.appendChild(el('div', { class: 'tool-call-section-label' }, 'OUT'));
    outputSection.appendChild(el('pre', { class: 'tool-call-json tool-call-output' }, model.output));
    body.appendChild(outputSection);
  }
  if (m.duration) {
    body.appendChild(el('div', { class: 'tool-call-duration' }, '耗时 ' + m.duration));
  }
  card.appendChild(body);
  return card;
}

function normalizeToolArgs(args) {
  if (typeof args !== 'string' || !args) return args || {};
  try { return JSON.parse(args); } catch (e) { return args; }
}

function toolRowModel(toolName, args, result, status) {
  const lower = String(toolName).toLowerCase();
  const variant = ['bash', 'pwsh'].some(function(name) { return lower.includes(name); }) ? 'bash'
    : ['read', 'cat', 'open'].some(function(name) { return lower.includes(name); }) ? 'read'
    : ['search', 'grep', 'glob', 'web_search'].some(function(name) { return lower.includes(name); }) ? 'search'
    : ['write', 'edit'].some(function(name) { return lower.includes(name); }) ? 'edit'
    : ['run_code', 'execute'].some(function(name) { return lower.includes(name); }) ? 'code' : 'others';
  const titles = { bash: 'Bash', read: 'Read', search: 'Search', edit: 'Edit', code: 'Code', others: 'Tool call' };
  const summaryKeys = {
    bash: ['description', 'command'],
    read: ['path', 'file_path', 'url'],
    search: ['query', 'pattern', 'url'],
    edit: ['path', 'file_path'],
    code: ['description'],
    others: []
  };
  const argsObject = (args && typeof args === 'object') ? args : {};
  let summary = '';
  for (const key of summaryKeys[variant] || []) {
    if (typeof argsObject[key] === 'string' && argsObject[key]) { summary = firstTextLine(argsObject[key]); break; }
  }
  if (!summary) {
    summary = Object.values(argsObject).find(function(value) { return typeof value === 'string' && value; }) || '';
  }
  if (!summary) summary = (args && typeof args === 'object') ? JSON.stringify(args) : String(args || toolName);
  const output = result == null ? null : (typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  const state = status === 'error' ? 'error' : status === 'success' ? 'ok' : 'running';
  return {
    title: titles[variant] || 'Tool call',
    icon: state === 'error' ? '⚠' : state === 'ok' ? '✓' : '⏳',
    summary: state === 'error' && output ? firstTextLine(output) : firstTextLine(summary),
    body: args == null ? null : ((args && typeof args === 'object') ? JSON.stringify(args, null, 2) : String(args)),
    output: output,
    state: state
  };
}

function firstTextLine(text) {
  const value = String(text || '');
  const newline = value.indexOf('\n');
  return newline === -1 ? value : value.slice(0, newline);
}

function formatElapsedDuration(seconds) {
  const value = Number(seconds) || 0;
  if (value < 60) return value.toFixed(1) + 's';
  const totalSeconds = Math.floor(value);
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = totalSeconds % 60;
  return minutes + '分' + String(remainingSeconds).padStart(2, '0') + '秒';
}

function latestTextLine(text) {
  const value = String(text || '').trimEnd();
  const newline = value.lastIndexOf('\n');
  return newline === -1 ? value : value.slice(newline + 1);
}

// ═══════════════════════════════════════════
// P1: 错误卡片
// ═══════════════════════════════════════════
function renderErrorCard(sess) {
  const card = el('div', { class: 'error-card' });
  card.appendChild(el('div', { class: 'error-card-icon' }, '⚠'));
  const info = el('div', { class: 'error-card-info' });
  info.appendChild(el('div', { class: 'error-card-title' }, '请求失败'));
  info.appendChild(el('div', { class: 'error-card-msg' }, sess.error || '未知错误'));
  card.appendChild(info);
  card.appendChild(el('button', {
    class: 'btn btn-secondary error-card-retry',
    onclick: function() {
      sess.error = null;
      const lastUserMsg = [...sess.messages].reverse().find(m => m.role === 'user');
      if (lastUserMsg) {
        const idx = sess.messages.indexOf(lastUserMsg);
        sess.messages = sess.messages.slice(0, idx + 1);
        sendMessage(lastUserMsg.content);
      } else {
        render();
      }
    }
  }, '重试'));
  return card;
}

// ═══════════════════════════════════════════
// P0: 系统消息渲染
// ═══════════════════════════════════════════
function renderSystemMessage(m) {
  const card = el('div', { class: 'sys-msg' });
  card.appendChild(el('span', { class: 'sys-msg-icon' }, m.icon || 'ℹ'));
  card.appendChild(el('span', { class: 'sys-msg-text' }, m.content));
  return card;
}

// ═══════════════════════════════════════════
// P0: 消息编辑
// ═══════════════════════════════════════════
function startEditMessage(m) {
  m.editing = true;
  render();
}

function renderEditMessage(m) {
  const msgEl = el('div', { class: 'msg user' });
  const bubble = el('div', { class: 'msg-bubble' });
  const textarea = el('textarea', { class: 'msg-edit-textarea', rows: '3' }, m.content);
  bubble.appendChild(textarea);
  const actions = el('div', { class: 'msg-edit-actions' });
  actions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { m.editing = false; render(); } }, '取消'));
  actions.appendChild(el('button', { class: 'btn btn-primary', onclick: function() {
    const newText = textarea.value.trim();
    if (!newText || newText === m.content) { m.editing = false; render(); return; }
    m.editing = false;
    m.content = newText;
    // 重新发送
    const sess = getCurrentSession();
    if (!sess) return;
    // 删除此消息之后的所有消息
    const idx = sess.messages.indexOf(m);
    sess.messages = sess.messages.slice(0, idx + 1);
    // 移除这条用户消息，重新发送
    sess.messages.pop();
    sendMessage(newText);
  } }, '重新发送'));
  bubble.appendChild(actions);
  msgEl.appendChild(bubble);
  return msgEl;
}

function parseMessageContent(content, streaming, isUser) {
  if (!content) return '';
  if (isUser) {
    const div = document.createElement('div');
    div.textContent = content;
    return div.innerHTML.replace(/\n/g, '<br>');
  }

  let processed = content;

  // 提取 think/thinking 块
  const thinkRegex = /<(?:think|thinking)>([\s\S]*?)<\/(?:think|thinking)>/g;
  let m;
  while ((m = thinkRegex.exec(content)) !== null) {
    processed = processed.replace(m[0], '<div class="think-block"><div class="think-block-header"><span class="think-block-icon">🧠</span> 思考过程 <span class="think-block-toggle">▸</span></div><div class="think-block-body">' + escapeHtml(m[1].trim()) + '</div></div>');
  }

  const contextRegex = /<context>([\s\S]*?)<\/context>/g;
  while ((m = contextRegex.exec(content)) !== null) {
    processed = processed.replace(m[0], '<div class="collapsible"><div class="collapsible-header"><span class="collapsible-icon">▶</span> 上下文</div><div class="collapsible-body">' + escapeHtml(m[1].trim()) + '</div></div>');
  }

  if (streaming && processed.length < 50) {
    // 极短内容直接输出避免 marked 解析开销
    const div = document.createElement('div');
    div.textContent = processed;
    return div.innerHTML.replace(/\n/g, '<br>');
  }

  // 容错：中性化未闭合的加粗标记，避免模型偶发残缺输出导致 `**` 裸露。
  // 统计未转义的 `**` 个数，若为奇数说明存在未配对，逐个转义为字面量。
  processed = neutralizeUnclosedBold(processed);

  try {
    const html = marked.parse(processed);
    // 使用 DOMPurify 清洗 HTML，防止 XSS
    if (typeof DOMPurify !== 'undefined') {
      return DOMPurify.sanitize(html, { ADD_ATTR: ['class'], ADD_TAGS: ['div', 'span'] });
    }
    return html;
  } catch (e) {
    const div = document.createElement('div');
    div.textContent = processed;
    return div.innerHTML;
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function renderAssistantContent(message, streaming) {
  if (Array.isArray(message.blocks) && message.blocks.length > 0) {
    return message.blocks.map(function(block) {
      if (block.kind === 'reasoning' && block.text) {
        return '<details class="think-block"><summary class="think-block-header">'
          + '<span class="think-block-icon">🧠</span> Think'
          + '<span class="think-block-sep" aria-hidden="true"></span>'
          + '<span class="think-block-summary">' + escapeHtml(firstTextLine(block.text)) + '</span>'
          + '<span class="think-block-toggle">▸</span></summary>'
          + '<div class="think-block-body">' + escapeHtml(block.text) + '</div></details>';
      }
      if (block.kind === 'text') return parseMessageContent(block.text, streaming, false);
      return '';
    }).join('');
  }
  if (message.reasoning) {
    return '<details class="think-block streaming"'
      + (streaming ? '' : ' open')
      + '><summary class="think-block-header"><span class="think-block-icon">🧠</span> Think'
      + '<span class="think-block-sep" aria-hidden="true"></span>'
      + '<span class="think-block-summary">' + escapeHtml(latestTextLine(message.reasoning)) + '</span>'
      + '<span class="think-block-toggle">▸</span></summary>'
      + '<div class="think-block-body">' + escapeHtml(message.reasoning) + '</div></details>';
  }
  return parseMessageContent(message.content || '', streaming, message.role === 'user');
}

// ═══════════════════════════════════════════
// P1: 工件系统 — 路径卡片 + 预览弹层 + ECharts 块渲染
// 对齐桌面端 InlineFileCards / FilePreview / EChartBlock 的轻量网页版
// ═══════════════════════════════════════════

const ARTIFACT_EXT_ICONS = {
  md: '📝', markdown: '📝', html: '🌐', htm: '🌐', docx: '📄', xlsx: '📊', pdf: '📕',
  png: '🖼', jpg: '🖼', jpeg: '🖼', gif: '🖼', webp: '🖼', svg: '🖼', bmp: '🖼', ico: '🖼',
  drawio: '📐', xml: '🧩', json: '🧩', txt: '📃', csv: '📊', log: '📃',
  java: '☕', js: '📜', ts: '📜', tsx: '📜', jsx: '📜', py: '🐍', go: '🐹', rs: '🦀',
  sh: '⚙', sql: '🗄', yaml: '⚙', yml: '⚙', css: '🎨', properties: '⚙',
};

// 从消息正文提取服务端绝对文件路径（仅接受工作区内可预览的扩展名）
function extractArtifactPaths(text) {
  if (!text || text.indexOf('/') === -1) return [];
  const seen = {}; const out = [];
  const re = /(?:^|[\s`'"（(<【\[*>_\-：:，,；;！!？?）)】\]])(\/[^\s`'"<>)\]);，。、】\]]+?\.[A-Za-z0-9]{1,8})(?=$|[\s`'"<>)\]);，。、】\]]|(?![-_A-Za-z0-9.\u4e00-\u9fff]))/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const p = m[1];
    if (seen[p] || p.length > 400) continue;
    seen[p] = 1;
    const ext = (p.split('.').pop() || '').toLowerCase();
    if (!ARTIFACT_EXT_ICONS[ext]) continue;
    out.push({ path: p, name: p.split('/').pop(), ext: ext });
    if (out.length >= 8) break;
  }
  return out;
}

function workspaceFileUrl(path, download) {
  return FILE_API + '?path=' + encodeURIComponent(path) + (download ? '&download=1' : '');
}

// 消息尾部工件卡片区（无路径时返回 null）
function renderArtifactCards(m) {
  const files = extractArtifactPaths(m.content || '');
  if (files.length === 0) return null;
  const wrap = el('div', { class: 'artifact-cards' });
  wrap.appendChild(el('div', { class: 'artifact-cards-label' }, '📎 工件 ' + files.length));
  for (const f of files) {
    const card = el('div', { class: 'artifact-card' });
    card.appendChild(el('span', { class: 'artifact-card-icon' }, ARTIFACT_EXT_ICONS[f.ext] || '📄'));
    card.appendChild(el('div', { class: 'artifact-card-info' },
      el('div', { class: 'artifact-card-name', title: f.path }, f.name),
      el('div', { class: 'artifact-card-path', title: f.path }, f.path)));
    const actions = el('div', { class: 'artifact-card-actions' });
    actions.appendChild(el('button', { class: 'artifact-card-btn', onclick: function() { openArtifactPreview(f.path); } }, '预览'));
    actions.appendChild(el('a', { class: 'artifact-card-btn', href: workspaceFileUrl(f.path, true), download: f.name }, '下载'));
    card.appendChild(actions);
    wrap.appendChild(card);
  }
  return wrap;
}

// ── 预览（右侧内嵌面板，见 renderSidePanel 的 preview 分支）──────────────
function openArtifactPreview(path) {
  // 右侧内嵌预览（不再用居中弹窗，避免遮挡对话）
  const name = path.split('/').pop();
  state.previewFile = { path: path, name: name };
  state.activePanel = 'preview';
  // 局部更新右侧面板，不做全量 render() —— 避免对话区整体重建导致内容闪烁
  updateSidePanel();
}
