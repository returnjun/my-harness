package dev.myharness.api;

import dev.myharness.api.dto.SubmitTaskRequestDTO;
import dev.myharness.api.dto.SubmitTaskResponseDTO;
import dev.myharness.api.response.Response;

public interface IHarnessTaskApi {
    Response<SubmitTaskResponseDTO> submitTask(SubmitTaskRequestDTO request);
}
