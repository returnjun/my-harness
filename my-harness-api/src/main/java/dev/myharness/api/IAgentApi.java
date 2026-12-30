package dev.myharness.api;

import dev.myharness.api.dto.AgentMessageRequestDTO;
import dev.myharness.api.dto.AgentMessageResponseDTO;
import dev.myharness.api.dto.AgentToolCallEventResponseDTO;
import dev.myharness.api.response.Response;

public interface IAgentApi {
    Response<AgentMessageResponseDTO> sendMessage(AgentMessageRequestDTO request);

    Response<AgentMessageResponseDTO> sendMessageStreaming(
            AgentMessageRequestDTO request,
            java.util.function.Consumer<String> deltaSink,
            java.util.function.Consumer<String> reasoningSink,
            java.util.function.Consumer<AgentToolCallEventResponseDTO> toolCallSink,
            Runnable finishSink);

    Response<String> getAgentStatus(String agentId);

    Response<Void> cancelAgent(String agentId);
}
