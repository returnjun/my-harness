package dev.myharness.api;

import dev.myharness.api.response.Response;
import java.util.Map;

/**
 * API for reading the effective harness configuration.
 */
public interface IHarnessConfigQueryApi {

    Response<Map<String, Object>> effectiveConfig();
}
