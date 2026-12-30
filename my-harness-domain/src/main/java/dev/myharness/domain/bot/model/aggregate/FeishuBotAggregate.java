package dev.myharness.domain.bot.model.aggregate;

import dev.myharness.domain.bot.model.valobj.FeishuConnectionState;
import dev.myharness.domain.bot.model.valobj.FeishuInboundMessage;

import java.time.Instant;

/**
 * 飞书 Bot 聚合根——一份飞书应用凭证与 Agent 的绑定关系。
 *
 * <p>一个 Bot 对应一个飞书自建应用（app_id + app_secret），
 * 通过 WebSocket 长连接接收消息；每个飞书会话（chatId）按
 * {@link #deriveAgentId(String)} 派生独立 Agent，实现会话隔离与流式互斥。</p>
 *
 * <p>app_secret 明文不进库不进聚合：secretRef 是凭据引用键，
 * 明文由 ICredentialProviderPort 写入本地凭据文件（~/.my-harness/.credentials.yaml）。</p>
 *
 */
public class FeishuBotAggregate {

    /** Bot 配置 ID（用户可读短 ID） */
    private final String botId;
    /** 展示名 */
    private String botName;
    /** 飞书应用 App ID */
    private final String appId;
    /** 凭据引用键（明文 secret 存本地凭据文件） */
    private final String secretRef;
    /** 是否启用（启用 = 长连接在线） */
    private boolean enabled;
    /** Agent 基础 ID：每个飞书会话派生 {agentBaseId}-fs-{chatId后缀} 独立 Agent */
    private String agentBaseId;
    /** 模型渠道编码；为空用当前激活渠道 */
    private String channelCode;
    /** Agent 工作目录；为空用进程目录 */
    private String cwd;
    /** 群聊是否必须 @机器人（默认 true，单聊不受影响） */
    private boolean groupRequireMention;
    /** 连接状态（运行时态，不入库） */
    private FeishuConnectionState connectionState;
    /** 最近一次连接错误描述 */
    private String lastError;
    private Instant createdAt;
    private Instant updatedAt;

    public FeishuBotAggregate(String botId, String botName, String appId, String secretRef,
                              boolean enabled, String agentBaseId, String channelCode, String cwd,
                              boolean groupRequireMention, Instant createdAt, Instant updatedAt) {
        if (botId == null || botId.isBlank()) {
            throw new IllegalArgumentException("botId 不能为空");
        }
        if (appId == null || appId.isBlank()) {
            throw new IllegalArgumentException("appId 不能为空");
        }
        if (agentBaseId == null || agentBaseId.isBlank()) {
            throw new IllegalArgumentException("agentBaseId 不能为空");
        }
        this.botId = botId;
        this.botName = botName == null || botName.isBlank() ? botId : botName;
        this.appId = appId;
        this.secretRef = secretRef;
        this.enabled = enabled;
        this.agentBaseId = agentBaseId;
        this.channelCode = channelCode;
        this.cwd = cwd;
        this.groupRequireMention = groupRequireMention;
        this.connectionState = enabled ? FeishuConnectionState.CONNECTING : FeishuConnectionState.IDLE;
        this.createdAt = createdAt;
        this.updatedAt = updatedAt;
    }

    /**
     * 按飞书会话派生会话专属 Agent ID。
     * <p>同 chatId 稳定同 Agent（对话历史延续），不同 chat 互不干扰（流式互斥隔离到会话粒度）。</p>
     */
    public String deriveAgentId(String chatId) {
        String suffix = chatId == null ? "anon" : chatId;
        if (suffix.length() > 16) {
            suffix = suffix.substring(suffix.length() - 16);
        }
        return agentBaseId + "-fs-" + suffix;
    }

    /** 该消息是否应该被处理：单聊全收；群聊按 groupRequireMention 决定是否要求 @ 机器人 */
    public boolean shouldHandle(FeishuInboundMessage message) {
        if (message.isP2P()) {
            return true;
        }
        return !groupRequireMention;
    }

    public void rename(String botName) {
        if (botName != null && !botName.isBlank()) {
            this.botName = botName;
        }
    }

    /** 更新运行配置（agent 基础 ID / 渠道 / 工作目录），空串语义为清除。 */
    public void updateConfig(String agentBaseId, String channelCode, String cwd) {
        if (agentBaseId != null && !agentBaseId.isBlank()) {
            this.agentBaseId = agentBaseId.trim();
        }
        this.channelCode = channelCode == null || channelCode.isBlank() ? null : channelCode.trim();
        this.cwd = cwd == null || cwd.isBlank() ? null : cwd.trim();
    }

    public void enable() {
        this.enabled = true;
    }

    public void disable() {
        this.enabled = false;
    }

    public void onConnecting() {
        this.connectionState = FeishuConnectionState.CONNECTING;
        this.lastError = null;
    }

    public void onConnected() {
        this.connectionState = FeishuConnectionState.CONNECTED;
        this.lastError = null;
    }

    public void onError(String message) {
        this.connectionState = FeishuConnectionState.ERROR;
        this.lastError = message;
    }

    public void onStopped() {
        this.connectionState = FeishuConnectionState.IDLE;
        this.lastError = null;
    }

    public String getBotId() {
        return botId;
    }

    public String getBotName() {
        return botName;
    }

    public String getAppId() {
        return appId;
    }

    public String getSecretRef() {
        return secretRef;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public String getAgentBaseId() {
        return agentBaseId;
    }

    public String getChannelCode() {
        return channelCode;
    }

    public String getCwd() {
        return cwd;
    }

    public boolean isGroupRequireMention() {
        return groupRequireMention;
    }

    public void setGroupRequireMention(boolean groupRequireMention) {
        this.groupRequireMention = groupRequireMention;
    }

    public FeishuConnectionState getConnectionState() {
        return connectionState;
    }

    public String getLastError() {
        return lastError;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }
}
