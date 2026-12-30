package dev.myharness.trigger.service.command;

import dev.myharness.api.dto.StartWorkflowRequestDTO;
import dev.myharness.api.dto.WorkflowEventResponseDTO;
import dev.myharness.api.dto.WorkflowStartResponseDTO;
import dev.myharness.api.IWorkflowCommandApi;
import dev.myharness.api.response.Response;
import dev.myharness.cases.workflow.IWorkflowCase;
import java.util.function.Consumer;
import org.springframework.stereotype.Service;

@Service
public class WorkflowCommandApi implements IWorkflowCommandApi {

    private final IWorkflowCase workflowCase;

    public WorkflowCommandApi(IWorkflowCase workflowCase) {
        this.workflowCase = workflowCase;
    }

    public Response<WorkflowStartResponseDTO> start(StartWorkflowRequestDTO request) {
        return execute(() -> workflowCase.start(request));
    }

    public Response<WorkflowStartResponseDTO> startStreaming(
            StartWorkflowRequestDTO request,
            Consumer<WorkflowEventResponseDTO> eventSink
    ) {
        return execute(() -> workflowCase.startStreaming(request, eventSink));
    }

    public Response<Void> cancel(String runId, String reason) {
        return execute(() -> {
            workflowCase.cancel(runId, reason);
            return null;
        });
    }

    private <T> Response<T> execute(java.util.function.Supplier<T> action) {
        try {
            return Response.success(action.get());
        } catch (IllegalArgumentException exception) {
            return Response.invalidArgument(exception.getMessage());
        } catch (RuntimeException exception) {
            return Response.internalError(exception.getMessage());
        }
    }
}
