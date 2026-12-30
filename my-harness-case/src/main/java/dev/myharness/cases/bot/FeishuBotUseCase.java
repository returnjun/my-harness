package dev.myharness.cases.bot;

import dev.myharness.api.IBotApi;
import dev.myharness.api.dto.FeishuBotDTO;
import dev.myharness.api.dto.FeishuBotSaveDTO;
import dev.myharness.api.dto.FeishuPairingDTO;
import dev.myharness.api.dto.FeishuPairingStartDTO;
import dev.myharness.api.response.Response;
import dev.myharness.domain.bot.adapter.port.IFeishuBotConnectionPort;
import dev.myharness.domain.bot.adapter.repository.IFeishuBotRepository;
import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;
import dev.myharness.domain.bot.model.valobj.FeishuConnectionState;
import dev.myharness.domain.credentials.adapter.port.ICredentialProviderPort;
import dev.myharness.domain.credentials.model.valobj.CredentialRef;
import dev.myharness.domain.credentials.model.valobj.ResolvedCredentialVO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * 飞书 Bot 管理用例：配置 CRUD + 长连接生命周期 + 连通性验证。
 *
 * <p>app_secret 明文仅在保存瞬间经过本用例，随即写入本地凭据文件
 * （~/.my-harness/.credentials.yaml），聚合与库里只保留引用键。</p>
 *
 */
@Service
public class FeishuBotUseCase implements IBotApi {

    private static final Logger log = LoggerFactory.getLogger(FeishuBotUseCase.class);

    /** botId 允许字符：小写字母数字与连字符 */
    private static final Pattern BOT_ID_PATTERN = Pattern.compile("^[a-z0-9][a-z0-9-]{1,62}$");

    @Autowired
    private IFeishuBotRepository botRepository;
    @Autowired
    private IFeishuBotConnectionPort connectionPort;
    @Autowired
    private ICredentialProviderPort credentialPort;
    /** 一键绑定用例（独立会话状态机），IBotApi 的绑定方法委托到这里 */
    @Autowired
    private FeishuPairingUseCase pairingUseCase;

    @Override
    public Response<FeishuPairingDTO> startPairing(FeishuPairingStartDTO request) {
        return pairingUseCase.startPairing(request);
    }

    @Override
    public Response<FeishuPairingDTO> pairingStatus(String pairingId) {
        return pairingUseCase.pairingStatus(pairingId);
    }

    @Override
    public Response<Void> cancelPairing(String pairingId) {
        return pairingUseCase.cancelPairing(pairingId);
    }

    @Override
    public Response<List<FeishuBotDTO>> listBots() {
        return Response.success(botRepository.findAll().stream()
                .map(this::toDTO)
                .toList());
    }

    @Override
    public Response<FeishuBotDTO> saveBot(FeishuBotSaveDTO request) {
        try {
            String botId = resolveBotId(request.botId());
            String secretRef = "FEISHU_BOT_" + normalize(botId) + "_APP_SECRET";

            // secret 明文一次性写入本地凭据文件（幂等覆盖）
            if (request.appSecret() != null && !request.appSecret().isBlank()) {
                credentialPort.set(CredentialRef.of(secretRef), request.appSecret().trim());
            }

            Optional<FeishuBotAggregate> existing = botRepository.findByBotId(botId);
            if (existing.isEmpty() && (request.appId() == null || request.appId().isBlank())) {
                return Response.invalidArgument("新建 Bot 必须提供 appId");
            }
            FeishuBotAggregate bot = existing.orElseGet(() -> new FeishuBotAggregate(
                    botId, request.botName(), request.appId().trim(), secretRef,
                    false, request.agentBaseId(), request.channelCode(), request.cwd(),
                    request.groupRequireMention() == null || request.groupRequireMention(),
                    Instant.now(), Instant.now()));
            bot.rename(request.botName());
            if (request.agentBaseId() != null || request.channelCode() != null || request.cwd() != null) {
                bot.updateConfig(request.agentBaseId(), request.channelCode(), request.cwd());
            }
            if (request.groupRequireMention() != null) {
                bot.setGroupRequireMention(request.groupRequireMention());
            }
            bot.setUpdatedAt(Instant.now());
            botRepository.save(bot);
            log.info("[UseCase] 保存飞书 Bot {}（app={}）", botId, bot.getAppId());
            return Response.success(toDTO(bot));
        } catch (IllegalArgumentException e) {
            return Response.invalidArgument(e.getMessage());
        } catch (Exception e) {
            return Response.internalError("保存 Bot 失败：" + e.getMessage());
        }
    }

    @Override
    public Response<Void> deleteBot(String botId) {
        try {
            connectionPort.stop(botId);
            botRepository.deleteByBotId(botId);
            return Response.success(null);
        } catch (Exception e) {
            return Response.internalError("删除 Bot 失败：" + e.getMessage());
        }
    }

    @Override
    public Response<FeishuBotDTO> enableBot(String botId) {
        Optional<FeishuBotAggregate> found = botRepository.findByBotId(botId);
        if (found.isEmpty()) {
            return Response.invalidArgument("Bot 不存在: " + botId);
        }
        FeishuBotAggregate bot = found.get();
        if (!secretConfigured(bot)) {
            return Response.invalidArgument("尚未配置 app_secret，请先在编辑中填写");
        }
        bot.enable();
        botRepository.save(bot);
        try {
            connectionPort.start(bot);
        } catch (Exception e) {
            bot.onError(e.getMessage());
        }
        return Response.success(toDTO(bot));
    }

    @Override
    public Response<FeishuBotDTO> disableBot(String botId) {
        Optional<FeishuBotAggregate> found = botRepository.findByBotId(botId);
        if (found.isEmpty()) {
            return Response.invalidArgument("Bot 不存在: " + botId);
        }
        FeishuBotAggregate bot = found.get();
        connectionPort.stop(botId);
        bot.disable();
        bot.onStopped();
        botRepository.save(bot);
        return Response.success(toDTO(bot));
    }

    @Override
    public Response<FeishuBotDTO> testBot(String botId) {
        Optional<FeishuBotAggregate> found = botRepository.findByBotId(botId);
        if (found.isEmpty()) {
            return Response.invalidArgument("Bot 不存在: " + botId);
        }
        FeishuBotAggregate bot = found.get();
        if (!secretConfigured(bot)) {
            return Response.invalidArgument("尚未配置 app_secret，请先在编辑中填写");
        }
        // 已在线直接报状态；未在线则发起连接并等待握手结果
        if (!connectionPort.isConnected(botId)) {
            try {
                connectionPort.start(bot);
            } catch (Exception e) {
                bot.onError(e.getMessage());
                return Response.success(toDTO(bot));
            }
            for (int i = 0; i < 20 && bot.getConnectionState() == FeishuConnectionState.CONNECTING; i++) {
                try {
                    Thread.sleep(500);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
        return Response.success(toDTO(bot));
    }

    private String resolveBotId(String botId) {
        if (botId == null || botId.isBlank()) {
            return "fbot-" + Long.toHexString(System.currentTimeMillis() & 0xFFFFL);
        }
        String normalized = botId.trim().toLowerCase();
        if (!BOT_ID_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException("botId 只允许小写字母、数字与连字符（3~63 位，字母或数字开头）: " + botId);
        }
        return normalized;
    }

    private String normalize(String botId) {
        return botId.toUpperCase().replace('-', '_').replaceAll("[^A-Z0-9_]", "_");
    }

    private boolean secretConfigured(FeishuBotAggregate bot) {
        return credentialPort.resolve(CredentialRef.of(bot.getSecretRef()))
                .map(ResolvedCredentialVO::value)
                .map(v -> !v.isBlank())
                .orElse(false);
    }

    private FeishuBotDTO toDTO(FeishuBotAggregate bot) {
        return new FeishuBotDTO(
                bot.getBotId(),
                bot.getBotName(),
                bot.getAppId(),
                bot.getSecretRef(),
                secretConfigured(bot),
                bot.isEnabled(),
                bot.getAgentBaseId(),
                bot.getChannelCode(),
                bot.getCwd(),
                bot.isGroupRequireMention(),
                connectionPort.stateOf(bot.getBotId()),
                connectionPort.lastErrorOf(bot.getBotId()),
                bot.getUpdatedAt() == null ? null : bot.getUpdatedAt().toString()
        );
    }
}
