package dev.myharness.infrastructure.auth;

import com.auth0.jwt.JWT;
import com.auth0.jwt.JWTVerifier;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.exceptions.JWTVerificationException;
import com.auth0.jwt.interfaces.DecodedJWT;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * IM 联合登录 JWT 校验器。
 * <p>
 * 校验 IM 服务签发的 accessToken：HMAC256 + claim userId，
 * 密钥与 IM 侧保持一致（IM 环境变量 AUTH_JWT_SECRET，harness 侧 harness.collab.jwt-secret）。
 * 仅做本地签名/过期校验，不查 IM Redis 登录态（登出即时失效由 IM 会话自身保证，
 * harness 协同资源的授权以成员表为准，不依赖 token 实时吊销）。
 *
 */
@Component
public class ImJwtTokenParser {

    private static final Logger log = LoggerFactory.getLogger(ImJwtTokenParser.class);

    private static final String CLAIM_USER_ID = "userId";

    private final JWTVerifier verifier;

    public ImJwtTokenParser(@Value("${harness.collab.jwt-secret:}") String secret) {
        if (secret == null || secret.isBlank()) {
            // 未配置密钥时解析器不可用：联合登录降级关闭，拦截器按原 API Key 逻辑工作
            this.verifier = null;
            log.warn("harness.collab.jwt-secret 未配置，IM 联合登录校验不可用");
        } else {
            this.verifier = JWT.require(Algorithm.HMAC256(secret)).build();
        }
    }

    public boolean available() {
        return verifier != null;
    }

    /**
     * 校验并解析 IM accessToken。
     *
     * @param token JWT 字符串
     * @return userId；无效/过期返回 null
     */
    public String verifyUserId(String token) {
        if (verifier == null || token == null || token.isBlank()) {
            return null;
        }
        try {
            DecodedJWT jwt = verifier.verify(token.trim());
            return jwt.getClaim(CLAIM_USER_ID).asString();
        } catch (JWTVerificationException e) {
            log.debug("IM JWT 校验失败: {}", e.getMessage());
            return null;
        }
    }
}
