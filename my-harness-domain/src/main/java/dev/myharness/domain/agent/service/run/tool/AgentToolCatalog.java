package dev.myharness.domain.agent.service.run.tool;

import dev.myharness.domain.agent.contract.outbound.UserQuestionGateway;
import dev.myharness.domain.agent.model.entity.AgentOptions;
import dev.myharness.domain.agent.service.ask.AskUserTool;
import dev.myharness.domain.agent.service.subagent.SubagentRegistry;
import dev.myharness.domain.agent.service.subagent.SubagentTool;
import dev.myharness.domain.goal.IGoalCommandService;
import dev.myharness.domain.goal.IGoalQueryService;
import dev.myharness.domain.jobs.IJobRegistryService;
import dev.myharness.domain.lsp.ILspService;
import dev.myharness.domain.plan.ExitPlanModeTool;
import dev.myharness.domain.plan.model.valobj.PlanModeState;
import dev.myharness.domain.plan.service.PlanModeService;
import dev.myharness.domain.schedule.IScheduleService;
import dev.myharness.domain.session.event.model.entity.SessionLog;
import dev.myharness.domain.session.IConversationQueryService;
import dev.myharness.domain.todo.service.TodoWriteService;
import dev.myharness.domain.todo.service.TodoWriteTool;
import dev.myharness.domain.tool.adapter.ToolRegistry;
import dev.myharness.domain.tool.fs.CwdResolvingFsPort;
import dev.myharness.domain.tool.fs.FsEditTool;
import dev.myharness.domain.tool.fs.FsGrepTool;
import dev.myharness.domain.tool.fs.FsReadImageTool;
import dev.myharness.domain.tool.fs.FsReadTool;
import dev.myharness.domain.tool.fs.FsSearchTool;
import dev.myharness.domain.tool.fs.FsWriteTool;
import dev.myharness.domain.tool.fs.StrReplaceEditorTool;
import dev.myharness.domain.tool.fs.adapter.port.IFsPort;
import dev.myharness.domain.tool.goal.GoalTools;
import dev.myharness.domain.tool.jobs.JobKillTool;
import dev.myharness.domain.tool.jobs.JobListTool;
import dev.myharness.domain.tool.jobs.JobOutputTool;
import dev.myharness.domain.tool.jobs.JobRunTool;
import dev.myharness.domain.tool.lsp.LspTool;
import dev.myharness.domain.tool.schedule.ScheduleTools;
import dev.myharness.domain.tool.session.SessionSearchTool;
import dev.myharness.domain.tool.shell.IShellExecutor;
import dev.myharness.domain.tool.shell.ShellExecuteTool;
import dev.myharness.domain.tool.plugin.PluginStatusTool;
import dev.myharness.domain.tool.terminal.TerminalTools;
import dev.myharness.domain.tool.web.WebFetchTool;
import dev.myharness.domain.tool.web.WebSearchTool;
import dev.myharness.domain.tool.web.adapter.port.IWebPort;
import dev.myharness.domain.skill.ISkillService;
import dev.myharness.domain.tool.skill.SkillTool;
import dev.myharness.domain.plugin.IPluginRuntimeService;
import dev.myharness.domain.plugin.registry.adapter.repository.IHarnessPluginRepository;

import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

public final class AgentToolCatalog {

    private final IShellExecutor shellExecutor;
    private final IFsPort fsPort;
    private final IShellExecutor unrestrictedShellExecutor;
    private final IFsPort unrestrictedFsPort;
    private final IWebPort webPort;
    private final PlanModeService planModeService;
    private final TodoWriteService todoWriteService;
    private final SubagentRegistry subagentRegistry;
    private final ISkillService skillService;
    private final IJobRegistryService jobRegistryService;
    private final IGoalQueryService goalQueryService;
    private final IGoalCommandService goalCommandService;
    private final IScheduleService scheduleService;
    private final ILspService lspService;
    private final IConversationQueryService conversationQueryService;
    private final dev.myharness.domain.terminal.adapter.port.ITerminalPort terminalPort;
    private final IHarnessPluginRepository pluginRepository;
    private final IPluginRuntimeService pluginRuntimeService;

    public AgentToolCatalog(
            IShellExecutor shellExecutor,
            IFsPort fsPort,
            IShellExecutor unrestrictedShellExecutor,
            IFsPort unrestrictedFsPort,
            IWebPort webPort,
            PlanModeService planModeService,
            TodoWriteService todoWriteService,
            SubagentRegistry subagentRegistry,
            ISkillService skillService,
            IJobRegistryService jobRegistryService,
            IGoalQueryService goalQueryService,
            IGoalCommandService goalCommandService,
            IScheduleService scheduleService,
            ILspService lspService,
            IConversationQueryService conversationQueryService,
            dev.myharness.domain.terminal.adapter.port.ITerminalPort terminalPort,
            IHarnessPluginRepository pluginRepository,
            IPluginRuntimeService pluginRuntimeService
    ) {
        this.shellExecutor = shellExecutor;
        this.fsPort = fsPort;
        this.unrestrictedShellExecutor = unrestrictedShellExecutor;
        this.unrestrictedFsPort = unrestrictedFsPort;
        this.webPort = webPort;
        this.planModeService = planModeService;
        this.todoWriteService = todoWriteService;
        this.subagentRegistry = subagentRegistry;
        this.skillService = skillService;
        this.jobRegistryService = jobRegistryService;
        this.goalQueryService = goalQueryService;
        this.goalCommandService = goalCommandService;
        this.scheduleService = scheduleService;
        this.lspService = lspService;
        this.conversationQueryService = conversationQueryService;
        this.terminalPort = terminalPort;
        this.pluginRepository = pluginRepository;
        this.pluginRuntimeService = pluginRuntimeService;
    }

    public ToolRegistry createRegistry(AgentToolContext context, ToolRegistry sharedRegistry) {
        InMemoryToolRegistry localRegistry = new InMemoryToolRegistry();
        AtomicReference<PlanModeState> planState =
                new AtomicReference<>(new PlanModeState.Off());
        java.util.function.Supplier<AgentOptions> optionsSupplier = context.optionsSupplier();
        IShellExecutor effectiveShellExecutor = unrestrictedShellExecutor == null || optionsSupplier == null
                ? shellExecutor
                : new ApprovalAwareShellExecutor(shellExecutor, unrestrictedShellExecutor, optionsSupplier);
        IFsPort effectiveFsPort = unrestrictedFsPort == null || optionsSupplier == null
                ? fsPort
                : new ApprovalAwareFsPort(fsPort, unrestrictedFsPort, optionsSupplier);

        // cwd 感知：fsPort 是全局单例（baseDir=进程目录），相对路径必须解析到 Agent
        // 自己的工作目录，否则 fs_write 写出的文件与前端按会话 cwd 找的路径对不上；
        // cwdRef 支持热更新，Agent 实例复用且换工程目录时由 AgentRunFactory.updateCwd 刷新
        IFsPort agentFsPort = new CwdResolvingFsPort(effectiveFsPort, context.cwdRef() != null
                ? context.cwdRef()
                : new java.util.concurrent.atomic.AtomicReference<>(context.cwd()));
        // 写文件类工具自行把相对路径解析到 cwd（绝对路径透传），并按绝对路径登记产物
        java.util.function.Supplier<String> cwdSupplier = context.cwdRef() != null
                ? context.cwdRef()::get
                : () -> context.cwd();

        localRegistry.register(new TodoWriteTool(context.session(), false, todoWriteService));
        localRegistry.register(new AskUserTool(context.userQuestions(), context.agentId()));
        localRegistry.register(new ExitPlanModeTool(context.session(), planState, planModeService));
        localRegistry.register(new ShellExecuteTool(
                effectiveShellExecutor,
                context.cwd()));
        localRegistry.register(new FsReadTool(agentFsPort));
        localRegistry.register(new FsWriteTool(
                agentFsPort, cwdSupplier));
        localRegistry.register(new FsSearchTool(agentFsPort));
        localRegistry.register(new StrReplaceEditorTool(
                agentFsPort, cwdSupplier));
        localRegistry.register(new FsGrepTool(agentFsPort));
        localRegistry.register(new FsReadImageTool(agentFsPort));
        localRegistry.register(new FsEditTool(
                agentFsPort, cwdSupplier));
        localRegistry.register(new PluginStatusTool(pluginRepository, pluginRuntimeService));
        localRegistry.register(new WebSearchTool(webPort));
        localRegistry.register(new WebFetchTool(webPort));
        if (lspService != null) {
            localRegistry.register(new LspTool(lspService, agentFsPort));
        }
        if (terminalPort != null) {
            localRegistry.register(new TerminalTools.Open(terminalPort));
            localRegistry.register(new TerminalTools.Send(terminalPort));
            localRegistry.register(new TerminalTools.Read(terminalPort));
            localRegistry.register(new TerminalTools.Close(terminalPort));
            localRegistry.register(new TerminalTools.ListSessions(terminalPort));
        }
        if (jobRegistryService != null) {
            localRegistry.register(new JobRunTool(jobRegistryService, shellExecutor, context.sessionId(), context.cwd()));
            localRegistry.register(new JobListTool(jobRegistryService, context.sessionId()));
            localRegistry.register(new JobOutputTool(jobRegistryService, context.sessionId()));
            localRegistry.register(new JobKillTool(jobRegistryService, context.sessionId()));
        }
        if (context.session() != null) {
            if (goalQueryService != null) {
                localRegistry.register(new GoalTools.Get(goalQueryService, context.sessionId()));
            }
            if (goalCommandService != null) {
                localRegistry.register(new GoalTools.Create(goalCommandService, context.sessionId()));
                localRegistry.register(new GoalTools.Update(goalCommandService, context.sessionId()));
            }
            if (scheduleService != null) {
                localRegistry.register(new ScheduleTools.Create(scheduleService, context.sessionId()));
                localRegistry.register(new ScheduleTools.ListAll(scheduleService, context.sessionId()));
                localRegistry.register(new ScheduleTools.Delete(scheduleService, context.sessionId()));
            }
        }
        if (conversationQueryService != null) {
            localRegistry.register(new SessionSearchTool(conversationQueryService));
        }
        if (skillService != null) {
            localRegistry.register(new SkillTool(skillService, context.cwd()));
        }

        if (subagentRegistry != null && !subagentRegistry.listProviderNames().isEmpty()) {
            String providerName = subagentRegistry.listProviderNames().get(0);
            // 父级上下文：会话身份（谱系事实）、当前有效目录（子级继承基线）、
            // 委派深度（top-level 工具入口为 0，注册表准入阶段再校验上限）。
            java.util.function.Supplier<String> parentCwdSupplier = context.cwdRef() != null
                    ? context.cwdRef()::get
                    : () -> context.cwd();
            localRegistry.register(new SubagentTool(
                    subagentRegistry,
                    providerName,
                    "subagent",
                    context.optionsSupplier(),
                    context.agentId() == null ? null : () -> context.agentId(),
                    parentCwdSupplier,
                    0));
        }

        return new CompositeToolRegistry(localRegistry, sharedRegistry);
    }

    public record AgentToolContext(
            String agentId,
            String sessionId,
            String cwd,
            SessionLog session,
            UserQuestionGateway userQuestions,
            Supplier<AgentOptions> optionsSupplier,
            java.util.concurrent.atomic.AtomicReference<String> cwdRef
    ) {
        public AgentToolContext(
                String agentId,
                String sessionId,
                String cwd,
                SessionLog session,
                UserQuestionGateway userQuestions,
                Supplier<AgentOptions> optionsSupplier
        ) {
            this(agentId, sessionId, cwd, session, userQuestions, optionsSupplier, null);
        }

        public AgentToolContext(
                String agentId,
                String sessionId,
                String cwd,
                SessionLog session,
                UserQuestionGateway userQuestions
        ) {
            this(agentId, sessionId, cwd, session, userQuestions, () -> null, null);
        }
    }
}
