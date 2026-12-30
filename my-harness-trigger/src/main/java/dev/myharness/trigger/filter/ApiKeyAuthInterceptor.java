package dev.myharness.trigger.filter;

import dev.myharness.infrastructure.auth.ImJwtTokenParser;
import dev.myharness.infrastructure.dao.IUserDirectoryDao;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * 认证拦截器：API Key + IM 联合登录 JWT 双通道。
 * <p>
 * 1. API Key（X-API-Key / Bearer）：配置 harness.auth.api-keys 后生效，服务间/脚本调用；
 * 2. IM JWT（Authorization: Bearer，IM 签发）：本地验签后注入 collab.* 用户上下文，
 *    协同对话（/api/collab/**）依赖该身份；harness.collab.auth-required=true 时全站强制。
 * <p>
 * 当 harness.auth.api-keys 为空且未启用强制登录时，匿名请求直接放行，用于本地开发。
 *
 * <p>调用流程：HTTP/Web 层 → API 适配器 → 应用门面。</p>
 * <p>示例：控制器只负责协议转换，不写业务规则。</p>
 */
@Component
public class ApiKeyAuthInterceptor implements HandlerInterceptor {

    private static final Logger log = LoggerFactory.getLogger(ApiKeyAuthInterceptor.class);
    private static final String GATEWAY_STREAM_PATH = "/api/gateway/stream";
    private static final String COLLAB_API_PREFIX = "/api/collab/";
    private static final String AUTH_API_PREFIX = "/api/auth/";

    private final ImJwtTokenParser imJwtTokenParser;
    private final IUserDirectoryDao userDirectoryDao;

    public ApiKeyAuthInterceptor(ImJwtTokenParser imJwtTokenParser, IUserDirectoryDao userDirectoryDao) {
        this.imJwtTokenParser = imJwtTokenParser;
        this.userDirectoryDao = userDirectoryDao;
    }

    @Value("${harness.auth.api-keys:}")
    private String configuredKeys;

    @Value("${harness.collab.auth-required:false}")
    private boolean authRequired;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        String path = request.getRequestURI();
        boolean gatewayStreamRequest = GATEWAY_STREAM_PATH.equals(path);

        // CORS 预检请求不带自定义凭据（浏览器规范如此），一律放行；
        // 实际请求的认证仍在后续非 OPTIONS 请求上执行
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }

        if (gatewayStreamRequest) {
            log.info("[GatewayStream] HTTP 请求进入认证拦截器，method={}，path={}，remoteAddr={}，contentType={}，hasApiKey={}，hasAuthorization={}，userAgent={}",
                    request.getMethod(),
                    path,
                    request.getRemoteAddr(),
                    request.getContentType(),
                    hasText(request.getHeader("X-API-Key")),
                    hasText(request.getHeader("Authorization")),
                    request.getHeader("User-Agent"));
        }

        // 放行公开静态资源与 A2A Agent Card 发现路径（标准 A2A 要求卡片可公开发现）
        if (path.equals("/") || path.equals("/index.html") || path.startsWith("/js/") || path.startsWith("/css/")
                || path.startsWith("/lib/") || path.equals("/favicon.ico") || path.startsWith("/actuator")
                || path.startsWith("/.well-known/")) {
            return true;
        }

        // 登录/注册本身无需凭证（代理到 IM 账号体系）；
        // me / profile-sync / im-friends 需要登录态（走下方 JWT 解析注入用户上下文）
        boolean authMePath = path.equals(AUTH_API_PREFIX + "me");
        boolean authProfileSyncPath = path.equals(AUTH_API_PREFIX + "profile-sync");
        boolean authImFriendsPath = path.equals(AUTH_API_PREFIX + "im-friends");
        if (path.startsWith(AUTH_API_PREFIX) && !authMePath && !authProfileSyncPath && !authImFriendsPath) {
            return true;
        }

        // IM 联合登录 JWT：本地验签 → 注入协同用户上下文
        // SSE 事件流（EventSource 无法携带自定义请求头）允许以 collabToken 查询参数传递
        String jwt = null;
        String authHeader = request.getHeader("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            jwt = authHeader.substring(7);
        } else if (path.endsWith("/events")) {
            jwt = request.getParameter("collabToken");
        }
        String userId = null;
        if (jwt != null) {
            userId = imJwtTokenParser.verifyUserId(jwt);
            if (userId != null) {
                injectUserContext(request, userId);
            }
        }

        // 协同接口必须有用户身份（API Key 系统调用无法归属到人，明确拒绝并提示登录）
        if (path.startsWith(COLLAB_API_PREFIX) || authMePath || authProfileSyncPath || authImFriendsPath) {
            if (userId == null) {
                response.setStatus(401);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"code\":\"40100\",\"info\":\"需要联合登录（IM 账号）后使用协同功能\",\"data\":null}");
                return false;
            }
            return true;
        }

        // 强制登录模式：除登录接口与已注入身份的请求外，仍可用 API Key 通行
        if (authRequired && userId == null) {
            if (hasApiKey(request)) {
                return true;
            }
            if (configuredKeys == null || configuredKeys.isBlank()) {
                response.setStatus(401);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"code\":\"40100\",\"info\":\"已启用强制登录，请先使用 IM 账号登录\",\"data\":null}");
                return false;
            }
        }

        // 未配置密钥时全部放行，用于本地开发模式
        if (configuredKeys == null || configuredKeys.isBlank()) {
            if (gatewayStreamRequest) {
                log.info("[GatewayStream] HTTP 请求认证放行，本地未配置 API Key，method={}，path={}",
                        request.getMethod(), path);
            }
            return true;
        }

        if (hasApiKey(request)) {
            if (gatewayStreamRequest) {
                log.info("[GatewayStream] HTTP 请求认证通过，method={}，path={}", request.getMethod(), path);
            }
            return true;
        }

        if (gatewayStreamRequest) {
            log.warn("[GatewayStream] HTTP 请求认证失败，method={}，path={}，remoteAddr={}，hasCredential={}",
                    request.getMethod(), path, request.getRemoteAddr(), hasText(null));
        }

        response.setStatus(401);
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"Unauthorized\",\"message\":\"Invalid or missing API key\"}");
        return false;
    }

    /** X-API-Key 或 Authorization Bearer 是否命中已配置的 API Key */
    private boolean hasApiKey(HttpServletRequest request) {
        String provided = request.getHeader("X-API-Key");
        if (provided == null || provided.isBlank()) {
            String auth = request.getHeader("Authorization");
            if (auth != null && auth.startsWith("Bearer ")) {
                provided = auth.substring(7);
            }
        }
        if (provided == null) {
            return false;
        }
        for (String key : configuredKeys.split(",")) {
            if (provided.trim().equals(key.trim())) {
                return true;
            }
        }
        return false;
    }

    /** 注入协同用户上下文：userId 来自 JWT claim，用户名/昵称/头像查本地用户目录 */
    private void injectUserContext(HttpServletRequest request, String userId) {
        request.setAttribute("collab.userId", userId);
        var user = userDirectoryDao.findByUserId(userId);
        if (user != null) {
            request.setAttribute("collab.username", user.username());
            request.setAttribute("collab.nickname", user.nickname());
            request.setAttribute("collab.avatar", user.avatar());
        }
    }

    private boolean hasText(String value) {
        return value != null && !value.isBlank();
    }
}
