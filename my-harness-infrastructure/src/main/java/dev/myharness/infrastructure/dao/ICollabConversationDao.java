package dev.myharness.infrastructure.dao;

import dev.myharness.infrastructure.dao.po.MhCollabConversationPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

/**
 * 协同对话访问。
 *
 */
@Mapper
public interface ICollabConversationDao {

    @Insert("""
            INSERT INTO mh_collab_conversation (conversation_id, title, workspace_id, agent_id, project_id, owner_user_id, owner_name, created_at)
            VALUES (#{conversationId}, #{title}, #{workspaceId}, #{agentId}, #{projectId}, #{ownerUserId}, #{ownerName}, #{createdAt})
            """)
    void save(MhCollabConversationPO po);

    @Select("""
            SELECT conversation_id, title, workspace_id, agent_id, project_id, owner_user_id, owner_name, created_at
            FROM mh_collab_conversation
            WHERE conversation_id = #{conversationId}
            """)
    MhCollabConversationPO findByConversationId(@Param("conversationId") String conversationId);

    /**
     * 当前用户可见的对话：创建的 + 被加为对话参与人的 + 所在项目下的（项目参与人可见项目内对话）。
     * 排序：按最近活跃（最后一条消息时间）倒序，无消息的对话用创建时间兜底——发消息/发起的对话自动浮到分组顶部。
     */
    @Select("""
            SELECT DISTINCT c.conversation_id, c.title, c.workspace_id, c.agent_id, c.project_id,
                   c.owner_user_id, c.owner_name, c.created_at
            FROM mh_collab_conversation c
            WHERE c.owner_user_id = #{userId}
               OR EXISTS (SELECT 1 FROM mh_collab_member m
                          WHERE m.conversation_id = c.conversation_id AND m.user_id = #{userId})
               OR EXISTS (SELECT 1 FROM mh_collab_project_member pm
                          WHERE pm.project_id = c.project_id AND pm.user_id = #{userId})
            ORDER BY COALESCE((SELECT MAX(msg.created_at) FROM mh_collab_message msg
                               WHERE msg.conversation_id = c.conversation_id), c.created_at) DESC
            """)
    List<MhCollabConversationPO> listVisibleByUserId(@Param("userId") String userId);


    @Update("""
            UPDATE mh_collab_conversation SET title = #{title}
            WHERE conversation_id = #{conversationId}
            """)
    int updateTitle(@Param("conversationId") String conversationId, @Param("title") String title);

    /** 调整对话归属项目（projectId 传 null 表示移到未分组） */
    @Update("""
            UPDATE mh_collab_conversation SET project_id = #{projectId}
            WHERE conversation_id = #{conversationId}
            """)
    int updateProjectId(@Param("conversationId") String conversationId, @Param("projectId") String projectId);

    @Delete("""
            DELETE FROM mh_collab_conversation
            WHERE conversation_id = #{conversationId}
            """)
    int deleteByConversationId(@Param("conversationId") String conversationId);
}
