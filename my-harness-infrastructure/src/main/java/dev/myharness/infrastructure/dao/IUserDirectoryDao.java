package dev.myharness.infrastructure.dao;

import dev.myharness.infrastructure.dao.po.MhUserDirectoryPO;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 用户目录访问：联合登录成功后 upsert，添加参与人时按用户名检索。
 *
 */
@Mapper
public interface IUserDirectoryDao {

    @Insert("""
            INSERT INTO mh_user_directory (user_id, username, nickname, avatar, updated_at)
            VALUES (#{userId}, #{username}, #{nickname}, #{avatar}, #{updatedAt})
            ON DUPLICATE KEY UPDATE
                username = VALUES(username),
                nickname = COALESCE(VALUES(nickname), nickname),
                avatar = COALESCE(VALUES(avatar), avatar),
                updated_at = VALUES(updated_at)
            """)
    void upsert(MhUserDirectoryPO po);

    @Select("""
            SELECT user_id, username, nickname, avatar, updated_at
            FROM mh_user_directory
            WHERE username LIKE CONCAT('%', #{keyword}, '%') OR nickname LIKE CONCAT('%', #{keyword}, '%')
            ORDER BY updated_at DESC
            LIMIT 20
            """)
    List<MhUserDirectoryPO> search(@Param("keyword") String keyword);

    @Select("""
            SELECT user_id, username, nickname, avatar, updated_at
            FROM mh_user_directory
            WHERE username = #{username}
            """)
    MhUserDirectoryPO findByUsername(@Param("username") String username);

    @Select("""
            SELECT user_id, username, nickname, avatar, updated_at
            FROM mh_user_directory
            WHERE user_id = #{userId}
            """)
    MhUserDirectoryPO findByUserId(@Param("userId") String userId);
}
