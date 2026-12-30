package dev.myharness.trigger.service.command;

import dev.myharness.api.dto.ApprovalActionResponseDTO;
import dev.myharness.api.IHarnessApprovalCommandApi;
import dev.myharness.api.response.Response;
import dev.myharness.cases.task.IApprovalCommandCase;
import org.springframework.stereotype.Service;

@Service
public class HarnessApprovalCommandApi implements IHarnessApprovalCommandApi {
    private final IApprovalCommandCase approvalCommandCase;

    public HarnessApprovalCommandApi(IApprovalCommandCase approvalCommandCase) {
        this.approvalCommandCase = approvalCommandCase;
    }

    public Response<ApprovalActionResponseDTO> approve(String sessionId) {
        return execute(() -> {
            var result = approvalCommandCase.approve(sessionId);
            return new ApprovalActionResponseDTO(
                    result.sessionId(), result.status(), result.message(), result.operatedAt()
            );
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
