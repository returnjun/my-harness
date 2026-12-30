package dev.myharness.api;

import dev.myharness.api.dto.ActivatePluginRequestDTO;
import dev.myharness.api.dto.ActivatePluginResponseDTO;
import dev.myharness.api.dto.InstallPluginRequestDTO;
import dev.myharness.api.dto.InstallPluginResponseDTO;
import dev.myharness.api.dto.PluginLifecycleResponseDTO;
import dev.myharness.api.dto.RunPluginRequestDTO;
import dev.myharness.api.dto.RunPluginResponseDTO;
import dev.myharness.api.response.Response;

public interface IHarnessPluginCommandApi {

    Response<InstallPluginResponseDTO> installPlugin(InstallPluginRequestDTO request);

    Response<ActivatePluginResponseDTO> activatePlugin(ActivatePluginRequestDTO request);

    Response<RunPluginResponseDTO> runPlugin(RunPluginRequestDTO request);

    Response<PluginLifecycleResponseDTO> disablePlugin(String pluginId);

    Response<PluginLifecycleResponseDTO> enablePlugin(String pluginId);

    Response<PluginLifecycleResponseDTO> uninstallPlugin(String pluginId);
}
