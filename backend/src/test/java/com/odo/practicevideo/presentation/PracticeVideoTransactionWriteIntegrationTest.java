package com.odo.practicevideo.presentation;

import com.odo.support.IntegrationTest;
import com.odo.support.SqlRecorder;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

import static com.odo.support.SqlRecorder.COMMIT;
import static com.odo.support.SqlRecorder.TRANSACTION_STATEMENT;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 스위치를 끈 기본 설정(트랜잭션). 08_PracticeVideo_spec.md의 "한 문장 쓰기 (통합)".
 * 상황표는 PracticeVideoWriteScenarios에 있다.
 */
@IntegrationTest
@Import(SqlRecorder.Config.class)
class PracticeVideoTransactionWriteIntegrationTest extends PracticeVideoWriteScenarios {

	@Test
	@DisplayName("기본 설정에서는 지금처럼 재생과 시청 확인이 각각 트랜잭션 안의 문장 셋과 커밋이다")
	void transactionByDefault() throws Exception {
		long id = ready();

		assertThat(SqlRecorder.record(() -> api.play(f.dancer(), id).andExpect(status().isNoContent())))
			.containsExactly(TRANSACTION_STATEMENT, TRANSACTION_STATEMENT, TRANSACTION_STATEMENT, COMMIT);
		assertThat(SqlRecorder.record(() -> api.recordView(f.dancer(), id).andExpect(status().isNoContent())))
			.containsExactly(TRANSACTION_STATEMENT, TRANSACTION_STATEMENT, TRANSACTION_STATEMENT, COMMIT);
	}

}
