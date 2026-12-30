package dev.myharness.api;

import dev.myharness.api.dto.ResolveRuntimeApprovalRequestDTO;
import dev.myharness.api.dto.ResolveRuntimeApprovalResponseDTO;
import dev.myharness.api.dto.RuntimeApprovalResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IRuntimeApprovalApi {

    Response<List<RuntimeApprovalResponseDTO>> listPending();

    Response<ResolveRuntimeApprovalResponseDTO> resolve(
            String approvalId,
            ResolveRuntimeApprovalRequestDTO request
    );
}
