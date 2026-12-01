import { describe, expect, it } from 'vitest';
import { fromSeoulInstant, toSeoulInstant } from './seoul';

// 고른 날짜와 시각은 기기 시간대와 상관없이 한국 시간으로 해석한다(DESIGN.md 6번 "날짜와 시각 입력").
// 테스트는 기기 시간대를 미국 서부로 두고 돈다(src/test/setup.ts).

describe('입력한 날짜와 시각을 한국 시간의 시각으로', () => {
  it.each([
    ['2026-11-27', '19:00', '2026-11-27T19:00:00+09:00'],
    ['2026-11-28', '00:00', '2026-11-28T00:00:00+09:00'],
    ['2027-01-01', '09:30', '2027-01-01T09:30:00+09:00'],
  ])('%s %s → %s', (date, time, expected) => {
    expect(toSeoulInstant(date, time)).toBe(expected);
  });

  it('같은 순간을 가리킨다(기기 시간대의 영향이 없다)', () => {
    expect(new Date(toSeoulInstant('2026-11-28', '00:00')).toISOString()).toBe('2026-11-27T15:00:00.000Z');
  });
});

describe('API의 시각을 한국 시간의 날짜와 시각 입력값으로', () => {
  it.each([
    ['2026-11-27T10:00:00Z', { date: '2026-11-27', time: '19:00' }],
    ['2026-11-27T15:30:00Z', { date: '2026-11-28', time: '00:30' }],
    ['2026-11-27T19:00:00+09:00', { date: '2026-11-27', time: '19:00' }],
  ])('%s → %o', (instant, expected) => {
    expect(fromSeoulInstant(instant)).toEqual(expected);
  });

  it('바꾸고 되돌리면 같은 값이다', () => {
    expect(fromSeoulInstant(toSeoulInstant('2026-12-31', '23:50'))).toEqual({ date: '2026-12-31', time: '23:50' });
  });
});
