import { fireEvent, screen, within } from '@testing-library/react';
import { choose, confirm, openDial } from './dial';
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

const timeTrigger = (group: string) => within(screen.getByRole('group', { name: group })).getByRole('button');

/** 시각 칸(라벨이 묶음 이름)의 다이얼 시트를 열어 고르고 확인한다. hour는 0 ~ 23, minute은 두 자리 */
export function pickTime(group: string, hour: string, minute: string) {
  const sheet = openDial(timeTrigger(group), group);
  const value = Number(hour);
  choose(sheet, '오전과 오후', value < 12 ? '오전' : '오후');
  choose(sheet, '시', `${value % 12 || 12}시`);
  choose(sheet, '분', `${minute}분`);
  confirm(sheet);
}

export const durationTrigger = () => screen.getByRole('button', { name: /^연습 시간/ });

/** 연습 시간의 다이얼 시트를 열어 고르고 확인한다 */
export function pickDuration(minutes: number) {
  const sheet = openDial(durationTrigger(), '연습 시간');
  choose(sheet, '시간', `${Math.floor(minutes / 60)}시간`);
  choose(sheet, '분', minutes % 60 === 0 ? '00분' : '30분');
  confirm(sheet);
}

/** 시작을 11월 28일(토) 오후 7:00으로 */
export function pickStart(date = '2026-11-28', hour = '19', minute = '00') {
  type('날짜', date);
  pickTime('시작', hour, minute);
}

/** 시각 칸에 보이는 값을 [0 ~ 23의 시, 두 자리 분]으로. 고르기 전이면 ['', ''] */
export const timeOf = (group: string) => {
  const shown = /(오전|오후) (\d{1,2}):(\d{2})/.exec(timeTrigger(group).textContent ?? '');
  if (!shown) return ['', ''];
  const [, half, hour, minute] = shown;
  return [String((Number(hour) % 12) + (half === '오후' ? 12 : 0)), minute!];
};
