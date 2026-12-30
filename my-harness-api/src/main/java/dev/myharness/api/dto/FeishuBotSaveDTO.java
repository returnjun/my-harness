package dev.myharness.api.dto;

/**
 * 创建 / 更新飞书 Bot 的请求。
 *
 * @param botId        Bot ID（更新时必传；创建时为空则自动生成）
 * @param botName      展示名
 * @param appId        飞书应用 App ID
 * @param appSecret    飞书应用 App Secret（明文一次性传入；保存后写入本地凭据文件，不回显）
 * @param agentBaseId  Agent 基础 ID（每个飞书会话在其下派生独立 Agent）
 * @param channelCode  模型渠道；为空用当前激活渠道
 * @param cwd          Agent 工作目录；为空用进程目录
 * @param groupRequireMention 群聊是否必须 @机器人；null 视为 true
 *
 */
public record FeishuBotSaveDTO(
        String botId,
        String botName,
        String appId,
        String appSecret,
        String agentBaseId,
        String channelCode,
        String cwd,
        Boolean groupRequireMention
) {
}
