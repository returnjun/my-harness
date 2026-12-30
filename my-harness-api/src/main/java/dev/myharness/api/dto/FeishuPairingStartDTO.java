package dev.myharness.api.dto;

/**
 * 一键绑定飞书的请求。
 *
 * @param botName     应用展示名（预填到新飞书应用）
 * @param agentBaseId Bot 的 Agent 基础 ID；为空默认 feishu-agent
 *
 */
public record FeishuPairingStartDTO(
        String botName,
        String agentBaseId
) {
}
