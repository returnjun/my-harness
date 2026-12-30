package dev.myharness.trigger.http.collab;

import dev.myharness.api.response.Response;
import dev.myharness.trigger.service.CollabService;
import dev.myharness.infrastructure.dao.IUserDirectoryDao;
import dev.myharness.infrastructure.dao.po.MhCollabConversationPO;
import dev.myharness.infrastructure.dao.po.MhCollabMemberPO;
import dev.myharness.infrastructure.dao.po.MhCollabMessagePO;
import dev.myharness.infrastructure.dao.po.MhCollabProjectMemberPO;
import dev.myharness.infrastructure.dao.po.MhCollabProjectPO;
import dev.myharness.infrastructure.dao.po.MhUserDirectoryPO;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;

/**
 * 协同对话 API：会话创建/分享、参与人管理、消息收发与实时事件流。
 * <p>
 * 所有接口要求已通过 IM 联合登录（拦截器注入 collab.userId / collab.username / collab.nickname）。
 *
 */
@RestController
@RequestMapping("/api/collab")
public class CollabController {

    private final CollabService collabService;
    private final IUserDirectoryDao userDirectoryDao;

    public CollabController(CollabService collabService, IUserDirectoryDao userDirectoryDao) {
        this.collabService = collabService;
        this.userDirectoryDao = userDirectoryDao;
    }

    /* ================= 会话 ================= */

    @PostMapping("/conversations")
    public Response<MhCollabConversationPO> create(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            return Response.success(collabService.createConversation(
                    user.userId(), user.username(), user.nickname(),
                    text(body.get("title")), text(body.get("workspaceId")), text(body.get("agentId")),
                    text(body.get("projectId"))));
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @GetMapping("/conversations")
    public Response<List<MhCollabConversationPO>> listMine(HttpServletRequest request) {
        AuthUser user = requireUser(request);
        return Response.success(collabService.listMyConversations(user.userId()));
    }

    @GetMapping("/conversations/{conversationId}")
    public Response<Map<String, Object>> detail(@PathVariable("conversationId") String conversationId, HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.requireMember(conversationId, user.userId());
            return Response.success(Map.of(
                    "conversation", collabService.requireConversation(conversationId),
                    "members", collabService.listMembers(conversationId)));
        } catch (SecurityException e) {
            return Response.fail("40300", e.getMessage());
        } catch (IllegalArgumentException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /* ================= 参与人 ================= */

    /** Owner 重命名对话 */
    @org.springframework.web.bind.annotation.PutMapping("/conversations/{conversationId}")
    public Response<Void> rename(@PathVariable("conversationId") String conversationId,
                                 @RequestBody Map<String, Object> body,
                                 HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.renameConversation(conversationId, user.userId(), text(body.get("title")));
            return Response.success(null);
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /** Owner 调整对话归属项目（projectId 为空 → 未分组） */
    @org.springframework.web.bind.annotation.PutMapping("/conversations/{conversationId}/project")
    public Response<Void> updateProject(@PathVariable("conversationId") String conversationId,
                                        @RequestBody Map<String, Object> body,
                                        HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.updateConversationProject(conversationId, user.userId(), text(body.get("projectId")));
            return Response.success(null);
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /** Owner 删除对话（级联清理消息与参与人） */
    @DeleteMapping("/conversations/{conversationId}")
    public Response<Void> delete(@PathVariable("conversationId") String conversationId, HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.deleteConversation(conversationId, user.userId());
            return Response.success(null);
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @PostMapping("/conversations/{conversationId}/members")
    public Response<MhCollabMemberPO> addMember(@PathVariable("conversationId") String conversationId,
                                                 @RequestBody Map<String, Object> body,
                                                 HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            return Response.success(collabService.addMember(conversationId, user.userId(), text(body.get("username"))));
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @DeleteMapping("/conversations/{conversationId}/members/{userId}")
    public Response<Void> removeMember(@PathVariable("conversationId") String conversationId,
                                       @PathVariable("userId") String userId,
                                       HttpServletRequest request) {
        try {
            AuthUser operator = requireUser(request);
            collabService.removeMember(conversationId, operator.userId(), userId);
            return Response.success(null);
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /** 分享加入：持有对话 ID 的登录用户自助加入 */
    @PostMapping("/conversations/{conversationId}/join")
    public Response<MhCollabMemberPO> join(@PathVariable("conversationId") String conversationId, HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            return Response.success(collabService.join(conversationId, user.userId(), user.username(), user.nickname()));
        } catch (IllegalArgumentException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /** 用户目录搜索（添加参与人候选，按 id/用户名/昵称匹配） */
    @GetMapping("/users")
    public Response<List<MhUserDirectoryPO>> searchUsers(@RequestParam(value = "q", required = false) String keyword,
                                                          HttpServletRequest request) {
        requireUser(request);
        return Response.success(userDirectoryDao.search(keyword == null ? "" : keyword));
    }

    /* ================= 项目 ================= */

    @PostMapping("/projects")
    public Response<MhCollabProjectPO> createProject(@RequestBody Map<String, Object> body, HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            return Response.success(collabService.createProject(
                    user.userId(), user.username(), user.nickname(), text(body.get("name"))));
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @GetMapping("/projects")
    public Response<List<MhCollabProjectPO>> listProjects(HttpServletRequest request) {
        AuthUser user = requireUser(request);
        return Response.success(collabService.listMyProjects(user.userId()));
    }

    /** Owner 重命名项目 */
    @PutMapping("/projects/{projectId}")
    public Response<Void> renameProject(@PathVariable("projectId") String projectId,
                                        @RequestBody Map<String, Object> body,
                                        HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.renameProject(projectId, user.userId(), text(body.get("name")));
            return Response.success(null);
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @DeleteMapping("/projects/{projectId}")
    public Response<Void> deleteProject(@PathVariable("projectId") String projectId, HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.deleteProject(projectId, user.userId());
            return Response.success(null);
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @GetMapping("/projects/{projectId}/members")
    public Response<List<MhCollabProjectMemberPO>> listProjectMembers(@PathVariable("projectId") String projectId,
                                                                       HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.requireProjectVisible(projectId, user.userId());
            return Response.success(collabService.listProjectMembers(projectId));
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.fail("40300", e.getMessage());
        }
    }

    @PostMapping("/projects/{projectId}/members")
    public Response<MhCollabProjectMemberPO> addProjectMember(@PathVariable("projectId") String projectId,
                                                               @RequestBody Map<String, Object> body,
                                                               HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            String targetUserId = text(body.get("userId"));
            if (targetUserId == null || targetUserId.isBlank()) {
                // 兼容按用户名添加
                MhUserDirectoryPO dir = userDirectoryDao.findByUsername(text(body.get("username")) == null
                        ? "" : String.valueOf(text(body.get("username"))));
                targetUserId = dir != null ? dir.userId() : null;
            }
            // 好友列表添加场景：目录可能无记录，带上好友资料用于补建（含头像）
            return Response.success(collabService.addProjectMember(projectId, user.userId(), targetUserId,
                    text(body.get("username")), text(body.get("nickname")), text(body.get("avatar"))));
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @DeleteMapping("/projects/{projectId}/members/{userId}")
    public Response<Void> removeProjectMember(@PathVariable("projectId") String projectId,
                                              @PathVariable("userId") String userId,
                                              HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.removeProjectMember(projectId, user.userId(), userId);
            return Response.success(null);
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /* ================= 消息 ================= */

    @GetMapping("/conversations/{conversationId}/messages")
    public Response<List<MhCollabMessagePO>> messages(@PathVariable("conversationId") String conversationId,
                                                       @RequestParam(value = "afterId", required = false) Long afterId,
                                                       @RequestParam(value = "limit", defaultValue = "100") int limit,
                                                       HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.requireMember(conversationId, user.userId());
            return Response.success(collabService.listMessages(conversationId, afterId, limit));
        } catch (SecurityException e) {
            return Response.fail("40300", e.getMessage());
        } catch (IllegalArgumentException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    @PostMapping("/conversations/{conversationId}/messages")
    public Response<MhCollabMessagePO> sendMessage(@PathVariable("conversationId") String conversationId,
                                                    @RequestBody Map<String, Object> body,
                                                    HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            return Response.success(collabService.appendUserMessage(conversationId, user.userId(),
                    user.username(), user.nickname(), text(body.get("content")),
                    text(body.get("approvalMode")), text(body.get("channelCode")),
                    text(body.get("reasoningEffort"))));
        } catch (IllegalArgumentException | SecurityException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /** 用户停止当前会话正在执行的 Agent（对齐单聊「停止生成」，幂等：未在执行时静默返回） */
    @PostMapping("/conversations/{conversationId}/cancel-agent")
    public Response<Void> cancelAgent(@PathVariable("conversationId") String conversationId,
                                      HttpServletRequest request) {
        try {
            AuthUser user = requireUser(request);
            collabService.cancelConversationAgent(conversationId, user.userId());
            return Response.success(null);
        } catch (SecurityException e) {
            return Response.fail("40300", e.getMessage());
        } catch (IllegalArgumentException e) {
            return Response.invalidArgument(e.getMessage());
        }
    }

    /* ================= 实时事件流 ================= */

    @GetMapping(value = "/conversations/{conversationId}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter events(@PathVariable("conversationId") String conversationId,
                             @RequestParam(value = "afterId", defaultValue = "0") long afterId,
                             HttpServletRequest request) {
        AuthUser user = requireUser(request);
        return collabService.subscribe(conversationId, user.userId(), afterId);
    }

    /** 用户级事件流：登录即订阅一次，接收所有可见对话的列表级变更（侧边栏实时刷新，无需打开对话） */
    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter userEvents(HttpServletRequest request) {
        AuthUser user = requireUser(request);
        return collabService.subscribeUser(user.userId());
    }

    /* ================= 工具 ================= */

    private AuthUser requireUser(HttpServletRequest request) {
        Object userId = request.getAttribute("collab.userId");
        if (userId == null) {
            throw new SecurityException("需要登录后使用协同功能");
        }
        return new AuthUser(
                String.valueOf(userId),
                String.valueOf(request.getAttribute("collab.username")),
                request.getAttribute("collab.nickname") != null
                        ? String.valueOf(request.getAttribute("collab.nickname")) : null);
    }

    private record AuthUser(String userId, String username, String nickname) {
    }

    private String text(Object value) {
        return value != null ? String.valueOf(value) : null;
    }
}
