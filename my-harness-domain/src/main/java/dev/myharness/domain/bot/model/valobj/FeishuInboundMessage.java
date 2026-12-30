package dev.myharness.domain.bot.model.valobj;

/**
 * 飞书入站消息值对象——由基础设施层从 im.message.receive_v1 事件解析而来，
 * 领域与用例层只面向该模型处理消息，不感知飞书 SDK 类型。
 *
 * @param botId       所属 Bot 配置 ID
 * @param messageId   飞书消息 ID（同时用作事件去重键）
 * @param chatId      会话 ID（p2p 或群聊）
 * @param chatType    会话类型：p2p / group
 * @param messageType 消息类型：text / post / image / audio / file ...
 * @param text        规整后的纯文本（@占位符已替换为名字；非文本消息为空）
 * @param senderOpenId 发送者 open_id
 * @param senderName  发送者展示名（群聊用于 [名字] 前缀，可能为 null）
 *
 */
public record FeishuInboundMessage(
        String botId,
        String messageId,
        String chatId,
        String chatType,
        String messageType,
        String text,
        String senderOpenId,
        String senderName
) {

    /** 单聊会话 */
    public boolean isP2P() {
        return "p2p".equals(chatType);
    }

    public boolean hasText() {
        return text != null && !text.isBlank();
    }
}
