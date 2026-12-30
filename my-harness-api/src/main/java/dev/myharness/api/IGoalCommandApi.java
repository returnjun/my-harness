package dev.myharness.api;

import dev.myharness.api.dto.GoalCommandRequestDTO;
import dev.myharness.api.dto.GoalViewResponseDTO;
import dev.myharness.api.response.Response;

public interface IGoalCommandApi {

    Response<GoalViewResponseDTO> apply(String sessionId, GoalCommandRequestDTO request);
}
