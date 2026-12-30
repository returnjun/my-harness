package dev.myharness.cases.bot;

import dev.myharness.api.dto.AgentMessageRequestDTO;
import dev.myharness.api.dto.AgentMessageResponseDTO;
import dev.myharness.api.dto.AgentToolCallEventResponseDTO;
import dev.myharness.cases.agent.IAgentUseCase;
import dev.myharness.domain.bot.adapter.port.IFeishuInboundHandler;
import dev.myharness.domain.bot.adapter.port.IFeishuMessagingPort;
import dev.myharness.domain.bot.model.aggregate.FeishuBotAggregate;
import dev.myharness.domain.bot.model.valobj.FeishuInboundMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 飞书入站消息编排：入站消息 → 会话级 Agent → 流式回帖。
 *
 * <p>移动端回复策略：
 * 先发「⏳ 正在思考…」占位消息，Agent 增量以 1.5s 节流编辑同一条消息，
 * 完成后短文本原地替换、长文本降级为 Markdown 卡片；同一 Bot 的消息串行消费。</p>
 *
 * <p>会话隔离：每个飞书会话（chatId）派生独立 AgentId，互不争抢流式互斥锁。</p>
 *
 */
@Service
public class FeishuBotInboundHandler implements IFeishuInboundHandler {

    private static final Logger log = LoggerFactory.getLogger(FeishuBotInboundHandler.class);

    /** 流式编辑节流间隔（毫秒） */
    private static final long FLUSH_INTERVAL_MS = 1500;
    /** 流式编辑的展示上限：超出只展示尾部提示 */
    private static final int STREAM_PREVIEW_LIMIT = 4000;
    /** 该长度以内最终回复原地替换占位消息，超出则发 Markdown 卡片 */
    private static final int FINAL_IN_PLACE_LIMIT = 4000;
    /** 卡片内容上限 */
    private static final int CARD_LIMIT = 28000;

    @Autowired
    private IAgentUseCase agentUseCase;
    @Autowired
    private IFeishuMessagingPort messagingPort;

    /** botId → 串行执行器（同一 Bot 的消息排队处理，保序且不并发编辑） */
    private final Map<String, ExecutorService> botExecutors = new ConcurrentHashMap<>();

    @Override
    public void handle(FeishuBotAggregate bot, FeishuInboundMessage message) {
        botExecutors.computeIfAbsent(bot.getBotId(), id -> Executors.newSingleThreadExecutor(r -> {
            Thread t = new Thread(r, "feishu-bot-" + id);
            t.setDaemon(true);
            return t;
        })).submit(() -> {
            try {
                process(bot, message);
            } catch (Exception e) {
                log.error("[Feishu] Bot {} 处理消息失败 msgId={}: {}", bot.getBotId(), message.messageId(), e.getMessage(), e);
                safeReplyError(bot, message, e.getMessage());
            }
        });
    }

    private void process(FeishuBotAggregate bot, FeishuInboundMessage message) {
        if (!message.hasText()) {
            // 不支持的消息类型：仅在有反馈通路（单聊或群聊@）时提示一次
            messagingPort.sendText(bot.getAppId(), message.chatId(),
                    "目前我只能看懂文字消息，图片/语音/文件暂时处理不了～");
            return;
        }

        String chatId = message.chatId();
        String agentId = bot.deriveAgentId(chatId);
        String userText = buildUserText(bot, message);

        // 1. 占位消息
        String placeholder = messagingPort.sendText(bot.getAppId(), chatId, "⏳ 正在思考…");

        // 2. 流式接收器（节流编辑占位消息）
        StreamReply reply = new StreamReply(bot.getAppId(), chatId, placeholder);
        AgentMessageRequestDTO request = new AgentMessageRequestDTO(
                agentId,
                bot.getChannelCode(),
                null,
                bot.getCwd(),
                userText,
                null,
                "AUTO_APPROVE",
                null,
                null
        );

        AgentMessageResponseDTO result;
        try {
            result = agentUseCase.sendMessageStreaming(
                    request,
                    reply::onDelta,
                    null,
                    reply::onToolCall,
                    reply::onFinish
            );
        } catch (IllegalStateException e) {
            // 同一 Agent 的流式互斥：上一条还在跑
            messagingPort.updateText(bot.getAppId(), placeholder,
                    "⏳ 上一条消息还在处理中，请等它完成后再发～");
            return;
        }

        // 3. 最终渲染
        String finalText = result == null ? null : result.error() == null ? reply.text() : null;
        if (finalText == null || finalText.isBlank()) {
            String error = result == null ? "空响应" : result.error();
            if (error == null || error.isBlank()) {
                error = reply.text().isBlank() ? "模型没有返回内容" : reply.text();
            }
            reply.finalizeWith("⚠️ " + error);
            return;
        }
        if (finalText.length() <= FINAL_IN_PLACE_LIMIT) {
            reply.finalizeWith(finalText);
        } else {
            String cardText = finalText.length() > CARD_LIMIT
                    ? finalText.substring(0, CARD_LIMIT) + "\n\n…（内容过长已截断）"
                    : finalText;
            try {
                messagingPort.sendMarkdownCard(bot.getAppId(), chatId, cardText);
                reply.finalizeWith("✅ 回复已生成（完整内容见下方卡片）");
            } catch (Exception e) {
                log.warn("[Feishu] 卡片发送失败，退化为占位消息截断展示: {}", e.getMessage());
                reply.finalizeWith(finalText.substring(0, FINAL_IN_PLACE_LIMIT) + "\n\n…（内容过长已截断）");
            }
        }
    }

    /** 群聊消息带 [发送者] 前缀，帮助模型区分多人发言。 */
    private String buildUserText(FeishuBotAggregate bot, FeishuInboundMessage message) {
        if (message.isP2P()) {
            return message.text();
        }
        String sender = message.senderName() == null ? "群成员" : message.senderName();
        return "[" + sender + "] " + message.text();
    }

    private void safeReplyError(FeishuBotAggregate bot, FeishuInboundMessage message, String errorText) {
        try {
            if (message.hasText() || message.isP2P()) {
                messagingPort.sendText(bot.getAppId(), message.chatId(), "⚠️ 处理失败：" + errorText);
            }
        } catch (Exception ignore) {
            // 兜底回复失败只能记录，不再抛出
        }
    }

    /**
     * 一次回复的流式状态机：占位消息 + 节流编辑 + 终态渲染。
     */
    private class StreamReply {

        private final String appId;
        private final String chatId;
        private final String placeholder;
        private final StringBuilder buffer = new StringBuilder();
        private volatile long lastFlushAt = 0;
        private volatile String toolLine = null;
        private volatile boolean finished = false;

        StreamReply(String appId, String chatId, String placeholder) {
            this.appId = appId;
            this.chatId = chatId;
            this.placeholder = placeholder;
        }

        void onDelta(String delta) {
            if (delta == null || finished) {
                return;
            }
            synchronized (buffer) {
                buffer.append(delta);
            }
            maybeFlush();
        }

        void onToolCall(AgentToolCallEventResponseDTO event) {
            if (event == null || finished) {
                return;
            }
            boolean end = "result".equalsIgnoreCase(event.phase())
                    || "done".equalsIgnoreCase(event.phase())
                    || event.result() != null;
            toolLine = end
                    ? "✅ " + event.toolName() + " 完成"
                    : "🔧 执行工具：" + event.toolName();
            flush(true);
        }

        void onFinish() {
            // 完成以 process 主流程的终态渲染为准
        }

        String text() {
            synchronized (buffer) {
                return buffer.toString();
            }
        }

        void finalizeWith(String text) {
            finished = true;
            messagingPort.updateText(appId, placeholder, text);
        }

        private void maybeFlush() {
            long now = System.currentTimeMillis();
            if (now - lastFlushAt < FLUSH_INTERVAL_MS) {
                return;
            }
            flush(false);
        }

        private void flush(boolean force) {
            if (finished) {
                return;
            }
            lastFlushAt = System.currentTimeMillis();
            String body;
            synchronized (buffer) {
                body = buffer.toString();
            }
            StringBuilder preview = new StringBuilder();
            if (toolLine != null) {
                preview.append(toolLine).append("\n\n");
            }
            if (body.length() > STREAM_PREVIEW_LIMIT) {
                preview.append(body, 0, STREAM_PREVIEW_LIMIT).append("\n\n…（生成中）");
            } else {
                preview.append(body);
            }
            String snapshot = preview.toString();
            // 更新失败静默：最终回复必定兜底
            messagingPort.updateText(appId, placeholder, snapshot.isBlank() ? "⏳ 正在思考…" : snapshot);
        }
    }
}
