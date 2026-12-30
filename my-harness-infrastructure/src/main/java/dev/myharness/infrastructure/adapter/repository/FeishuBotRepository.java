package dev.myharness.infrastructure.adapter.repository;

import dev.myharness.domain.bot.adapter.repository.IFeishuBotRepository;
import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;
import dev.myharness.infrastructure.dao.IFeishuBotDao;
import dev.myharness.infrastructure.dao.po.FeishuBotPO;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * 飞书 Bot 仓储适配器：领域聚合 ↔ PO 映射。
 *
 */
@Repository
public class FeishuBotRepository implements IFeishuBotRepository {

    private final IFeishuBotDao feishuBotDao;

    public FeishuBotRepository(IFeishuBotDao feishuBotDao) {
        this.feishuBotDao = feishuBotDao;
    }

    @Override
    public void save(FeishuBotAggregate bot) {
        feishuBotDao.save(new FeishuBotPO(
                bot.getBotId(),
                bot.getBotName(),
                bot.getAppId(),
                bot.getSecretRef(),
                bot.isEnabled() ? 1 : 0,
                bot.getAgentBaseId(),
                bot.getChannelCode(),
                bot.getCwd(),
                bot.isGroupRequireMention() ? 1 : 0,
                bot.getCreatedAt() == null ? Instant.now() : bot.getCreatedAt(),
                Instant.now()
        ));
    }

    @Override
    public Optional<FeishuBotAggregate> findByBotId(String botId) {
        return feishuBotDao.findByBotId(botId).map(this::toAggregate);
    }

    @Override
    public List<FeishuBotAggregate> findAll() {
        return feishuBotDao.findAll().stream().map(this::toAggregate).toList();
    }

    @Override
    public void deleteByBotId(String botId) {
        feishuBotDao.deleteByBotId(botId);
    }

    private FeishuBotAggregate toAggregate(FeishuBotPO po) {
        FeishuBotAggregate aggregate = new FeishuBotAggregate(
                po.botId(),
                po.botName(),
                po.appId(),
                po.secretRef(),
                po.enabled() != null && po.enabled() == 1,
                po.agentBaseId(),
                po.channelCode(),
                po.cwd(),
                po.groupRequireMention() == null || po.groupRequireMention() == 1,
                po.createdAt(),
                po.updatedAt()
        );
        // 聚合默认按启用态给出 CONNECTING 运行时态；从库里读出的真实在线状态由网关覆盖
        if (!aggregate.isEnabled()) {
            aggregate.onStopped();
        }
        return aggregate;
    }
}
