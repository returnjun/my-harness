package dev.myharness.api;

import dev.myharness.api.dto.ConversationMessageResponseDTO;
import dev.myharness.api.dto.ConversationSessionSummaryResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IHarnessConsoleQueryApi {

    Response<List<ConversationSessionSummaryResponseDTO>> listRecentSessions(int limit, int offset);

    Response<List<ConversationMessageResponseDTO>> listMessages(String sessionId);
}
