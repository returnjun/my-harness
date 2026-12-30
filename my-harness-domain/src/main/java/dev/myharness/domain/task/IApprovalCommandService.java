package dev.myharness.domain.task;

import dev.myharness.domain.task.approval.model.valobj.ApprovalActionVO;

/**
 * IApprovalCommandService 封装IApprovalCommand命令的领域规则与流程。
 */
public interface IApprovalCommandService {

    ApprovalActionVO approve(String sessionId);
}
