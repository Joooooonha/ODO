import { fireEvent, screen, within } from '@testing-library/react';
import { openApp, refreshOk } from './openApp';
import { performanceServer } from './performanceApi';
import {
  scheduleServer,
  scheduleWriteServer,
  type ScheduleServerOptions,
  type ScheduleWriteOptions,
} from './scheduleApi';
import { server } from './server';

// 일정 만들기와 수정 화면 테스트의 공통 도구. 기준 시각은 한국 시간 11월 27일(금) 14:00(Date만 가짜)

export async function openScheduleForm(
  path: string,
  options: { schedule?: ScheduleServerOptions; write?: ScheduleWriteOptions; ready: () => Promise<unknown> },
) {
  server.use(refreshOk);
  const people = performanceServer({ myRole: options.schedule?.myRole ?? 'LEADER' });
  const api = scheduleServer({ myRole: 'LEADER', ...options.schedule });
  const write = scheduleWriteServer(options.write);
  const app = openApp(path);
  await options.ready();
  return { ...app, api, write, people };
}

export const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
export const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });

/** 시와 분 고르기 칸 묶음(라벨이 묶음 이름) */
export function pickTime(group: string, hour: string, minute: string) {
  const box = screen.getByRole('group', { name: group });
  fireEvent.change(within(box).getByRole('combobox', { name: '시' }), { target: { value: hour } });
  fireEvent.change(within(box).getByRole('combobox', { name: '분' }), { target: { value: minute } });
}

/** 시작을 11월 28일(토) 오후 7:00으로 */
export function pickStart(date = '2026-11-28', hour = '19', minute = '00') {
  type('날짜', date);
  pickTime('시작', hour, minute);
}

export const timeOf = (group: string) => {
  const box = screen.getByRole('group', { name: group });
  return [
    (within(box).getByRole('combobox', { name: '시' }) as HTMLSelectElement).value,
    (within(box).getByRole('combobox', { name: '분' }) as HTMLSelectElement).value,
  ];
};
