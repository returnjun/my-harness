package dev.myharness.api;

import dev.myharness.api.dto.GoalViewResponseDTO;
import dev.myharness.api.response.Response;

public interface IGoalQueryApi {

    Response<GoalViewResponseDTO> getGoal(String sessionId);
}
