package dev.myharness.domain.plugin.registry.adapter.port;

import dev.myharness.domain.plugin.registry.model.entity.HarnessPluginEntity;
import dev.myharness.domain.plugin.registry.model.valobj.PluginInventoryMetadataVO;
import java.util.Optional;

public interface IPluginInventoryMetadataPort {

    Optional<PluginInventoryMetadataVO> read(HarnessPluginEntity plugin);
}
