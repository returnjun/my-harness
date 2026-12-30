package dev.myharness.infrastructure.dao.po;

import java.time.Instant;

/**
 * 飞书 Bot 配置持久化记录。app_secret 明文不落库，secretRef 指向本地凭据文件键名。
 *
 */
public record FeishuBotPO(
        String botId,
        String botName,
        String appId,
        String secretRef,
        Integer enabled,
        String agentBaseId,
        String channelCode,
        String cwd,
        Integer groupRequireMention,
        Instant createdAt,
        Instant updatedAt
) {
}
