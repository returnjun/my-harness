package dev.myharness.domain.bot.adapter.repository;

import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;

import java.util.List;
import java.util.Optional;

/**
 * 飞书 Bot 聚合的持久化端口，由基础设施层适配。
 *
 */
public interface IFeishuBotRepository {

    void save(FeishuBotAggregate bot);

    Optional<FeishuBotAggregate> findByBotId(String botId);

    List<FeishuBotAggregate> findAll();

    void deleteByBotId(String botId);
}
