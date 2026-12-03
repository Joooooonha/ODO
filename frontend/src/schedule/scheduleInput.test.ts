import { describe, expect, it } from 'vitest';
import { defaultVoteDeadline, endsAtText, seoulIso, toDateTimeValues } from './scheduleInput';

// 03_Schedule_spec.md 화면 섹션의 "일정 만들기"(끝나는 시각, 투표 마감 기본값)와 API 명세의 시각 형식.
// 기준 시각: 한국 시간 11월 27일(금) 14:00

const NOW = new Date('2026-11-27T05:00:00Z');

describe('seoulIso: 날짜와 시각 값을 한국 시간 오프셋이 붙은 시각으로', () => {
  it('2026-11-28과 19:00은 2026-11-28T19:00:00+09:00이다', () => {
    expect(seoulIso('2026-11-28', '19:00')).toBe('2026-11-28T19:00:00+09:00');
  });

  it('오전 12시(00:00)도 그대로 쓴다', () => {
    expect(seoulIso('2026-12-01', '00:30')).toBe('2026-12-01T00:30:00+09:00');
  });
});

describe('toDateTimeValues: 시각을 한국 시간의 날짜와 시각 값으로', () => {
  it('UTC 시각을 한국 시간으로 바꾼다(날짜가 넘어간다)', () => {
    expect(toDateTimeValues('2026-11-28T16:30:00Z')).toEqual({ date: '2026-11-29', time: '01:30' });
  });

  it('Date도 받는다', () => {
    expect(toDateTimeValues(new Date('2026-11-28T10:00:00Z'))).toEqual({ date: '2026-11-28', time: '19:00' });
  });
});

describe('defaultVoteDeadline: 만든 시점부터 24시간 뒤를 10분 단위로 올림, 시작이 더 이르면 시작', () => {
  const later = new Date('2026-12-05T10:00:00Z');

  it('14:00 정각에 만들면 다음 날 14:00이다(이미 10분 단위면 그대로)', () => {
    expect(defaultVoteDeadline(NOW, later).toISOString()).toBe('2026-11-28T05:00:00.000Z');
  });

  it('14:03에 만들면 다음 날 14:10이다(올림)', () => {
    expect(defaultVoteDeadline(new Date('2026-11-27T05:03:00Z'), later).toISOString()).toBe('2026-11-28T05:10:00.000Z');
  });

  it('초가 남아 있어도 올린다(14:00:30 → 다음 날 14:10)', () => {
    expect(defaultVoteDeadline(new Date('2026-11-27T05:00:30Z'), later).toISOString()).toBe('2026-11-28T05:10:00.000Z');
  });

  it('시작이 24시간 안이면 시작 시각이다', () => {
    const start = new Date('2026-11-28T01:00:00Z');
    expect(defaultVoteDeadline(NOW, start).toISOString()).toBe(start.toISOString());
  });
});

describe('endsAtText: 칸 아래에 보여 주는 끝나는 시각', () => {
  it('같은 날이면 시각만: "오후 9:00에 끝나요"', () => {
    expect(endsAtText('2026-11-28', '19:00', 120, NOW)).toBe('오후 9:00에 끝나요');
  });

  it('날짜가 바뀌면 날짜를 포함: "11월 29일 (일) 오전 2:00에 끝나요"', () => {
    expect(endsAtText('2026-11-28', '22:00', 240, NOW)).toBe('11월 29일 (일) 오전 2:00에 끝나요');
  });

  it('날짜나 시각을 아직 안 골랐으면 null이다', () => {
    expect(endsAtText('', '19:00', 120, NOW)).toBeNull();
    expect(endsAtText('2026-11-28', '', 120, NOW)).toBeNull();
    expect(endsAtText('2026-11-28', ':30', 120, NOW)).toBeNull();
  });
});
