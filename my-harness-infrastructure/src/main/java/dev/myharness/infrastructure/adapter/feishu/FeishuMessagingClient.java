package dev.myharness.infrastructure.adapter.feishu;

import dev.myharness.domain.bot.adapter.port.IFeishuMessagingPort;
import dev.myharness.domain.credentials.adapter.port.ICredentialProviderPort;
import dev.myharness.domain.credentials.model.valobj.CredentialRef;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.lark.oapi.Client;
import com.lark.oapi.service.im.v1.model.CreateMessageReq;
import com.lark.oapi.service.im.v1.model.CreateMessageReqBody;
import com.lark.oapi.service.im.v1.model.CreateMessageResp;
import com.lark.oapi.service.im.v1.model.CreateMessageRespBody;
import com.lark.oapi.service.im.v1.model.UpdateMessageReq;
import com.lark.oapi.service.im.v1.model.UpdateMessageReqBody;
import com.lark.oapi.service.im.v1.model.UpdateMessageResp;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 飞书出站消息适配器：基于官方 SDK（内置 tenant_access_token 缓存）实现
 * 发文本 / 流式编辑文本 / 发 Markdown 卡片三级渲染。
 *
 * <p>SDK Client 按 appId+secretRef 缓存；secret 明文从本地凭据文件解析，
 * 不落日志、不进内存缓存之外的任何存储。</p>
 *
 */
@Component
public class FeishuMessagingClient implements IFeishuMessagingPort {

    private static final Logger log = LoggerFactory.getLogger(FeishuMessagingClient.class);

    /** 流式编辑的文本上限：飞书 text 消息上限约 150KB，这里保守截断 */
    private static final int MAX_STREAM_TEXT = 20000;
    /** 卡片 Markdown 上限（飞书卡片约 30KB 上限，留余量） */
    private static final int MAX_CARD_MARKDOWN = 28000;

    private final ICredentialProviderPort credentialPort;
    private final ObjectMapper objectMapper;
    private final Map<String, Client> clients = new ConcurrentHashMap<>();

    public FeishuMessagingClient(ICredentialProviderPort credentialPort, ObjectMapper objectMapper) {
        this.credentialPort = credentialPort;
        this.objectMapper = objectMapper;
    }

    @Override
    public String sendText(String appId, String chatId, String text) {
        return send(appId, chatId, "text", jsonText(text));
    }

    @Override
    public boolean updateText(String appId, String messageId, String text) {
        try {
            UpdateMessageReq req = UpdateMessageReq.newBuilder()
                    .messageId(messageId)
                    .updateMessageReqBody(UpdateMessageReqBody.newBuilder()
                            .msgType("text")
                            .content(jsonText(text))
                            .build())
                    .build();
            UpdateMessageResp resp = client(appId).im().message().update(req);
            return resp.success();
        } catch (Exception e) {
            log.warn("[Feishu] 流式更新消息失败（可忽略，最终回复另发兜底）: {}", e.getMessage());
            return false;
        }
    }

    @Override
    public String sendMarkdownCard(String appId, String chatId, String markdown) {
        String md = markdown == null ? "" : markdown;
        if (md.length() > MAX_CARD_MARKDOWN) {
            md = md.substring(0, MAX_CARD_MARKDOWN) + "\n\n…（内容过长已截断）";
        }
        String content;
        try {
            content = objectMapper.writeValueAsString(Map.of(
                    "config", Map.of("wide_screen_mode", true),
                    "elements", new Object[]{Map.of("tag", "markdown", "content", md)}
            ));
        } catch (Exception e) {
            throw new IllegalStateException("构造飞书卡片失败: " + e.getMessage(), e);
        }
        return send(appId, chatId, "interactive", content);
    }

    private String send(String appId, String chatId, String msgType, String content) {
        try {
            CreateMessageReq req = CreateMessageReq.newBuilder()
                    .receiveIdType("chat_id")
                    .createMessageReqBody(CreateMessageReqBody.newBuilder()
                            .receiveId(chatId)
                            .msgType(msgType)
                            .content(content)
                            .build())
                    .build();
            CreateMessageResp resp = client(appId).im().message().create(req);
            if (!resp.success()) {
                throw new IllegalStateException("飞书消息发送失败 code=" + resp.getCode()
                        + " msg=" + resp.getMsg());
            }
            CreateMessageRespBody data = resp.getData();
            return data == null ? null : data.getMessageId();
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("飞书消息发送异常: " + e.getMessage(), e);
        }
    }

    private String jsonText(String text) {
        try {
            return objectMapper.writeValueAsString(Map.of("text", text));
        } catch (Exception e) {
            throw new IllegalStateException("构造飞书文本失败: " + e.getMessage(), e);
        }
    }

    private Client client(String appId) {
        Client cached = clients.get(appId);
        if (cached != null) {
            return cached;
        }
        return clients.computeIfAbsent(appId, id -> {
            throw new IllegalStateException("飞书应用 " + id + " 尚未注册（未启动长连接），无法发送消息");
        });
    }

    /**
     * 由网关在建立连接时注册 SDK Client（同时解析并绑定 secret）。
     * @return 是否注册成功
     */
    public boolean register(String appId, String secretRef) {
        if (clients.containsKey(appId)) {
            return true;
        }
        Optional<String> secret = secretRef == null
                ? Optional.empty()
                : credentialPort.resolve(CredentialRef.of(secretRef)).map(v -> v.value());
        if (secret.isEmpty() || secret.get().isBlank()) {
            log.warn("[Feishu] 凭据 {} 未解析到 app_secret，无法注册应用 {}", secretRef, appId);
            return false;
        }
        clients.put(appId, Client.newBuilder(appId, secret.get()).build());
        return true;
    }

    /** Bot 删除/停用时移除 SDK Client。 */
    public void unregister(String appId) {
        clients.remove(appId);
    }
}
