package dev.myharness.infrastructure.dao;

import dev.myharness.infrastructure.dao.po.MhCollabProjectMemberPO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 协同项目参与人访问。
 *
 */
@Mapper
public interface ICollabProjectMemberDao {

    @Insert("""
            INSERT INTO mh_collab_project_member (project_id, user_id, username, nickname, role, joined_at)
            VALUES (#{projectId}, #{userId}, #{username}, #{nickname}, #{role}, #{joinedAt})
            ON DUPLICATE KEY UPDATE
                username = VALUES(username),
                nickname = VALUES(nickname),
                role = VALUES(role)
            """)
    void upsert(MhCollabProjectMemberPO po);

    @Delete("""
            DELETE FROM mh_collab_project_member
            WHERE project_id = #{projectId} AND user_id = #{userId} AND role = 'MEMBER'
            """)
    int deleteMember(@Param("projectId") String projectId, @Param("userId") String userId);

    @Delete("""
            DELETE FROM mh_collab_project_member
            WHERE project_id = #{projectId}
            """)
    void deleteByProjectId(@Param("projectId") String projectId);

    @Select("""
            SELECT m.project_id, m.user_id,
                   COALESCE(NULLIF(d.username, ''), m.username) AS username,
                   COALESCE(NULLIF(d.nickname, ''), m.nickname) AS nickname,
                   d.avatar AS avatar,
                   m.role, m.joined_at
            FROM mh_collab_project_member m
            LEFT JOIN mh_user_directory d ON d.user_id = m.user_id
            WHERE m.project_id = #{projectId}
            ORDER BY m.joined_at
            """)
    List<MhCollabProjectMemberPO> listByProjectId(@Param("projectId") String projectId);

    @Select("""
            SELECT m.project_id, m.user_id,
                   COALESCE(NULLIF(d.username, ''), m.username) AS username,
                   COALESCE(NULLIF(d.nickname, ''), m.nickname) AS nickname,
                   d.avatar AS avatar,
                   m.role, m.joined_at
            FROM mh_collab_project_member m
            LEFT JOIN mh_user_directory d ON d.user_id = m.user_id
            WHERE m.project_id = #{projectId} AND m.user_id = #{userId}
            """)
    MhCollabProjectMemberPO findByProjectAndUserId(@Param("projectId") String projectId,
                                                    @Param("userId") String userId);
}
