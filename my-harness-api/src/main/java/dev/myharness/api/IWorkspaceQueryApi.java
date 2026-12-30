package dev.myharness.api;

import dev.myharness.api.dto.WorkspaceEntryResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;
import java.util.Map;

public interface IWorkspaceQueryApi {

    Response<List<WorkspaceEntryResponseDTO>> getWorkspaces();

    /**
     * 列出指定路径下的子目录（目录选择器）。
     * <p>返回字段：current 当前绝对路径 / home 用户主目录 / parent 上级目录（可为 null）/
     * dirs 子目录名列表 / error 路径无效时的提示。</p>
     */
    Response<Map<String, Object>> listDirectories(String path);
}
