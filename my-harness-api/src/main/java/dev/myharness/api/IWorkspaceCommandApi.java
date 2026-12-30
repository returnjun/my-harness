package dev.myharness.api;

import dev.myharness.api.dto.CreateWorkspaceRequestDTO;
import dev.myharness.api.dto.RenameWorkspaceRequestDTO;
import dev.myharness.api.dto.ReorderWorkspaceRequestDTO;
import dev.myharness.api.dto.WorkspaceEntryResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

public interface IWorkspaceCommandApi {

    Response<List<WorkspaceEntryResponseDTO>> createWorkspace(CreateWorkspaceRequestDTO request);

    Response<List<WorkspaceEntryResponseDTO>> deleteWorkspace(String name);

    Response<List<WorkspaceEntryResponseDTO>> renameWorkspace(String name, RenameWorkspaceRequestDTO request);

    Response<List<WorkspaceEntryResponseDTO>> reorderWorkspaces(ReorderWorkspaceRequestDTO request);
}
