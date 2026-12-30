package dev.myharness.trigger.http;

import dev.myharness.api.IBotApi;
import dev.myharness.api.dto.FeishuBotDTO;
import dev.myharness.api.dto.FeishuBotSaveDTO;
import dev.myharness.api.dto.FeishuPairingDTO;
import dev.myharness.api.dto.FeishuPairingStartDTO;
import dev.myharness.api.response.Response;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 飞书 Bot 管理 API：配置 CRUD + 长连接启停 + 连通性验证。
 *
 */
@RestController
@RequestMapping("/api/harness/bots")
public class BotController {

    private final IBotApi botApi;

    public BotController(IBotApi botApi) {
        this.botApi = botApi;
    }

    @GetMapping
    public Response<List<FeishuBotDTO>> list() {
        return botApi.listBots();
    }

    // ── 一键绑定 ─────────────────────────────────────────────

    @PostMapping("/pairing")
    public Response<FeishuPairingDTO> startPairing(@RequestBody(required = false) FeishuPairingStartDTO request) {
        return botApi.startPairing(request == null
                ? new FeishuPairingStartDTO(null, null) : request);
    }

    @GetMapping("/pairing/{pairingId}")
    public Response<FeishuPairingDTO> pairingStatus(@PathVariable("pairingId") String pairingId) {
        return botApi.pairingStatus(pairingId);
    }

    @DeleteMapping("/pairing/{pairingId}")
    public Response<Void> cancelPairing(@PathVariable("pairingId") String pairingId) {
        return botApi.cancelPairing(pairingId);
    }

    // ── 手动配置 ─────────────────────────────────────────────

    @PostMapping
    public Response<FeishuBotDTO> save(@RequestBody FeishuBotSaveDTO request) {
        return botApi.saveBot(request);
    }

    @PutMapping("/{botId}")
    public Response<FeishuBotDTO> update(@PathVariable("botId") String botId, @RequestBody FeishuBotSaveDTO request) {
        FeishuBotSaveDTO withId = new FeishuBotSaveDTO(
                botId,
                request.botName(),
                request.appId(),
                request.appSecret(),
                request.agentBaseId(),
                request.channelCode(),
                request.cwd(),
                request.groupRequireMention()
        );
        return botApi.saveBot(withId);
    }

    @DeleteMapping("/{botId}")
    public Response<Void> delete(@PathVariable("botId") String botId) {
        return botApi.deleteBot(botId);
    }

    @PostMapping("/{botId}/enable")
    public Response<FeishuBotDTO> enable(@PathVariable("botId") String botId) {
        return botApi.enableBot(botId);
    }

    @PostMapping("/{botId}/disable")
    public Response<FeishuBotDTO> disable(@PathVariable("botId") String botId) {
        return botApi.disableBot(botId);
    }

    @PostMapping("/{botId}/test")
    public Response<FeishuBotDTO> test(@PathVariable("botId") String botId) {
        return botApi.testBot(botId);
    }
}
