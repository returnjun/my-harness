package dev.myharness.domain.bot.adapter.port;

import dev.myharness.domain.bot.model.valobj.FeishuPairingBeginVO;
import dev.myharness.domain.bot.model.valobj.FeishuPairingPollVO;

/**
 * 飞书"一键绑定"协议端口（RFC 8628 设备授权），由基础设施层适配 HTTP 调用。
 * 轮询编排与状态机由用例层实现。
 *
 */
public interface IFeishuPairingPort {

    /** 发起绑定：返回绑定页 URL 与轮询参数。 */
    FeishuPairingBeginVO begin(String appName, String appDesc);

    /** 轮询一次确认状态。 */
    FeishuPairingPollVO poll(String baseUrl, String deviceCode);

    /** Lark（国际版）租户的轮询域名。 */
    String larkBaseUrl();
}
