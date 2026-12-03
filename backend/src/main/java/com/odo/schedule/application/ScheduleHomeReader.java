package com.odo.schedule.application;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.odo.schedule.domain.repository.ScheduleHomeRepository;
import com.odo.schedule.domain.repository.ScheduleHomeRepository.NextScheduleRow;
import com.odo.schedule.domain.repository.ScheduleHomeRepository.PendingVoteRow;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 첫 화면에 넣을 일정 값을 읽는다(01_Home_spec.md). 호출하는 쪽의 트랜잭션 안에서 돈다.
 * "끝나지 않음"은 일정 목록의 UPCOMING(Schedule.isEnded), "마감 전"은 일정 상세의 votingClosed와 같은 기준이다.
 * 투표 항목은 참여자 행의 vote만 본다. 처리 전 요청이나 FULL로 끝난 요청은 보지 않는다(일정 상세의 myVote와 같은 값).
 */
@Component
@RequiredArgsConstructor
public class ScheduleHomeReader {

	private final ScheduleHomeRepository scheduleHomeRepository;

	public Optional<NextScheduleRow> nextSchedule(long accountId, Instant now) {
		return scheduleHomeRepository.findNextSchedule(accountId, now);
	}

	public List<PendingVoteRow> pendingVotes(long accountId, Instant now) {
		return scheduleHomeRepository.findPendingVotes(accountId, now);
	}

}
