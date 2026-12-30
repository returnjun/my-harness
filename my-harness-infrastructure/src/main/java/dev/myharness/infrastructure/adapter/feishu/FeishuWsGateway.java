package dev.myharness.infrastructure.adapter.feishu;

import dev.myharness.domain.bot.adapter.port.IFeishuBotConnectionPort;
import dev.myharness.domain.bot.adapter.port.IFeishuInboundHandler;
import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;
import dev.myharness.domain.bot.model.valobj.FeishuInboundMessage;
import dev.myharness.domain.bot.service.FeishuEventDeduplicator;
import dev.myharness.domain.credentials.adapter.port.ICredentialProviderPort;
import dev.myharness.domain.credentials.model.valobj.CredentialRef;
import dev.myharness.domain.credentials.model.valobj.ResolvedCredentialVO;
import dev.myharness.infrastructure.dao.IFeishuBotDao;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lark.oapi.event.EventDispatcher;
import com.lark.oapi.service.im.ImService;
import com.lark.oapi.service.im.v1.model.EventMessage;
import com.lark.oapi.service.im.v1.model.MentionEvent;
import com.lark.oapi.service.im.v1.model.P2MessageReceiveV1;
import com.lark.oapi.ws.Client;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 飞书 WebSocket 长连接网关——飞书连接协议层：
 * <ul>
 *   <li>每个启用的 Bot 一条官方 SDK 长连接（自动重连、免公网回调/challenge/AES/签名）</li>
 *   <li>im.message.receive_v1 事件解析 → @占位符替换 → 群聊 @过滤 → event 去重</li>
 *   <li>解析结果回调领域入站端口 {@link IFeishuInboundHandler}（Case 层实现编排）</li>
 * </ul>
 *
 */
@Component
public class FeishuWsGateway implements IFeishuBotConnectionPort, DisposableBean {

    private static final Logger log = LoggerFactory.getLogger(FeishuWsGateway.class);

    private final IFeishuBotDao feishuBotDao;
    private final IFeishuInboundHandler inboundHandler;
    private final FeishuMessagingClient messagingClient;
    private final ICredentialProviderPort credentialPort;
    private final ObjectMapper objectMapper;
    private final FeishuEventDeduplicator deduplicator = new FeishuEventDeduplicator();

    /** botId → 在线连接 */
    private final Map<String, Client> connections = new ConcurrentHashMap<>();
    /** botId → 当前生效配置（回调时还原聚合） */
    private final Map<String, FeishuBotAggregate> activeBots = new ConcurrentHashMap<>();
    private final ExecutorService connectExecutor = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "feishu-ws-connector");
        t.setDaemon(true);
        return t;
    });
    private final AtomicInteger wsThreadSeq = new AtomicInteger();

    public FeishuWsGateway(IFeishuBotDao feishuBotDao,
                           IFeishuInboundHandler inboundHandler,
                           FeishuMessagingClient messagingClient,
                           ICredentialProviderPort credentialPort,
                           ObjectMapper objectMapper) {
        this.feishuBotDao = feishuBotDao;
        this.inboundHandler = inboundHandler;
        this.messagingClient = messagingClient;
        this.credentialPort = credentialPort;
        this.objectMapper = objectMapper;
    }

    /** 应用就绪后自动拉起所有启用中的 Bot 长连接。 */
    @EventListener(ApplicationReadyEvent.class)
    public void autoStartEnabledBots() {
        feishuBotDao.findAll().stream()
                .filter(po -> po.enabled() != null && po.enabled() == 1)
                .forEach(po -> feishuBotDao.findByBotId(po.botId())
                        .ifPresent(p -> {
                            FeishuBotAggregate bot = toAggregate(p);
                            if (!bot.isEnabled()) {
                                return;
                            }
                            try {
                                start(bot);
                            } catch (Exception e) {
                                log.warn("[Feishu] 启动 Bot {} 长连接失败: {}", bot.getBotId(), e.getMessage());
                            }
                        }));
    }

    @Override
    public void start(FeishuBotAggregate bot) {
        if (connections.containsKey(bot.getBotId())) {
            return; // 幂等
        }
        Optional<String> secret = credentialPort.resolve(CredentialRef.of(bot.getSecretRef()))
                .map(ResolvedCredentialVO::value);
        if (secret.isEmpty() || secret.get().isBlank()) {
            bot.onError("凭据 " + bot.getSecretRef() + " 未配置 app_secret");
            throw new IllegalStateException("Bot " + bot.getBotId() + " 缺少 app_secret（凭据 " + bot.getSecretRef() + "）");
        }
        if (!messagingClient.register(bot.getAppId(), bot.getSecretRef())) {
            bot.onError("注册飞书应用失败");
            throw new IllegalStateException("Bot " + bot.getBotId() + " 注册飞书应用失败（secret 解析异常）");
        }

        EventDispatcher dispatcher = EventDispatcher.newBuilder("", "")
                .onP2MessageReceiveV1(new ImService.P2MessageReceiveV1Handler() {
                    @Override
                    public void handle(P2MessageReceiveV1 event) {
                        onMessage(bot, event);
                    }
                })
                .build();

        Client ws = new Client.Builder(bot.getAppId(), secret.get())
                .eventHandler(dispatcher)
                .autoReconnect(true)
                .build();
        connections.put(bot.getBotId(), ws);
        activeBots.put(bot.getBotId(), bot);
        bot.onConnecting();
        log.info("[Feishu] Bot {}（app={}）正在建立长连接…", bot.getBotId(), bot.getAppId());

        connectExecutor.submit(() -> {
            try {
                ws.start();
                ws.awaitReady(15_000);
                bot.onConnected();
                log.info("[Feishu] Bot {} 长连接已在线", bot.getBotId());
            } catch (Exception e) {
                if (connections.get(bot.getBotId()) == ws) {
                    bot.onError(e.getMessage());
                    log.warn("[Feishu] Bot {} 长连接异常: {}", bot.getBotId(), e.getMessage());
                }
            }
        });
    }

    @Override
    public void stop(String botId) {
        Client ws = connections.remove(botId);
        FeishuBotAggregate bot = activeBots.remove(botId);
        if (bot != null) {
            messagingClient.unregister(bot.getAppId());
        }
        if (ws != null) {
            ws.close();
        }
        if (bot != null) {
            bot.onStopped();
        }
        log.info("[Feishu] Bot {} 长连接已停止", botId);
    }

    @Override
    public boolean isConnected(String botId) {
        Client ws = connections.get(botId);
        FeishuBotAggregate bot = activeBots.get(botId);
        return ws != null && bot != null && bot.getConnectionState().isOnline();
    }

    /** 当前连接状态（给管理端展示）：IDLE/CONNECTING/CONNECTED/ERROR */
    public String stateOf(String botId) {
        FeishuBotAggregate bot = activeBots.get(botId);
        return bot == null ? "IDLE" : bot.getConnectionState().name();
    }

    public String lastErrorOf(String botId) {
        FeishuBotAggregate bot = activeBots.get(botId);
        return bot == null ? null : bot.getLastError();
    }

    @Override
    public void destroy() {
        connections.keySet().forEach(this::stop);
        connectExecutor.shutdownNow();
    }

    // ── 事件解析 ─────────────────────────────────────────────

    private void onMessage(FeishuBotAggregate bot, P2MessageReceiveV1 event) {
        try {
            if (event.getEvent() == null || event.getEvent().getMessage() == null) {
                return;
            }
            EventMessage msg = event.getEvent().getMessage();
            // 事件去重：WebSocket 重推以 message_id 幂等
            if (deduplicator.isDuplicate(msg.getMessageId())) {
                return;
            }
            // 群聊默认只处理 @机器人 的消息（单聊全收）
            boolean mentioned = msg.getMentions() != null && msg.getMentions().length > 0;
            if (!"p2p".equals(msg.getChatType()) && bot.isGroupRequireMention() && !mentioned) {
                return;
            }
            String openId = null;
            if (event.getEvent().getSender() != null && event.getEvent().getSender().getSenderId() != null) {
                openId = event.getEvent().getSender().getSenderId().getOpenId();
            }
            String text = extractText(msg);
            FeishuInboundMessage message = new FeishuInboundMessage(
                    bot.getBotId(),
                    msg.getMessageId(),
                    msg.getChatId(),
                    msg.getChatType(),
                    msg.getMessageType(),
                    text,
                    openId,
                    senderLabel(msg, openId)
            );
            inboundHandler.handle(bot, message);
        } catch (Exception e) {
            // WS 回调线程上绝不允许异常外抛（会干扰连接健康度判定）
            log.error("[Feishu] 处理入站消息失败: {}", e.getMessage(), e);
        }
    }

    /** 解析消息文本：text 取 .text；post 富文本拍平；@占位符替换为名字；其余类型返回 null。 */
    private String extractText(EventMessage msg) {
        String type = msg.getMessageType();
        String content = msg.getContent();
        if (content == null || content.isBlank()) {
            return null;
        }
        try {
            JsonNode root = objectMapper.readTree(content);
            String raw = null;
            if ("text".equals(type)) {
                raw = root.path("text").asText(null);
            } else if ("post".equals(type)) {
                raw = flattenPost(root);
            }
            if (raw == null) {
                return null;
            }
            return replaceMentions(raw, msg);
        } catch (Exception e) {
            log.warn("[Feishu] 解析消息内容失败 type={}: {}", type, e.getMessage());
            return null;
        }
    }

    /** 富文本 post 拍平：遍历行/段，text 取文案，a 取链接文本，at 取 @。 */
    private String flattenPost(JsonNode root) {
        JsonNode contentNode = root.path("content");
        if (!contentNode.isArray() || contentNode.isEmpty()) {
            return null;
        }
        StringBuilder sb = new StringBuilder();
        for (JsonNode line : contentNode) {
            if (!line.isArray()) {
                continue;
            }
            for (JsonNode seg : line) {
                String tag = seg.path("tag").asText("");
                if ("text".equals(tag) || "a".equals(tag)) {
                    sb.append(seg.path("text").asText(""));
                } else if ("at".equals(tag)) {
                    sb.append(seg.path("user_name").asText("@"));
                } else if ("emotion".equals(tag)) {
                    sb.append(seg.path("emoji_type").asText(""));
                }
            }
            sb.append('\n');
        }
        return sb.toString().trim();
    }

    /** @占位符（@_user_1）替换为真实名字，供模型看清指代。 */
    private String replaceMentions(String text, EventMessage msg) {
        MentionEvent[] mentions = msg.getMentions();
        if (mentions == null || mentions.length == 0) {
            return text;
        }
        for (MentionEvent mention : mentions) {
            if (mention.getKey() == null) {
                continue;
            }
            String name = mention.getName() == null ? mention.getKey() : mention.getName();
            text = text.replace(mention.getKey(), "@" + name);
        }
        return text;
    }

    /** 发送者展示名：群聊里给消息加 [名字] 前缀时用；v1 先以 open_id 尾号降级。 */
    private String senderLabel(EventMessage msg, String openId) {
        if (msg.getMentions() != null) {
            for (MentionEvent mention : msg.getMentions()) {
                // 事件里通常不会带上发送者的 mention，这里仅尽力而为
                if (openId != null && mention.getId() != null && openId.equals(mention.getId().getOpenId())) {
                    return mention.getName();
                }
            }
        }
        return openId == null ? null : "用户" + openId.substring(Math.max(0, openId.length() - 4));
    }

    private FeishuBotAggregate toAggregate(dev.myharness.infrastructure.dao.po.FeishuBotPO po) {
        FeishuBotAggregate aggregate = new FeishuBotAggregate(
                po.botId(), po.botName(), po.appId(), po.secretRef(),
                po.enabled() != null && po.enabled() == 1,
                po.agentBaseId(), po.channelCode(), po.cwd(),
                po.groupRequireMention() == null || po.groupRequireMention() == 1,
                po.createdAt(), po.updatedAt());
        if (!aggregate.isEnabled()) {
            aggregate.onStopped();
        }
        return aggregate;
    }
}
