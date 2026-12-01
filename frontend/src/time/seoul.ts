// 날짜와 시각 입력값과 API의 시각을 오간다. 고른 날짜와 시각은 기기 시간대와 상관없이 한국 시간이다
// (DESIGN.md 6번 "날짜와 시각 입력", "시점과 시각 표기"의 시간대). 한국은 서머타임이 없어 항상 +09:00이다.

const SEOUL_OFFSET = '+09:00';
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 입력한 날짜(YYYY-MM-DD)와 시각(HH:mm)을 한국 시간의 ISO 문자열로 */
export function toSeoulInstant(date: string, time: string): string {
  return `${date}T${time}:00${SEOUL_OFFSET}`;
}

/** API의 시각을 한국 시간의 날짜와 시각 입력값으로 */
export function fromSeoulInstant(instant: string): { date: string; time: string } {
  const shifted = new Date(new Date(instant).getTime() + SEOUL_OFFSET_MS).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}
