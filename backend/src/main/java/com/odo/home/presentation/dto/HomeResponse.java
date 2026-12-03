package com.odo.home.presentation.dto;

import java.time.Instant;
import java.util.List;

import com.odo.home.application.dto.HomeResult;
import com.odo.schedule.domain.entity.ParticipantStatus;
import com.odo.schedule.domain.entity.Vote;

/** 첫 화면 조회 응답. 01_Home_spec.md의 API 명세 "첫 화면 조회". 다음 일정이 없으면 null, 목록이 없으면 []다. */
public record HomeResponse(NextSchedule nextSchedule, List<PendingVote> pendingVotes,
		List<UnwatchedVideo> unwatchedVideos) {

	public static HomeResponse from(HomeResult result) {
		HomeResult.NextSchedule next = result.nextSchedule();
		NextSchedule nextSchedule = next == null ? null
				: new NextSchedule(next.teamId(), next.teamName(), next.scheduleId(), next.title(), next.startAt(),
						next.endAt(), next.practiceRoomName(), next.myStatus(), next.myVote());
		return new HomeResponse(nextSchedule,
				result.pendingVotes()
					.stream()
					.map(v -> new PendingVote(v.teamId(), v.teamName(), v.scheduleId(), v.title(), v.voteDeadline()))
					.toList(),
				result.unwatchedVideos()
					.stream()
					.map(v -> new UnwatchedVideo(v.teamId(), v.teamName(), v.performanceId(), v.performanceName(),
							v.videoId(), v.title(), v.songName(), v.uploadedAt()))
					.toList());
	}

	public record NextSchedule(long teamId, String teamName, long scheduleId, String title, Instant startAt,
			Instant endAt, String practiceRoomName, ParticipantStatus myStatus, Vote myVote) {
	}

	public record PendingVote(long teamId, String teamName, long scheduleId, String title, Instant voteDeadline) {
	}

	public record UnwatchedVideo(long teamId, String teamName, long performanceId, String performanceName,
			long videoId, String title, String songName, Instant uploadedAt) {
	}

}
