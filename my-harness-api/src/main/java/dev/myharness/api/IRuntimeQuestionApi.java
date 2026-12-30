package dev.myharness.api;

import dev.myharness.api.dto.RuntimeQuestionResponseDTO;
import dev.myharness.api.dto.SubmitUserAnswerRequestDTO;
import dev.myharness.api.dto.SubmitUserAnswerResponseDTO;
import dev.myharness.api.response.Response;
import java.util.List;

/**
 * 运行期用户问答 API：查询 {@code ask_user_question} 挂起的待回答问题，并提交用户回答。
 */
public interface IRuntimeQuestionApi {

    Response<List<RuntimeQuestionResponseDTO>> listPending();

    Response<SubmitUserAnswerResponseDTO> submitAnswer(
            String questionId,
            SubmitUserAnswerRequestDTO request
    );
}
