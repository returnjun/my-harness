package dev.myharness.trigger.service.command;

import dev.myharness.api.dto.ActivateModelSettingRequestDTO;
import dev.myharness.api.dto.DeleteModelSettingRequestDTO;
import dev.myharness.api.dto.ModelSettingResponseDTO;
import dev.myharness.api.dto.SaveModelSettingRequestDTO;
import dev.myharness.api.IHarnessModelSettingCommandApi;
import dev.myharness.api.response.Response;
import dev.myharness.cases.runtime.IModelSettingCommandCase;
import org.springframework.stereotype.Service;

@Service
public class HarnessModelSettingCommandApi implements IHarnessModelSettingCommandApi {
    private final IModelSettingCommandCase modelSettingCommandCase;

    public HarnessModelSettingCommandApi(IModelSettingCommandCase modelSettingCommandCase) {
        this.modelSettingCommandCase = modelSettingCommandCase;
    }

    public Response<ModelSettingResponseDTO> save(SaveModelSettingRequestDTO request) {
        return execute(() -> {
            var setting = modelSettingCommandCase.save(new SaveModelSettingRequestDTO(
                    request.channelCode(), request.displayName(), request.providerCode(), request.modelCode(),
                    request.baseUrl(), request.apiKeyRef(), request.protocol(), request.enabled()
            ));
            return toResponse(setting);
        });
    }

    public Response<Void> delete(String channelCode) {
        return execute(() -> {
            modelSettingCommandCase.delete(new DeleteModelSettingRequestDTO(channelCode));
            return null;
        });
    }

    public Response<ModelSettingResponseDTO> activate(ActivateModelSettingRequestDTO request) {
        return execute(() -> {
            var setting = modelSettingCommandCase.activate(request);
            return toResponse(setting);
        });
    }

    private ModelSettingResponseDTO toResponse(ModelSettingResponseDTO setting) {
        return new ModelSettingResponseDTO(
                setting.channelCode(), setting.displayName(), setting.providerCode(), setting.modelCode(),
                setting.baseUrl(), setting.apiKeyRef(), setting.protocol(),
                setting.enabled(), setting.active(), setting.updatedAt()
        );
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
