package dev.myharness.api;

import dev.myharness.api.dto.PendingApprovalResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IHarnessApprovalQueryApi {

    Response<List<PendingApprovalResponseDTO>> listPendingApprovals(int limit);
}
