package dev.myharness.api;

import dev.myharness.api.dto.InstalledPluginResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IHarnessInstalledPluginQueryApi {

    Response<List<InstalledPluginResponseDTO>> listInstalledPlugins();
}
