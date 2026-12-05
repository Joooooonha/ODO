package com.odo.practicevideo.application;

import com.odo.practicevideo.domain.exception.PracticeVideoNotFoundException;
import com.odo.practicevideo.domain.repository.PracticeVideoRepository;
import com.odo.practicevideo.domain.repository.PracticeVideoWriteRepository;
import com.odo.practicevideo.domain.repository.PracticeVideoWriteRepository.PlayWrite;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 재생 수. 08_PracticeVideo_spec.md의 "재생 수", API 명세의 "재생 수".
 * 영상 행의 숫자를 바로 1 더한다. "한 화면에서는 한 번"은 화면이 맡고, 서버는 받은 요청마다 1을 센다.
 * 쓰기 방식은 설정(single-statement-write)으로 고른다. 켜면 트랜잭션 없이 SQL 한 문장이라, @Transactional 대신
 * 끈 경우에만 TransactionTemplate으로 트랜잭션을 연다.
 */
@Service
public class PracticeVideoPlayService {

	private final PracticeVideoAccess practiceVideoAccess;

	private final PracticeVideoRepository practiceVideoRepository;

	private final PracticeVideoWriteRepository practiceVideoWriteRepository;

	private final PracticeVideoProperties properties;

	private final TransactionTemplate transactionTemplate;

	public PracticeVideoPlayService(PracticeVideoAccess practiceVideoAccess,
			PracticeVideoRepository practiceVideoRepository,
			PracticeVideoWriteRepository practiceVideoWriteRepository, PracticeVideoProperties properties,
			PlatformTransactionManager transactionManager) {
		this.practiceVideoAccess = practiceVideoAccess;
		this.practiceVideoRepository = practiceVideoRepository;
		this.practiceVideoWriteRepository = practiceVideoWriteRepository;
		this.properties = properties;
		this.transactionTemplate = new TransactionTemplate(transactionManager);
	}

	/** 볼 수 없음(그사이 삭제 포함) PracticeVideoNotFoundException, 내가 올리는 중 PracticeVideoNotReadyException. */
	public void play(long accountId, long videoId) {
		if (properties.singleStatementWrite()) {
			playInOneStatement(accountId, videoId);
		}
		else {
			transactionTemplate.executeWithoutResult(status -> playInTransaction(accountId, videoId));
		}
	}

	private void playInOneStatement(long accountId, long videoId) {
		PlayWrite write = practiceVideoWriteRepository.countPlay(videoId, accountId)
			.orElseThrow(PracticeVideoNotFoundException::new);
		practiceVideoAccess.requireReady(write.video(), accountId);
		if (!write.counted()) {
			throw new PracticeVideoNotFoundException();
		}
	}

	private void playInTransaction(long accountId, long videoId) {
		practiceVideoAccess.requireReadyVideo(videoId, accountId);
		// READY는 DELETING으로만 바뀐다. 확인한 뒤 0행이면 그사이 삭제한 것이다.
		if (practiceVideoRepository.incrementPlayCount(videoId) == 0) {
			throw new PracticeVideoNotFoundException();
		}
	}

}
