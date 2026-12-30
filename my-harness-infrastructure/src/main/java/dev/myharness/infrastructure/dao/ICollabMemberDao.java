package dev.myharness.infrastructure.dao;

import dev.myharness.infrastructure.dao.po.MhCollabMemberPO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 协同对话参与人访问。
 *
 */
@Mapper
public interface ICollabMemberDao {

    @Insert("""
            INSERT INTO mh_collab_member (conversation_id, user_id, username, nickname, role, joined_at)
            VALUES (#{conversationId}, #{userId}, #{username}, #{nickname}, #{role}, #{joinedAt})
            ON DUPLICATE KEY UPDATE
                username = VALUES(username),
                nickname = VALUES(nickname),
                role = VALUES(role)
            """)
    void upsert(MhCollabMemberPO po);

    @Delete("""
            DELETE FROM mh_collab_member
            WHERE conversation_id = #{conversationId} AND user_id = #{userId} AND role = 'MEMBER'
            """)
    int deleteMember(@Param("conversationId") String conversationId, @Param("userId") String userId);

    @Select("""
            SELECT m.conversation_id, m.user_id,
                   COALESCE(NULLIF(d.username, ''), m.username) AS username,
                   COALESCE(NULLIF(d.nickname, ''), m.nickname) AS nickname,
                   d.avatar AS avatar,
                   m.role, m.joined_at
            FROM mh_collab_member m
            LEFT JOIN mh_user_directory d ON d.user_id = m.user_id
            WHERE m.conversation_id = #{conversationId}
            ORDER BY m.joined_at
            """)
    List<MhCollabMemberPO> listByConversationId(@Param("conversationId") String conversationId);

    @Select("""
            SELECT m.conversation_id, m.user_id,
                   COALESCE(NULLIF(d.username, ''), m.username) AS username,
                   COALESCE(NULLIF(d.nickname, ''), m.nickname) AS nickname,
                   d.avatar AS avatar,
                   m.role, m.joined_at
            FROM mh_collab_member m
            LEFT JOIN mh_user_directory d ON d.user_id = m.user_id
            WHERE m.conversation_id = #{conversationId} AND m.user_id = #{userId}
            """)
    MhCollabMemberPO findByConversationAndUserId(@Param("conversationId") String conversationId,
                                                  @Param("userId") String userId);

    @Delete("""
            DELETE FROM mh_collab_member
            WHERE conversation_id = #{conversationId}
            """)
    int deleteByConversationId(@Param("conversationId") String conversationId);
}
