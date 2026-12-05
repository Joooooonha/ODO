package com.odo.practicevideo.presentation;

import com.odo.support.IntegrationTest;
import com.odo.support.SqlRecorder;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;

import static com.odo.support.SqlRecorder.AUTOCOMMIT_STATEMENT;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 스위치를 켠 설정(SQL 한 문장, 자동 커밋). 08_PracticeVideo_spec.md의 "한 문장 쓰기 (통합)".
 * 운영에서 넣는 환경 변수 이름으로 켜서, 설정의 연결까지 본다. 상황표는 PracticeVideoWriteScenarios에 있다.
 */
@IntegrationTest
@Import(SqlRecorder.Config.class)
@TestPropertySource(properties = "ODO_VIDEO_SINGLE_STATEMENT_WRITE=true")
class PracticeVideoSingleStatementWriteIntegrationTest extends PracticeVideoWriteScenarios {

	@Test
	@DisplayName("재생은 트랜잭션 없이 문장 하나이고 따로 커밋하지 않는다")
	void playIsOneStatement() throws Exception {
		long id = ready();

		assertThat(SqlRecorder.record(() -> api.play(f.dancer(), id).andExpect(status().isNoContent())))
			.containsExactly(AUTOCOMMIT_STATEMENT);
	}

	@Test
	@DisplayName("시청 확인은 대상자든 올린 디렉터든 트랜잭션 없이 문장 하나이고 따로 커밋하지 않는다")
	void viewIsOneStatement() throws Exception {
		long id = ready();

		for (long viewer : new long[] { f.dancer(), f.choreographer() }) {
			assertThat(SqlRecorder.record(() -> api.recordView(viewer, id).andExpect(status().isNoContent())))
				.containsExactly(AUTOCOMMIT_STATEMENT);
		}
	}

	@Test
	@DisplayName("거절하는 요청(명단 밖)도 문장 하나다")
	void rejectedIsOneStatement() throws Exception {
		long id = ready();

		assertThat(SqlRecorder.record(() -> api.play(f.bystander(), id).andExpect(status().isNotFound())))
			.containsExactly(AUTOCOMMIT_STATEMENT);
		assertThat(SqlRecorder.record(() -> api.recordView(f.bystander(), id).andExpect(status().isNotFound())))
			.containsExactly(AUTOCOMMIT_STATEMENT);
	}

}
