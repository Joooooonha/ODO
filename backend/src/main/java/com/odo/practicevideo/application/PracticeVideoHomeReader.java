package com.odo.practicevideo.application;

import java.util.List;

import com.odo.practicevideo.domain.repository.PracticeVideoHomeRepository;
import com.odo.practicevideo.domain.repository.PracticeVideoHomeRepository.UnwatchedVideoRow;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 첫 화면에 넣을 연습 영상 값을 읽는다(01_Home_spec.md). 조건은 08_PracticeVideo_spec.md의 대상자와 시청 확인 규칙과 같다.
 * 호출하는 쪽의 트랜잭션 안에서 돈다.
 */
@Component
@RequiredArgsConstructor
public class PracticeVideoHomeReader {

	private final PracticeVideoHomeRepository practiceVideoHomeRepository;

	public List<UnwatchedVideoRow> unwatchedVideos(long accountId) {
		return practiceVideoHomeRepository.findUnwatched(accountId);
	}

}
