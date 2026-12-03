import { openApp, refreshOk } from './openApp';
import { performanceServer } from './performanceApi';
import { roomServer, type RoomServerOptions } from './scheduleApi';
import { server } from './server';

/** 연습실 화면을 열고 화면이 준비될 때까지 기다린다. 팀은 7번(블랙홀), 내 역할은 myRole */
export async function openRoomScreen(
  path: string,
  options: { myRole?: 'LEADER' | 'MEMBER'; rooms?: RoomServerOptions; ready: () => Promise<unknown> },
) {
  server.use(refreshOk);
  const people = performanceServer({ myRole: options.myRole ?? 'LEADER' });
  const api = roomServer(options.rooms);
  const app = openApp(path);
  await options.ready();
  return { ...app, api, people };
}
