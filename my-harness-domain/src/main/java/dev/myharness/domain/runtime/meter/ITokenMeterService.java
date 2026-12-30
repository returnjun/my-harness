package dev.myharness.domain.runtime.meter;

import dev.myharness.domain.runtime.meter.model.valobj.TokenUsageSummaryVO;

public interface ITokenMeterService {

    TokenUsageSummaryVO summarize(String sessionId);
}
