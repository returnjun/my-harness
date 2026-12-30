package dev.myharness.domain.bot.adapter.port;

import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;
import dev.myharness.domain.bot.model.valobj.FeishuInboundMessage;

/**
 * 飞书入站消息的入站端口：基础设施长连接网关收到事件后回调本接口，
 * 用例层（Case）实现具体的路由与 Agent 编排。
 *
 */
public interface IFeishuInboundHandler {

    /**
     * 处理一条已去重的入站消息。实现方必须异步消化（本方法在 WS 回调线程上执行），
     * 且不得抛出异常阻断连接。
     */
    void handle(FeishuBotAggregate bot, FeishuInboundMessage message);
}
