package dev.myharness.domain.bot.adapter.port;

/**
 * 飞书出站消息端口：发文本、流式更新文本、发 Markdown 卡片。
 * 由基础设施层基于飞书开放平台 API（tenant_access_token）适配。
 *
 */
public interface IFeishuMessagingPort {

    /**
     * 向会话发送纯文本消息。
     *
     * @return 新消息的 message_id；发送失败抛异常
     */
    String sendText(String appId, String chatId, String text);

    /**
     * 编辑已发送的文本消息（流式更新用）。
     *
     * @return 是否成功；失败不抛异常（流式更新允许失败，最终消息另发兜底）
     */
    boolean updateText(String appId, String messageId, String text);

    /**
     * 发送 Markdown 卡片（最终回复渲染，支持代码块/列表/标题）。
     *
     * @return 新消息的 message_id；发送失败抛异常
     */
    String sendMarkdownCard(String appId, String chatId, String markdown);
}
