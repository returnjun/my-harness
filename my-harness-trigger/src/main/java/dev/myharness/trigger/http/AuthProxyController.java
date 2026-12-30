package dev.myharness.trigger.http;

import dev.myharness.api.response.Response;
import dev.myharness.infrastructure.auth.ImJwtTokenParser;
import dev.myharness.infrastructure.dao.IUserDirectoryDao;
import dev.myharness.infrastructure.dao.po.MhUserDirectoryPO;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 联合登录控制器：harness web 登录代理转发到 IM 账号体系，不另建账号表。
 * <p>
 * 登录/注册请求原样转发给 IM 服务（/api/v1/auth/**），
 * 成功后将用户写入本地用户目录（供协同对话添加参与人检索）；
 * token 校验由 {@link ImJwtTokenParser} 本地完成（共享 JWT 密钥）。
 *
 */
@RestController
@RequestMapping("/api/auth")
public class AuthProxyController {

    private static final Logger log = LoggerFactory.getLogger(AuthProxyController.class);
    private static final String IM_SUCCESS_CODE = "0000";

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final IUserDirectoryDao userDirectoryDao;

    @Value("${harness.collab.im-base-url:http://127.0.0.1:8091}")
    private String imBaseUrl;

    public AuthProxyController(IUserDirectoryDao userDirectoryDao) {
        this.userDirectoryDao = userDirectoryDao;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    @PostMapping("/login")
    public Response<Map<String, Object>> login(@RequestBody Map<String, Object> body) {
        try {
            // IM 统一登录要求 loginType（password/sms/email_code/...），账号密码方式缺省补 password
            body.putIfAbsent("loginType", "password");
            Map<String, Object> data = proxyToIm("/api/v1/auth/login", body);
            if (data != null) {
                upsertUserDirectory(data);
            }
            return Response.success(data);
        } catch (IllegalArgumentException e) {
            return Response.invalidArgument(e.getMessage());
        } catch (Exception e) {
            return Response.internalError(e.getMessage());
        }
    }

    @PostMapping("/register")
    public Response<Map<String, Object>> register(@RequestBody Map<String, Object> body) {
        try {
            Map<String, Object> data = proxyToIm("/api/v1/auth/register", body);
            return Response.success(data);
        } catch (IllegalArgumentException e) {
            return Response.invalidArgument(e.getMessage());
        } catch (Exception e) {
            return Response.internalError(e.getMessage());
        }
    }

    /** IM 统一登录页地址：前端跳转到 IM 页面完成登录，登录成功回跳并回传 token */
    @GetMapping("/im-url")
    public Response<Map<String, Object>> imUrl() {
        return Response.success(Map.of("url", imBaseUrl + "/web/im/index.html"));
    }

    /**
     * 当前登录用户的好友列表（转发 Bearer token 调 IM /api/v1/im/friend/list）。
     * 用于协同项目/对话的参与人选择：从好友里勾选加入。
     */
    @GetMapping("/im-friends")
    public Response<List<Map<String, Object>>> imFriends(jakarta.servlet.http.HttpServletRequest request) {
        Object userId = request.getAttribute("collab.userId");
        if (userId == null) {
            return Response.fail("40100", "未登录");
        }
        try {
            String authHeader = request.getHeader("Authorization");
            if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                return Response.fail("40100", "未登录");
            }
            HttpRequest httpRequest = HttpRequest.newBuilder()
                    .uri(URI.create(imBaseUrl + "/api/v1/im/friend/list"))
                    .header("Authorization", authHeader)
                    .timeout(Duration.ofSeconds(8))
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            JsonNode root = objectMapper.readTree(response.body());
            if (!IM_SUCCESS_CODE.equals(root.path("code").asText(""))) {
                return Response.fail("50000", "好友列表获取失败：" + root.path("info").asText(""));
            }
            JsonNode data = root.path("data");
            List<Map<String, Object>> friends = new ArrayList<>();
            if (data.isArray()) {
                for (JsonNode f : data) {
                    Map<String, Object> item = new HashMap<>();
                    item.put("userId", f.path("friendUserId").asText(""));
                    item.put("username", f.path("friendUsername").asText(""));
                    item.put("nickname", f.path("friendNickname").asText(""));
                    item.put("avatar", f.path("friendAvatar").asText(""));
                    friends.add(item);
                }
            }
            return Response.success(friends);
        } catch (Exception e) {
            log.warn("IM 好友列表查询失败: {}", e.getMessage());
            return Response.fail("50000", "好友列表获取失败（IM 服务不可达）");
        }
    }

    /** 当前登录用户：拦截器已校验 JWT 并注入 attribute */
    @GetMapping("/me")
    public Response<Map<String, Object>> me(jakarta.servlet.http.HttpServletRequest request) {
        Object userId = request.getAttribute("collab.userId");
        if (userId == null) {
            return Response.fail("40100", "未登录");
        }
        Map<String, Object> user = new HashMap<>();
        user.put("userId", String.valueOf(userId));
        Object username = request.getAttribute("collab.username");
        Object nickname = request.getAttribute("collab.nickname");
        Object avatar = request.getAttribute("collab.avatar");
        user.put("username", username != null ? String.valueOf(username) : "");
        user.put("nickname", nickname != null ? String.valueOf(nickname) : "");
        user.put("avatar", avatar != null ? String.valueOf(avatar) : "");
        return Response.success(user);
    }

    /**
     * 联合登录回跳后的用户信息同步：
     * 走联合登录的用户不经 harness 代理登录，本地用户目录无记录（/me 查不到昵称）。
     * 优先转发 Bearer token 调 IM /api/v1/auth/user-info 拉权威资料（含 GitHub 等社交头像），
     * IM 不可达时回退用前端回跳 hash 带来的 username/nickname。
     * 头像为远程 URL 时服务端下载一次转 base64 dataURL 存储，避免前端每次渲染都远程请求。
     */
    @PostMapping("/profile-sync")
    public Response<Map<String, Object>> profileSync(jakarta.servlet.http.HttpServletRequest request,
                                                     @RequestBody Map<String, Object> body) {
        Object userId = request.getAttribute("collab.userId");
        if (userId == null) {
            return Response.fail("40100", "未登录");
        }
        String id = String.valueOf(userId);
        try {
            // 1. IM 权威资料优先（含头像）；失败回退前端传值
            String username = cleanText(body.get("username"));
            String nickname = cleanText(body.get("nickname"));
            String avatar = null;
            Map<String, Object> imUser = fetchImUserInfo(request.getHeader("Authorization"));
            if (imUser != null) {
                username = firstText(cleanText(imUser.get("username")), username);
                nickname = firstText(cleanText(imUser.get("nickname")), nickname);
                avatar = cleanText(imUser.get("avatar"));
            }
            avatar = normalizeAvatar(avatar);
            if (username != null || nickname != null || avatar != null) {
                // 目录已有记录时只补充缺失字段，避免空值覆盖已有昵称/头像
                var existing = userDirectoryDao.findByUserId(id);
                if (existing == null) {
                    userDirectoryDao.upsert(new MhUserDirectoryPO(id,
                            username != null ? username : "",
                            nickname, avatar, Instant.now()));
                } else {
                    userDirectoryDao.upsert(new MhUserDirectoryPO(id,
                            username != null ? username : existing.username(),
                            nickname != null ? nickname : existing.nickname(),
                            avatar != null ? avatar : existing.avatar(),
                            Instant.now()));
                }
                log.info("协同用户目录同步. userId={} username={} nickname={} hasAvatar={}", id, username, nickname, avatar != null);
            }
        } catch (Exception e) {
            log.warn("用户目录同步失败（不影响登录）", e);
        }
        // 拦截器注入的 attribute 是请求进入时（落库前）的旧值，这里从目录重读返回最新资料
        Map<String, Object> user = new HashMap<>();
        user.put("userId", id);
        var fresh = userDirectoryDao.findByUserId(id);
        user.put("username", fresh != null && fresh.username() != null ? fresh.username() : "");
        user.put("nickname", fresh != null && fresh.nickname() != null ? fresh.nickname() : "");
        user.put("avatar", fresh != null && fresh.avatar() != null ? fresh.avatar() : "");
        return Response.success(user);
    }

    /** 转发请求里的 Bearer token 调 IM 用户信息接口（GET），失败返回 null 不阻塞 */
    private Map<String, Object> fetchImUserInfo(String authHeader) {
        try {
            if (authHeader == null || !authHeader.startsWith("Bearer ")) return null;
            HttpRequest httpRequest = HttpRequest.newBuilder()
                    .uri(URI.create(imBaseUrl + "/api/v1/auth/user-info"))
                    .header("Authorization", authHeader)
                    .timeout(Duration.ofSeconds(8))
                    .GET()
                    .build();
            HttpResponse<String> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            JsonNode root = objectMapper.readTree(response.body());
            if (!IM_SUCCESS_CODE.equals(root.path("code").asText(""))) return null;
            JsonNode data = root.path("data");
            if (data.isMissingNode() || data.isNull() || !data.isObject()) return null;
            return objectMapper.convertValue(data, Map.class);
        } catch (Exception e) {
            log.warn("IM 用户信息查询失败（回退前端传值）: {}", e.getMessage());
            return null;
        }
    }

    /** 头像归一：base64 直接用；远程 URL 下载一次转 dataURL 存储（>200KB 或失败回退 URL） */
    private String normalizeAvatar(String avatar) {
        if (avatar == null || avatar.isBlank()) return null;
        if (avatar.startsWith("data:image")) return avatar;
        if (avatar.startsWith("http://") || avatar.startsWith("https://")) {
            try {
                HttpRequest httpRequest = HttpRequest.newBuilder(URI.create(avatar))
                        .timeout(Duration.ofSeconds(8))
                        .GET()
                        .build();
                HttpResponse<byte[]> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.ofByteArray());
                if (response.statusCode() == 200 && response.body().length > 0 && response.body().length <= 200_000) {
                    String mime = response.headers().firstValue("Content-Type").orElse("image/png");
                    mime = mime.split(";")[0].trim();
                    if (!mime.startsWith("image/")) mime = "image/png";
                    return "data:" + mime + ";base64," + java.util.Base64.getEncoder().encodeToString(response.body());
                }
            } catch (Exception e) {
                log.warn("头像下载转存失败，回退 URL 存储: {}", e.getMessage());
            }
            return avatar;
        }
        return null;
    }

    /** "null"/"undefined"/空白 统一归一为 null */
    private String cleanText(Object value) {
        if (value == null) return null;
        String s = String.valueOf(value).trim();
        if (s.isEmpty() || "null".equalsIgnoreCase(s) || "undefined".equalsIgnoreCase(s)) return null;
        return s;
    }

    /** 两个候选里取第一个有效文本 */
    private String firstText(String primary, String fallback) {
        return primary != null ? primary : fallback;
    }

    private Map<String, Object> proxyToIm(String path, Map<String, Object> body) {
        try {
            String json = objectMapper.writeValueAsString(body);
            HttpRequest httpRequest = HttpRequest.newBuilder()
                    .uri(URI.create(imBaseUrl + path))
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(10))
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();
            HttpResponse<String> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.ofString());
            JsonNode root = objectMapper.readTree(response.body());
            String code = root.path("code").asText("");
            if (!IM_SUCCESS_CODE.equals(code)) {
                throw new IllegalArgumentException(root.path("info").asText("IM 服务返回失败"));
            }
            JsonNode dataNode = root.path("data");
            if (dataNode.isMissingNode() || dataNode.isNull()) {
                return null;
            }
            // IM 部分接口（如注册）返回字符串 data，统一包装为对象
            if (!dataNode.isObject()) {
                return Map.of("raw", dataNode.asText());
            }
            return objectMapper.convertValue(dataNode, Map.class);
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.error("IM 联合登录代理失败. path={}", path, e);
            throw new IllegalStateException("IM 服务不可达：" + e.getMessage());
        }
    }

    private void upsertUserDirectory(Map<String, Object> data) {
        try {
            String userId = String.valueOf(data.get("userId"));
            String username = String.valueOf(data.get("username"));
            String nickname = data.get("nickname") != null ? String.valueOf(data.get("nickname")) : null;
            String avatar = normalizeAvatar(cleanText(data.get("avatar")));
            if (userId != null && !"null".equals(userId) && username != null && !"null".equals(username)) {
                userDirectoryDao.upsert(new MhUserDirectoryPO(userId, username, nickname, avatar, Instant.now()));
            }
        } catch (Exception e) {
            log.warn("用户目录写入失败（不影响登录）", e);
        }
    }
}
