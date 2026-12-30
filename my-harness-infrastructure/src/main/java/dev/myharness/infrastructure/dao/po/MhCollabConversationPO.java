package dev.myharness.infrastructure.dao.po;

import java.time.Instant;

/**
 * 协同对话记录。
 *
 */
public record MhCollabConversationPO(
        String conversationId,
        String title,
        String workspaceId,
        String agentId,
        String projectId,
        String ownerUserId,
        String ownerName,
        Instant createdAt
) {
}
