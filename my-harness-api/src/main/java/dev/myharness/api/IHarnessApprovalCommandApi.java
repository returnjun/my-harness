package dev.myharness.api;

import dev.myharness.api.dto.ApprovalActionResponseDTO;
import dev.myharness.api.response.Response;

public interface IHarnessApprovalCommandApi {

    Response<ApprovalActionResponseDTO> approve(String sessionId);
}
