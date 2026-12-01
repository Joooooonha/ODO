import { setupServer } from 'msw/node';

/** 테스트에서 API를 흉내 내는 서버. 테스트마다 server.use(...)로 응답을 정한다 */
export const server = setupServer();
