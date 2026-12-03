import { z } from 'zod';
import { formatClockTime, formatScheduleDateTime, seoulDate } from '../time/format';
import { countChars } from '../ui/form/countChars';

// 일정 만들기와 수정의 입력 규칙. 03_Schedule_spec.md 화면 섹션의 "일정 만들기", "일정 수정", "상태별 화면"

export const TITLE_ERROR = '이모지 없이 50자까지 써 주세요';
export const MEMO_ERROR = '이모지 없이 300자까지 써 주세요';
export const START_ERROR = '지금 이후의 시각을 골라 주세요';
export const DURATION_ERROR = '끝나는 시각이 지금 이후가 되게 골라 주세요';
export const DEADLINE_ERROR = '지금 이후, 시작 전까지로 골라 주세요';
export const CAPACITY_ERROR = '1명 이상으로 써 주세요';
export const CAPACITY_BELOW_ERROR = '지금 참여한 인원보다 적게 정할 수 없어요';
export const PRACTICE_ROOM_ERROR = '고른 연습실이 삭제됐어요. 다시 골라 주세요';

const HOUR = 3_600_000;
const MINUTE_10 = 600_000;
const KST_OFFSET = 9 * HOUR;
const INT_MAX = 2_147_483_647;

const EMOJI = /\p{Extended_Pictographic}/u;

/** 서버처럼 NFC로 합친 뒤 코드 포인트로 세고, 이모지는 받지 않는다 */
export function isPlainText(value: string, max: number): boolean {
  const text = value.normalize('NFC');
  return countChars(text) <= max && !EMOJI.test(text);
}

/** 2026-11-28과 19:00 → 2026-11-28T19:00:00+09:00 */
export function seoulIso(date: string, time: string): string {
  return `${date}T${time}:00+09:00`;
}

/** 시각을 한국 시간의 날짜(YYYY-MM-DD)와 시각(HH:mm) 값으로 */
export function toDateTimeValues(value: string | Date): { date: string; time: string } {
  const shifted = new Date(new Date(value).getTime() + KST_OFFSET).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** 날짜와 시각 값이 모두 채워졌으면 그 시각(ms), 아니면 null */
export function parseDateTime(date: string, time: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const ms = Date.parse(seoulIso(date, time));
  return Number.isNaN(ms) ? null : ms;
}

/** 투표 마감의 기본값: 만든 시점부터 24시간 뒤를 10분 단위로 올림, 연습 시작이 그보다 이르면 연습 시작 */
export function defaultVoteDeadline(now: Date, startAt: Date): Date {
  const rounded = Math.ceil((now.getTime() + 24 * HOUR) / MINUTE_10) * MINUTE_10;
  return new Date(Math.min(rounded, startAt.getTime()));
}

/** 칸 아래에 보여 주는 끝나는 시각. 날짜와 시작을 다 골랐을 때만 있다 */
export function endsAtText(date: string, time: string, durationMinutes: number, now: Date): string | null {
  const start = parseDateTime(date, time);
  if (start === null) return null;
  const end = new Date(start + durationMinutes * 60_000);
  const sameDay = seoulDate(end).day === seoulDate(new Date(start)).day && end.getTime() - start < 24 * HOUR;
  return `${sameDay ? formatClockTime(end) : formatScheduleDateTime(end, now)}에 끝나요`;
}

/** 일정 입력칸의 값 하나하나가 아니라 묶음으로 보는 검사에 필요한 것 */
export interface ScheduleSchemaOptions {
  /** 만들기면 true */
  create: boolean;
  /** 수정이면 지금 저장된 값. 바꾸지 않은 항목은 서버가 다시 검사하지 않아 화면도 검사하지 않는다 */
  original?: { startAt: string; voteDeadline: string | null };
  /** 수정에서 마감과 정원 칸이 있는지(투표 일정이고 마감 전) */
  deadlineEditable: boolean;
}

const timePart = (value: string) => {
  const [hour = '', minute = ''] = value.split(':');
  return { hour, minute };
};

function timeIssue(value: string): string | null {
  const { hour, minute } = timePart(value);
  if (hour === '') return '시를 골라 주세요';
  if (minute === '') return '분을 골라 주세요';
  return null;
}

/** 입력칸 값의 모양. 칸 사이의 관계(시작과 마감, 지금과의 비교)는 superRefine에서 본다 */
export function scheduleFormSchema(options: ScheduleSchemaOptions) {
  return z
    .object({
      title: z
        .string()
        .transform((value) => value.normalize('NFC'))
        .refine((value) => value !== '' && isPlainText(value, 50), TITLE_ERROR),
      date: z.string().min(1, '날짜를 골라 주세요'),
      time: z.string(),
      duration: z.number(),
      roomId: z.number().nullable(),
      roomName: z.string(),
      memo: z
        .string()
        .transform((value) => value.normalize('NFC'))
        .refine((value) => isPlainText(value, 300), MEMO_ERROR)
        .transform((value) => (value === '' ? null : value)),
      votingEnabled: z.boolean(),
      voteDate: z.string(),
      voteTime: z.string(),
      /** 사용자가 마감을 직접 골랐는지. 안 골랐으면 서버가 기본값을 정하게 마감을 보내지 않는다 */
      deadlineTouched: z.boolean(),
      capacity: z.string(),
      requiredIds: z.array(z.number()),
    })
    .superRefine((values, context) => {
      const now = Date.now();
      const add = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message });

      const startIssue = timeIssue(values.time);
      if (startIssue) add('time', startIssue);
      const start = parseDateTime(values.date, values.time);
      const startChanged = start !== null && (!options.original || start !== Date.parse(options.original.startAt));
      if (start !== null) {
        if (startChanged && start <= now) add('time', START_ERROR);
        else if (!startChanged && start + values.duration * 60_000 <= now) add('duration', DURATION_ERROR);
      }

      const voting = options.create ? values.votingEnabled : options.deadlineEditable;
      if (!voting) return;

      // 만들 때 마감을 건드리지 않았으면 서버가 정하니 검사하지 않는다
      if (!options.create || values.deadlineTouched) {
        if (values.voteDate === '') add('voteDate', '날짜를 골라 주세요');
        const deadlineIssue = timeIssue(values.voteTime);
        if (deadlineIssue) add('voteTime', deadlineIssue);
        const deadline = parseDateTime(values.voteDate, values.voteTime);
        if (deadline !== null) {
          const original = options.original?.voteDeadline ? Date.parse(options.original.voteDeadline) : null;
          const deadlineChanged = deadline !== original;
          const tooEarly = deadlineChanged && deadline <= now;
          const afterStart = start !== null && deadline > start && (deadlineChanged || startChanged);
          if (tooEarly || afterStart) add('voteTime', DEADLINE_ERROR);
        }
      }

      if (values.capacity !== '' && !parseCapacity(values.capacity)) add('capacity', CAPACITY_ERROR);
    });
}

/** 정원 글: 비우면 null, 1 이상의 정수면 그 수. 그 밖은 undefined(틀림) */
export function parseCapacity(value: string): number | null | undefined {
  if (value === '') return null;
  if (!/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return number >= 1 && number <= INT_MAX ? number : undefined;
}
