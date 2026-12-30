package dev.myharness.domain.bot.model.valobj;

/**
 * 一键绑定轮询的单次结果；error 为空且 clientId 非空即绑定成功。
 *
 * @param clientId     新应用的 App ID
 * @param clientSecret 新应用的 App Secret（明文只透传一次）
 * @param openId       确认用户的 open_id
 * @param tenantBrand  租户品牌：feishu / lark（lark 需切换轮询域名）
 * @param error        错误码：authorization_pending / slow_down / access_denied / expired_token
 * @param errorDescription 错误描述
 *
 */
public record FeishuPairingPollVO(
        String clientId,
        String clientSecret,
        String openId,
        String tenantBrand,
        String error,
        String errorDescription
) {

    public boolean succeeded() {
        return error == null && clientId != null && !clientId.isBlank();
    }
}
