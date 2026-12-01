package com.odo.schedule.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.odo.schedule.domain.entity.ParticipantStatus;
import com.odo.schedule.domain.entity.Schedule;
import com.odo.schedule.domain.entity.ScheduleParticipant;
import com.odo.schedule.domain.entity.Vote;
import com.odo.schedule.domain.entity.VoteInvalidReason;
import com.odo.schedule.domain.entity.VoteRequest;
import com.odo.schedule.domain.repository.ScheduleParticipantRepository;
import com.odo.schedule.domain.repository.ScheduleRepository;
import com.odo.schedule.domain.repository.VoteRequestRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 투표 작업자. 도착 시각 + W가 지난 투표 요청을 일정마다 도착 시각 순서로 처리한다.
 * 03_Schedule_spec.md의 "처리 (작업자)", 판정 표, "두 번 처리 막기", "역전 기록".
 * <p>
 * 일정마다 트랜잭션이 따로다. 일정 행을 FOR UPDATE SKIP LOCKED로 잠가서 한 일정은 한 작업자만 처리하고,
 * 다른 작업자는 그 일정을 건너뛰어 다른 일정을 처리한다. 요청의 결과와 참여자 행 변경은 한 트랜잭션이라
 * 처리 중에 서버가 죽으면 둘 다 롤백되고 다음 폴링에서 다시 처리된다.
 * <p>
 * 꺼낸 요청은 꺼낼 때의 최신 상태(정원, 마감, 참여자 상태)로 판단한다. 팀장의 조작도 같은 일정 행 잠금을 쓴다.
 * <p>
 * 일정의 트랜잭션이 커밋된 뒤에 지표를 남긴다(13_LoadTest_spec.md의 "백엔드 적용: 계측"의 S2). 도착부터 커밋이 끝난 시각까지를
 * 결과별로(odo.vote.processing.delay), 역전된 요청 수를(odo.vote.reordered) 센다. 롤백된 요청은 다음 폴링에서 다시 처리될 때 센다.
 * 요청에 저장하는 처리 시각은 폴링을 시작한 시각이라 지표와 다르다. 둘의 차이가 작업자가 밀린 정도다.
 */
@Service
public class VoteProcessor {

	private static final Logger log = LoggerFactory.getLogger(VoteProcessor.class);

	/** 한 번의 폴링에서 처리할 일정 수의 상한. 남은 일정은 다음 폴링이나 다른 서버가 처리한다. */
	static final int MAX_SCHEDULES_PER_POLL = 100;

	private final VoteRequestRepository voteRequestRepository;

	private final ScheduleRepository scheduleRepository;

	private final ScheduleParticipantRepository participantRepository;

	private final VoteProperties properties;

	private final Clock clock;

	private final TransactionTemplate transactionTemplate;

	private final MeterRegistry meterRegistry;

	private final Counter reorderedCounter;

	public VoteProcessor(VoteRequestRepository voteRequestRepository, ScheduleRepository scheduleRepository,
			ScheduleParticipantRepository participantRepository, VoteProperties properties, Clock clock,
			PlatformTransactionManager transactionManager, MeterRegistry meterRegistry) {
		this.voteRequestRepository = voteRequestRepository;
		this.scheduleRepository = scheduleRepository;
		this.participantRepository = participantRepository;
		this.properties = properties;
		this.clock = clock;
		this.transactionTemplate = new TransactionTemplate(transactionManager);
		this.meterRegistry = meterRegistry;
		this.reorderedCounter = Counter.builder("odo.vote.reordered")
			.description("앞서 처리한 요청보다 이른 도착 시각으로 늦게 처리된 투표 요청 수")
			.register(meterRegistry);
	}

	/** 지금 처리할 때가 된 요청의 기준(지금 − W). 도착 시각이 이 값 이하인 요청을 처리한다. "지금"은 이 서버의 시계다. */
	public Instant currentCutoff() {
		return clock.instant().minus(properties.waitTime());
	}

	/** 기준을 지금 − W로 두고 처리한다. processDue(Instant)를 보라. */
	public int processDue() {
		return processDue(currentCutoff());
	}

	/**
	 * 도착 시각이 cutoff 이하인 대기 요청을 처리하고, 처리한 요청 수를 돌려준다.
	 * 한 일정에서 오류가 나도 그 일정만 롤백하고 다른 일정은 계속 처리한다. 롤백된 요청은 다음 폴링에서 다시 처리된다.
	 */
	public int processDue(Instant cutoff) {
		Instant now = clock.instant();
		int processed = 0;
		for (Long scheduleId : voteRequestRepository.findDueScheduleIds(cutoff, MAX_SCHEDULES_PER_POLL)) {
			try {
				List<VoteRequest> done = transactionTemplate.execute(status -> processSchedule(scheduleId, cutoff, now));
				if (done != null) {
					// 지표는 이 일정의 커밋이 끝난 시각으로 잰다. now(폴링 시작)로 재면 앞 일정들을 처리하며 밀린 시간이 빠진다
					Instant committedAt = clock.instant();
					done.forEach(request -> record(request, committedAt));
					processed += done.size();
				}
			}
			catch (RuntimeException ex) {
				log.error("투표 요청을 처리하지 못했다. 다음 폴링에서 다시 처리한다: scheduleId={}", scheduleId, ex);
			}
		}
		return processed;
	}

	/** 기준을 지금 − W로 두고 기다릴 시간을 구한다. 작업자가 아직 한 번도 돌지 않았을 때 쓴다. nextRunDelay(Instant)를 보라. */
	public Duration nextRunDelay() {
		return nextRunDelay(currentCutoff());
	}

	/**
	 * 지금부터 다음 processDue까지 기다릴 시간. cutoff는 방금 돈 처리가 쓴 기준이다.
	 * 그 기준보다 늦게 도착한 대기 요청 중 가장 이른 처리 시각(도착 시각 + W)까지이고, 그 시각이 이미 지났으면(앞의 요청을 처리하는
	 * 사이에 때가 되었으면) 0이다. 그 시각이 poll-interval보다 멀거나 그런 요청이 없으면 poll-interval이다.
	 * 기준보다 먼저 도착했는데 남은 요청(다른 서버가 처리 중, 오류로 롤백)은 대상이 아니므로 작업자가 쉬지 않고 돌지 않는다.
	 * 그런 요청은 poll-interval마다 다시 확인한다.
	 */
	public Duration nextRunDelay(Instant cutoff) {
		Instant now = clock.instant();
		Duration pollInterval = properties.pollInterval();
		return voteRequestRepository.findEarliestUpcomingArrival(cutoff)
			.map(arrivedAt -> Duration.between(now, arrivedAt.plus(properties.waitTime())))
			.map(untilDue -> untilDue.isNegative() ? Duration.ZERO : untilDue)
			.filter(untilDue -> untilDue.compareTo(pollInterval) < 0)
			.orElse(pollInterval);
	}

	/** 처리한(커밋된) 요청 하나의 지표. 결과 라벨은 confirmed, full, invalid다. */
	private void record(VoteRequest request, Instant committedAt) {
		Timer.builder("odo.vote.processing.delay")
			.description("투표 요청의 도착부터 처리까지 걸린 시간")
			.tag("result", request.getStatus().name().toLowerCase(Locale.ROOT))
			.register(meterRegistry)
			.record(Duration.between(request.getArrivedAt(), committedAt));
		if (request.isReordered()) {
			reorderedCounter.increment();
		}
	}

	/** 처리한 요청 목록을 돌려준다. */
	private List<VoteRequest> processSchedule(long scheduleId, Instant cutoff, Instant now) {
		Optional<Schedule> locked = scheduleRepository.lockByIdSkipLocked(scheduleId);
		if (locked.isEmpty()) {
			// 잠그지 못했다. 행이 있으면 다른 트랜잭션이 처리 중이므로 건너뛰고, 없으면 삭제된 일정이다.
			return scheduleRepository.existsById(scheduleId) ? List.of() : invalidateDeleted(scheduleId, cutoff, now);
		}
		Schedule schedule = locked.get();
		List<VoteRequest> due = voteRequestRepository.findDue(scheduleId, cutoff);
		if (due.isEmpty()) {
			return List.of();
		}
		Map<Long, ScheduleParticipant> participants = participantRepository
			.findAllByScheduleIdOrderByAccountIdAsc(scheduleId)
			.stream()
			.collect(Collectors.toMap(ScheduleParticipant::getAccountId, Function.identity()));
		// 참여 인원은 처음에 한 번 센다. 일정 행을 잠근 동안에는 다른 곳에서 바뀌지 않으므로 메모리에서 더하고 뺀다.
		long confirmed = participantRepository.countByScheduleIdAndStatusAndVote(scheduleId, ParticipantStatus.OPTIONAL,
				Vote.YES);
		for (VoteRequest request : due) {
			boolean reordered = schedule.isReordered(request.getArrivedAt());
			if (reordered) {
				log.warn("투표 요청 역전: requestId={}, scheduleId={}, arrivedAt={}, 앞서 처리한 가장 늦은 도착={}, receivedBy={}",
						request.getId(), scheduleId, request.getArrivedAt(), schedule.getLastConfirmedArrivedAt(),
						request.getReceivedBy());
			}
			confirmed += apply(schedule, participants.get(request.getAccountId()), request, confirmed, reordered, now);
			schedule.recordProcessedArrival(request.getArrivedAt());
		}
		return due;
	}

	/**
	 * 판정 표의 순서대로 확인하고 요청 결과와 참여자 행을 함께 고친다. 참여 인원의 변화(+1, 0, −1)를 돌려준다.
	 * participant가 null이면 그 일정의 참여자가 아니다(팀원 아님).
	 */
	private static long apply(Schedule schedule, ScheduleParticipant participant, VoteRequest request, long confirmed,
			boolean reordered, Instant now) {
		VoteInvalidReason invalid = invalidReason(schedule, participant, request);
		if (invalid != null) {
			request.completeAsInvalid(invalid, reordered, now);
			return 0;
		}
		Vote before = participant.getVote();
		if (request.getChoice() == Vote.NO) {
			participant.castVote(Vote.NO, now);
			request.completeAsConfirmed(reordered, now);
			return before == Vote.YES ? -1 : 0;
		}
		if (before == Vote.YES) {
			request.completeAsConfirmed(reordered, now);
			return 0;
		}
		if (schedule.hasSeat(confirmed)) {
			participant.castVote(Vote.YES, now);
			request.completeAsConfirmed(reordered, now);
			return 1;
		}
		request.completeAsFull(reordered, now);
		return 0;
	}

	/** 판정 표의 1~4. 무효가 아니면 null. */
	private static VoteInvalidReason invalidReason(Schedule schedule, ScheduleParticipant participant,
			VoteRequest request) {
		if (participant == null) {
			return VoteInvalidReason.SCHEDULE_NOT_FOUND;
		}
		if (!schedule.isVotingEnabled()) {
			return VoteInvalidReason.NOT_VOTING_SCHEDULE;
		}
		if (schedule.isVotingClosed(request.getArrivedAt())) {
			return VoteInvalidReason.VOTING_CLOSED;
		}
		if (!participant.isOptional()) {
			return VoteInvalidReason.NOT_OPTIONAL_PARTICIPANT;
		}
		return null;
	}

	/**
	 * 삭제된 일정의 대기 요청을 모두 무효(SCHEDULE_NOT_FOUND)로 끝낸다. 일정 행이 없어 일정 행 잠금으로 차례를 정할 수 없으므로
	 * 요청 행을 SKIP LOCKED로 잠가, 다른 작업자가 같은 요청을 함께 처리하지 않게 한다.
	 */
	private List<VoteRequest> invalidateDeleted(long scheduleId, Instant cutoff, Instant now) {
		List<VoteRequest> due = voteRequestRepository.lockDueSkipLocked(scheduleId, cutoff);
		due.forEach(request -> request.completeAsInvalid(VoteInvalidReason.SCHEDULE_NOT_FOUND, false, now));
		return due;
	}

}
