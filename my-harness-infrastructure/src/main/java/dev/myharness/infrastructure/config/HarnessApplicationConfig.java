package dev.myharness.infrastructure.config;

import dev.myharness.domain.llm.model.valobj.LlmErrorCodes;
import dev.myharness.domain.channel.model.valobj.ChannelPreset;
import dev.myharness.domain.channel.model.valobj.ChannelPresets;
import dev.myharness.domain.terminal.adapter.port.ITerminalPort;
import dev.myharness.domain.sandbox.ISandboxPolicyService;
import dev.myharness.domain.llm.adapter.LlmAdapter;
import dev.myharness.domain.llm.adapter.ResolvedRetryPolicy;
import dev.myharness.domain.llm.adapter.port.ILlmRuntimePort;
import dev.myharness.domain.tool.fs.adapter.port.IFsPort;
import dev.myharness.domain.tool.shell.IShellExecutor;
import dev.myharness.domain.tool.web.adapter.port.IWebPort;
import dev.myharness.infrastructure.adapter.fs.LocalFsService;
import dev.myharness.infrastructure.adapter.fs.SandboxedFsService;
import dev.myharness.infrastructure.adapter.llm.InMemoryLlmRuntimePort;
import dev.myharness.infrastructure.adapter.llm.LlmAdapterFactory;
import dev.myharness.infrastructure.adapter.llm.openai.OpenAiCompatibleAdapter;
import dev.myharness.infrastructure.adapter.llm.deepseek.DeepSeekAdapter;
import dev.myharness.infrastructure.adapter.llm.deepseek.DeepSeekAdapterOptions;
import dev.myharness.infrastructure.adapter.llm.deepseek.DirectSeekCatalogModel;
import dev.myharness.infrastructure.adapter.sandbox.SandboxedShellExecutor;
import dev.myharness.infrastructure.adapter.shell.LocalShellExecutor;
import dev.myharness.infrastructure.adapter.web.LocalWebService;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.myharness.domain.typert.adapter.port.ITypertRegistryContract;
import dev.myharness.infrastructure.adapter.typert.InMemoryTypertRegistry;
import dev.myharness.infrastructure.adapter.typert.TypertProtocolLoader;

import dev.myharness.infrastructure.adapter.acp.StubAcpAgentPort;

import dev.myharness.domain.workflow.adapter.port.IWorkflowEnginePort;
import dev.myharness.infrastructure.adapter.workflow.LocalWorkflowEnginePort;

import dev.myharness.domain.acp.adapter.port.IAcpAgentPort;
import dev.myharness.domain.coderuntime.adapter.port.ICodeRuntimePort;
import dev.myharness.infrastructure.adapter.acp.StdioAcpAgentPort;
import dev.myharness.infrastructure.adapter.coderuntime.LocalCodeRuntimePort;
import dev.myharness.infrastructure.adapter.subagent.AcpSubagentProvider;
import dev.myharness.infrastructure.adapter.subagent.ClaudeCodeSubagentProvider;
import dev.myharness.infrastructure.adapter.subagent.CodexSubagentProvider;
import dev.myharness.infrastructure.adapter.terminal.LocalTerminalPort;

import dev.myharness.domain.skill.adapter.port.ISkillProviderPort;
import dev.myharness.infrastructure.adapter.skill.FilesystemSkillProviderPort;

import dev.myharness.domain.hooks.adapter.port.IHookRunnerPort;
import dev.myharness.infrastructure.adapter.hooks.LocalShellHookRunner;

import dev.myharness.domain.jobs.adapter.repository.IJobRegistryRepository;
import dev.myharness.infrastructure.adapter.jobs.InMemoryJobRegistryRepository;

import dev.myharness.domain.schedule.adapter.repository.IScheduleRepository;
import dev.myharness.infrastructure.adapter.schedule.InMemoryScheduleRepository;


import dev.myharness.domain.storage.adapter.port.IStorageBackendPort;
import dev.myharness.infrastructure.adapter.storage.JsonStorageBackendPort;
import dev.myharness.domain.tool.plugin.IPluginToolBridge;
import dev.myharness.infrastructure.adapter.plugin.JsonRpcPluginToolBridge;
import java.nio.file.Path;

import dev.myharness.domain.credentials.adapter.port.ICredentialProviderPort;
import dev.myharness.domain.session.event.adapter.repository.ISessionProjectionCache;
import dev.myharness.infrastructure.adapter.credentials.LocalCredentialProviderPort;
import dev.myharness.domain.session.event.service.InMemorySessionProjectionCache;

import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

/**
 * 基础设施装配配置。
 * <p>
 * 执行流程：
 * 1. 将领域层接口与基础设施实现绑定；
 * 2. 按功能域装配各类 Bean；
 * 3. 为触发层和用例层提供统一注入入口。
 *
 * <p>调用流程：领域端口 → 基础设施适配器 → 外部系统。</p>
 * <p>示例：适配器只实现端口契约，业务规则保留在 domain。</p>
 */
@Configuration
@EnableConfigurationProperties(HarnessExtensionsProperties.class)
public class HarnessApplicationConfig {

    @Bean
    public IPluginToolBridge jsonRpcPluginToolBridge() {
        return new JsonRpcPluginToolBridge();
    }

    // ── 大模型层 Bean ───────────────────────────────────────
    /**
     * llm Runtime Port。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @param adapterList adapter List参数。
     * @return 方法执行结果。
     */


    @Bean
    public ILlmRuntimePort llmRuntimePort(List<LlmAdapter> adapterList, LlmAdapterFactory llmAdapterFactory) {
        InMemoryLlmRuntimePort runtime = new InMemoryLlmRuntimePort();
        for (LlmAdapter adapter : adapterList) {
            String providerId = adapter.providerId();
            runtime.registerAdapter(providerId, adapter);
        }
        // 按渠道模板注册表补齐协议路由适配器：任何模板 provider（qwen/zhipu/doubao/anthropic/ollama…）
        // 与 custom 都无需单独写 Bean，运行时按模型设置中的 protocol 动态分派。
        for (ChannelPreset preset : ChannelPresets.all()) {
            if (!runtime.hasAdapter(preset.id())) {
                runtime.registerAdapter(preset.id(), llmAdapterFactory.create(preset.id()));
            }
        }
        // 兜底：用户在控制台填写了模板之外的 providerCode 时，按其 protocol 动态路由，
        // 不再需要为每个新渠道注册 Bean。
        runtime.setFallbackFactory(llmAdapterFactory::create);
        return runtime;
    }

    @Bean
    public DeepSeekAdapter deepSeekAdapter(
            ObjectMapper objectMapper,
            @Value("${harness.llm.deepseek.base-url:${LLM_BASE_URL:${DEEPSEEK_BASE_URL:http://127.0.0.1:8777/v1}}}") String baseUrl,
            @Value("${harness.llm.deepseek.api-key:${LLM_API_KEY:${DEEPSEEK_API_KEY:sk-local}}}") String apiKey,
            @Value("${harness.llm.deepseek.max-tokens:8192}") int maxTokens,
            @Value("${harness.llm.deepseek.context-window:128000}") int contextWindow,
            @Value("${harness.llm.deepseek.default-model:${LLM_DEFAULT_MODEL:${DEEPSEEK_DEFAULT_MODEL:deepseek}}}") String defaultModel
    ) {
        var models = List.of(
                new DirectSeekCatalogModel(defaultModel, defaultModel, null, contextWindow, maxTokens)
        );
        ResolvedRetryPolicy retryPolicy = new ResolvedRetryPolicy.Normal(
                500, 10_000, 0.1, 2,
                LlmErrorCodes.DEFAULT_RETRYABLE_CODES
        );
        var options = new DeepSeekAdapterOptions(baseUrl, apiKey, maxTokens, contextWindow,
                DeepSeekAdapter.DEFAULT_STREAM_IDLE_TIMEOUT_MS, models, retryPolicy);
        return new DeepSeekAdapter(options, objectMapper);
    }
    /**
     * openai Adapter。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @param objectMapper object Mapper参数。
     * @return 方法执行结果。
     */


    @Bean
    public OpenAiCompatibleAdapter openaiAdapter(ObjectMapper objectMapper) {
        var options = new DeepSeekAdapterOptions(
                "https://api.openai.com/v1",
                System.getenv("OPENAI_API_KEY") != null ? System.getenv("OPENAI_API_KEY") : "",
                4096, 128000, DeepSeekAdapter.DEFAULT_STREAM_IDLE_TIMEOUT_MS,
                List.of(), null);
        return new OpenAiCompatibleAdapter("openai", options, objectMapper);
    }
    /**
     * ollama Adapter。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @param objectMapper object Mapper参数。
     * @return 方法执行结果。
     */


    @Bean
    public OpenAiCompatibleAdapter ollamaAdapter(ObjectMapper objectMapper) {
        var options = new DeepSeekAdapterOptions(
                "http://127.0.0.1:11434/v1",
                "ollama",
                4096, 128000, DeepSeekAdapter.DEFAULT_STREAM_IDLE_TIMEOUT_MS,
                List.of(), null);
        return new OpenAiCompatibleAdapter("ollama", options, objectMapper);
    }

    // ── 第二阶段：Shell + 文件系统基础设施 Bean ────────────────────

    @Bean
    public IShellExecutor shellExecutor(
            ISandboxPolicyService sandboxPolicyService,
            @Value("${harness.agent.default-cwd:#{systemProperties['user.dir']}}") String defaultCwd,
            @Value("${harness.sandbox.shell-enabled:true}") boolean sandboxEnabled,
            dev.myharness.domain.sandbox.service.SandboxExtraRootsRegistry sandboxExtraRootsRegistry
    ) {
        IShellExecutor raw = new LocalShellExecutor();
        // 沙箱开关：默认启用，可通过 harness.sandbox.shell-enabled=false 回退裸执行
        return sandboxEnabled
                ? new SandboxedShellExecutor(raw, sandboxPolicyService, defaultCwd, sandboxExtraRootsRegistry::current)
                : raw;
    }

    @Bean
    public IFsPort fsService(
            @Value("${harness.agent.default-cwd:#{systemProperties['user.dir']}}") String defaultCwd,
            ISandboxPolicyService sandboxPolicyService,
            @Value("${harness.sandbox.fs-enabled:true}") boolean sandboxEnabled,
            dev.myharness.domain.sandbox.service.SandboxExtraRootsRegistry sandboxExtraRootsRegistry
    ) {
        return sandboxEnabled
                ? new SandboxedFsService(defaultCwd, sandboxPolicyService, sandboxExtraRootsRegistry::current)
                : new LocalFsService(defaultCwd);
    }

    @Bean
    public IWebPort webService(
            @Value("${harness.web.search-api-base:}") String searchApiBase,
            @Value("${harness.web.search-api-key:}") String searchApiKey
    ) {
        if (searchApiBase != null && !searchApiBase.isBlank() && searchApiKey != null && !searchApiKey.isBlank()) {
            return new LocalWebService(searchApiBase, searchApiKey);
        }
        return new LocalWebService();
    }

    // ── 凭据层 ────────────────────────────────────────

    @Bean
    public ICredentialProviderPort credentialProviderPort(
            @Value("${harness.credentials.home:${user.home}/.my-harness}") String mhHome
    ) {
        LocalCredentialProviderPort port = new LocalCredentialProviderPort(Path.of(mhHome));
        port.init();
        return port;
    }

    // ── 存储层 ────────────────────────────────────────────

    @Bean
    public IStorageBackendPort storageBackendPort(
            ObjectMapper objectMapper,
            @Value("${harness.storage.root:#{systemProperties['user.home']}/.my-harness/storage}") String storageRoot
    ) {
        return new JsonStorageBackendPort(Path.of(storageRoot), objectMapper);
    }

    // ── 守卫层 ───────────────────────────────────────────────

    @Bean
    public ITerminalPort terminalPort(
            @Value("${harness.terminal.default-cwd:#{systemProperties['user.dir']}}") String defaultCwd
    ) {
        return new LocalTerminalPort(defaultCwd);
    }

    // ── 调度层 ───────────────────────────────────────────
    /**
     * schedule Repository。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @return 方法执行结果。
     */


    @Bean
    public IScheduleRepository scheduleRepository() {
        return new InMemoryScheduleRepository();
    }

    // ── 任务层 ───────────────────────────────────────────────
    /**
     * job Registry Repository。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @return 方法执行结果。
     */


    @Bean
    public IJobRegistryRepository jobRegistryRepository() {
        return new InMemoryJobRegistryRepository();
    }

    // ── 钩子层 ──────────────────────────────────────────────
    /**
     * hook Runner Port。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @return 方法执行结果。
     */


    @Bean
    public IHookRunnerPort hookRunnerPort() {
        return new LocalShellHookRunner();
    }

    // ── 技能层 ──────────────────────────────────────────────

    @Bean
    public FilesystemSkillProviderPort skillProviderPort(
            HarnessExtensionsProperties extensions,
            @Value("${harness.credentials.home:${user.home}/.my-harness}") String defaultMhHome
    ) {
        HarnessExtensionsProperties.Skills skills = extensions.getSkills();
        String configuredHome = skills.getHome();
        Path mhHome = Path.of(configuredHome.isBlank() ? defaultMhHome : configuredHome);
        Path bundledDir = skills.getBundledDir().isBlank() ? null : Path.of(skills.getBundledDir());
        List<Path> customRoots = skills.getRoots().stream()
                .filter(root -> root != null && !root.isBlank())
                .map(Path::of)
                .toList();
        return new FilesystemSkillProviderPort(
                mhHome,
                bundledDir,
                "filesystem",
                customRoots,
                skills.isEnabled(),
                skills.isProjectEnabled()
        );
    }

    // ── LSP 层 ────────────────────────────────────────────────

    // ── 代码运行时层 ───────────────────────────────────────
    /**
     * code Runtime Port。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @return 方法执行结果。
     */


    @Bean
    public ICodeRuntimePort codeRuntimePort() {
        return new LocalCodeRuntimePort();
    }

    // ── ACP 层 ────────────────────────────────────────────────

    @Bean
    public IAcpAgentPort acpAgentPort(
            @Value("${harness.acp.command:}") String command
    ) {
        if (command == null || command.isBlank()) {
            return new StubAcpAgentPort();
        }
        return new StdioAcpAgentPort(command, List.of());
    }

    // ── 子智能体进程外提供方 ────────────────────────

    @Bean
    public AcpSubagentProvider acpSubagentProvider(
            @Value("${harness.subagent.acp.command:}") String command,
            @Value("${harness.agent.default-cwd:#{systemProperties['user.dir']}}") String cwd
    ) {
        if (command == null || command.isBlank()) return null;
        return new AcpSubagentProvider(command, List.of(), cwd, Map.of(), 300_000);
    }

    @Bean
    public CodexSubagentProvider codexSubagentProvider(
            @Value("${harness.subagent.codex.command:codex}") String command,
            @Value("${harness.agent.default-cwd:#{systemProperties['user.dir']}}") String cwd
    ) {
        return new CodexSubagentProvider(command, List.of(), cwd, Map.of(), 300_000);
    }

    @Bean
    public ClaudeCodeSubagentProvider claudeCodeSubagentProvider(
            @Value("${harness.subagent.claude-code.command:claude}") String command,
            @Value("${harness.agent.default-cwd:#{systemProperties['user.dir']}}") String cwd
    ) {
        return new ClaudeCodeSubagentProvider(command, List.of(), cwd, Map.of(), 300_000);
    }

    // ── 工作流层 ───────────────────────────────────────────
    /**
     * workflow Engine Port。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @return 方法执行结果。
     */


    @Bean
    public IWorkflowEnginePort workflowEnginePort() {
        return new LocalWorkflowEnginePort();
    }

    // ── Typert 层 ─────────────────────────────────────────────
    /**
     * typert Registry Contract。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @return 方法执行结果。
     */


    @Bean
    public ITypertRegistryContract typertRegistryContract() {
        return new InMemoryTypertRegistry();
    }
    /**
     * typert Protocol Loader。
     * 流程：适配外部协议或资源 → 调用底层能力 → 返回结果。
     * @param objectMapper object Mapper参数。
     * @return 方法执行结果。
     */


    @Bean
    public TypertProtocolLoader typertProtocolLoader(ObjectMapper objectMapper) {
        return new TypertProtocolLoader(objectMapper);
    }

    // ── 会话投影缓存层 ─────────────────────────────────────

    @Bean
    public ISessionProjectionCache sessionProjectionCache() {
        return new InMemorySessionProjectionCache();
    }

}
