package com.odo.home.presentation;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;

import com.odo.auth.application.AccessTokenIssuer;
import com.odo.support.DatabaseCleaner;
import com.odo.support.IntegrationTest;
import com.odo.support.MutableClock;
import com.odo.support.TestAccounts;
import com.odo.support.TestTeams;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 첫 화면 조회. 01_Home_spec.md의 설계("다음 일정", "참여 투표", "보지 않은 연습 영상"), API 명세의 "첫 화면 조회",
 * 구현의 "테스트 방법" H1~H12.
 * 준비 데이터는 API를 거치지 않고 DB에 바로 넣는다. 조건마다 상태(참여자 상태, 투표 값, 영상 상태, 시청 기록)를 정확히 만들기 위해서다.
 * 지금 시각은 MutableClock.DEFAULT_START(2026-11-20T09:00:00Z)로 고정한다.
 */
@IntegrationTest
class HomeApiIntegrationTest {

	private static final Instant NOW = MutableClock.DEFAULT_START;

	@Autowired
	MockMvc mockMvc;

	@Autowired
	AccessTokenIssuer accessTokenIssuer;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MutableClock clock;

	private final AtomicInteger sequence = new AtomicInteger();

	private long me;

	private long leader;

	@BeforeEach
	void setUp() {
		DatabaseCleaner.clean(jdbc);
		clock.reset();
		me = TestAccounts.create(jdbc, "박서연", NOW);
		leader = TestAccounts.create(jdbc, "김팀장", NOW);
	}

	@Nested
	@DisplayName("다음 일정")
	class NextSchedule {

		@ParameterizedTest(name = "{0}, 투표 {1} → 보임 {2}")
		@CsvSource(nullValues = "NULL", value = {
				"REQUIRED, NULL, true",
				"OPTIONAL, YES, true",
				"OPTIONAL, NO, false",
				"OPTIONAL, NULL, false" })
		@DisplayName("H1: 필수와 \"선택 + 참여\"는 나오고, \"선택 + 불참\"과 \"선택 + 미투표\"는 나오지 않는다")
		void participation(String status, String vote, boolean shown) throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			boolean voting = status.equals("OPTIONAL");
			long schedule = schedule(team, "자유 연습", NOW.plus(Duration.ofDays(1)), 120, null, voting,
					voting ? NOW.plus(Duration.ofHours(12)) : null);
			participant(schedule, me, status, vote);

			if (shown) {
				home(me).andExpect(status().isOk())
					.andExpect(jsonPath("$.nextSchedule.scheduleId").value(schedule))
					.andExpect(jsonPath("$.nextSchedule.myStatus").value(status))
					.andExpect(vote == null ? jsonPath("$.nextSchedule.myVote").value(nullValue())
							: jsonPath("$.nextSchedule.myVote").value(vote));
			}
			else {
				home(me).andExpect(status().isOk()).andExpect(jsonPath("$.nextSchedule").value(nullValue()));
			}
		}

		@Test
		@DisplayName("H1: 다음 일정의 항목에 팀, 일정, 시간, 장소 이름, 내 상태가 있다")
		void fields() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long room = practiceRoom(team, "합정 A룸");
			Instant start = NOW.plus(Duration.ofDays(1));
			long schedule = schedule(team, "자유 연습", start, 120, room, false, null);
			participant(schedule, me, "REQUIRED", null);

			home(me).andExpect(status().isOk())
				.andExpect(jsonPath("$.nextSchedule.teamId").value(team))
				.andExpect(jsonPath("$.nextSchedule.teamName").value("ODO 댄스팀"))
				.andExpect(jsonPath("$.nextSchedule.scheduleId").value(schedule))
				.andExpect(jsonPath("$.nextSchedule.title").value("자유 연습"))
				.andExpect(jsonPath("$.nextSchedule.startAt").value("2026-11-21T09:00:00Z"))
				.andExpect(jsonPath("$.nextSchedule.endAt").value("2026-11-21T11:00:00Z"))
				.andExpect(jsonPath("$.nextSchedule.practiceRoomName").value("합정 A룸"))
				.andExpect(jsonPath("$.nextSchedule.myStatus").value("REQUIRED"))
				.andExpect(jsonPath("$.nextSchedule.myVote").value(nullValue()));
		}

		@Test
		@DisplayName("H2: 제외된 일정은 더 가까워도 나오지 않고, 그다음 일정이 나온다")
		void excludedSkipped() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long excluded = schedule(team, "제외된 연습", NOW.plus(Duration.ofHours(1)), 120, null, false, null);
			participant(excluded, me, "EXCLUDED", null);
			long required = schedule(team, "필수 연습", NOW.plus(Duration.ofDays(1)), 120, null, false, null);
			participant(required, me, "REQUIRED", null);

			home(me).andExpect(jsonPath("$.nextSchedule.scheduleId").value(required));
		}

		@Test
		@DisplayName("H3: 진행 중인 일정이 나중 일정보다 먼저다")
		void inProgressFirst() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long later = schedule(team, "내일 연습", NOW.plus(Duration.ofDays(1)), 120, null, false, null);
			participant(later, me, "REQUIRED", null);
			long inProgress = schedule(team, "지금 연습", NOW.minus(Duration.ofMinutes(30)), 120, null, false, null);
			participant(inProgress, me, "REQUIRED", null);

			home(me).andExpect(jsonPath("$.nextSchedule.scheduleId").value(inProgress));
		}

		@Test
		@DisplayName("H3: 끝난 일정은 나오지 않는다. 끝난 시각이 지금과 같아도 끝난 것이다")
		void endedExcluded() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long endedBefore = schedule(team, "어제 연습", NOW.minus(Duration.ofDays(1)), 120, null, false, null);
			participant(endedBefore, me, "REQUIRED", null);
			long endedNow = schedule(team, "방금 끝난 연습", NOW.minus(Duration.ofMinutes(120)), 120, null, false, null);
			participant(endedNow, me, "REQUIRED", null);
			long later = schedule(team, "내일 연습", NOW.plus(Duration.ofDays(1)), 120, null, false, null);
			participant(later, me, "REQUIRED", null);

			home(me).andExpect(jsonPath("$.nextSchedule.scheduleId").value(later));
		}

		@Test
		@DisplayName("H3: 끝난 일정만 있으면 다음 일정은 null이다")
		void onlyEnded() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long endedNow = schedule(team, "방금 끝난 연습", NOW.minus(Duration.ofMinutes(120)), 120, null, false, null);
			participant(endedNow, me, "REQUIRED", null);

			home(me).andExpect(status().isOk()).andExpect(jsonPath("$.nextSchedule").value(nullValue()));
		}

		@Test
		@DisplayName("H4: 여러 팀 중 가장 가까운 일정 하나가 팀 이름과 함께 나온다. 장소가 없으면 장소 이름은 null이다")
		void nearestAcrossTeams() throws Exception {
			long teamA = teamWithMe("A팀");
			long teamB = teamWithMe("B팀");
			long scheduleA = schedule(teamA, "A팀 연습", NOW.plus(Duration.ofDays(2)), 120, null, false, null);
			participant(scheduleA, me, "REQUIRED", null);
			long scheduleB = schedule(teamB, "B팀 연습", NOW.plus(Duration.ofDays(1)), 120, null, false, null);
			participant(scheduleB, me, "REQUIRED", null);

			home(me).andExpect(jsonPath("$.nextSchedule.scheduleId").value(scheduleB))
				.andExpect(jsonPath("$.nextSchedule.teamId").value(teamB))
				.andExpect(jsonPath("$.nextSchedule.teamName").value("B팀"))
				.andExpect(jsonPath("$.nextSchedule.practiceRoomName").value(nullValue()));
		}

		@Test
		@DisplayName("H4: 시작 시각이 같으면 일정 ID가 작은 것이 나온다")
		void tieById() throws Exception {
			long teamA = teamWithMe("A팀");
			long teamB = teamWithMe("B팀");
			Instant start = NOW.plus(Duration.ofDays(1));
			long first = schedule(teamB, "B팀 연습", start, 120, null, false, null);
			participant(first, me, "REQUIRED", null);
			long second = schedule(teamA, "A팀 연습", start, 120, null, false, null);
			participant(second, me, "REQUIRED", null);

			home(me).andExpect(jsonPath("$.nextSchedule.scheduleId").value(first));
		}

		@Test
		@DisplayName("H4: 내가 속하지 않은 팀의 일정은 참여자 행이 있어도 나오지 않는다")
		void otherTeamExcluded() throws Exception {
			long myTeam = teamWithMe("내 팀");
			long otherTeam = team("다른 팀");
			long other = schedule(otherTeam, "다른 팀 연습", NOW.plus(Duration.ofHours(1)), 120, null, false, null);
			participant(other, me, "REQUIRED", null);
			long mine = schedule(myTeam, "내 팀 연습", NOW.plus(Duration.ofDays(1)), 120, null, false, null);
			participant(mine, me, "REQUIRED", null);

			home(me).andExpect(jsonPath("$.nextSchedule.scheduleId").value(mine));
		}

	}

	@Nested
	@DisplayName("참여 투표")
	class PendingVotes {

		@Test
		@DisplayName("H5: 선택이고 미투표이고 마감 전인 것만 나오고, 마감이 이른 순서다. 마감이 같으면 일정 ID 순서다")
		void listedByDeadline() throws Exception {
			long teamA = teamWithMe("A팀");
			long teamB = teamWithMe("B팀");
			long third = votingSchedule(teamA, "셋째", NOW.plus(Duration.ofDays(3)));
			long first = votingSchedule(teamB, "첫째", NOW.plus(Duration.ofDays(1)));
			long second = votingSchedule(teamA, "둘째", NOW.plus(Duration.ofDays(2)));
			long secondTie = votingSchedule(teamB, "둘째와 같은 마감", NOW.plus(Duration.ofDays(2)));
			for (long schedule : new long[] { third, first, second, secondTie }) {
				participant(schedule, me, "OPTIONAL", null);
			}

			home(me).andExpect(status().isOk())
				.andExpect(jsonPath("$.pendingVotes[*].scheduleId").value(
						contains((int) first, (int) second, (int) secondTie, (int) third)))
				.andExpect(jsonPath("$.pendingVotes[0].teamId").value(teamB))
				.andExpect(jsonPath("$.pendingVotes[0].teamName").value("B팀"))
				.andExpect(jsonPath("$.pendingVotes[0].title").value("첫째"))
				.andExpect(jsonPath("$.pendingVotes[0].voteDeadline").value("2026-11-21T09:00:00Z"));
		}

		@Test
		@DisplayName("H6: 투표가 반영된 것, 마감이 지났거나 마감이 지금인 것, 필수와 제외, 투표를 받지 않는 일정은 나오지 않는다")
		void excluded() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			Instant open = NOW.plus(Duration.ofDays(1));

			long votedYes = votingSchedule(team, "참여로 투표함", open);
			participant(votedYes, me, "OPTIONAL", "YES");
			long votedNo = votingSchedule(team, "불참으로 투표함", open);
			participant(votedNo, me, "OPTIONAL", "NO");
			long deadlinePassed = votingSchedule(team, "마감 지남", NOW.minus(Duration.ofHours(1)));
			participant(deadlinePassed, me, "OPTIONAL", null);
			long deadlineNow = votingSchedule(team, "마감이 지금", NOW);
			participant(deadlineNow, me, "OPTIONAL", null);
			long required = votingSchedule(team, "필수 참여자", open);
			participant(required, me, "REQUIRED", null);
			long noVotingRequired = schedule(team, "투표 없음(필수)", NOW.plus(Duration.ofDays(2)), 120, null, false,
					null);
			participant(noVotingRequired, me, "REQUIRED", null);
			long noVotingExcluded = schedule(team, "투표 없음(제외)", NOW.plus(Duration.ofDays(2)), 120, null, false,
					null);
			participant(noVotingExcluded, me, "EXCLUDED", null);
			long pending = votingSchedule(team, "보여야 함", open);
			participant(pending, me, "OPTIONAL", null);

			home(me).andExpect(jsonPath("$.pendingVotes[*].scheduleId").value(contains((int) pending)));
		}

		@Test
		@DisplayName("H6: 다른 사람의 투표 여부와 관계없이 내 참여자 행만 본다")
		void onlyMyRow() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long otherMember = TestAccounts.create(jdbc, "이민호", NOW);
			TestTeams.addMember(jdbc, team, otherMember, null, NOW);
			long schedule = votingSchedule(team, "주말 연습", NOW.plus(Duration.ofDays(1)));
			participant(schedule, me, "OPTIONAL", "YES");
			participant(schedule, otherMember, "OPTIONAL", null);

			home(me).andExpect(jsonPath("$.pendingVotes", hasSize(0)));
		}

		@Test
		@DisplayName("H6: 내가 속하지 않은 팀의 투표는 참여자 행이 있어도 나오지 않는다")
		void otherTeamExcluded() throws Exception {
			teamWithMe("내 팀");
			long otherTeam = team("다른 팀");
			long schedule = votingSchedule(otherTeam, "다른 팀 투표", NOW.plus(Duration.ofDays(1)));
			participant(schedule, me, "OPTIONAL", null);

			home(me).andExpect(jsonPath("$.pendingVotes", hasSize(0)));
		}

		@Test
		@DisplayName("H7: 투표 요청이 처리 전이거나 FULL로 끝났어도 참여자 행의 vote가 비어 있으면 투표 항목은 남는다")
		void pendingOrFullRequestStillListed() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long withPending = votingSchedule(team, "처리 전", NOW.plus(Duration.ofDays(1)));
			participant(withPending, me, "OPTIONAL", null);
			voteRequest(withPending, me, "PENDING");
			long withFull = votingSchedule(team, "정원 마감", NOW.plus(Duration.ofDays(2)));
			participant(withFull, me, "OPTIONAL", null);
			voteRequest(withFull, me, "FULL");

			home(me).andExpect(
					jsonPath("$.pendingVotes[*].scheduleId").value(contains((int) withPending, (int) withFull)));
		}

	}

	@Nested
	@DisplayName("보지 않은 연습 영상")
	class UnwatchedVideos {

		@Test
		@DisplayName("H8: 내 명단의 READY 영상 중 보지 않은 것만, 최근에 올린 순서로 나온다. 같은 시각이면 ID가 큰 것이 먼저다")
		void listedNewestFirst() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long director = memberOf(team, "이민호");
			long performance = performance(team, "정기 공연");
			roster(performance, team, me, "MEMBER");
			roster(performance, team, director, "DIRECTOR");
			long song = song(performance, director, "Hype Boy", null);

			long oldest = video(performance, song, director, "가장 오래됨", "READY", NOW.minus(Duration.ofDays(3)));
			long newest = video(performance, song, director, "가장 최근", "READY", NOW.minus(Duration.ofHours(1)));
			Instant sameTime = NOW.minus(Duration.ofDays(1));
			long tieSmall = video(performance, song, director, "같은 시각 1", "READY", sameTime);
			long tieLarge = video(performance, song, director, "같은 시각 2", "READY", sameTime);

			home(me).andExpect(status().isOk())
				.andExpect(jsonPath("$.unwatchedVideos[*].videoId").value(
						contains((int) newest, (int) tieLarge, (int) tieSmall, (int) oldest)))
				.andExpect(jsonPath("$.unwatchedVideos[0].teamId").value(team))
				.andExpect(jsonPath("$.unwatchedVideos[0].teamName").value("ODO 댄스팀"))
				.andExpect(jsonPath("$.unwatchedVideos[0].performanceId").value(performance))
				.andExpect(jsonPath("$.unwatchedVideos[0].performanceName").value("정기 공연"))
				.andExpect(jsonPath("$.unwatchedVideos[0].title").value("가장 최근"))
				.andExpect(jsonPath("$.unwatchedVideos[0].songName").value("Hype Boy"))
				.andExpect(jsonPath("$.unwatchedVideos[0].uploadedAt").value("2026-11-20T08:00:00Z"));
		}

		@Test
		@DisplayName("H8: 여러 팀과 공연의 영상을 모아 최근에 올린 순서로 준다")
		void acrossTeams() throws Exception {
			long teamA = teamWithMe("A팀");
			long teamB = teamWithMe("B팀");
			long directorA = memberOf(teamA, "디렉터A");
			long directorB = memberOf(teamB, "디렉터B");
			long performanceA = performance(teamA, "A 공연");
			long performanceB = performance(teamB, "B 공연");
			roster(performanceA, teamA, me, "MEMBER");
			roster(performanceB, teamB, me, "MEMBER");
			long songA = song(performanceA, directorA, "곡A", null);
			long songB = song(performanceB, directorB, "곡B", null);
			long older = video(performanceA, songA, directorA, "A 영상", "READY", NOW.minus(Duration.ofDays(2)));
			long newer = video(performanceB, songB, directorB, "B 영상", "READY", NOW.minus(Duration.ofDays(1)));

			home(me).andExpect(jsonPath("$.unwatchedVideos[*].videoId").value(contains((int) newer, (int) older)))
				.andExpect(jsonPath("$.unwatchedVideos[0].teamName").value("B팀"))
				.andExpect(jsonPath("$.unwatchedVideos[1].teamName").value("A팀"));
		}

		@Test
		@DisplayName("H9: 본 영상, 내가 올린 영상, 명단에 없는 공연의 영상, UPLOADING과 DELETING 영상은 나오지 않는다")
		void excluded() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long director = memberOf(team, "이민호");
			long performance = performance(team, "정기 공연");
			roster(performance, team, me, "DIRECTOR");
			roster(performance, team, director, "DIRECTOR");
			long song = song(performance, director, "Hype Boy", null);
			long mySong = song(performance, me, "Supernova", null);
			Instant at = NOW.minus(Duration.ofHours(1));

			long watched = video(performance, song, director, "본 영상", "READY", at);
			view(watched, me);
			video(performance, mySong, me, "내가 올린 영상", "READY", at);
			video(performance, song, director, "올리는 중", "UPLOADING", at);
			video(performance, song, director, "지우는 중", "DELETING", at);

			long notMyPerformance = performance(team, "명단에 없는 공연");
			roster(notMyPerformance, team, director, "DIRECTOR");
			long otherSong = song(notMyPerformance, director, "다른 곡", null);
			video(notMyPerformance, otherSong, director, "명단에 없는 공연의 영상", "READY", at);

			long unwatched = video(performance, song, director, "보지 않은 영상", "READY", at);

			home(me).andExpect(jsonPath("$.unwatchedVideos[*].videoId").value(contains((int) unwatched)));
		}

		@Test
		@DisplayName("H9: 다른 사람의 시청 기록은 내 목록에 영향을 주지 않는다")
		void otherViewerIgnored() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long director = memberOf(team, "이민호");
			long performance = performance(team, "정기 공연");
			roster(performance, team, me, "MEMBER");
			roster(performance, team, director, "DIRECTOR");
			long song = song(performance, director, "Hype Boy", null);
			long video = video(performance, song, director, "1절 동선", "READY", NOW.minus(Duration.ofHours(1)));
			view(video, director);

			home(me).andExpect(jsonPath("$.unwatchedVideos[*].videoId").value(contains((int) video)));
		}

		@Test
		@DisplayName("H10: 곡이 삭제되어도 그 곡 이름이 나온다")
		void deletedSongName() throws Exception {
			long team = teamWithMe("ODO 댄스팀");
			long director = memberOf(team, "이민호");
			long performance = performance(team, "정기 공연");
			roster(performance, team, me, "MEMBER");
			roster(performance, team, director, "DIRECTOR");
			long song = song(performance, director, "지운 곡", NOW.minus(Duration.ofMinutes(10)));
			video(performance, song, director, "1절 동선", "READY", NOW.minus(Duration.ofHours(1)));

			home(me).andExpect(jsonPath("$.unwatchedVideos[0].songName").value("지운 곡"));
		}

	}

	@Nested
	@DisplayName("빈 결과와 인증")
	class EmptyAndAuth {

		@Test
		@DisplayName("H11: 속한 팀이 없으면 200에 다음 일정 null과 빈 목록이다")
		void noTeam() throws Exception {
			long otherTeam = team("다른 팀");
			long schedule = votingSchedule(otherTeam, "다른 팀 투표", NOW.plus(Duration.ofDays(1)));
			participant(schedule, me, "OPTIONAL", null);

			home(me).andExpect(status().isOk())
				.andExpect(jsonPath("$.nextSchedule").value(nullValue()))
				.andExpect(jsonPath("$.pendingVotes", hasSize(0)))
				.andExpect(jsonPath("$.unwatchedVideos", hasSize(0)));
		}

		@Test
		@DisplayName("H11: 팀은 있지만 보여 줄 것이 없어도 200에 다음 일정 null과 빈 목록이다")
		void nothingToShow() throws Exception {
			teamWithMe("ODO 댄스팀");

			home(me).andExpect(status().isOk())
				.andExpect(jsonPath("$.nextSchedule").value(nullValue()))
				.andExpect(jsonPath("$.pendingVotes", hasSize(0)))
				.andExpect(jsonPath("$.unwatchedVideos", hasSize(0)));
		}

		@Test
		@DisplayName("H12: 접근 토큰이 없으면 401 UNAUTHENTICATED다")
		void noToken() throws Exception {
			mockMvc.perform(get("/api/home"))
				.andExpect(status().isUnauthorized())
				.andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
		}

	}

	// 요청

	private ResultActions home(long accountId) throws Exception {
		return mockMvc.perform(get("/api/home").header("Authorization", "Bearer " + accessTokenIssuer.issue(accountId)));
	}

	// 준비 데이터 (DB에 바로 넣는다)

	/** 팀을 만들고 leader를 팀장으로 넣는다. 나는 넣지 않는다. */
	private long team(String name) {
		Timestamp now = Timestamp.from(NOW);
		String inviteCode = String.format("%022d", sequence.incrementAndGet());
		long team = jdbc.queryForObject(
				"INSERT INTO team (name, invite_code, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id",
				Long.class, name, inviteCode, now, now);
		jdbc.update(
				"INSERT INTO team_member (team_id, account_id, role, generation, joined_at, updated_at) VALUES (?, ?, 'LEADER', NULL, ?, ?)",
				team, leader, now, now);
		return team;
	}

	/** 팀을 만들고 나를 팀원으로 넣는다. */
	private long teamWithMe(String name) {
		long team = team(name);
		TestTeams.addMember(jdbc, team, me, null, NOW);
		return team;
	}

	/** 계정을 만들어 팀원으로 넣는다. */
	private long memberOf(long team, String name) {
		long account = TestAccounts.create(jdbc, name, NOW);
		TestTeams.addMember(jdbc, team, account, null, NOW);
		return account;
	}

	private long practiceRoom(long team, String name) {
		Timestamp now = Timestamp.from(NOW);
		return jdbc.queryForObject(
				"INSERT INTO practice_room (team_id, name, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id",
				Long.class, team, name, now, now);
	}

	private long schedule(long team, String title, Instant startAt, int durationMinutes, Long roomId,
			boolean votingEnabled, Instant voteDeadline) {
		Timestamp now = Timestamp.from(NOW);
		return jdbc.queryForObject("""
				INSERT INTO schedule (team_id, type, title, start_at, duration_minutes, end_at, practice_room_id,
				                      voting_enabled, vote_deadline, created_at, updated_at)
				VALUES (?, 'PRACTICE', ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
				""", Long.class, team, title, Timestamp.from(startAt), durationMinutes,
				Timestamp.from(startAt.plus(Duration.ofMinutes(durationMinutes))), roomId, votingEnabled,
				voteDeadline == null ? null : Timestamp.from(voteDeadline), now, now);
	}

	/** 마감 다음 날 시작하는 투표 일정. */
	private long votingSchedule(long team, String title, Instant voteDeadline) {
		return schedule(team, title, voteDeadline.plus(Duration.ofDays(1)), 120, null, true, voteDeadline);
	}

	private void participant(long schedule, long account, String status, String vote) {
		Timestamp now = Timestamp.from(NOW);
		jdbc.update("""
				INSERT INTO schedule_participant (schedule_id, account_id, status, vote, voted_at, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?)
				""", schedule, account, status, vote, vote == null ? null : now, now, now);
	}

	/** 투표 요청 행. PENDING이 아니면 처리한 시각을 넣는다. */
	private void voteRequest(long schedule, long account, String status) {
		Timestamp now = Timestamp.from(NOW);
		jdbc.update("""
				INSERT INTO vote_request (schedule_id, account_id, choice, arrived_at, received_by, status, created_at, processed_at)
				VALUES (?, ?, 'YES', ?, 'test', ?, ?, ?)
				""", schedule, account, now, status, now, status.equals("PENDING") ? null : now);
	}

	private long performance(long team, String name) {
		Timestamp now = Timestamp.from(NOW);
		return jdbc.queryForObject(
				"INSERT INTO performance (team_id, name, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id",
				Long.class, team, name, now, now);
	}

	private void roster(long performance, long team, long account, String role) {
		Timestamp now = Timestamp.from(NOW);
		jdbc.update("""
				INSERT INTO performance_member (performance_id, team_id, account_id, role, joined_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?)
				""", performance, team, account, role, now, now);
	}

	private long song(long performance, long director, String name, Instant deletedAt) {
		Timestamp now = Timestamp.from(NOW);
		return jdbc.queryForObject("""
				INSERT INTO song (performance_id, director_account_id, name, created_at, updated_at, deleted_at)
				VALUES (?, ?, ?, ?, ?, ?) RETURNING id
				""", Long.class, performance, director, name, now, now,
				deletedAt == null ? null : Timestamp.from(deletedAt));
	}

	/** 영상 행. created_at이 업로드를 시작한 시각(uploadedAt)이다. READY이면 ready_at을 함께 넣는다. */
	private long video(long performance, long song, long uploader, String title, String status, Instant createdAt) {
		Timestamp created = Timestamp.from(createdAt);
		return jdbc.queryForObject("""
				INSERT INTO practice_video (performance_id, song_id, uploader_account_id, title, status, object_key,
				                            content_type, file_size, upload_deadline, created_at, ready_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, 'video/mp4', 1, ?, ?, ?, ?) RETURNING id
				""", Long.class, performance, song, uploader, title, status,
				"practice-videos/test/" + sequence.incrementAndGet(), Timestamp.from(createdAt.plus(Duration.ofHours(1))),
				created, status.equals("READY") ? created : null, created);
	}

	private void view(long video, long account) {
		jdbc.update("INSERT INTO practice_video_view (video_id, account_id, viewed_at) VALUES (?, ?, ?)", video,
				account, Timestamp.from(NOW));
	}

}
