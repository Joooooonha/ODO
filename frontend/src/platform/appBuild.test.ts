/// <reference types="node" />
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// 15_MobileApp_spec.md "웹과 앱의 코드 나누기": 같은 화면 코드를 웹(vite build)과 앱(vite build --mode app)으로 빌드한다.

const ROOT = resolve(import.meta.dirname, '../..');
const run = promisify(execFile);

// vitest가 넣은 환경 변수(NODE_ENV=test 등)가 빌드에 새지 않게 뺀다
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !/^(NODE_ENV$|MODE$|DEV$|PROD$|TEST$|BASE_URL$|VITEST|VITE_)/.test(key),
  ),
);

const node = (args: string[]) => run(process.execPath, args, { cwd: ROOT, env, maxBuffer: 10 * 1024 * 1024 });

// dist/와 dist-app/은 건드리지 않고 임시 폴더에 빌드한다
async function build(outDir: string, ...args: string[]) {
  await node(['node_modules/vite/bin/vite.js', 'build', ...args, '--outDir', outDir, '--emptyOutDir']);
}

type Resolved = { outDir: string; define: Record<string, unknown> };

// 설정 파일이 명령과 모드에 따라 내놓는 값을 읽는다
async function resolveViteConfig(command: 'build' | 'serve', mode?: string): Promise<Resolved> {
  const defaultMode = command === 'build' ? 'production' : 'development';
  const script = `
    import { resolveConfig } from 'vite';
    const config = await resolveConfig(
      { mode: ${JSON.stringify(mode)}, logLevel: 'silent' },
      ${JSON.stringify(command)}, ${JSON.stringify(defaultMode)}, ${JSON.stringify(defaultMode)},
    );
    process.stdout.write(JSON.stringify({ outDir: config.build.outDir, define: config.define }));
  `;
  const { stdout } = await node(['--input-type=module', '-e', script]);
  return JSON.parse(stdout) as Resolved;
}

const files = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' });

// 확장자가 맞는 산출물 가운데 내용에 pattern이 있는 것
function filesContaining(dir: string, extensions: RegExp, pattern: RegExp) {
  const targets = files(dir).filter((file) => extensions.test(file));
  expect(targets).toContain('index.html');
  return targets.filter((file) => pattern.test(readFileSync(join(dir, file), 'utf8')));
}

const indexHtml = (dir: string) =>
  new DOMParser().parseFromString(readFileSync(join(dir, 'index.html'), 'utf8'), 'text/html');

let webDir = '';
let appDir = '';

beforeAll(async () => {
  webDir = await mkdtemp(join(tmpdir(), 'odo-build-web-'));
  appDir = await mkdtemp(join(tmpdir(), 'odo-build-app-'));
  await Promise.all([build(webDir), build(appDir, '--mode', 'app')]);
}, 120_000);

afterAll(() => {
  for (const dir of [webDir, appDir]) if (dir) rmSync(dir, { recursive: true, force: true });
});

describe('웹 빌드', () => {
  it('서비스 워커와 설치 정보(PWA)가 그대로 들어간다', () => {
    for (const file of ['sw.js', 'registerSW.js', 'manifest.webmanifest']) {
      expect(existsSync(join(webDir, file)), file).toBe(true);
    }
    const html = indexHtml(webDir);
    expect(html.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe('/manifest.webmanifest');
    expect(html.querySelector('script[src="/registerSW.js"]')).not.toBeNull();
  });

  it('Capacitor 코드가 들어가지 않는다', () => {
    expect(filesContaining(webDir, /\.(js|html|css)$/, /capacitor/i)).toEqual([]);
  });

  // 웹은 화면을 연 출처를 그대로 부른다
  it('운영 서버 주소가 들어가지 않는다', () => {
    expect(filesContaining(webDir, /\.(js|html)$/, /https:\/\/odostudio\.site/)).toEqual([]);
  });
});

// 화면 파일이 이미 앱 안에 있고, 옛 화면이 캐시에 남으면 앱을 업데이트해도 바뀌지 않을 수 있다
describe('앱 빌드', () => {
  it('서비스 워커와 PWA 파일이 없다', () => {
    const pwaFiles = files(appDir).filter((file) =>
      /(^|\/)(sw\.js|registerSW\.js|workbox-[^/]*\.js|manifest\.webmanifest)$/.test(file),
    );
    expect(pwaFiles).toEqual([]);
    const html = indexHtml(appDir);
    expect(html.querySelector('link[rel="manifest"]')).toBeNull();
    expect(html.documentElement.outerHTML).not.toContain('registerSW');
    expect(filesContaining(appDir, /\.(js|html)$/, /serviceWorker/)).toEqual([]);
  });

  it('첫 화면이 부르는 스크립트와 파일이 모두 빌드 결과 안에 있다', () => {
    const html = indexHtml(appDir);
    const scripts = [...html.querySelectorAll('script[src]')].map((el) => el.getAttribute('src')!);
    const links = [...html.querySelectorAll('link[href]')].map((el) => el.getAttribute('href')!);
    expect(scripts.length).toBeGreaterThan(0);
    for (const url of [...scripts, ...links]) {
      // http:, https:, data: 같은 주소와 //로 시작하는 주소가 아니어야 한다
      expect(url).not.toMatch(/^([a-z][a-z0-9+.-]*:|\/\/)/i);
      expect(existsSync(join(appDir, url.split(/[?#]/)[0]!)), url).toBe(true);
    }
  });

  it('스크립트에 운영 서버 주소(https://odostudio.site)가 들어간다', () => {
    const found = filesContaining(appDir, /\.(js|html)$/, /https:\/\/odostudio\.site/);
    expect(found.filter((file) => file.endsWith('.js'))).not.toEqual([]);
  });
});

describe('빌드 설정', () => {
  let web: Resolved;
  let dev: Resolved;
  let app: Resolved;

  beforeAll(async () => {
    [web, dev, app] = await Promise.all([
      resolveViteConfig('build'),
      resolveViteConfig('serve'),
      resolveViteConfig('build', 'app'),
    ]);
  }, 60_000);

  it('웹 빌드는 dist/에 둔다', () => {
    expect(resolve(ROOT, web.outDir)).toBe(join(ROOT, 'dist'));
  });

  it('앱 빌드는 웹과 섞이지 않게 dist-app/에 둔다', () => {
    expect(resolve(ROOT, app.outDir)).toBe(join(ROOT, 'dist-app'));
  });

  it('웹 빌드와 개발 서버에는 __NATIVE_APP__이 false로 박힌다', () => {
    expect(web.define.__NATIVE_APP__).toBe('false');
    expect(dev.define.__NATIVE_APP__).toBe('false');
  });

  it('앱 빌드에는 __NATIVE_APP__이 true로 박히고, 부품 확인 화면은 빠진다', () => {
    expect(app.define.__NATIVE_APP__).toBe('true');
    expect(app.define.__COMPONENT_GALLERY__).toBe('false');
  });
});
