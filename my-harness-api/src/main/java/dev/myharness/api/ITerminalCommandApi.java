package dev.myharness.api;

import dev.myharness.api.dto.TerminalOpenRequestDTO;
import dev.myharness.api.dto.TerminalSendRequestDTO;
import dev.myharness.api.dto.TerminalSendResponseDTO;
import dev.myharness.api.dto.TerminalSessionResponseDTO;
import dev.myharness.api.response.Response;

public interface ITerminalCommandApi {

    Response<TerminalSessionResponseDTO> open(TerminalOpenRequestDTO request);

    Response<TerminalSendResponseDTO> send(String sessionId, TerminalSendRequestDTO request);

    Response<TerminalSessionResponseDTO> close(String sessionId);
}
