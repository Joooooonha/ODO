package com.odo.home.application.dto;

import java.time.Instant;
import java.util.List;

import com.odo.schedule.domain.entity.ParticipantStatus;
import com.odo.schedule.domain.entity.Vote;

/** 첫 화면의 세 묶음. 다음 일정이 없으면 nextSchedule은 null이다. */
public record HomeResult(NextSchedule nextSchedule, List<PendingVote> pendingVotes,
		List<UnwatchedVideo> unwatchedVideos) {

	public record NextSchedule(long teamId, String teamName, long scheduleId, String title, Instant startAt,
			Instant endAt, String practiceRoomName, ParticipantStatus myStatus, Vote myVote) {
	}

	public record PendingVote(long teamId, String teamName, long scheduleId, String title, Instant voteDeadline) {
	}

	public record UnwatchedVideo(long teamId, String teamName, long performanceId, String performanceName,
			long videoId, String title, String songName, Instant uploadedAt) {
	}

}
