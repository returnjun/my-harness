package dev.myharness.trigger.service;

import dev.myharness.api.IAgentApi;
import dev.myharness.api.dto.AgentMessageRequestDTO;
import dev.myharness.api.dto.AgentMessageResponseDTO;
import dev.myharness.api.response.Response;
import dev.myharness.infrastructure.dao.ICollabConversationDao;
import dev.myharness.infrastructure.dao.ICollabMemberDao;
import dev.myharness.infrastructure.dao.ICollabMessageDao;
import dev.myharness.infrastructure.dao.ICollabProjectDao;
import dev.myharness.infrastructure.dao.ICollabProjectMemberDao;
import dev.myharness.infrastructure.dao.IUserDirectoryDao;
import dev.myharness.infrastructure.dao.po.MhCollabConversationPO;
import dev.myharness.infrastructure.dao.po.MhCollabMemberPO;
import dev.myharness.infrastructure.dao.po.MhCollabMessagePO;
import dev.myharness.infrastructure.dao.po.MhCollabProjectMemberPO;
import dev.myharness.infrastructure.dao.po.MhCollabProjectPO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 协同对话服务：共享会话、参与人、消息广播与 Agent 触发。
 * <p>
 * 对话与消息持久化在 harness 自有 MySQL；实时同步走 SSE 事件流；
 * 参与人来自 IM 联合登录的用户目录；绑定 Agent 的对话在成员发言后异步触发 Agent 并回写回复。
 *
 */
@Service
public class CollabService {

    private static final Logger log = LoggerFactory.getLogger(CollabService.class);

    private static final String ROLE_OWNER = "OWNER";
    private static final String ROLE_MEMBER = "MEMBER";
    private static final String SENDER_USER = "USER";
    private static final String SENDER_AGENT = "AGENT";
    private static final int MESSAGE_PULL_LIMIT = 200;

    private final ICollabConversationDao conversationDao;
    private final ICollabMemberDao memberDao;
    private final ICollabMessageDao messageDao;
    private final ICollabProjectDao projectDao;
    private final ICollabProjectMemberDao projectMemberDao;
    private final IUserDirectoryDao userDirectoryDao;
    private final IAgentApi agentApi;

    /** 会话 -> SSE 订阅者（消息/成员变更实时广播） */
    private final Map<String, CopyOnWriteArrayList<SseEmitter>> emitters = new ConcurrentHashMap<>();
    /** 用户级事件流注册表：登录即订阅，接收所有可见对话的列表级变更（无需打开对话） */
    private final Map<String, CopyOnWriteArrayList<SseEmitter>> userEmitters = new ConcurrentHashMap<>();

    /** 正在执行 Agent 的会话：订阅建立时同步运行态，让中途打开对话的成员立即看到执行轨迹 */
    private final java.util.Set<String> runningConversations = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /** 用户已请求停止的会话：收尾提示区分「已停止生成」与「Agent 执行失败」 */
    private final java.util.Set<String> cancelRequestedConversations = java.util.concurrent.ConcurrentHashMap.newKeySet();

    private final com.fasterxml.jackson.databind.ObjectMapper objectMapper =
            new com.fasterxml.jackson.databind.ObjectMapper();

    private final ExecutorService agentExecutor = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "collab-agent-worker");
        t.setDaemon(true);
        return t;
    });

    /** SSE 心跳：客户端半开连接不会触发 onError，只有主动写才能发现死管道并剔除 */
    private final java.util.concurrent.ScheduledExecutorService sseHeartbeat =
            Executors.newSingleThreadScheduledExecutor(r -> {
                Thread t = new Thread(r, "collab-sse-heartbeat");
                t.setDaemon(true);
                return t;
            });

    public CollabService(ICollabConversationDao conversationDao,
                         ICollabMemberDao memberDao,
                         ICollabMessageDao messageDao,
                         ICollabProjectDao projectDao,
                         ICollabProjectMemberDao projectMemberDao,
                         IUserDirectoryDao userDirectoryDao,
                         IAgentApi agentApi) {
        this.conversationDao = conversationDao;
        this.memberDao = memberDao;
        this.messageDao = messageDao;
        this.projectDao = projectDao;
        this.projectMemberDao = projectMemberDao;
        this.userDirectoryDao = userDirectoryDao;
        this.agentApi = agentApi;
        // 20s 心跳：注释帧不触发前端任何监听，仅保活链路 + 及时清理死连接，防止广播写入 Broken pipe 丢事件
        sseHeartbeat.scheduleAtFixedRate(this::pingAllSseEmitters, 20, 20, java.util.concurrent.TimeUnit.SECONDS);
    }

    /** 向所有事件流（会话级 + 用户级）写注释帧；写失败即视为死连接，立即移除 */
    private void pingAllSseEmitters() {
        pingEmitters(emitters);
        pingEmitters(userEmitters);
    }

    private void pingEmitters(Map<String, CopyOnWriteArrayList<SseEmitter>> registry) {
        registry.forEach((key, list) -> {
            for (SseEmitter emitter : new ArrayList<>(list)) {
                try {
                    emitter.send(SseEmitter.event().comment("ping"));
                } catch (Exception e) {
                    list.remove(emitter);
                }
            }
        });
    }

    /* ================= 会话 ================= */

    public MhCollabConversationPO createConversation(String userId, String username, String nickname,
                                                      String title, String workspaceId, String agentId,
                                                      String projectId) {
        if (title == null || title.isBlank()) {
            // 直接创建模式：标题默认「新对话」，首条消息后自动从内容提取
            title = DEFAULT_CONVERSATION_TITLE;
        }
        if (projectId != null && !projectId.isBlank()) {
            requireProjectVisible(projectId.trim(), userId);
        }
        String conversationId = UUID.randomUUID().toString().replace("-", "").substring(0, 24);
        Instant now = Instant.now();
        // Agent 默认参与协同对话：未显式绑定 agentId 时自动创建一个独立 agent 运行时（按 agentId 懒初始化）
        String effectiveAgentId = (agentId != null && !agentId.isBlank())
                ? agentId.trim() : ("collab-" + conversationId);
        MhCollabConversationPO conversation = new MhCollabConversationPO(
                conversationId, title.trim(), workspaceId, effectiveAgentId,
                projectId != null && !projectId.isBlank() ? projectId.trim() : null,
                userId, username, now);
        conversationDao.save(conversation);
        memberDao.upsert(new MhCollabMemberPO(conversationId, userId, username, nickname, null, ROLE_OWNER, now));
        broadcastEvent(conversationId, "member-changed", Map.of("type", "member-changed"));
        // 项目参与人即时同步：项目下新建对话立刻推给项目全部参与人（对方侧边栏实时出现，无需刷新）
        if (conversation.projectId() != null) {
            broadcastToProjectMembers(conversation.projectId(),
                    "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"conversation\"}");
        }
        log.info("协同对话已创建. conversationId={} owner={} agentId={} projectId={}",
                conversationId, username, agentId, projectId);
        return conversation;
    }

    public MhCollabConversationPO requireConversation(String conversationId) {
        MhCollabConversationPO conversation = conversationDao.findByConversationId(conversationId);
        if (conversation == null) {
            throw new IllegalArgumentException("对话不存在");
        }
        return conversation;
    }

    /** Owner 重命名对话 */
    public void renameConversation(String conversationId, String operatorUserId, String title) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        requireOwner(conversation, operatorUserId);
        if (title == null || title.isBlank()) {
            throw new IllegalArgumentException("对话标题不能为空");
        }
        conversationDao.updateTitle(conversationId, title.trim());
        broadcastEvent(conversationId, "conversation-changed", "{\"conversationId\":\"" + conversationId + "\"}");
        broadcastToMembers(conversationId, "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"title\"}");
        log.info("协同对话已重命名. conversationId={} title={} by={}", conversationId, title.trim(), operatorUserId);
    }

    /** Owner 调整对话归属项目（projectId 为空 → 未分组） */
    public void updateConversationProject(String conversationId, String operatorUserId, String projectId) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        requireOwner(conversation, operatorUserId);
        String target = (projectId != null && !projectId.isBlank()) ? projectId.trim() : null;
        if (target != null) {
            requireProjectVisible(target, operatorUserId);
        }
        conversationDao.updateProjectId(conversationId, target);
        broadcastEvent(conversationId, "conversation-changed", "{\"conversationId\":\"" + conversationId + "\"}");
        broadcastToMembers(conversationId, "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"project\"}");
        log.info("协同对话已调整归属项目. conversationId={} projectId={} by={}", conversationId, target, operatorUserId);
    }

    /** Owner 删除对话：级联清理消息与参与人，断开订阅 */
    @Transactional
    public void deleteConversation(String conversationId, String operatorUserId) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        requireOwner(conversation, operatorUserId);
        // 先取有效参与人名单（含项目参与人）：级联删除后无法再查，删除通知要扇出给所有能看见该对话的人
        List<String> memberIds = effectiveMemberIds(conversationId);
        messageDao.deleteByConversationId(conversationId);
        memberDao.deleteByConversationId(conversationId);
        conversationDao.deleteByConversationId(conversationId);
        broadcastEvent(conversationId, "conversation-deleted", "{\"conversationId\":\"" + conversationId + "\"}");
        sendToUsers(memberIds, "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"deleted\"}");
        List<SseEmitter> targets = new ArrayList<>(emitters.getOrDefault(conversationId, new CopyOnWriteArrayList<>()));
        for (SseEmitter emitter : targets) {
            try {
                emitter.complete();
            } catch (Exception ignored) {
            }
        }
        emitters.remove(conversationId);
        log.info("协同对话已删除. conversationId={} by={}", conversationId, operatorUserId);
    }

    /** 当前用户可见的会话列表（创建 + 被分享 + 所在项目下的） */
    public List<MhCollabConversationPO> listMyConversations(String userId) {
        return conversationDao.listVisibleByUserId(userId);
    }

    /** 有效参与人列表：对话参与人 + 项目参与人（项目内对话随项目共享，无需单独配置对话参与人） */
    public List<MhCollabMemberPO> listMembers(String conversationId) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        List<MhCollabMemberPO> members = new ArrayList<>(memberDao.listByConversationId(conversationId));
        if (conversation.projectId() != null && !conversation.projectId().isBlank()) {
            java.util.Set<String> present = members.stream().map(MhCollabMemberPO::userId)
                    .collect(java.util.stream.Collectors.toSet());
            for (MhCollabProjectMemberPO pm : projectMemberDao.listByProjectId(conversation.projectId())) {
                if (present.add(pm.userId())) {
                    members.add(new MhCollabMemberPO(conversationId, pm.userId(), pm.username(),
                            pm.nickname(), pm.avatar(), pm.role(), pm.joinedAt()));
                }
            }
        }
        return members;
    }

    /* ================= 参与人 ================= */

    /** 添加对话参与人：仅限未分组对话；项目内对话随项目共享，参与人在项目上统一管理 */
    public MhCollabMemberPO addMember(String conversationId, String operatorUserId, String username) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        requireOwner(conversation, operatorUserId);
        if (conversation.projectId() != null && !conversation.projectId().isBlank()) {
            throw new IllegalArgumentException("项目内对话随项目共享，无需单独配置参与人；请在项目分组上管理项目参与人");
        }
        if (username == null || username.isBlank()) {
            throw new IllegalArgumentException("用户名不能为空");
        }
        MhCollabMemberPO existing = findByUsernameOrThrow(conversationId, username.trim());
        broadcastEvent(conversationId, "member-changed", Map.of("type", "member-changed"));
        // 新成员即时在侧边栏看到该对话；既有参与人同步刷新
        sendToUsers(List.of(existing.userId()), "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"joined\"}");
        broadcastToMembers(conversationId, "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"member\"}");
        log.info("协同对话添加参与人. conversationId={} username={} by={}", conversationId, username, operatorUserId);
        return existing;
    }

    private MhCollabMemberPO findByUsernameOrThrow(String conversationId, String username) {
        dev.myharness.infrastructure.dao.po.MhUserDirectoryPO user = userDirectoryDao.findByUsername(username);
        if (user == null) {
            throw new IllegalArgumentException("用户 " + username + " 尚未在 harness 联合登录过，无法添加");
        }
        MhCollabConversationPO conversation = conversationDao.findByConversationId(conversationId);
        if (user.userId().equals(conversation.ownerUserId())) {
            throw new IllegalArgumentException("该用户是创建者，无需重复添加");
        }
        memberDao.upsert(new MhCollabMemberPO(conversationId, user.userId(), user.username(),
                user.nickname(), user.avatar(), ROLE_MEMBER, Instant.now()));
        return memberDao.findByConversationAndUserId(conversationId, user.userId());
    }

    /** Owner 移除成员（不能移除自己/创建者） */
    public void removeMember(String conversationId, String operatorUserId, String targetUserId) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        requireOwner(conversation, operatorUserId);
        if (targetUserId.equals(conversation.ownerUserId())) {
            throw new IllegalArgumentException("不能移除对话创建者");
        }
        memberDao.deleteMember(conversationId, targetUserId);
        broadcastEvent(conversationId, "member-changed", Map.of("type", "member-changed"));
        // 被移除者可能正开着对话，也要收到列表级变更；其余参与人同步刷新侧边栏
        sendToUsers(List.of(targetUserId), "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"removed\"}");
        broadcastToMembers(conversationId, "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"member\"}");
    }

    /** 分享加入：知道对话 ID 的登录用户自助加入为 MEMBER */
    public MhCollabMemberPO join(String conversationId, String userId, String username, String nickname) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        MhCollabMemberPO existing = memberDao.findByConversationAndUserId(conversationId, userId);
        if (existing != null) {
            return existing;
        }
        memberDao.upsert(new MhCollabMemberPO(conversationId, userId, username, nickname, null, ROLE_MEMBER, Instant.now()));
        broadcastEvent(conversationId, "member-changed", Map.of("type", "member-changed"));
        // 新成员即时在侧边栏看到该对话；既有参与人同步刷新
        sendToUsers(List.of(userId), "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"joined\"}");
        broadcastToMembers(conversationId, "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"member\"}");
        log.info("用户加入协同对话. conversationId={} username={}", conversationId, username);
        return memberDao.findByConversationAndUserId(conversationId, userId);
    }

    public void requireMember(String conversationId, String userId) {
        MhCollabConversationPO conversation = requireConversation(conversationId);
        if (memberDao.findByConversationAndUserId(conversationId, userId) != null) {
            return;
        }
        // 项目参与人可见项目内全部对话
        if (conversation.projectId() != null
                && projectMemberDao.findByProjectAndUserId(conversation.projectId(), userId) != null) {
            return;
        }
        throw new SecurityException("你不是该对话的参与人");
    }

    private void requireOwner(MhCollabConversationPO conversation, String userId) {
        if (!conversation.ownerUserId().equals(userId)) {
            throw new SecurityException("仅对话创建者可执行该操作");
        }
    }

    /* ================= 项目 ================= */

    public MhCollabProjectPO createProject(String userId, String username, String nickname, String name) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("项目名称不能为空");
        }
        String projectId = UUID.randomUUID().toString().replace("-", "").substring(0, 20);
        Instant now = Instant.now();
        MhCollabProjectPO project = new MhCollabProjectPO(projectId, name.trim(), userId, username, now);
        projectDao.save(project);
        projectMemberDao.upsert(new MhCollabProjectMemberPO(projectId, userId, username, nickname, null, ROLE_OWNER, now));
        log.info("协同项目已创建. projectId={} owner={}", projectId, username);
        return project;
    }

    /** 当前用户可见的项目（创建的 + 被加为参与人的） */
    public List<MhCollabProjectPO> listMyProjects(String userId) {
        return projectDao.listByMemberUserId(userId);
    }

    public List<MhCollabProjectMemberPO> listProjectMembers(String projectId) {
        requireProject(projectId);
        return projectMemberDao.listByProjectId(projectId);
    }

    /** Owner 按用户目录（id/用户名/昵称检索结果）添加项目参与人；目录无记录时可用好友资料补建（IM 好友列表自带 username/nickname） */
    public MhCollabProjectMemberPO addProjectMember(String projectId, String operatorUserId, String targetUserId,
                                                     String fallbackUsername, String fallbackNickname, String fallbackAvatar) {
        MhCollabProjectPO project = requireProject(projectId);
        requireProjectOwner(project, operatorUserId);
        if (targetUserId == null || targetUserId.isBlank()) {
            throw new IllegalArgumentException("目标用户不能为空");
        }
        dev.myharness.infrastructure.dao.po.MhUserDirectoryPO user =
                userDirectoryDao.findByUserId(targetUserId.trim());
        if (user == null) {
            // 好友未在 harness 登录过：用 IM 好友列表带回的资料补建目录，之后对方登录时 profile-sync 会再校准
            if (fallbackUsername != null && !fallbackUsername.isBlank()) {
                user = new dev.myharness.infrastructure.dao.po.MhUserDirectoryPO(
                        targetUserId.trim(), fallbackUsername.trim(),
                        (fallbackNickname == null || fallbackNickname.isBlank()) ? null : fallbackNickname.trim(),
                        (fallbackAvatar == null || fallbackAvatar.isBlank()) ? null : fallbackAvatar.trim(),
                        Instant.now());
                userDirectoryDao.upsert(user);
                log.info("协同参与人目录补建（好友资料）. userId={} username={}", user.userId(), user.username());
            } else {
                throw new IllegalArgumentException("用户不存在（需先在 harness 联合登录过）");
            }
        }
        if (user.userId().equals(project.ownerUserId())) {
            throw new IllegalArgumentException("该用户是项目创建者，无需重复添加");
        }
        projectMemberDao.upsert(new MhCollabProjectMemberPO(projectId, user.userId(), user.username(),
                user.nickname(), user.avatar(), ROLE_MEMBER, Instant.now()));
        // 即时同步：新参与人侧边栏立刻出现该项目及其下全部对话；既有参与人同步刷新参与人头像
        sendToUsers(List.of(user.userId()), "{\"reason\":\"projects\"}");
        broadcastToProjectMembers(projectId, "{\"reason\":\"projects\"}");
        log.info("协同项目添加参与人. projectId={} username={} by={}", projectId, user.username(), operatorUserId);
        return projectMemberDao.findByProjectAndUserId(projectId, user.userId());
    }

    public void removeProjectMember(String projectId, String operatorUserId, String targetUserId) {
        MhCollabProjectPO project = requireProject(projectId);
        requireProjectOwner(project, operatorUserId);
        if (targetUserId.equals(project.ownerUserId())) {
            throw new IllegalArgumentException("不能移除项目创建者");
        }
        projectMemberDao.deleteMember(projectId, targetUserId);
        // 即时同步：被移除者侧边栏立刻移除该项目及其对话；剩余参与人刷新参与人头像
        sendToUsers(List.of(targetUserId), "{\"reason\":\"projects\"}");
        broadcastToProjectMembers(projectId, "{\"reason\":\"projects\"}");
    }

    /** 仅 Owner 可删除项目；项目下的对话保留，只是回到未分组 */
    @Transactional
    public void deleteProject(String projectId, String operatorUserId) {
        MhCollabProjectPO project = requireProject(projectId);
        requireProjectOwner(project, operatorUserId);
        // 先取参与人名单：删除后无法再查，通知各参与人侧边栏即时移除该项目
        List<String> memberIds = projectMemberDao.listByProjectId(projectId).stream()
                .map(MhCollabProjectMemberPO::userId).toList();
        projectMemberDao.deleteByProjectId(projectId);
        projectDao.delete(projectId);
        sendToUsers(memberIds, "{\"reason\":\"projects\"}");
        log.info("协同项目已删除. projectId={} by={}", projectId, operatorUserId);
    }

    /** 仅 Owner 可重命名项目；通知项目参与人刷新侧边栏项目名 */
    public void renameProject(String projectId, String operatorUserId, String name) {
        MhCollabProjectPO project = requireProject(projectId);
        requireProjectOwner(project, operatorUserId);
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("项目名称不能为空");
        }
        String trimmed = name.trim();
        if (trimmed.equals(project.name())) {
            return;
        }
        projectDao.updateName(projectId, trimmed);
        broadcastToProjectMembers(projectId, "{\"reason\":\"projects\"}");
        log.info("协同项目已重命名. projectId={} name={} by={}", projectId, trimmed, operatorUserId);
    }

    public MhCollabProjectPO requireProject(String projectId) {
        MhCollabProjectPO project = projectDao.findByProjectId(projectId);
        if (project == null) {
            throw new IllegalArgumentException("项目不存在");
        }
        return project;
    }

    /** 项目可见性：创建者或项目参与人 */
    public void requireProjectVisible(String projectId, String userId) {
        MhCollabProjectPO project = requireProject(projectId);
        if (project.ownerUserId().equals(userId)) {
            return;
        }
        if (projectMemberDao.findByProjectAndUserId(projectId, userId) == null) {
            throw new SecurityException("你不是该项目的参与人");
        }
    }

    private void requireProjectOwner(MhCollabProjectPO project, String userId) {
        if (!project.ownerUserId().equals(userId)) {
            throw new SecurityException("仅项目创建者可执行该操作");
        }
    }

    /* ================= 消息 ================= */

    @Transactional
    public MhCollabMessagePO appendUserMessage(String conversationId, String userId, String username,
                                                String nickname, String content,
                                                String approvalMode, String channelCode, String reasoningEffort) {
        if (content == null || content.isBlank()) {
            throw new IllegalArgumentException("消息内容不能为空");
        }
        MhCollabConversationPO conversation = requireConversation(conversationId);
        MhCollabMessagePO message = saveMessage(conversationId, userId, username, SENDER_USER, content.trim());
        broadcastMessage(conversationId, message);
        autoTitleFromFirstMessage(conversation, message.content());
        // 协同规则：消息 @ 了其他参与人 → 人对人工沟通，Agent 不参与；未指定他人 → Agent 执行
        if (!mentionsOtherMember(conversation, userId, message.content())) {
            triggerAgentIfBound(conversation, message, approvalMode, channelCode, reasoningEffort);
        }
        return message;
    }

    /** 默认对话标题（直接创建时使用，首条消息后自动命名） */
    private static final String DEFAULT_CONVERSATION_TITLE = "新对话";
    /** 自动命名截断长度 */
    private static final int AUTO_TITLE_MAX_LEN = 20;

    /** 首条消息自动命名：标题仍为默认「新对话」时，从消息内容提取（压缩空白，超长截断） */
    private void autoTitleFromFirstMessage(MhCollabConversationPO conversation, String content) {
        String current = conversation.title();
        if (current != null && !current.isBlank() && !DEFAULT_CONVERSATION_TITLE.equals(current.trim())) {
            return;
        }
        String derived = content == null ? "" : content.replaceAll("\\s+", " ").trim();
        if (derived.isEmpty()) {
            return;
        }
        if (derived.length() > AUTO_TITLE_MAX_LEN) {
            derived = derived.substring(0, AUTO_TITLE_MAX_LEN) + "…";
        }
        conversationDao.updateTitle(conversation.conversationId(), derived);
        broadcastEvent(conversation.conversationId(), "conversation-changed",
                "{\"conversationId\":\"" + conversation.conversationId() + "\"}");
        broadcastToMembers(conversation.conversationId(),
                "{\"conversationId\":\"" + conversation.conversationId() + "\",\"reason\":\"title\"}");
        log.info("协同对话已自动命名. conversationId={} title={}", conversation.conversationId(), derived);
    }

    /** Agent 运行时 ID：显式绑定优先，否则按会话 ID 生成稳定回退 ID（与前端展示、取消链路共用） */
    private String resolveAgentId(MhCollabConversationPO conversation) {
        return (conversation.agentId() != null && !conversation.agentId().isBlank())
                ? conversation.agentId() : ("collab-" + conversation.conversationId());
    }

    /**
     * 用户请求停止当前会话正在执行的 Agent。
     * <p>流程：校验成员身份 → 解析会话绑定的 Agent 运行时 ID → 复用 AgentUseCase.cancelAgent
     * （abort 标记在安全点中断 LLM 请求/工具执行）→ 标记取消态供收尾提示区分。
     */
    public void cancelConversationAgent(String conversationId, String userId) {
        requireMember(conversationId, userId);
        MhCollabConversationPO conversation = requireConversation(conversationId);
        if (!runningConversations.contains(conversationId)) {
            return; // 未在执行：幂等返回，前端停止态由 agent-status=idle 收敛
        }
        cancelRequestedConversations.add(conversationId);
        agentApi.cancelAgent(resolveAgentId(conversation));
        log.info("协同对话用户请求停止 Agent. conversationId={} userId={}", conversationId, userId);
    }

    /** 是否 @ 圈了其他参与人（昵称/用户名/用户 ID 任一命中即算；@ 自己不算；按有效参与人 = 对话参与人 + 项目参与人匹配） */
    private boolean mentionsOtherMember(MhCollabConversationPO conversation, String senderUserId, String content) {
        if (content == null || !content.contains("@")) {
            return false;
        }
        for (MhCollabMemberPO m : listMembers(conversation.conversationId())) {
            if (m.userId().equals(senderUserId)) {
                continue;
            }
            for (String token : new String[]{m.nickname(), m.username(), m.userId()}) {
                if (token != null && !token.isBlank() && content.contains("@" + token.trim())) {
                    return true;
                }
            }
        }
        return false;
    }

    public List<MhCollabMessagePO> listMessages(String conversationId, Long afterId, int limit) {
        requireConversation(conversationId);
        int safeLimit = Math.min(Math.max(limit, 1), MESSAGE_PULL_LIMIT);
        if (afterId != null && afterId > 0) {
            return messageDao.listAfter(conversationId, afterId, safeLimit);
        }
        return messageDao.listLatest(conversationId, safeLimit);
    }

    private MhCollabMessagePO saveMessage(String conversationId, String senderId, String senderName,
                                           String senderType, String content) {
        MhCollabMessagePO message = new MhCollabMessagePO(null, conversationId, senderId,
                senderName, senderType, content, Instant.now());
        messageDao.save(message);
        long id = messageDao.lastInsertId();
        return new MhCollabMessagePO(id, message.conversationId(), message.senderId(), message.senderName(),
                message.senderType(), message.content(), message.createdAt());
    }

    /* ================= Agent 触发 ================= */

    /** 绑定了 Agent 的对话：成员发言后异步触发 Agent，回复聚合为一条 AGENT 消息广播。
     * <p>未绑定 agentId 的对话（含历史对话）使用确定性回退 ID collab-&lt;conversationId&gt;，Agent 默认参与。 */
    private void triggerAgentIfBound(MhCollabConversationPO conversation, MhCollabMessagePO userMessage,
                                     String approvalMode, String channelCode, String reasoningEffort) {
        // Agent 默认参与：显式绑定优先，否则按会话 ID 生成稳定运行时 ID（同一对话复用同一 Agent 会话）
        String agentId = resolveAgentId(conversation);
        String cwd = (conversation.workspaceId() != null && !conversation.workspaceId().isBlank())
                ? conversation.workspaceId() : null;
        String safeApprovalMode = (approvalMode != null && !approvalMode.isBlank()) ? approvalMode.trim() : null;
        String safeChannelCode = (channelCode != null && !channelCode.isBlank()) ? channelCode.trim() : null;
        String safeReasoningEffort = (reasoningEffort != null && !reasoningEffort.isBlank()) ? reasoningEffort.trim() : null;
        agentExecutor.submit(() -> {
            String conversationId = conversation.conversationId();
            runningConversations.add(conversationId);
            long runStartedAt = System.currentTimeMillis();
            broadcastAgentStatus(conversationId, "running");
            try {
                AgentMessageRequestDTO request = new AgentMessageRequestDTO(
                        agentId, safeChannelCode, null, cwd,
                        userMessage.content(), null, safeApprovalMode, safeReasoningEffort, null);
                // 流式通道：推理/文本/工具事件实时广播为 agent-progress SSE，
                // 让所有参与人看到执行过程（思考 + 工具轨迹 + 计时），完成后仍聚合落库一条 agent-run 消息
                DeltaThrottle textThrottle = new DeltaThrottle(delta ->
                        broadcastAgentProgress(conversationId, Map.of("type", "text", "content", delta)));
                DeltaThrottle reasoningThrottle = new DeltaThrottle(delta ->
                        broadcastAgentProgress(conversationId, Map.of("type", "reasoning", "content", delta)));
                Response<AgentMessageResponseDTO> resp = agentApi.sendMessageStreaming(request,
                        textThrottle::accept,
                        reasoningThrottle::accept,
                        toolEvent -> {
                            textThrottle.flush();
                            reasoningThrottle.flush();
                            Map<String, Object> payload = new LinkedHashMap<>();
                            boolean isResult = "result".equals(toolEvent.phase());
                            payload.put("type", isResult ? "tool_result" : "tool_call");
                            payload.put("callId", toolEvent.callId());
                            payload.put("toolName", toolEvent.toolName());
                            payload.put("args", toolEvent.arguments());
                            payload.put("status", toolEvent.status());
                            if (isResult) {
                                if (toolEvent.result() != null) payload.put("result", toolEvent.result());
                                if (toolEvent.durationMs() != null) payload.put("durationMs", toolEvent.durationMs());
                            }
                            broadcastAgentProgress(conversationId, payload);
                        },
                        () -> {
                            textThrottle.flush();
                            reasoningThrottle.flush();
                        });
                if (resp.data() == null || resp.data().messages() == null || resp.data().messages().isEmpty()) {
                    String error = resp.data() != null && resp.data().error() != null
                            ? resp.data().error() : (resp.info() != null ? resp.info() : "Agent 无回复");
                    publishSystemMessage(conversationId, "Agent 执行失败：" + error);
                    return;
                }
                long durationMs = System.currentTimeMillis() - runStartedAt;
                String content = buildAgentRunContent(resp.data(), durationMs);
                MhCollabMessagePO agentMessage = saveMessage(conversationId,
                        agentId, "Agent", SENDER_AGENT, content);
                broadcastMessage(conversationId, agentMessage);
            } catch (Exception e) {
                log.error("协同对话 Agent 触发失败. conversationId={}", conversationId, e);
                boolean userCancelled = cancelRequestedConversations.remove(conversationId);
                publishSystemMessage(conversationId, userCancelled ? "已停止生成" : "Agent 执行异常：" + e.getMessage());
            } finally {
                cancelRequestedConversations.remove(conversationId);
                broadcastAgentStatus(conversationId, "idle");
                runningConversations.remove(conversationId);
            }
        });
    }

    /**
     * 增量节流：LLM 逐 token 回调直接逐条广播会产生大量小 SSE 事件（每 token 一次序列化 + 网络写），
     * 攒 120ms 时间窗或 flush() 时一次性发出，与 AgentStreamApi 的 DeltaBatch 聚合策略一致。
     */
    private static class DeltaThrottle {
        private final java.util.function.Consumer<String> sink;
        private final StringBuilder buffer = new StringBuilder();
        private long lastFlush = System.currentTimeMillis();

        DeltaThrottle(java.util.function.Consumer<String> sink) {
            this.sink = sink;
        }

        void accept(String delta) {
            if (delta == null || delta.isEmpty()) {
                return;
            }
            synchronized (buffer) {
                buffer.append(delta);
                long now = System.currentTimeMillis();
                if (now - lastFlush >= 120) {
                    sink.accept(buffer.toString());
                    buffer.setLength(0);
                    lastFlush = now;
                }
            }
        }

        void flush() {
            synchronized (buffer) {
                if (buffer.length() > 0) {
                    sink.accept(buffer.toString());
                    buffer.setLength(0);
                }
                lastFlush = System.currentTimeMillis();
            }
        }
    }

    /**
     * 把 Agent 回合的会话消息组装成结构化 agent-run 内容（JSON）。
     * <p>只保留本回合轨迹：会话日志包含全部历史，取最后一条 user 回显之后的消息
     * （即本回合输入之后产生的 assistant/tool 内容），避免历史回复在每条消息里重复。
     * <p>保留执行轨迹：assistant 中间叙述（含 &lt;think&gt; 推理块）+ 工具调用卡片（toolName/args/status/result），
     * 前端按 My Harness Desktop 的 agent 方式渲染（可折叠执行轨迹 + Markdown 正文）。
     * <p>轨迹里没有任何 assistant/tool 内容时回退为纯文本，兼容旧渲染。
     */
    private String buildAgentRunContent(AgentMessageResponseDTO data, long durationMs) {
        List<Map<String, Object>> all = data.messages() != null ? data.messages() : List.of();
        // 本回合切片：定位最后一条 user 回显（本回合输入），只取其后的消息
        int lastUserIdx = -1;
        for (int i = 0; i < all.size(); i++) {
            String role = all.get(i).get("role") != null ? all.get(i).get("role").toString() : "";
            if ("user".equals(role)) {
                lastUserIdx = i;
            }
        }
        List<Map<String, Object>> run = lastUserIdx >= 0 ? all.subList(lastUserIdx + 1, all.size()) : all;
        List<Map<String, Object>> timeline = new ArrayList<>();
        java.util.LinkedHashSet<String> models = new java.util.LinkedHashSet<>();
        long inTokens = 0;
        long outTokens = 0;
        boolean hasUsage = false;
        for (Map<String, Object> msg : run) {
            String role = msg.get("role") != null ? msg.get("role").toString() : "";
            if ("assistant".equals(role)) {
                Object text = msg.get("text") != null ? msg.get("text") : msg.get("content");
                if (text != null && !text.toString().isBlank()) {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("role", "assistant");
                    item.put("content", text.toString());
                    timeline.add(item);
                }
                if (msg.get("model") != null && !msg.get("model").toString().isBlank()) {
                    models.add(msg.get("model").toString());
                }
                if (msg.get("usage") instanceof Map<?, ?> usage) {
                    Object in = usage.get("inputTokens");
                    Object out = usage.get("outputTokens");
                    if (in instanceof Number n) { inTokens += n.longValue(); hasUsage = true; }
                    if (out instanceof Number n) { outTokens += n.longValue(); hasUsage = true; }
                }
            } else if ("tool".equals(role)) {
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("role", "tool");
                item.put("toolName", msg.get("toolName"));
                item.put("callId", msg.get("callId"));
                item.put("args", msg.get("args"));
                item.put("status", msg.get("status"));
                item.put("result", msg.get("result"));
                timeline.add(item);
            }
            // user 回显消息：与协同对话里已有的人物气泡重复，不入轨迹
        }
        if (timeline.isEmpty()) {
            return "(Agent 已执行，无文本回复)";
        }
        try {
            Map<String, Object> envelope = new LinkedHashMap<>();
            envelope.put("kind", "agent-run");
            envelope.put("v", 1);
            envelope.put("messages", timeline);
            if (!models.isEmpty()) {
                envelope.put("model", String.join(" / ", models));
            }
            if (hasUsage) {
                Map<String, Object> usage = new LinkedHashMap<>();
                usage.put("inputTokens", inTokens);
                usage.put("outputTokens", outTokens);
                usage.put("totalTokens", inTokens + outTokens);
                envelope.put("usage", usage);
            }
            envelope.put("durationMs", durationMs);
            if (data.artifacts() != null && !data.artifacts().isEmpty()) {
                envelope.put("artifacts", data.artifacts());
            }
            if (data.error() != null && !data.error().isBlank()) {
                envelope.put("error", data.error());
            }
            return objectMapper.writeValueAsString(envelope);
        } catch (Exception e) {
            // 序列化失败兜底：拍平 assistant 文本
            StringBuilder reply = new StringBuilder();
            for (Map<String, Object> item : timeline) {
                if ("assistant".equals(item.get("role"))) {
                    if (reply.length() > 0) reply.append('\n');
                    reply.append(item.get("content"));
                }
            }
            return reply.length() > 0 ? reply.toString() : "(Agent 已执行，无文本回复)";
        }
    }

    private void broadcastAgentStatus(String conversationId, String status) {
        try {
            broadcastEvent(conversationId, "agent-status",
                    objectMapper.writeValueAsString(Map.of("status", status)));
        } catch (Exception e) {
            log.warn("协同 Agent 状态广播失败. conversationId={} status={}", conversationId, status);
        }
    }

    /** Agent 执行过程事件广播（思考增量/文本增量/工具调用与结果），失败不影响执行 */
    private void broadcastAgentProgress(String conversationId, Map<String, Object> payload) {
        try {
            broadcastEvent(conversationId, "agent-progress",
                    objectMapper.writeValueAsString(payload));
        } catch (Exception e) {
            log.debug("协同 Agent 进度广播失败. conversationId={} type={}",
                    conversationId, payload.get("type"));
        }
    }

    private void publishSystemMessage(String conversationId, String content) {
        try {
            MhCollabMessagePO message = saveMessage(conversationId, "system", "系统", "SYSTEM", content);
            broadcastMessage(conversationId, message);
        } catch (Exception e) {
            log.warn("系统消息写入失败. conversationId={}", conversationId, e);
        }
    }

    /* ================= SSE 订阅与广播 ================= */

    public SseEmitter subscribe(String conversationId, String userId, long afterId) {
        requireMember(conversationId, userId);
        SseEmitter emitter = new SseEmitter(0L);
        emitters.computeIfAbsent(conversationId, key -> new CopyOnWriteArrayList<>()).add(emitter);
        Runnable cleanup = () -> emitters.getOrDefault(conversationId, new CopyOnWriteArrayList<>()).remove(emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());
        try {
            emitter.send(SseEmitter.event().name("connected").data(
                    "{\"connected\":true,\"afterId\":" + afterId
                            + ",\"agentRunning\":" + runningConversations.contains(conversationId) + "}"));
        } catch (Exception e) {
            cleanup.run();
        }
        return emitter;
    }

    /** 用户级事件流：接收所有可见对话的列表级变更（list-changed / conversation-deleted），侧边栏实时刷新 */
    public SseEmitter subscribeUser(String userId) {
        SseEmitter emitter = new SseEmitter(0L);
        userEmitters.computeIfAbsent(userId, key -> new CopyOnWriteArrayList<>()).add(emitter);
        Runnable cleanup = () -> userEmitters.getOrDefault(userId, new CopyOnWriteArrayList<>()).remove(emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(cleanup);
        emitter.onError(e -> cleanup.run());
        try {
            emitter.send(SseEmitter.event().name("connected").data(
                    "{\"connected\":true,\"userId\":\"" + escape(userId) + "\"}"));
        } catch (Exception e) {
            cleanup.run();
        }
        return emitter;
    }

    /** 将列表级事件扇出给对话全部有效参与人（对话参与人 + 项目参与人）的用户通道（对方没打开对话也能收到，刷新侧边栏） */
    private void broadcastToMembers(String conversationId, Object payload) {
        try {
            sendToUsers(effectiveMemberIds(conversationId), payload);
        } catch (Exception e) {
            log.debug("协同列表级事件扇出失败. conversationId={}", conversationId);
        }
    }

    /** 有效参与人 ID：对话参与人 + 项目参与人（项目内对话随项目共享） */
    private List<String> effectiveMemberIds(String conversationId) {
        List<String> ids = memberDao.listByConversationId(conversationId).stream()
                .map(MhCollabMemberPO::userId)
                .collect(java.util.stream.Collectors.toCollection(ArrayList::new));
        MhCollabConversationPO conversation = conversationDao.findByConversationId(conversationId);
        if (conversation != null && conversation.projectId() != null && !conversation.projectId().isBlank()) {
            for (MhCollabProjectMemberPO pm : projectMemberDao.listByProjectId(conversation.projectId())) {
                if (!ids.contains(pm.userId())) {
                    ids.add(pm.userId());
                }
            }
        }
        return ids;
    }

    /** 项目级事件扇出：项目参与人的用户通道（加人/移除/项目下新建对话，刷新侧边栏项目分组） */
    private void broadcastToProjectMembers(String projectId, Object payload) {
        try {
            List<String> memberIds = projectMemberDao.listByProjectId(projectId).stream()
                    .map(MhCollabProjectMemberPO::userId).toList();
            sendToUsers(memberIds, payload);
        } catch (Exception e) {
            log.debug("协同项目级事件扇出失败. projectId={}", projectId);
        }
    }

    private void sendToUsers(Iterable<String> userIds, Object payload) {
        for (String userId : userIds) {
            List<SseEmitter> targets = new ArrayList<>(userEmitters.getOrDefault(userId, new CopyOnWriteArrayList<>()));
            for (SseEmitter emitter : targets) {
                try {
                    emitter.send(SseEmitter.event().name("list-changed").data(
                            payload instanceof String s ? s : toJson(payload)));
                } catch (Exception e) {
                    userEmitters.getOrDefault(userId, new CopyOnWriteArrayList<>()).remove(emitter);
                }
            }
        }
    }

    private void broadcastMessage(String conversationId, MhCollabMessagePO message) {
        broadcastEvent(conversationId, "message", toJson(message));
        // 参与人的侧边栏同步：新消息（含 Agent 回复 / 系统消息）实时推送，无需刷新页面
        broadcastToMembers(conversationId, "{\"conversationId\":\"" + conversationId + "\",\"reason\":\"message\"}");
    }

    private void broadcastEvent(String conversationId, String name, Object payload) {
        List<SseEmitter> targets = new ArrayList<>(emitters.getOrDefault(conversationId, new CopyOnWriteArrayList<>()));
        for (SseEmitter emitter : targets) {
            try {
                emitter.send(SseEmitter.event().name(name).data(payload instanceof String s ? s : toJson(payload)));
            } catch (Exception e) {
                emitters.getOrDefault(conversationId, new CopyOnWriteArrayList<>()).remove(emitter);
            }
        }
    }

    private String toJson(Object payload) {
        if (payload instanceof MhCollabMessagePO m) {
            return messageJson(m);
        }
        if (payload instanceof String s) {
            return s;
        }
        return "{}";
    }

    private String messageJson(MhCollabMessagePO m) {
        return "{\"id\":" + m.id()
                + ",\"conversationId\":\"" + escape(m.conversationId())
                + "\",\"senderId\":\"" + escape(m.senderId())
                + "\",\"senderName\":\"" + escape(m.senderName())
                + "\",\"senderType\":\"" + escape(m.senderType())
                + "\",\"content\":\"" + escape(m.content())
                + "\",\"createdAt\":" + (m.createdAt() != null ? m.createdAt().toEpochMilli() : 0) + "}";
    }

    private String escape(String value) {
        if (value == null) {
            return "";
        }
        return value.replace("\\", "\\\\").replace("\"", "\\\"")
                .replace("\r", "\\r").replace("\n", "\\n").replace("\t", "\\t");
    }
}
