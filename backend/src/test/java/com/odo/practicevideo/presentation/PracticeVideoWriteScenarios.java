package com.odo.practicevideo.presentation;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.practicevideo.presentation.PracticeVideoRequests.Fixture;
import com.odo.support.Concurrently;
import com.odo.support.DatabaseCleaner;
import com.odo.support.InMemoryObjectStorage;
import com.odo.support.MutableClock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 재생 수와 시청 확인의 상황표. 쓰기 방식(트랜잭션, SQL 한 문장)과 관계없이 응답과 DB에 쓰이는 것이 같아야 한다.
 * 08_PracticeVideo_spec.md의 "한 문장 쓰기 (통합)". 하위 클래스가 설정을 정한다.
 * 명단: leader(디렉터), choreographer(디렉터, 영상을 올림), dancer(팀원). bystander는 팀원이지만 명단에 없다.
 * 계정 ID는 1000부터 시작한다(PracticeVideoViewIntegrationTest와 같은 이유).
 */
abstract class PracticeVideoWriteScenarios {

	private static final Instant T0 = Instant.parse("2026-11-26T10:00:00Z");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	@Autowired
	InMemoryObjectStorage storage;

	@Autowired
	PlatformTransactionManager transactionManager;

	PracticeVideoRequests api;

	Fixture f;

	@BeforeEach
	void setUp() throws Exception {
		DatabaseCleaner.clean(jdbc);
		jdbc.execute("ALTER TABLE account ALTER COLUMN id RESTART WITH 1000");
		clock.set(T0);
		storage.reset();
		api = new PracticeVideoRequests(mockMvc, accessTokenIssuer, jdbc, storage);
		f = api.setUpFixture(clock);
	}

	long ready() throws Exception {
		return api.uploadReady(f.choreographer(), f.performanceId(), f.choreoSong(), "정면");
	}

	private long uploading() throws Exception {
		return api.startUploadId(f.choreographer(), f.performanceId(), f.choreoSong(), "올리는 중");
	}

	private long playCount(long videoId) {
		return jdbc.queryForObject("SELECT play_count FROM practice_video WHERE id = ?", Long.class, videoId);
	}

	private Instant viewedAt(long videoId, long accountId) {
		return jdbc
			.queryForObject("SELECT viewed_at FROM practice_video_view WHERE video_id = ? AND account_id = ?",
					Timestamp.class, videoId, accountId)
			.toInstant();
	}

	private static void expectNotFound(ResultActions result) throws Exception {
		result.andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("PRACTICE_VIDEO_NOT_FOUND"));
	}

	private static void expectNotReady(ResultActions result) throws Exception {
		result.andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PRACTICE_VIDEO_NOT_READY"));
	}

	/** 둘 다 404이고 재생 수와 시청 기록이 그대로다. */
	private void expectHidden(long accountId, long videoId) throws Exception {
		expectNotFound(api.play(accountId, videoId));
		expectNotFound(api.recordView(accountId, videoId));
		assertThat(playCount(videoId)).isZero();
		assertThat(api.countRows("practice_video_view", videoId)).isZero();
	}

	@Test
	@DisplayName("명단의 사람이 READY 영상에 부르면 204이고, 재생 수가 1 늘고, 앱 시계의 시각으로 시청 기록이 생긴다")
	void rosterMember() throws Exception {
		long id = ready();
		clock.set(T0.plusSeconds(60));

		api.play(f.dancer(), id).andExpect(status().isNoContent());
		api.recordView(f.dancer(), id).andExpect(status().isNoContent());

		assertThat(playCount(id)).isEqualTo(1);
		assertThat(api.countRows("practice_video_view", id)).isEqualTo(1);
		assertThat(viewedAt(id, f.dancer())).isEqualTo(T0.plusSeconds(60));
	}

	@Test
	@DisplayName("올린 디렉터가 부르면 204이고, 재생 수는 늘고 시청 기록은 생기지 않는다")
	void uploader() throws Exception {
		long id = ready();

		api.play(f.choreographer(), id).andExpect(status().isNoContent());
		api.recordView(f.choreographer(), id).andExpect(status().isNoContent());

		assertThat(playCount(id)).isEqualTo(1);
		assertThat(api.countRows("practice_video_view", id)).isZero();
	}

	@Test
	@DisplayName("같은 사람이 두 번 부르면 재생 수는 2이고, 시청 기록은 처음 시각 그대로 하나다")
	void twice() throws Exception {
		long id = ready();
		clock.set(T0.plusSeconds(60));
		api.play(f.dancer(), id).andExpect(status().isNoContent());
		api.recordView(f.dancer(), id).andExpect(status().isNoContent());
		clock.advance(Duration.ofHours(1));

		api.play(f.dancer(), id).andExpect(status().isNoContent());
		api.recordView(f.dancer(), id).andExpect(status().isNoContent());

		assertThat(playCount(id)).isEqualTo(2);
		assertThat(api.countRows("practice_video_view", id)).isEqualTo(1);
		assertThat(viewedAt(id, f.dancer())).isEqualTo(T0.plusSeconds(60));
	}

	@Test
	@DisplayName("없는 영상은 둘 다 404 PRACTICE_VIDEO_NOT_FOUND이고 다른 영상에 쓰지 않는다")
	void missing() throws Exception {
		long id = ready();

		expectNotFound(api.play(f.dancer(), id + 1000));
		expectNotFound(api.recordView(f.dancer(), id + 1000));

		assertThat(playCount(id)).isZero();
		assertThat(api.countRows("practice_video_view", id)).isZero();
	}

	@Test
	@DisplayName("삭제 중(DELETING)인 영상은 팀원에게도 올린 디렉터에게도 404이고 쓰지 않는다")
	void deleting() throws Exception {
		long id = ready();
		jdbc.update("UPDATE practice_video SET status = 'DELETING' WHERE id = ?", id);

		expectHidden(f.dancer(), id);
		expectHidden(f.choreographer(), id);
	}

	@Test
	@DisplayName("명단에 없는 팀원은 404이고 쓰지 않는다")
	void notInRoster() throws Exception {
		expectHidden(f.bystander(), ready());
	}

	@Test
	@DisplayName("남이 올리는 중인 영상은 404이고 쓰지 않는다")
	void othersUploading() throws Exception {
		expectHidden(f.dancer(), uploading());
	}

	@Test
	@DisplayName("내가 올리는 중인 영상은 409 PRACTICE_VIDEO_NOT_READY이고 쓰지 않는다")
	void ownUploading() throws Exception {
		long id = uploading();

		expectNotReady(api.play(f.choreographer(), id));
		expectNotReady(api.recordView(f.choreographer(), id));

		assertThat(playCount(id)).isZero();
		assertThat(api.countRows("practice_video_view", id)).isZero();
	}

	@Test
	@DisplayName("올린 사람이 명단에서 빠지면 자기 영상도 404다. 올리는 중이어도 409가 아니라 404다")
	void uploaderLeftRoster() throws Exception {
		long readyId = ready();
		long uploadingId = uploading();
		jdbc.update("DELETE FROM performance_member WHERE performance_id = ? AND account_id = ?", f.performanceId(),
				f.choreographer());

		expectHidden(f.choreographer(), readyId);
		expectHidden(f.choreographer(), uploadingId);
	}

	@RepeatedTest(10)
	@DisplayName("여러 명이 동시에 재생을 N번 부르면 정확히 N이 늘어난다")
	void concurrentPlays() throws Exception {
		long id = ready();
		long[] players = { f.leader(), f.choreographer(), f.dancer() };
		AtomicInteger next = new AtomicInteger();

		List<Integer> statuses = Concurrently
			.statuses(Concurrently.run(12, () -> api.play(players[next.getAndIncrement() % players.length], id)));

		assertThat(statuses).hasSize(12).containsOnly(204);
		assertThat(playCount(id)).isEqualTo(12);
	}

	@Test
	@DisplayName("삭제가 영상 행을 지우고 커밋하기 전에 재생을 부르면, 기다렸다가 404다")
	void playWhileRowDeleted() throws Exception {
		long id = ready();

		expectNotFound(api.whileVideoRowDeleted(transactionManager, id, () -> api.play(f.dancer(), id)));
	}

	@Test
	@DisplayName("삭제가 영상 행을 지우고 커밋하기 전에 시청 확인을 부르면, 기다렸다가 404이고 기록이 남지 않는다")
	void viewWhileRowDeleted() throws Exception {
		long id = ready();

		expectNotFound(api.whileVideoRowDeleted(transactionManager, id, () -> api.recordView(f.dancer(), id)));
		assertThat(api.countRows("practice_video_view", id)).isZero();
	}

	@Test
	@DisplayName("DELETING으로 바꾸고 커밋하기 전에 재생을 부르면, 기다렸다가 404이고 재생 수는 그대로다")
	void playWhileMarkedDeleting() throws Exception {
		long id = ready();

		expectNotFound(whileMarkedDeleting(id, () -> api.play(f.dancer(), id)));
		assertThat(playCount(id)).isZero();
	}

	/** 다른 트랜잭션이 상태를 DELETING으로 바꾸고 커밋하지 않은 동안 call을 보내고, call이 잠금을 기다리는 것을 본 뒤 커밋한다. */
	private ResultActions whileMarkedDeleting(long videoId, Callable<ResultActions> call) throws Exception {
		TransactionTemplate transaction = new TransactionTemplate(transactionManager);
		CountDownLatch marked = new CountDownLatch(1);
		CountDownLatch commit = new CountDownLatch(1);
		ExecutorService executor = Executors.newFixedThreadPool(2);
		try {
			Future<?> marking = executor.submit(() -> transaction.executeWithoutResult(status -> {
				jdbc.update("UPDATE practice_video SET status = 'DELETING' WHERE id = ?", videoId);
				marked.countDown();
				try {
					commit.await(10, TimeUnit.SECONDS);
				}
				catch (InterruptedException ex) {
					Thread.currentThread().interrupt();
				}
			}));
			assertThat(marked.await(5, TimeUnit.SECONDS)).as("상태를 바꿨다").isTrue();

			Future<ResultActions> calling = executor.submit(call);
			assertThat(waitUntilSomeoneWaitsForLock()).as("요청이 삭제의 커밋을 기다린다").isTrue();

			commit.countDown();
			marking.get(5, TimeUnit.SECONDS);
			return calling.get(5, TimeUnit.SECONDS);
		}
		finally {
			commit.countDown();
			executor.shutdownNow();
		}
	}

	private boolean waitUntilSomeoneWaitsForLock() throws InterruptedException {
		long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
		while (System.nanoTime() < until) {
			if (jdbc.queryForObject("SELECT count(*) FROM pg_locks WHERE NOT granted", Long.class) > 0) {
				return true;
			}
			Thread.sleep(20);
		}
		return false;
	}

}
