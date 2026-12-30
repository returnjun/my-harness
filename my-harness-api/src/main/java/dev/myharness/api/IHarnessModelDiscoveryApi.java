package dev.myharness.api;

import dev.myharness.api.dto.DiscoverModelsRequestDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IHarnessModelDiscoveryApi {

    Response<List<String>> discover(DiscoverModelsRequestDTO request);
}
