package dev.myharness.infrastructure.adapter.feishu;

import dev.myharness.domain.bot.adapter.port.IFeishuPairingPort;
import dev.myharness.domain.bot.model.valobj.FeishuPairingBeginVO;
import dev.myharness.domain.bot.model.valobj.FeishuPairingPollVO;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * 飞书"一键绑定"协议客户端——基于 Node SDK registerApp 的
 * RFC 8628 设备授权流程：
 *
 * <ol>
 *   <li>{@link #begin}：POST /oauth/v1/app/registration (action=begin) 拿绑定页 URL + device_code</li>
 *   <li>用户打开 URL（或飞书扫码）确认创建应用</li>
 *   <li>{@link #poll}：每 interval 秒 (action=poll) 轮询；authorization_pending 继续等，
 *       slow_down 加速避让，成功返回 client_id/client_secret</li>
 * </ol>
 *
 * <p>协议细节（与 Node SDK 对齐）：HTTP 400 携带 JSON 错误体属于正常轮询语义；
 * user_info.tenant_brand=lark 时轮询域名切换到 accounts.larksuite.com。</p>
 *
 */
@Component
public class FeishuPairingClient implements IFeishuPairingPort {

    private static final Logger log = LoggerFactory.getLogger(FeishuPairingClient.class);

    private static final String ENDPOINT = "/oauth/v1/app/registration";
    private static final String FEISHU_BASE = "https://accounts.feishu.cn";
    private static final String LARK_BASE = "https://accounts.larksuite.com";

    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();
    private final ObjectMapper objectMapper;

    public FeishuPairingClient(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    public FeishuPairingBeginVO begin(String appName, String appDesc) {
        String form = "action=begin"
                + "&archetype=PersonalAgent"
                + "&auth_method=client_secret"
                + "&request_user_info=open_id";
        JsonNode body;
        try {
            body = post(FEISHU_BASE, form);
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            throw new IllegalStateException("发起飞书设备授权失败: " + e.getMessage(), e);
        }
        String rawUrl = body.path("verification_uri_complete").asText(null);
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new IllegalStateException("飞书设备授权 begin 响应缺少 verification_uri_complete: " + body);
        }
        // 对齐 Node SDK：绑定页追加来源与应用预设（name/desc 会预填到新应用）
        StringBuilder url = new StringBuilder(rawUrl);
        url.append(rawUrl.contains("?") ? '&' : '?')
                .append("source=").append(enc("my-harness"));
        if (appName != null && !appName.isBlank()) {
            url.append("&name=").append(enc(appName));
        }
        if (appDesc != null && !appDesc.isBlank()) {
            url.append("&desc=").append(enc(appDesc));
        }
        return new FeishuPairingBeginVO(
                url.toString(),
                body.path("user_code").asText(null),
                body.path("device_code").asText(null),
                body.path("expires_in").asLong(3600),
                body.path("interval").asInt(5)
        );
    }

    @Override
    public FeishuPairingPollVO poll(String baseUrl, String deviceCode) {
        try {
            return doPoll(baseUrl, deviceCode);
        } catch (IOException | InterruptedException e) {
            // 网络抖动不算绑定失败：包装成可重试的 pending 语义，由用例层计数兜底
            log.warn("[Feishu] 设备授权轮询网络异常（按 pending 处理）: {}", e.getMessage());
            return new FeishuPairingPollVO(null, null, null, null, "authorization_pending", e.getMessage());
        }
    }

    private FeishuPairingPollVO doPoll(String baseUrl, String deviceCode) throws IOException, InterruptedException {
        String form = "action=poll&device_code=" + enc(deviceCode);
        JsonNode body = post(baseUrl, form);
        JsonNode userInfo = body.path("user_info");
        return new FeishuPairingPollVO(
                body.path("client_id").asText(null),
                body.path("client_secret").asText(null),
                userInfo.path("open_id").asText(null),
                userInfo.path("tenant_brand").asText(null),
                body.hasNonNull("error") ? body.get("error").asText() : null,
                body.path("error_description").asText(null)
        );
    }

    @Override
    public String larkBaseUrl() {
        return LARK_BASE;
    }

    private JsonNode post(String baseUrl, String form) throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + ENDPOINT))
                .timeout(Duration.ofSeconds(15))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form, StandardCharsets.UTF_8))
                .build();
        HttpResponse<String> resp = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() >= 500) {
            throw new IOException("飞书设备授权服务异常 HTTP " + resp.statusCode() + ": " + resp.body());
        }
        try {
            return objectMapper.readTree(resp.body());
        } catch (Exception e) {
            throw new IOException("飞书设备授权响应解析失败 HTTP " + resp.statusCode() + ": " + resp.body(), e);
        }
    }

    private String enc(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
