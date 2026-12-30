package dev.myharness.api.stream;

import dev.myharness.api.dto.AgentMessageRequestDTO;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

public interface IAgentStreamApi {

    SseEmitter sendMessageStreaming(AgentMessageRequestDTO request);
}
