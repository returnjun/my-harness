package dev.myharness.api;

import dev.myharness.api.dto.ActivateModelSettingRequestDTO;
import dev.myharness.api.dto.ModelSettingResponseDTO;
import dev.myharness.api.dto.SaveModelSettingRequestDTO;
import dev.myharness.api.response.Response;

public interface IHarnessModelSettingCommandApi {

    Response<ModelSettingResponseDTO> save(SaveModelSettingRequestDTO request);

    /**
     * 删除模型设置。
     *
     */
    Response<Void> delete(String channelCode);

    /**
     * 将指定模型渠道切换为当前生效渠道。
     */
    Response<ModelSettingResponseDTO> activate(ActivateModelSettingRequestDTO request);
}
