package dev.myharness.infrastructure.dao;

import dev.myharness.infrastructure.dao.po.FeishuBotPO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Optional;

/**
 * 飞书 Bot 配置的底层持久化访问（MySQL / H2 MySQL 模式通吃）。
 *
 */
@Mapper
public interface IFeishuBotDao {

    @Insert("""
            INSERT INTO feishu_bot (bot_id, bot_name, app_id, secret_ref, enabled, agent_base_id, channel_code, cwd, group_require_mention, created_at, updated_at)
            VALUES (#{botId}, #{botName}, #{appId}, #{secretRef}, #{enabled}, #{agentBaseId}, #{channelCode}, #{cwd}, #{groupRequireMention}, #{createdAt}, #{updatedAt})
            ON DUPLICATE KEY UPDATE
                bot_name = VALUES(bot_name),
                app_id = VALUES(app_id),
                secret_ref = VALUES(secret_ref),
                enabled = VALUES(enabled),
                agent_base_id = VALUES(agent_base_id),
                channel_code = VALUES(channel_code),
                cwd = VALUES(cwd),
                group_require_mention = VALUES(group_require_mention),
                updated_at = VALUES(updated_at)
            """)
    void save(FeishuBotPO po);

    @Select("""
            SELECT bot_id, bot_name, app_id, secret_ref, enabled, agent_base_id, channel_code, cwd, group_require_mention, created_at, updated_at
            FROM feishu_bot
            WHERE bot_id = #{botId}
            """)
    Optional<FeishuBotPO> findByBotId(@Param("botId") String botId);

    @Select("""
            SELECT bot_id, bot_name, app_id, secret_ref, enabled, agent_base_id, channel_code, cwd, group_require_mention, created_at, updated_at
            FROM feishu_bot
            ORDER BY created_at ASC
            """)
    List<FeishuBotPO> findAll();

    @Delete("DELETE FROM feishu_bot WHERE bot_id = #{botId}")
    void deleteByBotId(@Param("botId") String botId);
}
