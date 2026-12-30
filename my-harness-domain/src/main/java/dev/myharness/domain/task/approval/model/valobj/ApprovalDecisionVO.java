package dev.myharness.domain.task.approval.model.valobj;

import dev.myharness.domain.shared.model.valobj.HarnessStatusEnumVO;

/**
 * ApprovalDecisionVO 表示ApprovalDecision的领域值对象。
 */
public record ApprovalDecisionVO(
        HarnessStatusEnumVO status,
        boolean approvalRequired,
        String reason
) {
}
