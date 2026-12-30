package dev.myharness.domain.workflow.model.entity;

import dev.myharness.domain.workflow.model.valobj.WorkflowMeta;
import java.util.Map;
import java.util.Optional;

/**
 * WorkflowStartRequest 表示WorkflowStartRequest请求。
 */
public record WorkflowStartRequest(
        String script,
        WorkflowMeta meta,
        Optional<Object> args,
        Optional<String> subagentProvider,
        Optional<Integer> maxTotalAgents,
        String parentSessionId,
        String parentCwd
) {}
