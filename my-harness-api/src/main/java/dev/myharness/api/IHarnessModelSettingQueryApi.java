package dev.myharness.api;

import dev.myharness.api.dto.ModelSettingResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IHarnessModelSettingQueryApi {

    Response<List<ModelSettingResponseDTO>> queryAll();
}
