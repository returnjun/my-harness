package dev.myharness.domain.runtime.meter.model.valobj;

import dev.myharness.domain.llm.model.valobj.TokenUsage;

public record TokenUsageSummaryVO(
        String sessionId,
        long modelCalls,
        TokenUsage total
) {
}
