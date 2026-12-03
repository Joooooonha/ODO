import { queryOptions } from '@tanstack/react-query';
import { api } from '../api/http';
import type { RoomInput } from '../schedule/scheduleApi';

/** 연습실 상세. 03_Schedule_spec.md의 연습실 상세 API */
export interface RoomDetail {
  id: number;
  teamId: number;
  name: string;
  address: string | null;
  password: string | null;
  rentalFee: number | null;
  memo: string | null;
  createdAt: string;
  updatedAt: string;
}

export const roomKey = (roomId: number) => ['practice-rooms', roomId] as const;

export const roomQuery = (roomId: number) =>
  queryOptions({ queryKey: roomKey(roomId), queryFn: () => api<RoomDetail>(`/api/practice-rooms/${roomId}`) });

export const updateRoom = (roomId: number, input: RoomInput) =>
  api<RoomDetail>(`/api/practice-rooms/${roomId}`, { method: 'PUT', body: input });

export const deleteRoom = (roomId: number) => api<void>(`/api/practice-rooms/${roomId}`, { method: 'DELETE' });
