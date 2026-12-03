// 날짜와 시각 표기. DESIGN.md 6번 "시점과 시각 표기", 6번 목록 행의 "묶음 머리글"
// 기기 시간대와 상관없이 모두 한국 시간(Asia/Seoul)으로 읽는다.

const TIME_ZONE = 'Asia/Seoul';
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type DateInput = Date | string;

interface SeoulParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
}

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});

function toDate(value: DateInput): Date {
  return typeof value === 'string' ? new Date(value) : value;
}

/** 한국 시간의 연, 월, 일, 요일, 시, 분 */
function seoulParts(value: DateInput): SeoulParts {
  const parts: Record<string, number> = {};
  for (const part of partsFormatter.formatToParts(toDate(value))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  const year = parts.year ?? 0;
  const month = parts.month ?? 1;
  const day = parts.day ?? 1;
  return {
    year,
    month,
    day,
    // 한국 시간의 날짜로 요일을 구한다(UTC 자정 기준으로 계산하면 기기 시간대의 영향이 없다)
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
  };
}

/** 한국 시간 날짜의 순번(일 단위). 두 날짜가 며칠 차이인지 셀 때 쓴다 */
function dayNumber({ year, month, day }: SeoulParts): number {
  return Math.round(Date.UTC(year, month - 1, day) / DAY);
}

function monthDay(parts: SeoulParts, now: SeoulParts): string {
  const text = `${parts.month}월 ${parts.day}일`;
  return parts.year === now.year ? text : `${parts.year}년 ${text}`;
}

function clock({ hour, minute }: SeoulParts, withPeriod = true): string {
  const period = hour < 12 ? '오전' : '오후';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const text = `${hour12}:${String(minute).padStart(2, '0')}`;
  return withPeriod ? `${period} ${text}` : text;
}

function dateWithWeekday(parts: SeoulParts, now: SeoulParts): string {
  return `${monthDay(parts, now)} (${WEEKDAYS[parts.weekday]})`;
}

/** 시각만: 오후 9:00 */
export function formatClockTime(value: DateInput): string {
  return clock(seoulParts(value));
}

/** 오늘, 어제, 그 전은 날짜. 지난 시각과 묶음 머리글이 같이 쓴다 */
function dayLabel(at: SeoulParts, now: SeoulParts): string | null {
  const diff = dayNumber(now) - dayNumber(at);
  if (diff <= 0) return '오늘';
  if (diff === 1) return '어제';
  return null;
}

/** 지난 시각: 방금, N분 전, N시간 전(오늘), 어제, 11월 27일, 2025년 11월 27일 */
export function formatElapsed(value: DateInput, now: Date = new Date()): string {
  const elapsed = now.getTime() - toDate(value).getTime();
  if (elapsed < MINUTE) return '방금';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}분 전`;
  const at = seoulParts(value);
  const today = seoulParts(now);
  const label = dayLabel(at, today);
  if (label === '오늘') return `${Math.floor(elapsed / HOUR)}시간 전`;
  return label ?? monthDay(at, today);
}

/** 일정의 날짜와 시각: 11월 27일 (금) 오후 7:00. 올해가 아니면 앞에 연도 */
export function formatScheduleDateTime(value: DateInput, now: Date = new Date()): string {
  const at = seoulParts(value);
  return `${dateWithWeekday(at, seoulParts(now))} ${clock(at)}`;
}

/** 일정의 시간 범위: 11월 27일 (금) 오후 7:00 ~ 9:00 */
export function formatScheduleRange(start: DateInput, end: DateInput, now: Date = new Date()): string {
  const from = seoulParts(start);
  const to = seoulParts(end);
  const today = seoulParts(now);
  const head = `${dateWithWeekday(from, today)} ${clock(from)}`;
  if (dayNumber(from) !== dayNumber(to)) return `${head} ~ ${dateWithWeekday(to, today)} ${clock(to)}`;
  const samePeriod = from.hour < 12 === to.hour < 12;
  return `${head} ~ ${clock(to, !samePeriod)}`;
}

/** 일정의 시간만 쓰는 범위(날짜는 따로 보여 줄 때): 오후 7:00 ~ 9:00. 날짜가 바뀌면 양쪽에 날짜를 쓴다 */
export function formatTimeRange(start: DateInput, end: DateInput, now: Date = new Date()): string {
  const from = seoulParts(start);
  const to = seoulParts(end);
  if (dayNumber(from) !== dayNumber(to)) return formatScheduleRange(start, end, now);
  const samePeriod = from.hour < 12 === to.hour < 12;
  return `${clock(from)} ~ ${clock(to, !samePeriod)}`;
}

/** 일정의 날짜: 11월 28일 (토). 올해가 아니면 앞에 연도 */
export function formatScheduleDate(value: DateInput, now: Date = new Date()): string {
  return dateWithWeekday(seoulParts(value), seoulParts(now));
}

/** 날짜 타일에 쓰는 한국 시간의 월, 일, 요일 */
export function seoulDate(value: DateInput): { month: number; day: number; weekday: string } {
  const at = seoulParts(value);
  return { month: at.month, day: at.day, weekday: WEEKDAYS[at.weekday] ?? '' };
}

/** 연습 시간: 30분, 2시간, 1시간 30분 */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}분`;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}

export interface DeadlineText {
  text: string;
  /** 24시간 안에 마감한다. 경고 글자색, 굵기 600으로 쓴다 */
  urgent: boolean;
  /** 마감 시각이 지났다(같은 시각 포함) */
  closed: boolean;
}

/** 투표 마감: 11월 28일 (토) 오후 3:40 마감, 5시간 뒤 마감, 20분 뒤 마감, 투표 마감됨 */
export function formatDeadline(value: DateInput, now: Date = new Date()): DeadlineText {
  const left = toDate(value).getTime() - now.getTime();
  if (left <= 0) return { text: '투표 마감됨', urgent: false, closed: true };
  if (left >= DAY) return { text: `${formatScheduleDateTime(value, now)} 마감`, urgent: false, closed: false };
  if (left >= HOUR) return { text: `${Math.floor(left / HOUR)}시간 뒤 마감`, urgent: true, closed: false };
  return { text: `${Math.ceil(left / MINUTE)}분 뒤 마감`, urgent: true, closed: false };
}

/** 영상 시점: m:ss, 1시간 이상은 h:mm:ss */
export function formatVideoTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** 날짜: 11월 26일, 올해가 아니면 2025년 11월 26일. 오늘이어도 날짜로 쓴다 */
export function formatMonthDay(value: DateInput, now: Date = new Date()): string {
  return monthDay(seoulParts(value), seoulParts(now));
}

/** 날짜 묶음 머리글: 오늘, 어제, 11월 24일, 2025년 11월 24일 */
export function formatDateGroup(value: DateInput, now: Date = new Date()): string {
  const at = seoulParts(value);
  const today = seoulParts(now);
  return dayLabel(at, today) ?? monthDay(at, today);
}
