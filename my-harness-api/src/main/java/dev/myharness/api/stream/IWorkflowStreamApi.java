package dev.myharness.api.stream;

import dev.myharness.api.dto.StartWorkflowRequestDTO;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

public interface IWorkflowStreamApi {

    SseEmitter stream(StartWorkflowRequestDTO request);
}
