// ═══════════════════════════════════════════
// P1: 审批
// ═══════════════════════════════════════════
/**
 * 当前主聊天会话可展示的待审批集合。
 * 审批按 sessionId 归属到具体会话：圈聊（collab-<conversationId> 或绑定 agentId）等
 * 其他会话的审批不在主视图弹出，避免「刷新首页冒出别的会话的审批卡」。
 */
function sessionPendingApprovals() {
  const current = getCurrentSession();
  const ids = [];
  if (current) {
    if (current.sessionId) ids.push(current.sessionId);
    if (current.agentId) ids.push(current.agentId);
  }
  if (state.currentSessionId) ids.push(state.currentSessionId);
  return state.pendingApprovals.filter(function(a) {
    if (!a.sessionId) return true; // 老数据无归属：兜底展示
    return ids.indexOf(a.sessionId) >= 0;
  });
}

function renderApprovalBanner() {
  const banner = el('div', { class: 'approval-banner' });
  const approval = sessionPendingApprovals()[0];
  if (!approval) return banner;
  const command = approval.displayCommand
    || (approval.args && (approval.args.command || approval.args.path || approval.args.directory))
    || approval.toolName;
  banner.appendChild(el('div', { class: 'approval-info' },
    el('span', { class: 'approval-icon' }, '⚠️'),
    el('span', null,
      el('strong', null, '运行审批'),
      el('div', { class: 'approval-command' }, approval.toolName + ' · ' + command)
    )
  ));
  const actions = el('div', { class: 'approval-actions' });
  actions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { resolveRuntimeApproval(approval, 'DENY'); } }, '拒绝'));
  actions.appendChild(el('button', { class: 'btn btn-secondary', onclick: function() { resolveRuntimeApproval(approval, 'ALLOW_ONCE'); } }, '允许一次'));
  actions.appendChild(el('button', { class: 'btn btn-primary', onclick: function() { resolveRuntimeApproval(approval, 'ALLOW_SESSION'); } }, '本会话允许'));
  banner.appendChild(el('div', { class: 'approval-card' },
    el('div', { class: 'approval-head' },
      el('span', { class: 'approval-icon' }, '⚠️'),
      el('div', { class: 'approval-copy' },
        el('div', { class: 'approval-title-row' },
          el('strong', null, '运行审批'),
          el('span', { class: 'approval-tool' }, approval.toolName)
        ),
        el('div', { class: 'approval-command', title: command }, command)
      )
    ),
    actions
  ));
  return banner;
}

async function resolveRuntimeApproval(approval, verdict) {
  try {
    await apiRequest(APPROVAL_API + '/runtime/' + approval.approvalId + '/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verdict })
    });
    showToast(verdict === 'DENY' ? '已拒绝本次执行' : '已允许执行');
  } catch (e) {
    showToast('审批失败：' + e.message);
  }
  state.pendingApprovals = state.pendingApprovals.filter(a => a !== approval);
  render();
}

function startApprovalPolling(sess) {
  stopApprovalPolling(sess);
  sess.approvalPollTimer = setInterval(async function() {
    if (!sess.sending) {
      stopApprovalPolling(sess);
      return;
    }
    const before = state.pendingApprovals.length;
    await loadPendingApprovals();
    if (before !== state.pendingApprovals.length && state.currentSessionId === sess.agentId) {
      render();
    }
    // 运行期问答：agent 调 ask_user_question 挂起等待期间同样需要轮询，
    // 与审批共用流式期间的轮询计时器（700ms）
    await loadPendingQuestions();
  }, 700);
}

function stopApprovalPolling(sess) {
  if (sess && sess.approvalPollTimer) {
    clearInterval(sess.approvalPollTimer);
    sess.approvalPollTimer = null;
  }
}

// ═══════════════════════════════════════════
// 运行期问答（ask_user_question）
// 与桌面端 QuestionCard 同构：选项点选（单/多选）+ 自定义回答，
// 提交后 POST answer 唤醒挂起的 agent。
// ═══════════════════════════════════════════
async function loadPendingQuestions() {
  try {
    const data = await apiRequest(QUESTION_API + '/runtime/pending');
    const next = Array.isArray(data) ? data : [];
    const ids = next.map(q => q.questionId).join(',');
    const prevIds = state.pendingQuestions.map(q => q.questionId).join(',');
    state.pendingQuestions = next;
    // 挂起等待问答：给当前会话一个明确的阶段提示，避免「看起来卡住不动」
    const current = getCurrentSession();
    const relevantQ = current ? next.find(q => (q.agentId || '') === current.agentId) : null;
    if (relevantQ && current) current.currentStage = '等待你的回答 · ask_user_question';
    // 问题集合变化且与当前会话相关时才重渲染（question.agentId 对应会话 agentId）
    if (ids !== prevIds && next.length > 0 && state.currentSessionId) {
      if (relevantQ) render();
    }
  } catch (e) { /* ignore */ }
}

function questionUiFor(questionId) {
  if (!state.questionUi[questionId]) {
    state.questionUi[questionId] = { selected: {}, custom: {}, submitting: false };
  }
  return state.questionUi[questionId];
}

function toggleQuestionOption(questionId, itemId, label, multiSelect, btnEl) {
  const ui = questionUiFor(questionId);
  const existing = ui.selected[itemId] || [];
  if (!multiSelect) {
    ui.selected[itemId] = existing.includes(label) ? [] : [label];
  } else {
    ui.selected[itemId] = existing.includes(label)
      ? existing.filter(item => item !== label)
      : existing.concat([label]);
  }
  // 局部更新：避免整页 render() 把问答卡/正在输入的自定义框/审批弹窗重建清空。
  if (btnEl && btnEl.classList) {
    if (!multiSelect) {
      // 单选：清掉同组其他选项的 active
      const group = btnEl.closest('.question-options');
      if (group) group.querySelectorAll('.question-option').forEach(function(b) { b.classList.remove('active'); });
    }
    const nowActive = (ui.selected[itemId] || []).includes(label);
    btnEl.classList.toggle('active', nowActive);
  }
  // 仅更新提交按钮可用态
  const card = document.querySelector('.question-banner[data-question-id="' + questionId + '"]');
  if (card) {
    const question = (state.pendingQuestions || []).find(function(q) { return q.questionId === questionId; });
    const submitBtn = card.querySelector('.question-banner-actions .btn-primary');
    if (question && submitBtn) submitBtn.disabled = (ui.submitting || !questionAnswersReady(question)) ? true : false;
  }
}

function setQuestionCustom(questionId, itemId, value) {
  const ui = questionUiFor(questionId);
  ui.custom[itemId] = value;
  // 局部更新提交按钮可用态，不整页 render（避免打断正在输入的弹窗）
  const card = document.querySelector('.question-banner[data-question-id="' + questionId + '"]');
  if (card) {
    const question = (state.pendingQuestions || []).find(function(q) { return q.questionId === questionId; });
    const submitBtn = card.querySelector('.question-banner-actions .btn-primary');
    if (question && submitBtn) submitBtn.disabled = (ui.submitting || !questionAnswersReady(question)) ? true : false;
  }
}

function questionAnswersReady(question) {
  const ui = questionUiFor(question.questionId);
  for (const item of (question.questions || [])) {
    const chosen = ui.selected[item.id] || [];
    const text = (ui.custom[item.id] || '').trim();
    if (chosen.length === 0 && !text) return false;
  }
  return true;
}

function buildQuestionAnswers(question) {
  const ui = questionUiFor(question.questionId);
  const answers = [];
  for (const item of (question.questions || [])) {
    const chosen = ui.selected[item.id] || [];
    const text = (ui.custom[item.id] || '').trim();
    if (chosen.length === 0 && !text) return null;
    const entry = { id: item.id, selected: chosen };
    if (text) entry.custom = text;
    answers.push(entry);
  }
  return answers;
}

function renderQuestionCard(question) {
  const ui = questionUiFor(question.questionId);
  const card = el('div', { class: 'question-banner', 'data-question-id': question.questionId });
  card.appendChild(el('div', { class: 'question-banner-head' },
    el('span', { class: 'question-banner-icon' }, '💬'),
    el('span', null,
      el('strong', null, '智能体等待你的回答'),
      el('span', { class: 'question-banner-sub' }, '（ask_user_question）')
    )
  ));

  const list = el('div', { class: 'question-list' });
  for (const item of (question.questions || [])) {
    const itemEl = el('div', { class: 'question-item' });
    if (item.header) {
      itemEl.appendChild(el('div', { class: 'question-header' }, item.header));
    }
    itemEl.appendChild(el('div', { class: 'question-text' }, item.question));
    if (Array.isArray(item.options) && item.options.length > 0) {
      const optionsEl = el('div', { class: 'question-options' + (item.multiSelect ? ' multi' : '') });
      for (const option of item.options) {
        const active = (ui.selected[item.id] || []).includes(option.label);
        const btn = el('button', {
          class: 'question-option' + (active ? ' active' : ''),
          title: option.description || option.label,
          disabled: ui.submitting ? 'disabled' : null,
          onclick: function(e) { toggleQuestionOption(question.questionId, item.id, option.label, !!item.multiSelect, e.currentTarget); }
        },
          el('span', { class: 'question-option-label' }, option.label),
          option.description ? el('span', { class: 'question-option-desc' }, option.description) : null
        );
        optionsEl.appendChild(btn);
      }
      itemEl.appendChild(optionsEl);
    }
    const customInput = el('input', {
      class: 'question-custom',
      type: 'text',
      placeholder: '或输入自定义回答…',
      value: ui.custom[item.id] || '',
      disabled: ui.submitting ? 'disabled' : null,
      oninput: function(e) { setQuestionCustom(question.questionId, item.id, e.target.value); }
    });
    itemEl.appendChild(customInput);
    list.appendChild(itemEl);
  }
  card.appendChild(list);

  const actions = el('div', { class: 'question-banner-actions' });
  const ready = questionAnswersReady(question);
  actions.appendChild(el('button', {
    class: 'btn btn-primary',
    disabled: (ui.submitting || !ready) ? 'disabled' : null,
    onclick: function() { submitQuestionAnswer(question); }
  }, ui.submitting ? '提交中…' : '提交回答'));
  card.appendChild(actions);
  return card;
}

async function submitQuestionAnswer(question) {
  const answers = buildQuestionAnswers(question);
  if (!answers) return;
  const ui = questionUiFor(question.questionId);
  ui.submitting = true;
  render();
  try {
    await apiRequest(QUESTION_API + '/runtime/' + encodeURIComponent(question.questionId) + '/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers })
    });
    showToast('回答已提交');
  } catch (e) {
    showToast('提交回答失败：' + e.message);
  }
  ui.submitting = false;
  delete state.questionUi[question.questionId];
  state.pendingQuestions = state.pendingQuestions.filter(q => q.questionId !== question.questionId);
  render();
}

// ═══════════════════════════════════════════
// P1: 历史消息加载
// ═══════════════════════════════════════════
async function loadHistoryMessages(sess) {
  try {
    const data = await apiRequest(
      CONSOLE_API + '/sessions/' + encodeURIComponent(sess.sessionId) + '/messages'
    );
      if (Array.isArray(data) && data.length > 0) {
        sess.messages = data.map(function(m) {
          return {
            role: m.role,
            content: m.content || '',
            blocks: m.blocks,
            time: formatTime(m.occurredAt || new Date().toISOString()),
            streaming: false,
            meta: m.role === 'assistant' ? {
              time: m.occurredAt || new Date().toISOString(),
              duration: '-',
              firstToken: '-',
              tokens: estimateTokens(m.content || ''),
            } : null,
          };
        });
        saveSessionsToStorage();
        if (state.currentSessionId === sess.agentId) render();
        setTimeout(scrollToBottom, 50);
      }
  } catch (e) { /* ignore */ }
}

async function loadEarlierMessages(sess) {
  try {
    if (!sess.sessionId) {
      showToast('没有更多历史消息');
      return;
    }
    const data = await apiRequest(
      CONSOLE_API + '/sessions/' + encodeURIComponent(sess.sessionId) + '/messages'
    );
      if (Array.isArray(data) && data.length > 0) {
        sess.messages = [...data, ...sess.messages];
        render();
      } else {
        showToast('没有更多历史消息');
      }
  } catch (e) {
    showToast('加载历史失败');
  }
}

// ═══════════════════════════════════════════
// P2: 消息排队 + 插话
// ═══════════════════════════════════════════
function renderQueueDock(sess) {
  const dock = el('div', { class: 'queue-dock' });
  dock.appendChild(el('div', { class: 'queue-dock-header' },
    el('span', null, '排队消息 (' + sess.queue.length + ')'),
    el('button', { class: 'btn btn-secondary', style: 'font-size:10px;padding:2px 8px', onclick: function() { sess.queue = []; render(); } }, '清空')
  ));
  for (let i = 0; i < sess.queue.length; i++) {
    const qItem = sess.queue[i];
    const item = el('div', { class: 'queue-item' });
    item.appendChild(el('span', { class: 'queue-item-text' }, qItem.slice(0, 60)));
    const itemActions = el('div', { class: 'queue-item-actions' });
    // Steer: 发送所有排队消息
    itemActions.appendChild(el('button', { class: 'steer-btn', onclick: function() { steerQueue(sess); }, title: '插话发送全部排队消息' }, '↑'));
    // Remove
    itemActions.appendChild(el('button', { class: 'queue-item-remove', onclick: function() { sess.queue.splice(i, 1); render(); }, title: '移除' }, '×'));
    item.appendChild(itemActions);
    dock.appendChild(item);
  }
  return dock;
}

function steerQueue(sess) {
  if (!sess.queue || sess.queue.length === 0) return;
  const allMessages = sess.queue.join('\n\n');
  sess.queue = [];
  sendMessage(allMessages);
}

// ═══════════════════════════════════════════
// P2: 会话分支
// ═══════════════════════════════════════════
function branchConversation(fromMessage) {
  const sess = getCurrentSession();
  if (!sess) return;
  const newSess = new ChatSession('agent-' + Date.now());
  newSess.workspace = sess.workspace;
  newSess.title = sess.title + ' (分支)';
  if (fromMessage) {
    const idx = sess.messages.indexOf(fromMessage);
    newSess.messages = sess.messages.slice(0, idx + 1).map(m => ({ ...m, streaming: false, editing: false }));
  } else {
    newSess.messages = sess.messages.map(m => ({ ...m, streaming: false, editing: false }));
  }
  state.sessions.unshift(newSess);
  state.currentSessionId = newSess.agentId;
  render();
  showToast('已创建对话分支');
}

// ═══════════════════════════════════════════
// P2: 导出
// ═══════════════════════════════════════════
function exportSession(sess) {
  const data = {
    agentId: sess.agentId,
    title: sess.title,
    messages: sess.messages.map(m => ({ role: m.role, content: m.content, meta: m.meta })),
    stats: sess.stats,
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: 'conversation-' + sess.agentId + '-' + Date.now() + '.json' });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('对话已导出');
}

// ═══════════════════════════════════════════
// P2: 技能
// ═══════════════════════════════════════════
function showSkillsModal() {
  const existing = $('.modal-overlay');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal', style: 'width:500px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '技能列表'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });
  if (state.skills.length === 0) {
    body.appendChild(el('div', { class: 'empty' }, '暂无可用技能'));
  } else {
    for (const skill of state.skills) {
      const card = el('div', { class: 'skill-card' });
      card.appendChild(el('div', { class: 'skill-card-name' }, skill.name || skill.id));
      card.appendChild(el('div', { class: 'skill-card-desc' }, skill.description || ''));
      if (skill.triggers) {
        card.appendChild(el('div', { class: 'skill-card-triggers' }, '触发: ' + skill.triggers));
      }
      body.appendChild(card);
    }
  }
  modal.appendChild(body);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

// ═══════════════════════════════════════════
// P2: 反馈
// ═══════════════════════════════════════════
function showFeedbackModal(sess) {
  const existing = $('.modal-overlay');
  if (existing) existing.remove();
  const overlay = el('div', { class: 'modal-overlay', onclick: function(e) { if (e.target === overlay) overlay.remove(); } });
  const modal = el('div', { class: 'modal', style: 'width:400px' });
  const header = el('div', { class: 'modal-header' });
  header.appendChild(el('div', { class: 'modal-title' }, '提交反馈'));
  header.appendChild(el('button', { class: 'modal-close', onclick: function() { overlay.remove(); } }, '×'));
  modal.appendChild(header);
  const body = el('div', { class: 'modal-body' });
  const textarea = el('textarea', { class: 'form-input', rows: '4', placeholder: '输入你的反馈…', style: 'width:100%;resize:vertical' });
  body.appendChild(textarea);
  modal.appendChild(body);
  const footerEl = el('div', { class: 'modal-footer' });
  footerEl.appendChild(el('button', { class: 'btn btn-primary', onclick: function() {
    const text = textarea.value.trim();
    if (text) {
      showToast('反馈已提交，感谢！');
      overlay.remove();
    } else {
      showToast('请输入反馈内容');
    }
  } }, '提交'));
  modal.appendChild(footerEl);
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
}

// ═══════════════════════════════════════════
// P2: Agent 预设
// ═══════════════════════════════════════════
function applyAgentPreset(preset) {
  newChat();
  const sess = getCurrentSession();
  if (sess) {
    sess.title = preset.name;
    sess.systemPrompt = preset.systemPrompt;
    if (preset.model) {
      const matchedChannel = (state.availableModels || []).find(function(model) {
        return model.modelCode === preset.model;
      });
      if (matchedChannel && matchedChannel.channelCode) {
        state.currentChannel = matchedChannel.channelCode;
        localStorage.setItem('currentChannel', matchedChannel.channelCode);
      }
    }
  }
  render();
  showToast('已应用预设: ' + preset.name);
}

