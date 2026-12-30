package dev.myharness.api;

import dev.myharness.api.dto.AvailableModelResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IHarnessRuntimeModelQueryApi {

    Response<List<AvailableModelResponseDTO>> queryAll();
}
