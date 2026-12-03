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
import org.springframework.transaction.annotation.Transactional;

/**
 * 첫 화면 조회. 01_Home_spec.md의 설계. 각 기능의 읽기 클래스가 내 팀 전체에서 읽고, 여기서는 모아 팀 이름을 붙인다.
 * 쿼리는 다음 일정, 참여 투표, 보지 않은 영상, 팀 이름으로 4번이다. 읽기 전용 트랜잭션 하나로 묶는다.
 */
@Service
@RequiredArgsConstructor
public class HomeService {

	private final ScheduleHomeReader scheduleHomeReader;

	private final PracticeVideoHomeReader practiceVideoHomeReader;

	private final TeamReader teamReader;

	private final Clock clock;

	@Transactional(readOnly = true)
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
