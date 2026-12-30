// ═══════════════════════════════════════════
// 消息发送
// ═══════════════════════════════════════════
async function sendMessage(overrideText) {
  // overrideText may be a MouseEvent from onclick — coerce to string
  if (overrideText && typeof overrideText !== 'string') overrideText = undefined;
  let sess = getCurrentSession();
  if (!sess) {
    // Save input text before newChat() resets the DOM
    const savedText = overrideText || ($('#composer-input')?.value?.trim() || '');
    newChat();
    return sendMessage(savedText || undefined);
  }
  if (sess.sending) {
    // v11: 排队消息
    const text = overrideText || ($('#composer-input')?.value?.trim() || '');
    if (text) {
      sess.queue.push(text);
      const input = $('#composer-input');
      if (input) input.value = '';
      render();
      showToast('消息已排队');
    }
    return;
  }

  const input = $('#composer-input');
  let text = overrideText || (input?.value?.trim() || '');
  // 对齐桌面端：只添加了附件没写字时用默认引导文案
  if (!text && (sess.pendingAttachments || []).length > 0) {
    text = '请根据我添加的资源完成任务。';
  }
  if (!text) return;

  // v11: 斜杠命令
  if (text.startsWith('/') && !overrideText) {
    if (input) input.value = '';
    const handled = await executeSlashCommand(text, sess);
    if (handled) return;
  }

  if (input && !overrideText) input.value = '';
  if (input) autoResize({ target: input });

  // 设置标题
  if (sess.title === '新对话') {
    sess.title = text.slice(0, 30);
  }
  sess.lastMessage = text.slice(0, 40);

  // v11: 附件处理 — 附件仍在上传或有错误时阻止发送
  const pendingAtts = sess.pendingAttachments || [];
  if (pendingAtts.some(a => a.uploading)) {
    showToast('附件还在上传中，请稍候');
    return;
  }
  if (pendingAtts.some(a => a.error)) {
    showToast('附件上传失败，请先移除失败的附件');
    return;
  }
  const msgAttachments = pendingAtts;
  sess.pendingAttachments = [];

  sess.messages.push({ role: 'user', content: text, time: formatTime(new Date().toISOString()), attachments: msgAttachments });

  // 图片附件随本次请求发给后端（sendWithRetry 里读取 lastRequestAttachments）
  sess.lastRequestAttachments = msgAttachments;

  let assistantMsg = { role: 'assistant', content: '', streaming: true, meta: null };
  sess.messages.push(assistantMsg);

  // v28: 轨迹日志 — 记录用户输入
  trajPush(sess, 'user', text, { input: estimateTokens(text) });

  saveSessionsToStorage();

  sess.sending = true;
  sess.streaming = true;
  sess.error = null;
  sess.waitStartTime = Date.now();
  startWaitTimer(sess);
  render();

  const startTime = Date.now();
  let firstChunkTime = null;
  let fullContent = '';

  await sendWithRetry(sess, text, assistantMsg, startTime, firstChunkTime, fullContent, 0);

  // v11: 处理排队消息
  if (sess.queue && sess.queue.length > 0 && !sess.sending) {
    const nextMsg = sess.queue.shift();
    sendMessage(nextMsg);
  }
}

function startWaitTimer(sess) {
  stopWaitTimer(sess);
  sess.waitTimer = setInterval(function() {
    const el = $('#wait-text');
    if (el && sess.waitStartTime) {
      const elapsedSeconds = (Date.now() - sess.waitStartTime) / 1000;
      const elapsed = formatElapsedDuration(elapsedSeconds);
      el.textContent = elapsedSeconds > 15
        ? '正在思考… ' + elapsed + '（模型响应较慢，请稍候）'
        : '正在思考… ' + elapsed;
    }
  }, 100);
}

function stopWaitTimer(sess) {
  if (sess && sess.waitTimer) {
    clearInterval(sess.waitTimer);
    sess.waitTimer = null;
  }
}

// ═══════════════════════════════════════════
// SSE 请求 + 自动重试
// ═══════════════════════════════════════════
async function sendWithRetry(sess, text, assistantMsg, startTime, firstChunkTime, fullContent, retryCount) {
  try {
    const requestBody = { agentId: sess.agentId, message: text };
    if (state.currentWorkspace) requestBody.cwd = state.currentWorkspace;
    if (state.currentChannel) requestBody.channelCode = state.currentChannel;
    if (sess.approvalMode) requestBody.approvalMode = sess.approvalMode;
    // 推理级别（低/中/高）：跟随工具栏选择，本地记忆
    try {
      const effort = localStorage.getItem('reasoningEffort');
      if (effort) requestBody.reasoningEffort = effort;
    } catch (_) {}
    // 图片附件：随请求发送 data URL 列表，后端转 ImageBlock 供多模态模型识别
    const imgAttachments = (sess.lastRequestAttachments || []).filter(function(a) { return a.type === 'image' && a.url; });
    if (imgAttachments.length > 0) requestBody.images = imgAttachments.map(function(a) { return a.url; });
    // 文件附件：与桌面端资源模型对齐（<hidden-context>），把服务端绝对路径
    // 注入消息上下文，Agent 工具按路径读取（附件已在工作区 .my-harness-attachments/ 落盘）
    const pathAttachments = (sess.lastRequestAttachments || []).filter(function(a) { return a.path; });
    if (pathAttachments.length > 0) {
      const lines = pathAttachments.map(function(a) {
        const isImage = a.type === 'image';
        const multiModal = isImage ? '；图片已作为多模态附件提供，请先识别图片内容' : '';
        return '- 文件：' + a.name + ' (' + a.path + ')' + (a.mimeType ? '；类型：' + a.mimeType : '') + multiModal;
      });
      requestBody.message = text + '\n\n<hidden-context>\n[用户添加的资源]\n'
        + lines.join('\n')
        + '\n[重要] 上述文件已上传到当前工作区的 .my-harness-attachments/ 目录，请直接使用提供的绝对路径读取，不要猜测其他路径。\n</hidden-context>';
    }

    sess.abortController = new AbortController();
    const timeoutId = setTimeout(function() { sess.abortController.abort(); }, SSE_TIMEOUT_MS);

    const response = await fetch(API + '/stream', {
      method: 'POST',
      headers: (() => {
        const h = { 'Content-Type': 'application/json' };
        const apiKey = getApiKey();
        if (apiKey) h['X-API-Key'] = apiKey;
        return h;
      })(),
      body: JSON.stringify(requestBody),
      signal: sess.abortController.signal,
    });

    clearTimeout(timeoutId);
    startApprovalPolling(sess);

    if (!response.ok) {
      const errText = await response.text().catch(function() { return ''; });
      throw new Error(translateError('HTTP ' + response.status + ': ' + (errText || response.statusText)));
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let receivedChunks = false;
    // P0: 跨 reader.read() 持久化 eventType。
    // 修复：当 TCP 把 `event:chunk\n` 行切到上一个 read、而 `data:...` 行留在下一个 read 时，
    // 下个 read 顶部 `let eventType = ''` 会让 data 行失去对应的 event 类型，
    // 导致 chunk / done / error 等事件被静默丢弃，前端累积 fullContent 时丢字、最终渲染残缺。
    // 用 lastEventType 在 read 之间保留，只有见到新的 event: 行才覆盖。
    let lastEventType = '';

    while (true) {
      const result = await reader.read();
      if (result.done) break;

      buffer += decoder.decode(result.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      // P0: 用上次的 eventType 兜底（仅当本次 read 内没出现新的 event: 行才用）。
      // 这里不能直接覆盖 lastEventType — 让下面的 for 循环见到 event: 行再更新。
      let eventType = lastEventType;
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
          // P0: 同步到 lastEventType，让跨 read 的 data 行也能找到正确的类型
          lastEventType = eventType;
        } else if (line.startsWith('data:')) {
          const dataStr = line.slice(5).trim();
          if (!dataStr) continue;

          try {
            const data = JSON.parse(dataStr);

            if (eventType === 'meta') {
              sess.currentStage = '连接模型';
              // v28: 轨迹日志 — 记录请求参数
              trajPush(sess, 'system', '请求: channel=' + (state.currentChannel || 'active') + ', agentId=' + (data.agentId || sess.agentId) + (state.currentWorkspace ? ', workspace=' + state.currentWorkspace : ''), {});
            } else if (eventType === 'chunk') {
              receivedChunks = true;
              stopWaitTimer(sess);
              sess.currentStage = '生成回复';
              if (firstChunkTime === null) firstChunkTime = Date.now();
              var deltaText = data.content || '';
              // 向后兼容旧的字符串标记方式（\u0001TOOL_CALL:xxx\u0001）
              if (deltaText.indexOf('\u0001TOOL_CALL:') === 0) {
                var oldToolName = deltaText.replace(/^\u0001TOOL_CALL:/, '').replace(/\u0001$/, '');
                finishAssistantMessage(sess, assistantMsg, fullContent);
                insertToolCard(sess, { toolName: oldToolName, args: {}, status: 'running' });
                assistantMsg = newStreamingAssistant();
                fullContent = '';
              } else {
                fullContent += deltaText;
                assistantMsg.content = fullContent;
                if (assistantMsg.blocks && assistantMsg.blocks.length > 0) {
                  var textBlock = assistantMsg.blocks[assistantMsg.blocks.length - 1];
                  if (textBlock.kind !== 'text') {
                    textBlock = { kind: 'text', text: '' };
                    assistantMsg.blocks.push(textBlock);
                  }
                  textBlock.text = fullContent;
                }
                if (state.currentSessionId === sess.agentId) {
                  updateStreamingMessage(assistantMsg);
                }
              }
            } else if (eventType === 'reasoning') {
              receivedChunks = true;
              stopWaitTimer(sess);
              sess.currentStage = '思考中';
              const reasoningText = data.content || '';
              assistantMsg.reasoning = (assistantMsg.reasoning || '') + reasoningText;
              if (!assistantMsg.blocks) assistantMsg.blocks = [];
              var reasoningBlock = assistantMsg.blocks[assistantMsg.blocks.length - 1];
              if (!reasoningBlock || reasoningBlock.kind !== 'reasoning') {
                reasoningBlock = { kind: 'reasoning', text: '' };
                assistantMsg.blocks.push(reasoningBlock);
              }
              reasoningBlock.text = assistantMsg.reasoning;
              if (state.currentSessionId === sess.agentId) updateStreamingMessage(assistantMsg);
            } else if (eventType === 'step_break') {
              // 工具调用事件（独立 SSE 事件）。
              // 完成当前 assistant 消息 → 插入工具卡片 → 创建新的 streaming 消息
              receivedChunks = true;
              stopWaitTimer(sess);
              sess.currentStage = '执行工具 · ' + (data.toolName || 'unknown');
              if (firstChunkTime === null) firstChunkTime = Date.now();
              // v29: 轨迹 — 记录刚结束的中间 assistant 步骤文本
              if (fullContent) {
                trajPush(sess, 'message', fullContent, {
                  duration: firstChunkTime ? ((Date.now() - firstChunkTime) / 1000).toFixed(1) + 's' : null,
                  tokens: estimateTokens(fullContent),
                  output: estimateTokens(fullContent),
                  t0: firstChunkTime || startTime,
                  t1: Date.now(),
                  status: 'step',
                });
              }
              // v29: 轨迹 — 记录工具调用（running，done 时回填结果）
              trajPush(sess, 'tool', '', {
                toolName: data.toolName || 'unknown',
                status: 'running',
                t0: Date.now(),
              });
              finishAssistantMessage(sess, assistantMsg, fullContent);
              insertToolCard(sess, { toolName: data.toolName, args: data.args, status: data.status || 'running' });
              assistantMsg = newStreamingAssistant();
              // P1: 关键修复 — 把新 assistant 消息 push 到 sess.messages，
              // 否则后续 chunks 走 updateStreamingMessage() 时会命中 DOM 里
              // 上一轮的旧 assistant 气泡，导致第二轮正文覆盖第一轮气泡、
              // 且第二轮气泡根本没被 render() 创建出来。
              sess.messages.push(assistantMsg);
              fullContent = '';
              // P1: 重置 updateStreamingMessage 的缓存，避免旧值干扰新消息的流式更新
              updateStreamingMessage._lastHtml = null;
              updateStreamingMessage._lastTime = null;
              if (state.currentSessionId === sess.agentId) render();
            } else if (eventType === 'tool_result') {
              receivedChunks = true;
              stopWaitTimer(sess);
              const toolMsg = sess.messages.find(function(m) {
                return m.role === 'tool' && (m.callId || '') === (data.callId || '');
              });
              if (toolMsg) {
                toolMsg.expanded = false;
                toolMsg.result = data.result;
                toolMsg.status = data.status || 'success';
                toolMsg.duration = data.durationMs != null
                  ? (data.durationMs / 1000).toFixed(1) + 's'
                  : toolMsg.duration;
              }
              sess.currentStage = (data.status === 'error' ? '工具失败 · ' : '工具完成 · ')
                + (data.toolName || 'unknown');
              if (state.currentSessionId === sess.agentId) render();
            } else if (eventType === 'finish') {
              receivedChunks = true;
              stopWaitTimer(sess);
              stopApprovalPolling(sess);
              sess.currentStage = null;
              assistantMsg.streaming = false;
              stopStreamReveal(assistantMsg);
              if (fullContent) assistantMsg.content = fullContent;
              const finishTime = Date.now();
              const finishDuration = finishTime - startTime;
              const finishFirstToken = firstChunkTime ? firstChunkTime - startTime : 0;
              assistantMsg.meta = {
                time: new Date().toISOString(),
                duration: (finishDuration / 1000).toFixed(1) + 's',
                firstToken: finishFirstToken > 0 ? (finishFirstToken / 1000).toFixed(1) + 's' : '-',
                tokens: estimateTokens(fullContent),
              };
              sess.stats.turns++;
              sess.stats.steps++;
              sess.stats.llmTimeMs += finishDuration;
              sess.stats.firstTokenMs += finishFirstToken;
              sess.stats.outputTokens += estimateTokens(fullContent);
              sess.stats.inputTokens += estimateTokens(text);
              sess.sending = false;
              sess.streaming = false;
              sess.abortController = null;
              if (state.currentSessionId === sess.agentId) {
                updateStreamingMessage._lastHtml = null;
                render();
                updateSidebarStatus();
              } else {
                // P1: 后台会话完成 → 累计未读并刷新侧边栏
                noteBackgroundActivity(sess);
              }
              await sleep(0);
            } else if (eventType === 'done') {
              receivedChunks = true;
              stopWaitTimer(sess);
              stopApprovalPolling(sess);
              sess.currentStage = null;
              // done 事件：优先用 extractAssistantTextFromDone 提取，若为空则保留 chunk 累积的内容
              const extracted = extractAssistantTextFromDone(data);
              if (extracted) fullContent = extracted;
              assistantMsg.content = fullContent;

              // v30: 记录后端 sessionId，用于历史会话消息回查
              if (data.sessionId && !sess.sessionId) {
                sess.sessionId = data.sessionId;
                saveSessionsToStorage();
              }

              // Auto-fallback: if LLM call failed and we haven't already fallen back, retry with default model
              const fallbackChannel = getPreferredChannel();
              if (fullContent && fullContent.indexOf('LLM 调用失败') !== -1 && retryCount < MAX_RETRIES && state.currentChannel !== fallbackChannel) {
                showToast('模型渠道 ' + state.currentChannel + ' 不可用，自动切换到 ' + fallbackChannel);
                state.currentChannel = fallbackChannel;
                localStorage.setItem('currentChannel', fallbackChannel);
                await sleep(RETRY_DELAY_MS);
                return sendWithRetry(sess, text, assistantMsg, startTime, firstChunkTime, '', retryCount + 1);
              }

              const endTime = Date.now();
              const duration = endTime - startTime;
              const firstToken = firstChunkTime ? firstChunkTime - startTime : 0;

              assistantMsg.streaming = false;
              stopStreamReveal(assistantMsg);
              assistantMsg.meta = {
                time: new Date().toISOString(),
                duration: (duration / 1000).toFixed(1) + 's',
                firstToken: firstToken > 0 ? (firstToken / 1000).toFixed(1) + 's' : '-',
                tokens: estimateTokens(fullContent),
              };

              if (!assistantMsg.meta) {
                sess.stats.turns++;
                sess.stats.steps++;
                sess.stats.llmTimeMs += duration;
                sess.stats.firstTokenMs += firstToken;
                sess.stats.outputTokens += estimateTokens(fullContent);
                sess.stats.inputTokens += estimateTokens(text);
              }

              // v28: 轨迹日志 — 记录模型回复（v29: 带精确 t0/t1 驱动时间线）
              trajPush(sess, 'message', fullContent, {
                duration: (duration / 1000).toFixed(1) + 's',
                tokens: estimateTokens(fullContent),
                output: estimateTokens(fullContent),
                input: estimateTokens(text),
                status: data.status || 'completed',
                t0: startTime,
                t1: endTime,
              });

              sess.sending = false;
              sess.streaming = false;
              sess.abortController = null;

              // 立即释放输入区，避免收尾数据处理阻塞停止按钮。
              if (state.currentSessionId === sess.agentId) {
                updateStreamingMessage._lastHtml = null;
                render();
                updateSidebarStatus();
              } else {
                // P1: 后台会话完成 → 累计未读并刷新侧边栏
                noteBackgroundActivity(sess);
              }

              await sleep(0);

              // v11: 解析 done 中的工具调用、计划等信息
              if (data.messages) {
                parseDoneExtras(sess, data);
                // 从 done 事件构建轨迹
                buildTrajectoryFromDone(sess, data);
                // v29: 回填 running 状态工具条目的结果/耗时
                trajSettleTools(sess, data.messages);
              }
              saveSessionsToStorage();

              // D-10 瘦身适配：服务端 done.messages 只含「当前回合」（自最后一条
              // user 起）+ messageCount 供对账，不再携带全量历史。
              // 因此只重建当前回合段，历史部分保留在 sess.messages 中。
              if (data.messages && Array.isArray(data.messages) && data.messages.length > 0) {
                var rebuilt = [];
                var userKept = false;
                var assistantCount = 0;
                for (var di = 0; di < data.messages.length; di++) {
                  var dm = data.messages[di];
                  if (dm.role === 'user') {
                    if (!userKept) {
                      // 复用本地已有的 user 消息对象（保留附件缩略图等本地元数据）
                      var turnStart = -1;
                      for (var mi = sess.messages.length - 1; mi >= 0; mi--) {
                        if (sess.messages[mi].role === 'user') { turnStart = mi; break; }
                      }
                      if (turnStart >= 0) rebuilt.push(sess.messages[turnStart]);
                      else rebuilt.push({ role: 'user', content: dm.content || '', time: formatTime(new Date().toISOString()) });
                      userKept = true;
                    }
                  } else if (dm.role === 'assistant') {
                    var aText = '';
                    if (typeof dm.content === 'string') aText = dm.content;
                    else if (Array.isArray(dm.content)) {
                      for (var ci = 0; ci < dm.content.length; ci++) {
                        if (dm.content[ci] && dm.content[ci].type === 'text') aText += dm.content[ci].text || '';
                      }
                    }
                    assistantCount++;
                    var isLast = di === data.messages.length - 1;
                    var assistantModel = {
                      role: 'assistant',
                      content: aText,
                      blocks: dm.blocks,
                      streaming: false,
                      // 每个 step 用自己的 meta：只把最后一条设完整 meta，
                      // 其他条至少有 time 字段保证渲染可见。
                      meta: isLast ? assistantMsg.meta : {
                        time: new Date().toISOString(),
                        duration: '-',
                        firstToken: '-',
                        tokens: estimateTokens(aText),
                      },
                      time: formatTime(new Date().toISOString()),
                    };
                    if (!Array.isArray(assistantModel.blocks) || assistantModel.blocks.length === 0) {
                      assistantModel.blocks = aText ? [{ kind: 'text', text: aText }] : [];
                    }
                    rebuilt.push(assistantModel);
                  } else if (dm.role === 'tool') {
                    rebuilt.push({
                      role: 'tool',
                      toolName: dm.toolName || 'unknown',
                      callId: dm.callId,
                      args: dm.args,
                      result: dm.result,
                      status: dm.status || 'success',
                      expanded: false,
                    });
                  }
                }
                // If the last assistant message from done has empty content
                // but we accumulated chunks, fall back to fullContent.
                if (rebuilt.length > 0) {
                  var lastRebuilt = rebuilt[rebuilt.length - 1];
                  if (lastRebuilt.role === 'assistant' && (!lastRebuilt.content || lastRebuilt.content === '')) {
                    lastRebuilt.content = fullContent;
                  }
                }
                // 截断本地当前回合（最后一条 user 起），拼接服务端权威回合内容
                var cutIndex = -1;
                for (var mi2 = sess.messages.length - 1; mi2 >= 0; mi2--) {
                  if (sess.messages[mi2].role === 'user') { cutIndex = mi2; break; }
                }
                var head = cutIndex >= 0 ? sess.messages.slice(0, cutIndex) : sess.messages.slice();
                sess.messages = head.concat(rebuilt);

                // 对账兜底：服务端 messageCount 为会话消息总数。本地明显偏少
                // （如中途刷新过页面）时拉取权威历史补齐，一次性执行防循环。
                if (sess.sessionId && typeof data.messageCount === 'number' && data.messageCount > 0
                    && !sess.historyReconciled && sess.messages.length + 2 < data.messageCount) {
                  sess.historyReconciled = true;
                  trajPush(sess, 'info', '检测到本地历史缺失（服务端 ' + data.messageCount + ' 条），自动补齐…', {});
                  loadHistoryMessages(sess);
                }
              } else {
                assistantMsg.streaming = false;
                stopStreamReveal(assistantMsg);
              }

              if (state.currentSessionId === sess.agentId) {
                // Full re-render to ensure all messages (including
                // intermediate assistant steps and tool calls) are shown.
                updateStreamingMessage._lastHtml = null;
                render();
                // 更新侧边栏状态（发送按钮等）
                updateSidebarStatus();
              } else {
                // P1: 后台会话完成 → 累计未读并刷新侧边栏
                noteBackgroundActivity(sess);
              }
            } else if (eventType === 'error') {
              receivedChunks = true;
              stopWaitTimer(sess);
              const errMsg = translateError(data.message || data.error || 'SSE error');
              if (!fullContent && retryCount < MAX_RETRIES) {
                showRetryNotice(retryCount + 1);
                await sleep(RETRY_DELAY_MS);
                return sendWithRetry(sess, text, assistantMsg, startTime, firstChunkTime, fullContent, retryCount + 1);
              }
              // v28: 轨迹日志 — 记录错误
              trajPush(sess, 'error', errMsg, { error: errMsg });
              throw new Error(errMsg);
            } else if (eventType === 'plan') {
              // v11: 计划更新
              sess.plan = data.plan || sess.plan;
              if (state.currentSessionId === sess.agentId && state.activePanel === 'plan') render();
            } else if (eventType === 'goal') {
              sess.goal = data.goal || sess.goal;
              if (state.currentSessionId === sess.agentId && state.activePanel === 'goal') render();
            } else if (eventType === 'todo') {
              sess.todos = data.todos || sess.todos;
              if (state.currentSessionId === sess.agentId && state.activePanel === 'todos') render();
            } else if (eventType === 'subagent') {
              const sa = data.subagent;
              if (sa) {
                const existing = sess.subagents.find(s => s.id === sa.id);
                if (existing) Object.assign(existing, sa);
                else sess.subagents.push(sa);
                if (state.currentSessionId === sess.agentId && state.activePanel === 'subagents') render();
              }
            } else if (eventType === 'job') {
              const job = data.job;
              if (job) {
                const existing = sess.jobs.find(j => j.id === job.id);
                if (existing) Object.assign(existing, job);
                else sess.jobs.push(job);
                if (state.currentSessionId === sess.agentId && state.activePanel === 'jobs') render();
              }
            } else if (eventType === 'deliverable') {
              const d = data.deliverable;
              if (d) sess.deliverables.push(d);
              if (state.currentSessionId === sess.agentId && state.activePanel === 'deliverables') render();
            } else if (eventType === 'trajectory') {
              if (data.node) sess.trajectory.push(data.node);
              if (state.currentSessionId === sess.agentId && state.activePanel === 'trajectory') render();
            } else if (eventType === 'compaction') {
              sess.compactionInfo = data;
              // P1: 局部更新 compaction 信息，不全量 render
              if (state.currentSessionId === sess.agentId) {
                const compactionEl = $('.compaction-info');
                if (compactionEl) {
                  compactionEl.textContent = (data.status || '') + (data.saved ? ' 节省 ' + data.saved + ' 条' : '');
                } else {
                  render();
                }
              }
            }
          } catch (parseErr) {
            if (parseErr.message && parseErr.message.includes('retry')) return;
          }
          eventType = '';
        }
      }
    }

    if (!receivedChunks && !fullContent && retryCount < MAX_RETRIES) {
      stopWaitTimer(sess);
      showRetryNotice(retryCount + 1);
      await sleep(RETRY_DELAY_MS);
      return sendWithRetry(sess, text, assistantMsg, startTime, firstChunkTime, fullContent, retryCount + 1);
    }

    if (assistantMsg.streaming) {
      stopWaitTimer(sess);
      const endTime = Date.now();
      assistantMsg.streaming = false;
      await waitForStreamReveal(assistantMsg);
      assistantMsg.meta = {
        time: new Date().toISOString(),
        duration: ((endTime - startTime) / 1000).toFixed(1) + 's',
        firstToken: firstChunkTime ? ((firstChunkTime - startTime) / 1000).toFixed(1) + 's' : '-',
        tokens: estimateTokens(fullContent),
      };
      sess.stats.turns++;
      sess.stats.steps++;
      sess.stats.llmTimeMs += (endTime - startTime);
      sess.stats.outputTokens += estimateTokens(fullContent);
      sess.stats.inputTokens += estimateTokens(text);
      sess.sending = false;
      sess.streaming = false;
      sess.abortController = null;
      if (state.currentSessionId === sess.agentId) render();
      else noteBackgroundActivity(sess);
    }
  } catch (e) {
    stopWaitTimer(sess);
    if (e.name === 'AbortError') {
      if (!fullContent && retryCount < MAX_RETRIES) {
        showRetryNotice(retryCount + 1);
        await sleep(RETRY_DELAY_MS);
        return sendWithRetry(sess, text, assistantMsg, startTime, firstChunkTime, fullContent, retryCount + 1);
      }
      assistantMsg.streaming = false;
      await waitForStreamReveal(assistantMsg);
      assistantMsg.meta = {
        time: new Date().toISOString(),
        duration: ((Date.now() - startTime) / 1000).toFixed(1) + 's',
        firstToken: '-', tokens: estimateTokens(fullContent),
      };
    } else {
      if (!fullContent && retryCount < MAX_RETRIES) {
        showRetryNotice(retryCount + 1);
        await sleep(RETRY_DELAY_MS);
        return sendWithRetry(sess, text, assistantMsg, startTime, firstChunkTime, fullContent, retryCount + 1);
      }
      sess.error = translateError(e.message || '请求失败');
      if (!fullContent) {
        sess.messages = sess.messages.filter(function(m) { return m !== assistantMsg; });
      } else {
        assistantMsg.streaming = false;
        await waitForStreamReveal(assistantMsg);
      }
    }
    sess.sending = false;
    sess.streaming = false;
    sess.abortController = null;
      if (state.currentSessionId === sess.agentId) render();
      else noteBackgroundActivity(sess);
  } finally {
    // 仅在非重试场景下清理（重试时递归调用会自行处理）
    if (!retryCount) {
      sess.sending = false;
      sess.streaming = false;
      sess.abortController = null;
      stopWaitTimer(sess);
      stopApprovalPolling(sess);
      if (state.currentSessionId === sess.agentId) {
        render();
        if ($('#composer-input')) $('#composer-input').focus();
      }
      // v11: 处理排队消息
      if (sess.queue && sess.queue.length > 0) {
        const nextMsg = sess.queue.shift();
        sendMessage(nextMsg);
      }
    }
  }
}

// v11: 解析 done 事件中的额外信息
function parseDoneExtras(sess, data) {
  for (const msg of data.messages || []) {
    if (msg.role === 'tool' && msg.toolName) {
      // 工具调用记录
      const toolMsg = {
        role: 'tool',
        toolName: msg.toolName,
        args: msg.args,
        result: msg.result,
        status: msg.status || 'success',
        duration: msg.duration,
      };
      // 插入到 assistant 消息之前
      const lastIdx = sess.messages.length - 1;
      sess.messages.splice(lastIdx, 0, toolMsg);
    }
  }
}

// v11: 从 done 事件构建轨迹
function buildTrajectoryFromDone(sess, data) {
  if (!data.messages || !Array.isArray(data.messages)) return;
  sess.trajectory = sess.trajectory || [];
  for (const msg of data.messages) {
    if (msg.role === 'user') {
      sess.trajectory.push({ type: 'user', text: (msg.content || '').slice(0, 120), depth: 0 });
    } else if (msg.role === 'assistant') {
      const text = typeof msg.content === 'string' ? msg.content : (Array.isArray(msg.content) ? msg.content.map(c => c.text || '').join('') : '');
      sess.trajectory.push({ type: 'llm', text: text.slice(0, 200), depth: 0 });
    } else if (msg.role === 'tool') {
      sess.trajectory.push({ type: 'tool', text: msg.toolName || 'tool-call', depth: 1 });
    }
  }
}

// v11: 处理工具调用事件 — P1: 避免全量 render
function handleToolCallEvent(sess, data) {
  const toolMsg = {
    role: 'tool',
    toolName: data.toolName || 'unknown',
    args: data.args,
    status: data.status || 'running',
    expanded: false,
  };
  // 插入到最后的 assistant 消息之前
  const lastIdx = sess.messages.length - 1;
  if (lastIdx >= 0 && sess.messages[lastIdx].role === 'assistant' && sess.messages[lastIdx].streaming) {
    sess.messages.splice(lastIdx, 0, toolMsg);
  } else {
    sess.messages.push(toolMsg);
  }
  // P1: 局部插入而非全量 render
  if (state.currentSessionId === sess.agentId) {
    const msgsInner = $('.messages-inner');
    if (msgsInner) {
      // 在错误卡片（如果有）之前插入工具调用
      const errorCard = msgsInner.querySelector('.error-card');
      const newEl = renderToolCall(toolMsg);
      if (errorCard) msgsInner.insertBefore(newEl, errorCard);
      else msgsInner.appendChild(newEl);
      scrollToBottom();
    } else {
      render();
    }
  }
}

// ── 流式阶段辅助：完成当前 assistant 消息 ────────────
function finishAssistantMessage(sess, msg, content) {
  if (!msg) return;
  msg.streaming = false;
  if (content && !msg.content) msg.content = content;
  if (!msg.meta) {
    msg.meta = {
      time: new Date().toISOString(),
      duration: '-',
      firstToken: '-',
      tokens: estimateTokens(msg.content || ''),
    };
  }
}

// ── 流式阶段辅助：新建一个 streaming assistant 消息 ───
function newStreamingAssistant() {
  return { role: 'assistant', content: '', streaming: true, meta: null };
}

// ── 流式阶段辅助：插入工具卡片（step 边界） ───────────
function insertToolCard(sess, toolData) {
  handleToolCallEvent(sess, toolData);
}

// ── 侧边栏状态更新 ─────────────────────────
function updateSidebarStatus() {
  const sidebar = $('.sidebar');
  if (sidebar) {
    const newSidebar = renderSidebar();
    sidebar.replaceWith(newSidebar);
  }
}

// P1: 后台会话有新动态（完成/出错）时累计未读并刷新侧边栏；返回是否为后台会话
function noteBackgroundActivity(sess) {
  if (!sess || state.currentSessionId === sess.agentId) return false;
  sess.unread = (sess.unread || 0) + 1;
  updateSidebarStatus();
  return true;
}

function showRetryNotice(n) { showToast('连接异常，正在重试 (' + n + '/' + MAX_RETRIES + ')…'); }
function sleep(ms) { return new Promise(function(resolve) { setTimeout(resolve, ms); }); }

// ── 流式更新 ───────────────────────────────
function updateStreamingMessage(msg) {
  startStreamReveal(msg);
}

function extractAssistantTextFromDone(data) {
  if (data.messages && Array.isArray(data.messages)) {
    // 只取最后一条 assistant 消息的文本。
    // 多 step（工具调用）场景下 done.messages 会有多条 assistant 消息，
    // 合并它们会导致文本拼接混乱；重建逻辑（下方 sess.messages = rebuilt）
    // 会正确拆分为多条消息，这里只需提供 fallback。
    let lastText = '';
    for (const m of data.messages) {
      if (m.role === 'assistant') {
        lastText = '';
        if (typeof m.content === 'string') {
          lastText = m.content;
        } else if (Array.isArray(m.content)) {
          for (const item of m.content) {
            if (item && item.type === 'text' && item.text) lastText += item.text;
          }
        }
      }
    }
    return lastText;
  }
  return '';
}

// ── 取消 ───────────────────────────────────
async function cancelAgent() {
  const sess = getCurrentSession();
  if (!sess) return;
  sess.sending = false;
  sess.streaming = false;
  stopWaitTimer(sess);
  var lastMsg = sess.messages[sess.messages.length - 1];
  if (lastMsg && lastMsg.streaming) {
    lastMsg.streaming = false;
    if (lastMsg.content) lastMsg.content += '\n\n_[已取消]_';
    else lastMsg.content = '_[已取消]_';
  }
  render();
  if (sess.abortController) { sess.abortController.abort(); return; }
  try { await apiRequest(API + '/' + sess.agentId + '/cancel', { method: 'POST' }); }
  catch (e) { /* ignore */ }
}

