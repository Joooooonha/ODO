/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { serverUrl } from './serverUrl';

// 15_MobileApp_spec.md "웹과 앱의 코드 나누기": 웹은 지금 출처를, 앱은 운영 서버를 부른다

const APP_SERVER = 'https://odostudio.site';
const useApp = () => vi.stubGlobal('__NATIVE_APP__', true);

describe('서버 주소', () => {
  it('웹에서는 지금 출처에 경로를 붙인다', () => {
    expect(serverUrl('/api/me')).toBe(`${window.location.origin}/api/me`);
  });

  it('앱에서는 운영 서버 주소에 경로를 붙인다', () => {
    useApp();
    expect(serverUrl('/api/me')).toBe(`${APP_SERVER}/api/me`);
  });

  it('앱에서도 쿼리와 이미 인코딩한 글자를 그대로 둔다', () => {
    useApp();
    expect(serverUrl('/api/notifications?cursor=10')).toBe(`${APP_SERVER}/api/notifications?cursor=10`);
    expect(serverUrl('/api/invites/a%2Fb')).toBe(`${APP_SERVER}/api/invites/a%2Fb`);
  });

  it('모듈을 불러온 때가 아니라 부를 때의 __NATIVE_APP__을 본다', () => {
    const web = `${window.location.origin}/api/me`;
    expect(serverUrl('/api/me')).toBe(web);
    useApp();
    expect(serverUrl('/api/me')).toBe(`${APP_SERVER}/api/me`);
    vi.unstubAllGlobals();
    expect(serverUrl('/api/me')).toBe(web);
  });
});

describe('주소를 만드는 곳', () => {
  // 앱의 location.origin은 앱 안의 화면 주소라, 이것으로 주소를 만들면 앱이 서버 대신 자기 자신에게 요청을 보낸다
  it('serverUrl.ts 말고는 location.origin을 쓰지 않는다', () => {
    const src = resolve(import.meta.dirname, '..');
    const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file) && !file.startsWith('test/'));
    expect(sources).toContain('api/http.ts');

    const offending = sources.filter(
      (file) =>
        file !== 'platform/serverUrl.ts' && readFileSync(resolve(src, file), 'utf8').includes('location.origin'),
    );
    expect(offending).toEqual([]);
  });
});
