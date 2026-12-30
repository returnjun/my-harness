package dev.myharness.domain.session.event.model.valobj;

import dev.myharness.domain.model.entity.Message;
import dev.myharness.domain.llm.model.valobj.TokenUsage;

/**
 * AssistantMessagePayload 表示AssistantMessagePayload消息。
 */
public record AssistantMessagePayload(
        long turn,
        long step,
        Message message,
        TokenUsage usage
) {}
