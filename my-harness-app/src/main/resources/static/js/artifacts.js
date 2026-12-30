// CDN 库懒加载（一次成功后缓存；多源降级）
const _loadedScripts = {};
function loadScriptCached() {
  const urls = Array.prototype.slice.call(arguments);
  const key = urls[0];
  if (_loadedScripts[key]) return _loadedScripts[key];
  _loadedScripts[key] = new Promise(function(resolve, reject) {
    let i = 0;
    (function tryNext() {
      if (i >= urls.length) {
        delete _loadedScripts[key];
        reject(new Error('组件加载失败（需要网络访问 CDN）'));
        return;
      }
      const s = document.createElement('script');
      s.src = urls[i++];
      s.onload = function() { resolve(); };
      s.onerror = function() { s.remove(); tryNext(); };
      document.head.appendChild(s);
    })();
  });
  return _loadedScripts[key];
}

function loadEchartsLib() {
  if (window.echarts) return Promise.resolve(window.echarts);
  return loadScriptCached(
    'https://cdn.jsdelivr.net/npm/echarts@5.5.0/dist/echarts.min.js',
    'https://unpkg.com/echarts@5.5.0/dist/echarts.min.js'
  ).then(function() {
    if (!window.echarts) throw new Error('ECharts 加载异常');
    return window.echarts;
  });
}

async function loadArtifactPreview(body, path) {
  const ext = (path.split('.').pop() || '').toLowerCase();
  try {
    const apiKey = getApiKey();
    const headers = apiKey ? { 'X-API-Key': apiKey } : {};
    const response = await fetch(workspaceFileUrl(path), { headers: headers });
    if (!response.ok) throw new Error('HTTP ' + response.status + (response.status === 404 ? '（文件不存在或不在工作区目录内）' : ''));
    const buf = await response.arrayBuffer();

    // 图片 / PDF：浏览器原生渲染
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'].indexOf(ext) !== -1 || (ext === 'svg' && false)) {
      body.innerHTML = '';
      body.appendChild(el('img', { class: 'artifact-preview-image', src: URL.createObjectURL(new Blob([buf], { type: response.headers.get('Content-Type') || 'application/octet-stream' })), alt: path }));
      return;
    }
    if (ext === 'pdf') {
      body.innerHTML = '';
      body.appendChild(el('iframe', { class: 'artifact-preview-iframe', src: URL.createObjectURL(new Blob([buf], { type: 'application/pdf' })) }));
      return;
    }

    const text = new TextDecoder('utf-8').decode(buf);

    if (ext === 'md' || ext === 'markdown') {
      body.innerHTML = parseMessageContent(text, false, false);
      mountEchartsBlocks(body);
      return;
    }
    if (ext === 'html' || ext === 'htm') {
      body.innerHTML = '';
      body.appendChild(el('iframe', { class: 'artifact-preview-iframe', srcdoc: text }));
      return;
    }
    if (ext === 'docx') {
      body.innerHTML = '加载 docx 预览组件…';
      await loadScriptCached(
        'https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js',
        'https://unpkg.com/mammoth@1.6.0/mammoth.browser.min.js');
      const result = await window.mammoth.convertToHtml({ arrayBuffer: buf });
      body.innerHTML = '<div class="artifact-preview-docx">' + result.value + '</div>';
      return;
    }
    if (ext === 'drawio') {
      body.innerHTML = '加载 drawio 预览组件…';
      await loadScriptCached('https://viewer.diagrams.net/js/viewer-static.min.js');
      body.innerHTML = '';
      const holder = el('div', { class: 'drawio-viewer-container' });
      body.appendChild(holder);
      if (typeof GraphViewer === 'function') {
        new GraphViewer(holder, text, { highlight: '#4176e6', nav: true, resize: true, toolbar: 'zoom lightbox', border: 8 });
      } else {
        body.innerHTML = 'drawio 查看器初始化失败';
      }
      return;
    }
    if (ext === 'xlsx' || ext === 'xls') {
      // Excel：用 SheetJS 转 HTML 表格（对齐桌面端 Excel 工件预览）
      body.innerHTML = '加载 Excel 预览组件…';
      await loadScriptCached(
        'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
        'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js');
      if (!window.XLSX) throw new Error('Excel 组件加载异常');
      const wb = window.XLSX.read(buf, { type: 'array' });
      body.innerHTML = '';
      const tabs = el('div', { class: 'xlsx-sheet-tabs' });
      const sheetBody = el('div', { class: 'xlsx-sheet-body' });
      function renderSheet(idx) {
        const name = wb.SheetNames[idx];
        const ws = wb.Sheets[name];
        const html = window.XLSX.utils.sheet_to_html(ws, { header: '', footer: '' });
        sheetBody.innerHTML = '<div class="artifact-preview-xlsx">' + html + '</div>';
        tabs.querySelectorAll('.xlsx-sheet-tab').forEach(function(t, i) { t.classList.toggle('active', i === idx); });
      }
      wb.SheetNames.forEach(function(name, idx) {
        tabs.appendChild(el('button', { class: 'xlsx-sheet-tab' + (idx === 0 ? ' active' : ''), onclick: function() { renderSheet(idx); } }, name));
      });
      body.appendChild(tabs);
      body.appendChild(sheetBody);
      renderSheet(0);
      return;
    }

    // 代码 / 文本：hljs 高亮
    body.innerHTML = '';
    const pre = document.createElement('pre');
    pre.className = 'artifact-preview-code';
    const code = document.createElement('code');
    if (window.hljs) {
      try {
        code.innerHTML = window.hljs.getLanguage(ext)
          ? window.hljs.highlight(text, { language: ext }).value
          : window.hljs.highlightAuto(text).value;
      } catch (_) { code.textContent = text; }
    } else {
      code.textContent = text;
    }
    pre.appendChild(code);
    body.appendChild(pre);
  } catch (e) {
    body.innerHTML = '<div class="artifact-modal-error">⚠ 预览失败：' + escapeHtml(e.message || String(e)) + '</div>';
  }
}

// 正文中的 ```echarts 代码块 → 实时图表（仅最终消息挂载，流式中跳过）
function mountEchartsBlocks(container) {
  if (!container || !container.querySelectorAll) return;
  const blocks = container.querySelectorAll('pre > code.language-echarts, pre > code.lang-echarts');
  for (const codeEl of blocks) {
    if (codeEl.dataset.echartsMounted) continue;
    codeEl.dataset.echartsMounted = '1';
    const raw = codeEl.textContent;
    let option = null;
    try { option = JSON.parse(raw); } catch (_) { /* JSON 失败再试 JS 字面量 */ }
    if (!option) {
      try { option = new Function('return (' + raw + ')')(); } catch (_) { option = null; }
    }
    if (!option || typeof option !== 'object') continue; // 非 option 保留源码展示
    const pre = codeEl.parentElement;
    const holder = el('div', { class: 'echarts-block' },
      el('div', { class: 'echarts-block-title' }, '📊 ECharts 图表'));
    const chartDiv = el('div', { class: 'echarts-block-holder' });
    holder.appendChild(chartDiv);
    pre.replaceWith(holder);
    loadEchartsLib().then(function(echarts) {
      const chart = echarts.init(chartDiv);
      chart.setOption(option);
      if (window.ResizeObserver) {
        const ro = new ResizeObserver(function() { try { chart.resize(); } catch (_) {} });
        ro.observe(chartDiv);
      }
    }).catch(function(err) {
      holder.classList.add('echarts-block-error');
      chartDiv.textContent = '⚠ ' + (err && err.message || '图表渲染失败');
    });
  }
}

function streamTextLength(message) {
  if (Array.isArray(message.blocks) && message.blocks.length > 0) {
    return message.blocks
      .filter(block => block.kind === 'text')
      .reduce((total, block) => total + (block.text || '').length, 0);
  }
  return (message.content || '').length;
}

function visibleAssistantMessage(message, limit) {
  if (limit == null) return message;
  if (Array.isArray(message.blocks) && message.blocks.length > 0) {
    let remaining = limit;
    const blocks = message.blocks.map(block => {
      if (block.kind !== 'text') return block;
      const text = block.text || '';
      const visible = text.slice(0, Math.max(0, remaining));
      remaining -= text.length;
      return { ...block, text: visible };
    });
    return { ...message, blocks };
  }
  return { ...message, content: (message.content || '').slice(0, Math.max(0, limit)) };
}

function startStreamReveal(message) {
  message._targetLength = streamTextLength(message);
  if (message._revealLength == null) message._revealLength = 0;
  if (message._revealTimer) return;
  message._revealTimer = setInterval(function() {
    if (message._revealLength < message._targetLength) {
      const pending = message._targetLength - message._revealLength;
      const step = Math.max(4, Math.ceil(Math.max(pending / 16, message._targetLength / 320)));
      message._revealLength = Math.min(message._targetLength, message._revealLength + step);
      paintStreamingMessage(message);
    } else if (!message.streaming) {
      stopStreamReveal(message);
      render();
    }
  }, 24);
}

function stopStreamReveal(message) {
  if (message._revealTimer) {
    clearInterval(message._revealTimer);
    message._revealTimer = null;
  }
  message._revealLength = message._targetLength || streamTextLength(message);
}

function waitForStreamReveal(message) {
  return new Promise(function(resolve) {
    if (!message || (message._revealLength || 0) >= (message._targetLength || 0)) {
      resolve();
      return;
    }
    const poll = setInterval(function() {
      if ((message._revealLength || 0) >= (message._targetLength || 0)) {
        clearInterval(poll);
        resolve();
      }
    }, 24);
  });
}

function paintStreamingMessage(message) {
  const msgs = $('.messages-inner');
  if (!msgs) return;
  const msgEls = msgs.querySelectorAll('.msg.assistant');
  const lastEl = msgEls[msgEls.length - 1];
  if (!lastEl) return;
  const contentEl = lastEl.querySelector('.msg-content');
  if (!contentEl) return;
  const html = renderAssistantContent(visibleAssistantMessage(message, message._revealLength), true);
  if (paintStreamingMessage._lastHtml === html) return;
  paintStreamingMessage._lastHtml = html;
  contentEl.innerHTML = html;
  contentEl.appendChild(el('span', { class: 'streaming-cursor' }, '▋'));
  const messagesContainer = $('.messages');
  if (messagesContainer) messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// 将未闭合的 `**` 加粗标记转义为字面量，避免裸露显示。
// 思路：marked 只在 `**` 成对闭合时渲染粗体；孤立（奇数）的 `**` 会原样显示。
// 这里统计未转义 `**` 出现次数，把多余的（导致无法配对的）替换为 `\*\*`。
// 仅作为容错兜底——正常模型输出的成对 `**` 不受影响。
function neutralizeUnclosedBold(text) {
  if (!text || text.indexOf('**') === -1) return text;
  // 移除行内代码与代码块，避免误伤代码里的 `**`
  const codeSpans = [];
  let stripped = text.replace(/(`{3}[\s\S]*?`{3}|`[^`\n]*`)/g, function(m) {
    codeSpans.push(m);
    return '\u0000CODE' + (codeSpans.length - 1) + '\u0000';
  });
  const matches = stripped.match(/\*\*/g);
  if (!matches || matches.length % 2 === 0) return text; // 成对，正常
  // 奇数个：把最后一个 `**` 转义（从后往前找第一个未转义的）
  let idx = stripped.lastIndexOf('**');
  if (idx !== -1) {
    stripped = stripped.slice(0, idx) + '\\*\\*' + stripped.slice(idx + 2);
  }
  // 还原代码段
  stripped = stripped.replace(/\u0000CODE(\d+)\u0000/g, function(_, i) { return codeSpans[+i]; });
  return stripped;
}

// ═══════════════════════════════════════════
// 统计栏
// ═══════════════════════════════════════════
