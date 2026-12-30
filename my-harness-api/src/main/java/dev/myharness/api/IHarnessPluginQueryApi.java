package dev.myharness.api;

import dev.myharness.api.dto.InstalledPluginResponseDTO;
import dev.myharness.api.dto.PluginInventoryResponseDTO;
import dev.myharness.api.dto.QueryPluginStatusResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IHarnessPluginQueryApi {

    Response<List<InstalledPluginResponseDTO>> listInstalledPlugins();

    Response<PluginInventoryResponseDTO> listPluginInventory();

    Response<QueryPluginStatusResponseDTO> queryPluginStatus(String pluginId);
}
