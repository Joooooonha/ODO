package com.odo.schedule.presentation;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.schedule.application.VoteProcessor;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import com.odo.support.TestAccounts;
import com.odo.support.TestTeams;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.DistributionSummary;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import static com.odo.schedule.presentation.ScheduleRequests.scheduleBody;
import static com.odo.schedule.presentation.ScheduleRequests.votingBody;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * 투표 처리(S2)와 알림 기록(N1)의 지표. 13_LoadTest_spec.md의 "백엔드 적용: 계측"의 "직접 만드는 지표", 테스트 9, 11.
 * 작업자는 꺼 두고 processDue()를 직접 부른다(VoteProcessingIntegrationTest와 같다). 도착과 처리 시각은 MutableClock으로 정한다.
 * 컨텍스트를 다른 테스트와 함께 쓰므로 지표는 테스트 전후의 차이로 본다.
 */
@IntegrationTest
class ScheduleMetricsIntegrationTest {

	private static final Duration W = Duration.ofSeconds(4);

	private static final Instant T0 = MutableClock.DEFAULT_START;

	@Autowired
	MockMvc mockMvc;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	@Autowired
	VoteProcessor voteProcessor;

	@Autowired
	MeterRegistry meterRegistry;

	private ScheduleRequests api;

	private long leader;

	private long memberA;

	private long memberB;

	private long teamId;

	@BeforeEach
	void setUp() throws Exception {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
		api = new ScheduleRequests(mockMvc, accessTokenIssuer, jdbc);
		leader = TestAccounts.create(jdbc, "박준하", clock.instant());
		memberA = TestAccounts.create(jdbc, "김지수", clock.instant());
		memberB = TestAccounts.create(jdbc, "이서연", clock.instant());
		teamId = api.createTeam(leader, "블랙홀");
		TestTeams.addMember(jdbc, teamId, memberA, 25, clock.instant());
		TestTeams.addMember(jdbc, teamId, memberB, 26, clock.instant());
	}

	private long votingSchedule(int capacity) throws Exception {
		clock.set(T0);
		Map<String, Object> body = votingBody("자유 연습");
		body.put("capacity", capacity);
		return api.createScheduleId(leader, teamId, body);
	}

	private long voteAt(Instant at, long accountId, long scheduleId) throws Exception {
		clock.set(at);
		return api.voteRequestId(accountId, scheduleId, "YES");
	}

	private void processAt(Instant now) {
		clock.set(now);
		voteProcessor.processDue();
	}

	private static Instant ms(long millis) {
		return T0.plusMillis(millis);
	}

	/** 결과별 처리 지연. 아직 없으면 0으로 본다. */
	private Snapshot delayOf(String result) {
		Timer timer = meterRegistry.find("odo.vote.processing.delay").tag("result", result).timer();
		return timer == null ? new Snapshot(0, 0) : new Snapshot(timer.count(), timer.totalTime(TimeUnit.MILLISECONDS));
	}

	private double reordered() {
		Counter counter = meterRegistry.find("odo.vote.reordered").counter();
		return counter == null ? 0 : counter.count();
	}

	private record Snapshot(long count, double totalMillis) {

		Snapshot minus(Snapshot before) {
			return new Snapshot(count - before.count, totalMillis - before.totalMillis);
		}

	}

	@Test
	@DisplayName("9. 투표를 처리하면 처리 지연이 결과별로 기록되고, 역전이 생기면 역전 수가 오른다")
	void voteProcessingDelayAndReordered() throws Exception {
		Snapshot confirmedBefore = delayOf("confirmed");
		Snapshot fullBefore = delayOf("full");
		double reorderedBefore = reordered();

		// 정원 1명. A가 2.000초에 도착해 W 뒤에 확정된다(지연 4초)
		long scheduleId = votingSchedule(1);
		voteAt(ms(2_000), memberA, scheduleId);
		processAt(ms(2_000).plus(W));
		// B는 더 이른 1.000초 도착으로 늦게 저장되어 역전이고, 자리가 없어 정원 초과다(지연 5.001초)
		voteAt(ms(1_000), memberB, scheduleId);
		processAt(ms(2_001).plus(W));

		Snapshot confirmed = delayOf("confirmed").minus(confirmedBefore);
		Snapshot full = delayOf("full").minus(fullBefore);
		assertThat(confirmed.count()).isEqualTo(1);
		assertThat(confirmed.totalMillis()).isEqualTo(4_000.0);
		assertThat(full.count()).isEqualTo(1);
		assertThat(full.totalMillis()).isEqualTo(5_001.0);
		assertThat(reordered() - reorderedBefore).isEqualTo(1.0);
	}

	@Test
	@DisplayName("11. 일정을 만들면 받는 사람 수와 기록 시간이 기록된다")
	void notificationRecipientsAndWrite() throws Exception {
		DistributionSummary recipients = meterRegistry.find("odo.notification.recipients").summary();
		long recipientsCountBefore = recipients == null ? 0 : recipients.count();
		double recipientsTotalBefore = recipients == null ? 0 : recipients.totalAmount();
		Timer write = meterRegistry.find("odo.notification.write").timer();
		long writeCountBefore = write == null ? 0 : write.count();

		// 필수 참여자로 정한 두 팀원이 알림을 받는다
		Map<String, Object> body = scheduleBody("정기 연습");
		body.put("requiredAccountIds", List.of(memberA, memberB));
		long scheduleId = api.createScheduleId(leader, teamId, body);

		Integer notified = jdbc.queryForObject(
				"SELECT count(*) FROM notification WHERE target_type = 'SCHEDULE' AND target_id = ?", Integer.class,
				scheduleId);
		assertThat(notified).as("일정을 만들면 알림이 생긴다").isEqualTo(2);
		recipients = meterRegistry.get("odo.notification.recipients").summary();
		assertThat(recipients.count() - recipientsCountBefore).isEqualTo(1);
		assertThat(recipients.totalAmount() - recipientsTotalBefore).isEqualTo(notified.doubleValue());
		assertThat(meterRegistry.get("odo.notification.write").timer().count() - writeCountBefore).isEqualTo(1);
	}

}
