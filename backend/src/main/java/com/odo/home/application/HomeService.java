package com.odo.home.application;

import java.time.Clock;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import com.odo.home.application.dto.HomeResult;
import com.odo.practicevideo.application.PracticeVideoHomeReader;
import com.odo.practicevideo.domain.repository.PracticeVideoHomeRepository.UnwatchedVideoRow;
import com.odo.schedule.application.ScheduleHomeReader;
import com.odo.schedule.domain.repository.ScheduleHomeRepository.NextScheduleRow;
import com.odo.schedule.domain.repository.ScheduleHomeRepository.PendingVoteRow;
import com.odo.team.application.TeamReader;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 첫 화면 조회. 01_Home_spec.md의 설계. 각 기능의 읽기 클래스가 내 팀 전체에서 읽고, 여기서는 모아 팀 이름을 붙인다.
 * 쿼리는 다음 일정, 참여 투표, 보지 않은 영상, 팀 이름으로 4번이다. 읽기 전용 트랜잭션 하나로 묶는다.
 * 격리 수준은 REPEATABLE_READ다. 기본(READ COMMITTED)은 쿼리마다 그 순간의 데이터를 봐서, 쿼리 사이에 투표가 반영되면
 * 그 일정이 다음 일정에도 투표 목록에도 없는 응답이 나올 수 있다. 첫 쿼리 때의 스냅숏 하나로 세 묶음을 읽어 이를 막는다.
 * 읽기만 하므로 직렬화 실패는 생기지 않는다(01_Home_spec.md의 "쿼리와 인덱스", PR #47 리뷰).
 */
@Service
@RequiredArgsConstructor
public class HomeService {

	private final ScheduleHomeReader scheduleHomeReader;

	private final PracticeVideoHomeReader practiceVideoHomeReader;

	private final TeamReader teamReader;

	private final Clock clock;

	@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
	public HomeResult findHome(long accountId) {
		Instant now = clock.instant();
		Optional<NextScheduleRow> next = scheduleHomeReader.nextSchedule(accountId, now);
		List<PendingVoteRow> votes = scheduleHomeReader.pendingVotes(accountId, now);
		List<UnwatchedVideoRow> videos = practiceVideoHomeReader.unwatchedVideos(accountId);

		Set<Long> teamIds = new HashSet<>();
		next.ifPresent(row -> teamIds.add(row.teamId()));
		votes.forEach(row -> teamIds.add(row.teamId()));
		videos.forEach(row -> teamIds.add(row.teamId()));
		Map<Long, String> teamNames = teamIds.isEmpty() ? Map.of() : teamReader.namesOf(teamIds);

		HomeResult.NextSchedule nextSchedule = next
			.map(row -> new HomeResult.NextSchedule(row.teamId(), teamNames.get(row.teamId()), row.scheduleId(),
					row.title(), row.startAt(), row.endAt(), row.practiceRoomName(), row.myStatus(), row.myVote()))
			.orElse(null);
		List<HomeResult.PendingVote> pendingVotes = votes.stream()
			.map(row -> new HomeResult.PendingVote(row.teamId(), teamNames.get(row.teamId()), row.scheduleId(),
					row.title(), row.voteDeadline()))
			.toList();
		List<HomeResult.UnwatchedVideo> unwatchedVideos = videos.stream()
			.map(row -> new HomeResult.UnwatchedVideo(row.teamId(), teamNames.get(row.teamId()), row.performanceId(),
					row.performanceName(), row.videoId(), row.title(), row.songName(), row.uploadedAt()))
			.toList();
		return new HomeResult(nextSchedule, pendingVotes, unwatchedVideos);
	}

}
