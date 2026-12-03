import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api } from '../api/http';

// 일정 API. 03_Schedule_spec.md "API 명세"

export type MyStatus = 'REQUIRED' | 'OPTIONAL' | 'EXCLUDED';
export type Vote = 'YES' | 'NO';
export type ScheduleTab = 'UPCOMING' | 'DONE';

export const PAGE_SIZE = 20;

export interface ScheduleItem {
  id: number;
  title: string;
  startAt: string;
  endAt: string;
  practiceRoomName: string | null;
  votingEnabled: boolean;
  voteDeadline: string | null;
  capacity: number | null;
  confirmedCount: number;
  myStatus: MyStatus;
  myVote: Vote | null;
}

export interface SchedulePage {
  items: ScheduleItem[];
  page: number;
  size: number;
  totalCount: number;
}

export interface SchedulePracticeRoom {
  id: number;
  name: string;
  address: string | null;
  password: string | null;
  rentalFee: number | null;
  memo: string | null;
  deleted: boolean;
}

export interface ScheduleDetail {
  id: number;
  teamId: number;
  type: 'PRACTICE';
  title: string;
  startAt: string;
  durationMinutes: number;
  endAt: string;
  status: 'UPCOMING' | 'DONE';
  practiceRoom: SchedulePracticeRoom | null;
  memo: string | null;
  votingEnabled: boolean;
  voteDeadline: string | null;
  votingClosed: boolean;
  capacity: number | null;
  confirmedCount: number;
  requiredCount: number;
  myStatus: MyStatus;
  myVote: Vote | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoteReceipt {
  requestId: number;
  status: 'PENDING';
}

export interface VoteResult {
  requestId: number;
  scheduleId: number;
  choice: Vote;
  status: 'PENDING' | 'CONFIRMED' | 'FULL' | 'INVALID';
  reason: 'SCHEDULE_NOT_FOUND' | 'NOT_VOTING_SCHEDULE' | 'VOTING_CLOSED' | 'NOT_OPTIONAL_PARTICIPANT' | null;
  arrivedAt: string;
  processedAt: string | null;
}

/** 팀의 일정 목록(예정, 완료 모두)을 가리키는 키 */
export const schedulesKey = (teamId: number) => ['teams', teamId, 'schedules'] as const;
export const scheduleKey = (scheduleId: number) => ['schedules', scheduleId] as const;

/** 목록: 20개씩. 받은 개수가 전체 개수보다 적으면 다음 쪽이 있다 */
export const schedulesQuery = (teamId: number, status: ScheduleTab) =>
  infiniteQueryOptions({
    queryKey: [...schedulesKey(teamId), status],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<SchedulePage>(`/api/teams/${teamId}/schedules?status=${status}&page=${pageParam}&size=${PAGE_SIZE}`),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length > 0 && loaded < last.totalCount ? pages.length : undefined;
    },
  });

export const scheduleQuery = (scheduleId: number) =>
  queryOptions({
    queryKey: scheduleKey(scheduleId),
    queryFn: () => api<ScheduleDetail>(`/api/schedules/${scheduleId}`),
  });

export const deleteSchedule = (scheduleId: number) => api<void>(`/api/schedules/${scheduleId}`, { method: 'DELETE' });

export const postVote = (scheduleId: number, choice: Vote) =>
  api<VoteReceipt>(`/api/schedules/${scheduleId}/votes`, { method: 'POST', body: { choice } });

export const getVoteResult = (requestId: number) => api<VoteResult>(`/api/vote-requests/${requestId}`);

export interface ScheduleInput {
  title: string;
  startAt: string;
  durationMinutes: number;
  practiceRoomId: number | null;
  memo: string | null;
  voteDeadline: string | null;
  capacity: number | null;
}

export const createSchedule = (
  teamId: number,
  input: ScheduleInput & { votingEnabled: boolean; requiredAccountIds: number[] },
) => api<ScheduleDetail>(`/api/teams/${teamId}/schedules`, { method: 'POST', body: input });

export const updateSchedule = (scheduleId: number, input: ScheduleInput) =>
  api<ScheduleDetail>(`/api/schedules/${scheduleId}`, { method: 'PUT', body: input });

export interface RoomInput {
  name: string;
  address: string | null;
  password: string | null;
  rentalFee: number | null;
  memo: string | null;
}

export const createRoom = (teamId: number, input: RoomInput) =>
  api<{ id: number; name: string }>(`/api/teams/${teamId}/practice-rooms`, { method: 'POST', body: input });

/** 참여자 목록의 한 행. 03_Schedule_spec.md의 참여자 목록 API */
export interface Participant {
  accountId: number;
  name: string;
  generation: number | null;
  status: MyStatus;
  vote: Vote | null;
}

export const participantsKey = (scheduleId: number) => ['schedules', scheduleId, 'participants'] as const;

export const participantsQuery = (scheduleId: number) =>
  queryOptions({
    queryKey: participantsKey(scheduleId),
    queryFn: () => api<Participant[]>(`/api/schedules/${scheduleId}/participants`),
  });

export const changeParticipantStatus = (scheduleId: number, accountId: number, status: MyStatus) =>
  api<Participant>(`/api/schedules/${scheduleId}/participants/${accountId}`, { method: 'PATCH', body: { status } });
