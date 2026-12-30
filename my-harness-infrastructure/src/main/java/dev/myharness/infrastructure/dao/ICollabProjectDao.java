package dev.myharness.infrastructure.dao;

import dev.myharness.infrastructure.dao.po.MhCollabProjectPO;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

/**
 * 协同项目访问。
 *
 */
@Mapper
public interface ICollabProjectDao {

    @Insert("""
            INSERT INTO mh_collab_project (project_id, name, owner_user_id, owner_name, created_at)
            VALUES (#{projectId}, #{name}, #{ownerUserId}, #{ownerName}, #{createdAt})
            """)
    void save(MhCollabProjectPO po);

    @Delete("""
            DELETE FROM mh_collab_project
            WHERE project_id = #{projectId}
            """)
    void delete(@Param("projectId") String projectId);

    @Update("""
            UPDATE mh_collab_project
            SET name = #{name}
            WHERE project_id = #{projectId}
            """)
    void updateName(@Param("projectId") String projectId, @Param("name") String name);

    @Select("""
            SELECT project_id, name, owner_user_id, owner_name, created_at
            FROM mh_collab_project
            WHERE project_id = #{projectId}
            """)
    MhCollabProjectPO findByProjectId(@Param("projectId") String projectId);

    @Select("""
            SELECT DISTINCT p.project_id, p.name, p.owner_user_id, p.owner_name, p.created_at
            FROM mh_collab_project p
            LEFT JOIN mh_collab_project_member pm ON pm.project_id = p.project_id AND pm.user_id = #{userId}
            WHERE p.owner_user_id = #{userId} OR pm.user_id = #{userId}
            ORDER BY p.created_at DESC
            """)
    List<MhCollabProjectPO> listByMemberUserId(@Param("userId") String userId);
}
