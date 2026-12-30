package dev.myharness.infrastructure.dao.po;

import java.time.Instant;

/**
 * 协同消息（id 自增作为增量拉取游标；sender_type = USER / AGENT / SYSTEM）。
 *
 */
public record MhCollabMessagePO(
        Long id,
        String conversationId,
        String senderId,
        String senderName,
        String senderType,
        String content,
        Instant createdAt
) {
}
