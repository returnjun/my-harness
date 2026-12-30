package dev.myharness.api.dto;

/**
 * 飞书 Bot 展示视图（不含任何 secret）。
 *
 * @param botId        Bot ID
 * @param botName      展示名
 * @param appId        App ID
 * @param secretRef    凭据引用键（明文在本地凭据文件中）
 * @param secretConfigured 是否已配置 app_secret
 * @param enabled      是否启用（启用 = 目标在线）
 * @param agentBaseId  Agent 基础 ID
 * @param channelCode  模型渠道
 * @param cwd          Agent 工作目录
 * @param groupRequireMention 群聊是否要求 @机器人
 * @param connectionState 运行时连接状态：IDLE/CONNECTING/CONNECTED/ERROR
 * @param lastError    最近一次连接错误
 * @param updatedAt    更新时间（ISO-8601）
 *
 */
public record FeishuBotDTO(
        String botId,
        String botName,
        String appId,
        String secretRef,
        boolean secretConfigured,
        boolean enabled,
        String agentBaseId,
        String channelCode,
        String cwd,
        boolean groupRequireMention,
        String connectionState,
        String lastError,
        String updatedAt
) {
}
