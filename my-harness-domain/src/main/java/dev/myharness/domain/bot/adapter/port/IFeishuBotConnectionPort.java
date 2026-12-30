package dev.myharness.domain.bot.adapter.port;

import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;

/**
 * 飞书长连接生命周期端口：由基础设施层适配（WebSocket 网关），用例层调用。
 *
 */
public interface IFeishuBotConnectionPort {

    /** 建立（或重建）该 Bot 的 WebSocket 长连接；重复启动幂等。 */
    void start(FeishuBotAggregate bot);

    /** 断开长连接并释放资源；未启动时幂等。 */
    void stop(String botId);

    /** 连接是否在线。 */
    boolean isConnected(String botId);

    /** 连接状态名：IDLE / CONNECTING / CONNECTED / ERROR。 */
    String stateOf(String botId);

    /** 最近一次连接错误描述；无错误返回 null。 */
    String lastErrorOf(String botId);
}
