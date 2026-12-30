package dev.myharness.domain.bot.service;

import java.util.ArrayDeque;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 飞书事件去重器——容量受限的 FIFO Set，
 * 以 message_id 为键防 WebSocket 重推导致的重复消费。
 *
 * <p>单实例内存态即可满足语义：同一实例内重推必须幂等，
 * 重启后丢失去重窗口的代价（重放最近消息）可接受。</p>
 *
 */
public class FeishuEventDeduplicator {

    private static final int MAX_SIZE = 2000;

    private final Set<String> seen = ConcurrentHashMap.newKeySet();
    private final ArrayDeque<String> order = new ArrayDeque<>();

    /**
     * @return true 表示重复事件，应丢弃
     */
    public synchronized boolean isDuplicate(String messageId) {
        if (messageId == null || messageId.isBlank()) {
            return false;
        }
        if (!seen.add(messageId)) {
            return true;
        }
        order.addLast(messageId);
        while (order.size() > MAX_SIZE) {
            seen.remove(order.pollFirst());
        }
        return false;
    }
}
