package dev.myharness.cases.bot;

import dev.myharness.api.dto.FeishuPairingDTO;
import dev.myharness.api.dto.FeishuPairingStartDTO;
import dev.myharness.api.response.Response;
import dev.myharness.domain.bot.adapter.port.IFeishuBotConnectionPort;
import dev.myharness.domain.bot.adapter.port.IFeishuPairingPort;
import dev.myharness.domain.bot.adapter.repository.IFeishuBotRepository;
import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;
import dev.myharness.domain.bot.model.valobj.FeishuPairingBeginVO;
import dev.myharness.domain.bot.model.valobj.FeishuPairingPollVO;
import dev.myharness.domain.credentials.adapter.port.ICredentialProviderPort;
import dev.myharness.domain.credentials.model.valobj.CredentialRef;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * 飞书一键绑定用例——扫码接入飞书：
 * RFC 8628 设备授权出绑定页 URL → 用户打开/飞书扫码确认 → 轮询拿到新应用凭证
 * → 自动写入凭据文件、创建 Bot 配置并建立长连接。
 *
 * <p>状态机：WAITING（等待确认）→ SAVED（完成）；旁路 CANCELLED / FAILED / EXPIRED。
 * 每个绑定会话一个守护轮询线程，网络抖动按 pending 容忍。</p>
 *
 */
@Service
public class FeishuPairingUseCase {

    private static final Logger log = LoggerFactory.getLogger(FeishuPairingUseCase.class);

    private static final Pattern BOT_ID_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{1,62}$");
    /** 轮询网络连续异常上限（每次 interval 秒，约 2 分钟） */
    private static final int MAX_NETWORK_ERRORS = 20;

    @Autowired
    private IFeishuPairingPort pairingPort;
    @Autowired
    private IFeishuBotRepository botRepository;
    @Autowired
    private IFeishuBotConnectionPort connectionPort;
    @Autowired
    private ICredentialProviderPort credentialPort;

    /** pairingId → 会话状态 */
    private final Map<String, PairingSession> sessions = new ConcurrentHashMap<>();

    public Response<FeishuPairingDTO> startPairing(FeishuPairingStartDTO request) {
        String botName = request == null || request.botName() == null || request.botName().isBlank()
                ? "My Harness Bot" : request.botName().trim();
        String agentBaseId = request == null || request.agentBaseId() == null || request.agentBaseId().isBlank()
                ? "feishu-agent" : request.agentBaseId().trim().toLowerCase();
        try {
            FeishuPairingBeginVO begin = pairingPort.begin(botName,
                    "手机上对话电脑端 Harness Agent，支持工具调用与流式回复");
            PairingSession session = new PairingSession(botName, agentBaseId, begin);
            sessions.put(session.pairingId, session);
            Thread poller = new Thread(session::run, "feishu-pairing-" + session.pairingId);
            poller.setDaemon(true);
            poller.start();
            log.info("[UseCase] 一键绑定会话 {} 已创建（app={}）", session.pairingId, botName);
            return Response.success(session.toDTO());
        } catch (Exception e) {
            return Response.internalError("发起一键绑定失败：" + e.getMessage());
        }
    }

    public Response<FeishuPairingDTO> pairingStatus(String pairingId) {
        PairingSession session = sessions.get(pairingId);
        if (session == null) {
            return Response.invalidArgument("绑定会话不存在或已过期: " + pairingId);
        }
        return Response.success(session.toDTO());
    }

    public Response<Void> cancelPairing(String pairingId) {
        PairingSession session = sessions.remove(pairingId);
        if (session != null) {
            session.cancel();
        }
        return Response.success(null);
    }

    // ── 绑定会话（轮询状态机）─────────────────────────────────

    private class PairingSession {

        final String pairingId = UUID.randomUUID().toString().substring(0, 8);
        final String botName;
        final String agentBaseId;
        final String url;
        final String userCode;
        final String deviceCode;
        final long expireAt;
        volatile int intervalMs;
        volatile String baseUrl = null;
        volatile String status = "WAITING";
        volatile String error = null;
        volatile String createdBotId = null;
        volatile String appId = null;
        volatile boolean cancelled = false;

        PairingSession(String botName, String agentBaseId, FeishuPairingBeginVO begin) {
            this.botName = botName;
            this.agentBaseId = agentBaseId;
            this.url = begin.url();
            this.userCode = begin.userCode();
            this.deviceCode = begin.deviceCode();
            this.expireAt = System.currentTimeMillis() + begin.expireInSec() * 1000;
            this.intervalMs = begin.intervalSec() * 1000;
        }

        void run() {
            int networkErrors = 0;
            boolean domainSwitched = false;
            while (!cancelled && System.currentTimeMillis() < expireAt) {
                if (baseUrl == null) {
                    baseUrl = "https://accounts.feishu.cn";
                }
                FeishuPairingPollVO result;
                try {
                    result = pairingPort.poll(baseUrl, deviceCode);
                } catch (Exception e) {
                    if (++networkErrors > MAX_NETWORK_ERRORS) {
                        fail("轮询网络异常：" + e.getMessage());
                        return;
                    }
                    result = new FeishuPairingPollVO(null, null, null, null, "authorization_pending", null);
                }
                if (cancelled) {
                    return;
                }
                // Lark（国际版）租户：切换轮询域名后重试（与 Node SDK 行为一致）
                if ("lark".equals(result.tenantBrand()) && !domainSwitched) {
                    baseUrl = pairingPort.larkBaseUrl();
                    domainSwitched = true;
                    log.info("[UseCase] 绑定会话 {} 检测到 Lark 租户，切换轮询域名", pairingId);
                    continue;
                }
                if (result.succeeded()) {
                    complete(result);
                    return;
                }
                switch (result.error() == null ? "" : result.error()) {
                    case "authorization_pending" -> { /* 继续等 */ }
                    case "slow_down" -> intervalMs += 5000;
                    case "access_denied" -> {
                        fail("用户拒绝了授权");
                        return;
                    }
                    case "expired_token" -> {
                        status = "EXPIRED";
                        error = "绑定会话已过期，请重新发起";
                        return;
                    }
                    default -> {
                        fail(result.errorDescription() == null ? result.error() : result.errorDescription());
                        return;
                    }
                }
                try {
                    Thread.sleep(intervalMs);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
            if (!cancelled && "WAITING".equals(status)) {
                status = "EXPIRED";
                error = "绑定会话已过期，请重新发起";
            }
        }

        /** 授权成功：secret 入凭据文件 → 建 Bot 聚合 → 自动上线。 */
        private void complete(FeishuPairingPollVO result) {
            try {
                String botId = deriveBotId(botName);
                String secretRef = "FEISHU_BOT_" + botId.toUpperCase().replace('-', '_') + "_APP_SECRET";
                credentialPort.set(CredentialRef.of(secretRef), result.clientSecret());

                FeishuBotAggregate bot = new FeishuBotAggregate(
                        botId, botName, result.clientId(), secretRef,
                        true, agentBaseId, null, null, true, Instant.now(), Instant.now());
                botRepository.save(bot);
                try {
                    connectionPort.start(bot);
                } catch (Exception e) {
                    log.warn("[UseCase] 绑定完成但长连接启动失败（可手动启用重试）: {}", e.getMessage());
                }
                this.appId = result.clientId();
                this.createdBotId = botId;
                this.status = "SAVED";
                log.info("[UseCase] 一键绑定完成：Bot {}（app={}）已创建并上线", botId, result.clientId());
            } catch (Exception e) {
                fail("绑定成功但自动建 Bot 失败：" + e.getMessage());
            }
        }

        private String deriveBotId(String name) {
            String base = name.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
            String botId = base.length() >= 3 ? base : "fbot";
            if (!BOT_ID_PATTERN.matcher(botId).matches()) {
                botId = "fbot";
            }
            // 保证不与既有 Bot 冲突
            String candidate = botId;
            int seq = 1;
            while (botRepository.findByBotId(candidate).isPresent()) {
                candidate = botId + "-" + (seq++);
            }
            return candidate;
        }

        private void fail(String message) {
            this.status = "FAILED";
            this.error = message;
            log.warn("[UseCase] 绑定会话 {} 失败: {}", pairingId, message);
        }

        void cancel() {
            this.cancelled = true;
            this.status = "CANCELLED";
        }

        FeishuPairingDTO toDTO() {
            long remain = Math.max(0, (expireAt - System.currentTimeMillis()) / 1000);
            return new FeishuPairingDTO(pairingId, status, url, userCode, remain, createdBotId, appId, error);
        }
    }
}
