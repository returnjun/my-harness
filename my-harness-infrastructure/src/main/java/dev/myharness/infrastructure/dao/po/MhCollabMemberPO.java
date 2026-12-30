package dev.myharness.infrastructure.dao.po;

import java.time.Instant;

/**
 * 协同对话参与人（OWNER / MEMBER）。
 *
 */
public record MhCollabMemberPO(
        String conversationId,
        String userId,
        String username,
        String nickname,
        String avatar,
        String role,
        Instant joinedAt
) {
}
