// ── 会话状态 ───────────────────────────────
class ChatSession {
  constructor(agentId) {
    this.agentId = agentId;
    this.displayName = '对话 ' + (state.sessions.length + 1);
    this.messages = [];
    this.sending = false;
    this.streaming = false;
    this.error = null;
    this.abortController = null;
    this.waitTimer = null;
    this.waitStartTime = null;
    this.stats = { turns: 0, steps: 0, llmTimeMs: 0, firstTokenMs: 0, inputTokens: 0, outputTokens: 0, cacheHitRate: 0 };
    this.title = '新对话';
    this.lastMessage = '';
    // P1: 置顶 / 未读徽标（对齐桌面端会话能力）
    this.pinned = false;
    this.unread = 0;
    this.createdAt = new Date().toISOString();
    this.workspace = state.currentWorkspace || '';
    this.approvalMode = 'REQUEST_APPROVAL';
    this.approvalPollTimer = null;
    // P0: 消息排队
    this.queue = [];
    // P1: To-do 列表
    this.todos = [];
    // P1: Thinking
    this.thinking = null;
    // P2: Plan
    this.plan = null;
    // P2: Goal
    this.goal = null;
    // P2: 子代理
    this.subagents = [];
    // P2: 交付物
    this.deliverables = [];
    // P2: 后台任务
    this.jobs = [];
    // P2: 轨迹
    this.trajectory = [];
    // v28: 完整执行日志轨迹
    this.trajectoryLog = [];
    this._trajTurn = 0;
    this._trajSeq = 0;
    // P2: 引用
    this.references = [];
    // P2: 会话回忆
    this.recalls = [];
    // P2: 上下文压缩
    this.compactionInfo = null;
    // P2: 工作流
    this.workflow = null;
  }
}

// ── 全局状态 ───────────────────────────────
const state = {
  sessions: [],
  currentSessionId: null,
  theme: localStorage.getItem('theme') || 'light',
  sidebarCollapsed: JSON.parse(localStorage.getItem('sidebarCollapsed') || 'false'),
  sidebarSessionLimit: 10,
  hasMoreSessions: true,
  loadingMoreSessions: false,
  workspaces: JSON.parse(localStorage.getItem('workspaces') || '[]'),
  currentWorkspace: localStorage.getItem('currentWorkspace') || '',
  modelSettings: [],
  availableModels: [],
  currentChannel: localStorage.getItem('currentChannel') || DEFAULT_CHANNEL,
  activeMainTab: 'chat',
  activeSettingsTab: 'models',
  plugins: [],
  pluginConfigs: {},
  selectedPluginId: null,
  // v11: 审批队列
  pendingApprovals: [],
  // 运行期问答（ask_user_question 挂起等待）：待回答问题 + 每题的本地作答状态
  pendingQuestions: [],
  questionUi: {},
  // v11: 侧边面板（信息面板常驻显示，对齐桌面端右侧信息栏）
  activePanel: localStorage.getItem('activePanel') || 'info', // 'todos' | 'plan' | 'goal' | 'trajectory' | 'subagents' | 'deliverables' | 'jobs' | 'recall' | 'info' | null
  // 信息面板（对齐桌面端）：内部 Tab + 文件树缓存
  infoTab: 'runinfo', // 'runinfo' | 'deliverables'
  fileTree: null,     // 当前工作区文件树根节点
  fileTreePath: null, // fileTree 对应的工作区路径
  fileTreeLoading: false,
  fileTreeError: null, // 最近一次加载失败原因（非空时停止自动重试，避免「失败→重载→再失败」死循环闪烁）
  fileTreeErrorWs: null, // fileTreeError 所属的工作区路径（切换工作区后允许重新自动加载）
  fileTreeCollapsed: {}, // 记录收起的目录 path -> true
  // v29: 轨迹视图搜索关键字
  trajSearch: '',
  // v29.1: 轨迹明细列表倒序（true=最新在上，默认）
  trajDesc: true,
  // v11: 会话历史
  sessionHistory: [],
  sessionHistoryLimit: 20,
  // P1: 侧边栏会话搜索 + 工件预览弹层
  sessionSearch: '',
  artifactPreview: null, // { path, name, loading, error, kind, payload }
  previewFile: null, // 右侧内嵌预览：{ path, name }
  // 右侧面板宽度（px），可拖拽/按钮调整，持久化
  panelWidth: parseInt(localStorage.getItem('panelWidth') || '0', 10) || 0,
  // P2: 扩展设置（Skills / MCP / CLI）
  extensionSkills: [],
  extensionMcpServers: [],
  extensionCliConfig: null,
  extensionLoaded: false,
  // v11: 斜杠命令
  slashCommands: [
    { name: '/help', desc: '显示帮助信息', icon: '❓' },
    { name: '/clear', desc: '清空当前对话', icon: '🗑' },
    { name: '/export', desc: '导出对话记录', icon: '📥' },
    { name: '/compact', desc: '压缩上下文', icon: '📦' },
    { name: '/branch', desc: '分支当前对话', icon: '🌿' },
    { name: '/channel', desc: '切换模型渠道', icon: '🤖' },
    { name: '/workspace', desc: '切换工作区', icon: '📁' },
    { name: '/todo', desc: '管理待办列表', icon: '✓' },
    { name: '/plan', desc: '查看/管理计划', icon: '📋' },
    { name: '/goal', desc: '查看/管理目标', icon: '🎯' },
    { name: '/skills', desc: '查看可用技能', icon: '⚡' },
    { name: '/agents', desc: '查看子代理', icon: '🤖' },
    { name: '/jobs', desc: '查看后台任务', icon: '⚙' },
    { name: '/feedback', desc: '提交反馈', icon: '💬' },
  ],
  // v11: 技能列表
  skills: [],
  // v11: Agent 预设
  agentPresets: [
    { name: '默认助手', desc: '通用对话助手', model: null, systemPrompt: '' },
    { name: '代码专家', desc: '专注代码生成与调试', model: null, systemPrompt: 'You are a coding expert.' },
    { name: '文档写手', desc: '专注文档撰写', model: null, systemPrompt: 'You are a technical writer.' },
  ],
  // v11: 权限预设
  permissionPresets: [
    { name: '只读', desc: '仅允许读取操作', permissions: { read: true, write: false, exec: false, network: false } },
    { name: '标准', desc: '允许读取和有限写入', permissions: { read: true, write: true, exec: false, network: false } },
    { name: '完全', desc: '允许所有操作', permissions: { read: true, write: true, exec: true, network: true } },
  ],
  // v11: 消息反馈
  messageFeedback: {},
};

