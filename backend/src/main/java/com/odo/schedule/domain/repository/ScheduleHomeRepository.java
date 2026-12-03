package com.odo.schedule.domain.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.odo.schedule.domain.entity.ParticipantStatus;
import com.odo.schedule.domain.entity.Vote;

/**
 * 첫 화면이 읽는 일정 값. 01_Home_spec.md의 설계 "다음 일정", "참여 투표".
 * 내가 지금 속한 모든 팀을 한 쿼리로 본다(team_member에서 시작한다).
 */
public interface ScheduleHomeRepository {

	/**
	 * 끝나지 않은(end_at > now) 일정 중 내가 필수이거나, 선택이면서 참여로 투표한 것. 시작이 이른 순, 같으면 ID 순으로 첫 번째.
	 */
	Optional<NextScheduleRow> findNextSchedule(long accountId, Instant now);

	/** 투표를 받고 마감 전(vote_deadline > now)이며, 내가 선택이고 vote가 비어 있는 일정. 마감이 이른 순, 같으면 ID 순. */
	List<PendingVoteRow> findPendingVotes(long accountId, Instant now);

	/** 다음 일정 한 건. 장소가 없으면 practiceRoomName은 null이다. 필수 참여자의 myVote는 null이다. */
	record NextScheduleRow(long teamId, long scheduleId, String title, Instant startAt, Instant endAt,
			String practiceRoomName, ParticipantStatus myStatus, Vote myVote) {
	}

	/** 참여 투표 한 건. */
	record PendingVoteRow(long teamId, long scheduleId, String title, Instant voteDeadline) {
	}

}
