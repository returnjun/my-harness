package dev.myharness.domain.bot.model.valobj;

/**
 * 一键绑定（RFC 8628 设备授权）的 begin 结果。
 *
 * @param url         绑定页完整链接（用户打开或飞书扫码）
 * @param userCode    确认码（页面上展示用）
 * @param deviceCode  设备码（轮询凭证）
 * @param expireInSec 授权会话有效期（秒）
 * @param intervalSec 轮询间隔（秒）
 *
 */
public record FeishuPairingBeginVO(
        String url,
        String userCode,
        String deviceCode,
        long expireInSec,
        int intervalSec
) {
}
