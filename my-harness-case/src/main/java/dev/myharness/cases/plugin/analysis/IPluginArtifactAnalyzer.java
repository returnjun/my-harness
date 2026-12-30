package dev.myharness.cases.plugin.analysis;

import dev.myharness.api.dto.PluginArtifactCandidateDTO;
import java.nio.file.Path;
import java.util.List;

public interface IPluginArtifactAnalyzer {

    PluginArtifactCandidateDTO analyzeJar(Path jarPath);

    List<PluginArtifactCandidateDTO> analyzeMavenDependency(String pomXml);
}
