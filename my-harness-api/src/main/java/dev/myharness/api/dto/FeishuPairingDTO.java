package dev.myharness.api.dto;

/**
 * 一键绑定会话的实时状态。
 *
 * @param pairingId 绑定会话 ID
 * @param status    WAITING(等待扫码确认) / SAVED(完成并已上线) / CANCELLED / FAILED / EXPIRED
 * @param url       绑定页链接（用户打开或飞书扫码）
 * @param userCode  确认码
 * @param expireIn  授权会话剩余有效秒数
 * @param botId     绑定成功后自动创建的 Bot ID
 * @param appId     新应用的 App ID
 * @param error     失败原因（FAILED/EXPIRED 时）
 *
 */
public record FeishuPairingDTO(
        String pairingId,
        String status,
        String url,
        String userCode,
        Long expireIn,
        String botId,
        String appId,
        String error
) {
}
