package dev.myharness.infrastructure.dao.po;

import java.time.Instant;

/**
 * 协同项目参与人：OWNER/MEMBER。
 *
 */
public record MhCollabProjectMemberPO(
        String projectId,
        String userId,
        String username,
        String nickname,
        String avatar,
        String role,
        Instant joinedAt
) {
}
