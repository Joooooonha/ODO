import { describe, expect, it } from 'vitest';
import {
  formatDateGroup,
  formatDeadline,
  formatDuration,
  formatElapsed,
  formatMonthDay,
  formatScheduleDateTime,
  formatScheduleRange,
  formatTimeRange,
  formatVideoTime,
} from './format';

// DESIGN.md 6번 "시점과 시각 표기", 6번 목록 행의 "묶음 머리글"
// 시간대는 기기와 상관없이 한국 시간이다. 테스트는 기기 시간대를 미국 서부로 두고 돈다(src/test/setup.ts).

/** 한국 시간으로 적은 시각 */
function kst(text: string): Date {
  return new Date(`${text}+09:00`);
}

const NOW = kst('2026-11-27T15:00:00'); // 2026년 11월 27일 (금) 오후 3:00

describe('테스트 환경', () => {
  it('기기 시간대가 한국이 아니다(한국 시간으로 고정했는지 확인하려고)', () => {
    expect(new Date('2026-11-27T00:30:00+09:00').getDate()).not.toBe(27);
  });
});

describe('지난 시각', () => {
  it.each([
    ['2026-11-27T14:59:30', '방금'],
    ['2026-11-27T14:59:00', '1분 전'],
    ['2026-11-27T14:01:00', '59분 전'],
    ['2026-11-27T14:00:00', '1시간 전'],
    ['2026-11-27T00:00:00', '15시간 전'], // 한국 시간으로 오늘 0시
    ['2026-11-26T23:59:00', '어제'],
    ['2026-11-26T00:00:00', '어제'],
    ['2026-11-25T23:59:00', '11월 25일'],
    ['2026-01-01T00:00:00', '1월 1일'],
    ['2025-12-31T23:59:00', '2025년 12월 31일'],
  ])('%s → %s', (at, expected) => {
    expect(formatElapsed(kst(at), NOW)).toBe(expected);
  });

  it('API의 ISO 문자열도 받는다', () => {
    expect(formatElapsed('2026-11-27T05:30:00Z', NOW)).toBe('30분 전');
  });

  it('기기 시계가 조금 늦어 미래 시각이 와도 "방금"이다', () => {
    expect(formatElapsed(kst('2026-11-27T15:00:20'), NOW)).toBe('방금');
  });
});

describe('일정의 날짜와 시각', () => {
  it.each([
    ['2026-11-27T19:00:00', '11월 27일 (금) 오후 7:00'],
    ['2026-11-28T09:05:00', '11월 28일 (토) 오전 9:05'],
    ['2026-11-29T00:00:00', '11월 29일 (일) 오전 12:00'],
    ['2026-11-30T12:30:00', '11월 30일 (월) 오후 12:30'],
    ['2027-01-02T19:00:00', '2027년 1월 2일 (토) 오후 7:00'],
  ])('%s → %s', (at, expected) => {
    expect(formatScheduleDateTime(kst(at), NOW)).toBe(expected);
  });
});

describe('일정의 시간 범위', () => {
  it('같은 날, 오전과 오후가 같으면 끝 시각만 쓴다', () => {
    expect(formatScheduleRange(kst('2026-11-27T19:00:00'), kst('2026-11-27T21:00:00'), NOW)).toBe(
      '11월 27일 (금) 오후 7:00 ~ 9:00',
    );
  });

  it('같은 날, 오전과 오후가 바뀌면 끝에도 오전, 오후를 쓴다', () => {
    expect(formatScheduleRange(kst('2026-11-28T10:00:00'), kst('2026-11-28T13:00:00'), NOW)).toBe(
      '11월 28일 (토) 오전 10:00 ~ 오후 1:00',
    );
  });

  it('날짜가 바뀌면 끝에도 날짜를 쓴다', () => {
    expect(formatScheduleRange(kst('2026-11-27T22:00:00'), kst('2026-11-28T02:00:00'), NOW)).toBe(
      '11월 27일 (금) 오후 10:00 ~ 11월 28일 (토) 오전 2:00',
    );
  });

  it('올해가 아니면 앞에 연도를 쓴다', () => {
    expect(formatScheduleRange(kst('2027-01-02T19:00:00'), kst('2027-01-02T21:00:00'), NOW)).toBe(
      '2027년 1월 2일 (토) 오후 7:00 ~ 9:00',
    );
  });
});

describe('일정의 시간만 쓰는 범위(날짜는 따로 보여 줄 때)', () => {
  it('같은 날, 오전과 오후가 같으면 끝 시각만 쓴다', () => {
    expect(formatTimeRange(kst('2026-11-28T19:00:00'), kst('2026-11-28T21:00:00'), NOW)).toBe('오후 7:00 ~ 9:00');
  });

  it('같은 날, 오전과 오후가 바뀌면 끝에도 오전, 오후를 쓴다', () => {
    expect(formatTimeRange(kst('2026-11-28T10:00:00'), kst('2026-11-28T13:00:00'), NOW)).toBe('오전 10:00 ~ 오후 1:00');
  });

  it('날짜가 바뀌면 양쪽에 날짜를 쓴다', () => {
    expect(formatTimeRange(kst('2026-11-27T22:00:00'), kst('2026-11-28T02:00:00'), NOW)).toBe(
      '11월 27일 (금) 오후 10:00 ~ 11월 28일 (토) 오전 2:00',
    );
  });

  it('올해가 아니어도 같은 날이면 날짜를 쓰지 않는다', () => {
    expect(formatTimeRange(kst('2027-01-02T19:00:00'), kst('2027-01-02T21:00:00'), NOW)).toBe('오후 7:00 ~ 9:00');
  });
});

describe('연습 시간', () => {
  it.each([
    [30, '30분'],
    [60, '1시간'],
    [90, '1시간 30분'],
    [120, '2시간'],
    [1440, '24시간'],
  ])('%i분 → %s', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe('투표 마감', () => {
  it('24시간 넘게 남으면 날짜와 시각을 쓰고 강조하지 않는다', () => {
    expect(formatDeadline(kst('2026-11-28T15:40:00'), NOW)).toEqual({
      text: '11월 28일 (토) 오후 3:40 마감',
      urgent: false,
      closed: false,
    });
  });

  it('딱 24시간 남으면 아직 날짜와 시각이다', () => {
    expect(formatDeadline(kst('2026-11-28T15:00:00'), NOW).text).toBe('11월 28일 (토) 오후 3:00 마감');
  });

  it.each([
    ['2026-11-28T14:59:00', '23시간 뒤 마감'],
    ['2026-11-27T20:20:00', '5시간 뒤 마감'],
    ['2026-11-27T16:00:00', '1시간 뒤 마감'],
    ['2026-11-27T15:59:00', '59분 뒤 마감'],
    ['2026-11-27T15:20:00', '20분 뒤 마감'],
    ['2026-11-27T15:00:30', '1분 뒤 마감'],
  ])('24시간 안이면 남은 시간을 쓰고 강조한다: %s → %s', (deadline, text) => {
    expect(formatDeadline(kst(deadline), NOW)).toEqual({ text, urgent: true, closed: false });
  });

  it('마감 시각이 되면(같은 시각 포함) "투표 마감됨"이다', () => {
    expect(formatDeadline(NOW, NOW)).toEqual({ text: '투표 마감됨', urgent: false, closed: true });
    expect(formatDeadline(kst('2026-11-26T15:00:00'), NOW)).toEqual({
      text: '투표 마감됨',
      urgent: false,
      closed: true,
    });
  });
});

describe('영상 시점', () => {
  it.each([
    [0, '0:00'],
    [24, '0:24'],
    [65, '1:05'],
    [65.9, '1:05'],
    [599, '9:59'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3725, '1:02:05'],
  ])('%d초 → %s', (seconds, expected) => {
    expect(formatVideoTime(seconds)).toBe(expected);
  });
});

describe('날짜 묶음 머리글', () => {
  it.each([
    ['2026-11-27T00:00:00', '오늘'],
    ['2026-11-27T14:59:00', '오늘'],
    ['2026-11-26T23:59:00', '어제'],
    ['2026-11-24T10:00:00', '11월 24일'],
    ['2025-11-24T10:00:00', '2025년 11월 24일'],
  ])('%s → %s', (at, expected) => {
    expect(formatDateGroup(kst(at), NOW)).toBe(expected);
  });
});

describe('날짜', () => {
  it.each([
    ['2026-11-27T10:00:00', '11월 27일'],
    ['2026-11-26T00:30:00', '11월 26일'],
    ['2025-11-24T10:00:00', '2025년 11월 24일'],
  ])('%s → %s(오늘이어도 날짜로 쓴다)', (at, expected) => {
    expect(formatMonthDay(kst(at), NOW)).toBe(expected);
  });
});
