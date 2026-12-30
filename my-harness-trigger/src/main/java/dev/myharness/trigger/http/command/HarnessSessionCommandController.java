package dev.myharness.trigger.http.command;

import dev.myharness.api.dto.SessionRestoreResponseDTO;
import dev.myharness.api.response.Response;
import dev.myharness.cases.session.ISessionRestoreCase;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/harness/sessions")
public class HarnessSessionCommandController {

    private final ISessionRestoreCase sessionRestoreCase;

    public HarnessSessionCommandController(ISessionRestoreCase sessionRestoreCase) {
        this.sessionRestoreCase = sessionRestoreCase;
    }

    @PostMapping("/{sessionId}/restore")
    public Response<SessionRestoreResponseDTO> restore(@PathVariable("sessionId") String sessionId) {
        return Response.success(sessionRestoreCase.execute(new dev.myharness.api.dto.SessionRestoreRequestDTO(sessionId)));
    }
}
