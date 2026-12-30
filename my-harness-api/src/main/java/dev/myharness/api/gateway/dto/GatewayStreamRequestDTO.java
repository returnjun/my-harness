package dev.myharness.api.gateway.dto;

import dev.myharness.api.dto.AgentMessageRequestDTO;
import dev.myharness.api.dto.StartWorkflowRequestDTO;

public record GatewayStreamRequestDTO(
        String source,
        AgentMessageRequestDTO agent,
        StartWorkflowRequestDTO workflow
) {
    public GatewayStreamRequestDTO {
        if (source == null || source.isBlank()) {
            throw new IllegalArgumentException("source must be non-blank");
        }
    }
}
