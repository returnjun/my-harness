package dev.myharness.infrastructure.dao;

import dev.myharness.infrastructure.dao.po.MhCollabMessagePO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 协同消息访问。
 *
 */
@Mapper
public interface ICollabMessageDao {

    @Insert("""
            INSERT INTO mh_collab_message (conversation_id, sender_id, sender_name, sender_type, content, created_at)
            VALUES (#{conversationId}, #{senderId}, #{senderName}, #{senderType}, #{content}, #{createdAt})
            """)
    void save(MhCollabMessagePO po);

    /**
     * 同一事务连接内取刚插入消息的自增 id（record PO 无 setter，无法用 useGeneratedKeys 回填）。
     */
    @Select("SELECT LAST_INSERT_ID()")
    long lastInsertId();

    @Select("""
            SELECT id, conversation_id, sender_id, sender_name, sender_type, content, created_at
            FROM mh_collab_message
            WHERE conversation_id = #{conversationId} AND id > #{afterId}
            ORDER BY id
            LIMIT #{limit}
            """)
    List<MhCollabMessagePO> listAfter(@Param("conversationId") String conversationId,
                                       @Param("afterId") long afterId,
                                       @Param("limit") int limit);

    @Select("""
            SELECT id, conversation_id, sender_id, sender_name, sender_type, content, created_at
            FROM (
                SELECT id, conversation_id, sender_id, sender_name, sender_type, content, created_at
                FROM mh_collab_message
                WHERE conversation_id = #{conversationId}
                ORDER BY id DESC
                LIMIT #{limit}
            ) t
            ORDER BY id
            """)
    List<MhCollabMessagePO> listLatest(@Param("conversationId") String conversationId, @Param("limit") int limit);

    @Delete("""
            DELETE FROM mh_collab_message
            WHERE conversation_id = #{conversationId}
            """)
    int deleteByConversationId(@Param("conversationId") String conversationId);
}
