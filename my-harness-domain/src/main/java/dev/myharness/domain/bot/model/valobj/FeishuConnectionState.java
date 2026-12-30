package dev.myharness.domain.bot.model.valobj;

/**
 * 飞书 Bot 长连接状态。
 *
 * <p>状态迁移：IDLE → CONNECTING → CONNECTED；任一阶段异常进入 ERROR，停止后回到 IDLE。</p>
 */
public enum FeishuConnectionState {
    /** 已配置未启动 */
    IDLE,
    /** 连接建立中 */
    CONNECTING,
    /** 长连接在线 */
    CONNECTED,
    /** 连接异常（含断连重试失败） */
    ERROR;

    public boolean isOnline() {
        return this == CONNECTED;
    }
}
