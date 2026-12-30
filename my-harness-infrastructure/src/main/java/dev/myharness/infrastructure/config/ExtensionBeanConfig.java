package dev.myharness.infrastructure.config;

import dev.myharness.domain.agent.service.subagent.SubagentRegistry;
import dev.myharness.domain.tool.adapter.ToolRegistry;
import dev.myharness.infrastructure.adapter.extension.ExtensionConfigStore;
import dev.myharness.infrastructure.adapter.extension.ExtensionManagementService;
import dev.myharness.infrastructure.adapter.extension.McpRuntime;
import dev.myharness.infrastructure.adapter.skill.FilesystemSkillProviderPort;
import dev.myharness.infrastructure.adapter.subagent.AcpSubagentProvider;
import dev.myharness.infrastructure.adapter.subagent.ClaudeCodeSubagentProvider;
import dev.myharness.infrastructure.adapter.subagent.CodexSubagentProvider;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.nio.file.Path;

/**
 * 扩展管理装配：可写配置存储、MCP 运行时与管理服务。
 *
 * <p>调用流程：触发层/Agent 工具 → ExtensionManagementService → 各运行时。</p>
 */
@Configuration
public class ExtensionBeanConfig {

    @Bean
    public ExtensionConfigStore extensionConfigStore(
            ObjectMapper objectMapper,
            @Value("${harness.config.dir:${user.home}/.my-harness}") String configDir
    ) {
        ExtensionConfigStore store = new ExtensionConfigStore(objectMapper, Path.of(configDir, "extensions.json"));
        store.init();
        return store;
    }

    @Bean
    public McpRuntime mcpRuntime(ToolRegistry toolRegistry) {
        return new McpRuntime(toolRegistry);
    }

    @Bean
    public ExtensionManagementService extensionManagementService(
            dev.myharness.domain.skill.ISkillService skillService,
            FilesystemSkillProviderPort skillProviderPort,
            HarnessExtensionsProperties properties,
            ExtensionConfigStore store,
            McpRuntime mcpRuntime,
            SubagentRegistry subagentRegistry,
            ObjectProvider<ClaudeCodeSubagentProvider> claudeProvider,
            ObjectProvider<CodexSubagentProvider> codexProvider,
            ObjectProvider<AcpSubagentProvider> acpProvider,
            @Value("${harness.acp.command:}") String ymlAcpCommand,
            @Value("${harness.subagent.acp.command:}") String ymlAcpSubagentCommand,
            @Value("${harness.subagent.codex.command:codex}") String ymlCodexCommand,
            @Value("${harness.subagent.claude-code.command:claude}") String ymlClaudeCommand
    ) {
        return new ExtensionManagementService(skillService, skillProviderPort, properties, store,
                mcpRuntime, subagentRegistry, claudeProvider, codexProvider, acpProvider,
                ymlAcpCommand, ymlAcpSubagentCommand, ymlCodexCommand, ymlClaudeCommand);
    }
}
