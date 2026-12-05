package com.odo.practicevideo.domain.repository;

import java.time.Instant;
import java.util.Optional;

import com.odo.practicevideo.domain.entity.PracticeVideoStatus;

/**
 * 영상 읽기, 명단 확인, 쓰기를 SQL 한 문장으로 한다. 08_PracticeVideo_spec.md의 "시청 확인과 재생 수를 SQL 한 문장으로".
 * 트랜잭션 밖(자동 커밋)에서 부른다. 쓰기 조건은 SQL에 있고, 응답은 돌려받은 값으로 PracticeVideoAccess가 정한다.
 * 되돌릴 수 없으므로 SQL의 쓰기 조건은 그 판정이 통과하는 조건과 같아야 한다.
 */
public interface PracticeVideoWriteRepository {

	/** 명단에 있고 READY면 재생 수를 1 더한다. 영상이 없으면 비어 있다. */
	Optional<PlayWrite> countPlay(long videoId, long accountId);

	/**
	 * 영상 행을 FOR KEY SHARE로 잠그고, 명단에 있고 READY이고 올린 사람이 아니면 시청 기록을 넣는다(이미 있으면 처음 시각을 둔다).
	 * 행을 지우는 중이면 그 커밋을 기다린다. 영상이 없으면(지워졌으면) 비어 있다.
	 */
	Optional<VideoCheck> recordView(long videoId, long accountId, Instant now);

	/** 문장이 읽은 영상의 상태와 올린 사람, 요청한 사람이 그 공연의 명단에 있는지. */
	record VideoCheck(PracticeVideoStatus status, long uploaderAccountId, boolean member) {
	}

	/** counted는 재생 수를 올렸는지다. READY로 읽었는데 올리지 못했으면 그사이 삭제한 것이다. */
	record PlayWrite(VideoCheck video, boolean counted) {
	}

}
