package dev.myharness.api;

import dev.myharness.api.dto.TerminalReadResponseDTO;
import dev.myharness.api.dto.TerminalSessionResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface ITerminalQueryApi {

    Response<List<TerminalSessionResponseDTO>> listSessions();

    Response<TerminalReadResponseDTO> read(String sessionId, int maxChars);
}
