// ═══════════════════════════════════════════
// My Harness — Frontend v15 (split)
// api.js — API 常量 / 请求封装 / 错误映射 / marked 配置 / 事件委托
// 注：原文件头部 CSS 缓存破除 IIFE 已上移至 index.html 清单加载（v= 时间戳）
// ═══════════════════════════════════════════

const API = '/api/agent';
const SETTINGS_API = '/api/harness/settings/models';
const MODEL_CATALOG_API = '/api/harness/runtime/models';
const MODEL_DISCOVER_API = '/api/harness/settings/models/discover';
const CHANNEL_PRESETS_API = '/api/harness/channels/presets';
const DEFAULT_CHANNEL = '';
const PLUGIN_API = '/api/harness/plugins';
const CONSOLE_API = '/api/harness/console';
const APPROVAL_API = '/api/harness/approvals';
const QUESTION_API = '/api/harness/questions';
const BOT_API = '/api/harness/bots';

// API Key 鉴权：服务端 harness.auth.api-keys 非空时所有 /api/* 需要 X-API-Key。
// Key 在设置页「接入安全」中配置，localStorage 持久化。
function getApiKey() {
  return localStorage.getItem('webApiKey') || '';
}

async function apiRequest(path, options = {}) {
  const apiKey = getApiKey();
  if (apiKey) {
    options.headers = Object.assign({}, options.headers, { 'X-API-Key': apiKey });
  }
  const response = await fetch(path, options);
  let payload = null;
  try {
    payload = await response.json();
  } catch (error) {
    payload = null;
  }

  const succeeded = response.ok && payload && payload.code === '00000';
  if (!succeeded) {
    if (response.status === 401) {
      showToast('需要 API Key：请到 设置 → 接入安全 填写服务端配置的 API Key');
    }
    throw new Error((payload && payload.info) || ('HTTP ' + response.status));
  }
  return payload.data;
}

const SSE_TIMEOUT_MS = 300_000;
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 1500;

// P1: 工件文件读取端点（受限工作区路径）
const FILE_API = '/api/agent/workspace/file';
// P2: 扩展管理端点（Skills / MCP / CLI）
const EXT_API = '/api/harness/extensions';

const ERROR_MAP = {
  'HTTP 400': '请求格式有误，请检查输入',
  'HTTP 401': 'API 密钥无效，请检查设置',
  'HTTP 403': '无访问权限，请检查 API 密钥',
  'HTTP 404': '接口不存在，请检查服务配置',
  'HTTP 429': '请求过于频繁，请稍后重试',
  'HTTP 500': '服务暂时不可用，请稍后重试',
  'HTTP 502': '网关错误，请稍后重试',
  'HTTP 503': '服务不可用，请稍后重试',
  'EMPTY_RESPONSE': '模型返回了空内容，请重试',
  'STREAM_CLOSED': '连接意外断开，请重试',
  'MALFORMED_RESPONSE': '响应格式异常，请重试',
  'AUTH': '认证失败，请检查 API 密钥',
  'RATE_LIMIT': '请求频率超限，请稍后重试',
};

function translateError(msg) {
  if (!msg) return '未知错误';
  for (var key in ERROR_MAP) {
    if (msg.indexOf(key) !== -1) return ERROR_MAP[key];
  }
  return msg;
}

// ── Marked 配置 ────────────────────────────
marked.setOptions({ breaks: true, gfm: true, headerIds: false, mangle: false });

const _renderer = new marked.Renderer();
_renderer.code = function() {
  // 兼容 marked 新旧签名：v12+ 传 token 对象，旧版传 (code, infostring, escaped)
  let code, lang;
  const a0 = arguments[0];
  if (a0 && typeof a0 === 'object') {
    code = a0.text || '';
    lang = a0.lang || '';
  } else {
    code = a0 || '';
    lang = arguments[1] || '';
  }
  const language = (lang || '').trim().split(/\s+/)[0] || 'text';
  let highlighted;
  try {
    if (typeof hljs !== 'undefined' && language !== 'text') {
      highlighted = hljs.getLanguage(language)
        ? hljs.highlight(code, { language }).value
        : hljs.highlightAuto(code).value;
    } else { highlighted = code; }
  } catch (e) { highlighted = code; }
  // 行号栏：按原始代码行数生成（gutter 在 code 元素外，复制时不会混入行号）
  const lineCount = code.replace(/\n$/, '').split('\n').length;
  let gutter = '';
  for (let i = 1; i <= lineCount; i++) gutter += '<span>' + i + '</span>';
  return '<div class="code-block-wrapper">'
    + '<div class="code-gutter" aria-hidden="true">' + gutter + '</div>'
    + '<span class="code-lang-label">' + language + '</span>'
    + '<button class="code-copy-btn" data-action="copy">复制</button>'
    + '<pre><code class="hljs language-' + language + '">' + highlighted + '</code></pre>'
    + '</div>';
};
marked.use({ renderer: _renderer });

// Event delegation for dynamically rendered buttons (replaces inline onclick)
document.addEventListener('click', function(e) {
  var t = e.target;
  if (!t) return;
  if (t.classList.contains('code-copy-btn')) {
    e.preventDefault();
    copyCodeBlock(t);
  }
  if (t.classList.contains('collapsible-header') || t.classList.contains('think-block-header')) {
    e.preventDefault();
    t.parentElement.classList.toggle('expanded');
  }
});

