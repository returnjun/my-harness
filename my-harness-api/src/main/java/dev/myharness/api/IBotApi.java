package dev.myharness.api;

import dev.myharness.api.dto.FeishuBotDTO;
import dev.myharness.api.dto.FeishuBotSaveDTO;
import dev.myharness.api.dto.FeishuPairingDTO;
import dev.myharness.api.dto.FeishuPairingStartDTO;
import dev.myharness.api.response.Response;

import java.util.List;

/**
 * 飞书 Bot 管理用例契约：一键绑定 + 配置 CRUD + 长连接启停 + 连通性验证。
 *
 */
public interface IBotApi {

    // ── 一键绑定（RFC 8628 设备授权，免手动建应用）────────────

    /** 发起绑定：返回绑定页 URL，用户打开或飞书扫码确认即可。 */
    Response<FeishuPairingDTO> startPairing(FeishuPairingStartDTO request);

    /** 查询绑定进度；确认成功后 Bot 已自动创建并上线。 */
    Response<FeishuPairingDTO> pairingStatus(String pairingId);

    /** 取消绑定。 */
    Response<Void> cancelPairing(String pairingId);

    // ── 手动配置 ─────────────────────────────────────────────

    Response<List<FeishuBotDTO>> listBots();

    /** 创建或更新；请求携带 appSecret 时写入本地凭据文件。保存后不改变连接状态。 */
    Response<FeishuBotDTO> saveBot(FeishuBotSaveDTO request);

    Response<Void> deleteBot(String botId);

    /** 启用并建立长连接。 */
    Response<FeishuBotDTO> enableBot(String botId);

    /** 停用并断开长连接。 */
    Response<FeishuBotDTO> disableBot(String botId);

    /** 连通性验证：校验凭据解析 + 发起连接，返回实时状态。 */
    Response<FeishuBotDTO> testBot(String botId);
}
