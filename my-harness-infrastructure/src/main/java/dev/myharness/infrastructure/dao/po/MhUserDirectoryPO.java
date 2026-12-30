package dev.myharness.infrastructure.dao.po;

import java.time.Instant;

/**
 * 用户目录：经 IM 联合登录过的用户（登录代理成功后 upsert）。
 * <p>
 * avatar 为头像缓存：优先 base64 dataURL（服务端同步时下载转存，避免每次远程请求），
 * IM 侧下载失败时回退存原始 URL。
 *
 */
public record MhUserDirectoryPO(
        String userId,
        String username,
        String nickname,
        String avatar,
        Instant updatedAt
) {
}
