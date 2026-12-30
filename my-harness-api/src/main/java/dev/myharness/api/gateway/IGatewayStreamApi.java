package dev.myharness.api.gateway;

import dev.myharness.api.gateway.dto.GatewayStreamRequestDTO;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

public interface IGatewayStreamApi {

    SseEmitter stream(GatewayStreamRequestDTO request);
}
