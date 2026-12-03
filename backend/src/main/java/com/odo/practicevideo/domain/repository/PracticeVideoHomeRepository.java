package com.odo.practicevideo.domain.repository;

import java.time.Instant;
import java.util.List;

/**
 * 첫 화면이 읽는 연습 영상 값. 01_Home_spec.md의 설계 "보지 않은 연습 영상".
 */
public interface PracticeVideoHomeRepository {

	/**
	 * 내가 지금 속한 팀의 공연 중 내가 명단에 있는 공연의 READY 영상 가운데, 내가 올리지 않았고 시청 기록이 없는 것.
	 * 업로드 시각(created_at)이 최근인 순, 같으면 ID가 큰 순. 개수 상한은 없다.
	 */
	List<UnwatchedVideoRow> findUnwatched(long accountId);

	/** 보지 않은 영상 한 건. songName은 곡을 지웠어도 남은 이름이다. uploadedAt은 업로드를 시작한 시각이다. */
	record UnwatchedVideoRow(long teamId, long performanceId, String performanceName, long videoId, String title,
			String songName, Instant uploadedAt) {
	}

}
