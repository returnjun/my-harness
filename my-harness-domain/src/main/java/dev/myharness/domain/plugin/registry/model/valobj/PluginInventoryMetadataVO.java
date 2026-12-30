package dev.myharness.domain.plugin.registry.model.valobj;

public record PluginInventoryMetadataVO(
        String manifestPath,
        String author,
        String description,
        String scope
) {
}
