package dev.myharness.infrastructure.dao.po;

import java.time.Instant;

/**
 * 协同项目：对话的组织单元，项目参与人对项目内对话可见。
 *
 */
public record MhCollabProjectPO(
        String projectId,
        String name,
        String ownerUserId,
        String ownerName,
        Instant createdAt
) {
}
