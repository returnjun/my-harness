package dev.myharness.api;

import dev.myharness.api.dto.StartWorkflowRequestDTO;
import dev.myharness.api.dto.WorkflowEventResponseDTO;
import dev.myharness.api.dto.WorkflowStartResponseDTO;
import dev.myharness.api.response.Response;
import java.util.function.Consumer;

public interface IWorkflowCommandApi {

    Response<WorkflowStartResponseDTO> start(StartWorkflowRequestDTO request);

    Response<WorkflowStartResponseDTO> startStreaming(
            StartWorkflowRequestDTO request,
            Consumer<WorkflowEventResponseDTO> eventSink
    );

    Response<Void> cancel(String runId, String reason);
}
