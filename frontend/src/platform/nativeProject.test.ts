/// <reference types="node" />
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

// Capacitor가 만들고 저장소에 커밋하는 설정 파일을 확인한다(15_MobileApp_spec.md "앱 방식", "정한 것과 미정 사항").

const ROOT = resolve(import.meta.dirname, '../..');
const APP_ID = 'site.odostudio.app';

function pathOf(file: string) {
  const path = resolve(ROOT, file);
  if (!existsSync(path)) throw new Error(`${file} 파일이 없다`);
  return path;
}

const read = (file: string) => readFileSync(pathOf(file), 'utf8');

function readXml(file: string) {
  const doc = new DOMParser().parseFromString(read(file), 'application/xml');
  expect(doc.querySelector('parsererror'), `${file}을 XML로 읽을 수 없다`).toBeNull();
  return doc;
}

type CapacitorConfig = {
  appId?: string;
  appName?: string;
  webDir?: string;
  server?: {
    url?: string;
    allowNavigation?: string[];
    cleartext?: boolean;
    hostname?: string;
    iosScheme?: string;
    androidScheme?: string;
  };
  plugins?: { CapacitorHttp?: { enabled?: boolean } };
  android?: { webContentsDebuggingEnabled?: boolean };
  ios?: { webContentsDebuggingEnabled?: boolean };
};

// 파일이 없어도 타입 검사와 다른 테스트가 돌도록 경로를 계산해 불러온다
async function capacitorConfig() {
  const path = pathOf('capacitor.config.ts');
  const module = (await import(/* @vite-ignore */ path)) as { default: CapacitorConfig };
  return module.default;
}

describe('Capacitor 설정', () => {
  it('앱 식별자와 이름, 화면 파일 폴더가 정한 값이다', async () => {
    const config = await capacitorConfig();
    expect(config.appId).toBe(APP_ID);
    expect(config.appName).toBe('ODO');
    expect(config.webDir).toBe('dist-app');
  });

  it('운영 웹을 띄우지 않고 앱에 넣은 화면을 보여 준다', async () => {
    const { server } = await capacitorConfig();
    expect(server?.url).toBeUndefined();
    expect(server?.allowNavigation ?? []).toEqual([]);
    expect(server?.cleartext).not.toBe(true);
  });

  // 서버 CORS에 허용하는 출처는 capacitor://localhost와 https://localhost다
  it('화면의 출처를 기본값에서 바꾸지 않는다', async () => {
    const { server } = await capacitorConfig();
    expect([undefined, 'localhost']).toContain(server?.hostname);
    expect([undefined, 'capacitor']).toContain(server?.iosScheme);
    expect([undefined, 'https']).toContain(server?.androidScheme);
  });

  // fetch를 바꿔치기해 알림의 실시간 연결이 끊길 수 있다
  it('CapacitorHttp를 켜지 않는다', async () => {
    const { plugins } = await capacitorConfig();
    expect(plugins?.CapacitorHttp?.enabled).not.toBe(true);
  });

  it('배포하는 앱에 WebView 디버깅을 강제로 켜지 않는다', async () => {
    const { android, ios } = await capacitorConfig();
    expect(android?.webContentsDebuggingEnabled).not.toBe(true);
    expect(ios?.webContentsDebuggingEnabled).not.toBe(true);
  });

  it('Capacitor 패키지는 모두 같은 8 버전으로 고정한다', () => {
    const json = JSON.parse(read('package.json')) as Record<string, Record<string, string> | undefined>;
    const all: Record<string, string> = { ...json.dependencies, ...json.devDependencies };
    const versions = ['core', 'cli', 'android', 'ios'].map((name) => all[`@capacitor/${name}`]);
    expect(versions[0]).toMatch(/^8\.\d+\.\d+$/);
    expect(versions).toEqual(Array(4).fill(versions[0]));
  });
});

describe('Android 프로젝트', () => {
  const MANIFEST = 'android/app/src/main/AndroidManifest.xml';

  it('패키지 이름은 site.odostudio.app이다', () => {
    const gradle = read('android/app/build.gradle');
    for (const key of ['applicationId', 'namespace']) {
      const value = new RegExp(`^\\s*${key}\\s*=?\\s*["']([^"']*)["']`, 'm').exec(gradle)?.[1];
      expect(value, key).toBe(APP_ID);
    }
  });

  it('Android 7.0(API 24) 이상에 설치한다', () => {
    const minSdk = /^\s*minSdkVersion\s*=\s*(\d+)/m.exec(read('android/variables.gradle'))?.[1];
    expect(Number(minSdk)).toBeGreaterThanOrEqual(24);
  });

  it('화면을 세로로 고정한다', () => {
    const activities = [...readXml(MANIFEST).querySelectorAll('activity')];
    const main = activities.find((el) => el.getAttribute('android:name')?.endsWith('.MainActivity'));
    expect(main?.getAttribute('android:screenOrientation')).toBe('portrait');
  });

  // 로그인 정보가 클라우드 백업으로 나가지 않고, 암호화하지 않은 통신을 하지 않는다
  it('백업과 평문 통신을 허용하지 않는다', () => {
    const application = readXml(MANIFEST).querySelector('application');
    expect(application?.getAttribute('android:allowBackup')).toBe('false');
    expect(application?.getAttribute('android:usesCleartextTraffic')).not.toBe('true');
  });

  // title_activity_main은 홈 화면의 아이콘 아래에 보이는 이름이다
  it('앱 이름은 ODO다', () => {
    const strings = readXml('android/app/src/main/res/values/strings.xml');
    for (const name of ['app_name', 'title_activity_main']) {
      expect(strings.querySelector(`string[name="${name}"]`)?.textContent, name).toBe('ODO');
    }
  });
});

describe('iOS 프로젝트', () => {
  // 빌드 구성(Debug, Release)마다 적힌 값을 모두 모은다
  function buildSettings(key: string) {
    const project = read('ios/App/App.xcodeproj/project.pbxproj');
    const lines = project.matchAll(new RegExp(`^\\s*${key}\\s*=\\s*"?([^";]*)"?;`, 'gm'));
    const values = [...lines].map((match) => match[1]!);
    expect(values.length, `${key}가 없다`).toBeGreaterThan(0);
    return values;
  }

  // plist는 <key> 바로 다음 요소가 그 값이다
  function infoPlist() {
    const doc = readXml('ios/App/App/Info.plist');
    const keys = [...doc.querySelectorAll('key')];
    const top = (name: string) =>
      keys.find((el) => el.textContent === name && el.parentElement?.parentElement === doc.documentElement)
        ?.nextElementSibling;
    return { keys, top };
  }

  // 화면 빌드가 목표로 하는 iOS 버전. [major, minor]
  async function screenTargetIos() {
    const script = `
      import { resolveConfig } from 'vite';
      const config = await resolveConfig({ mode: 'app', logLevel: 'silent' }, 'build', 'production', 'production');
      process.stdout.write(JSON.stringify([config.build.target].flat()));
    `;
    const env = { ...process.env, NODE_ENV: 'production' };
    const args = ['--input-type=module', '-e', script];
    const { stdout } = await promisify(execFile)(process.execPath, args, { cwd: ROOT, env });
    const targets = JSON.parse(stdout) as string[];
    const ios = targets.map((target) => /^ios(\d+)(?:\.(\d+))?$/.exec(target)).find((match) => match);
    expect(ios, `빌드 목표에 iOS가 없다: ${targets.join(', ')}`).toBeTruthy();
    return [Number(ios![1]), Number(ios![2] ?? 0)] as const;
  }

  it('bundle ID는 site.odostudio.app이다', () => {
    for (const value of buildSettings('PRODUCT_BUNDLE_IDENTIFIER')) expect(value).toBe(APP_ID);
  });

  it('아이폰만 지원한다', () => {
    for (const value of buildSettings('TARGETED_DEVICE_FAMILY')) expect(value).toBe('1');
  });

  it('설치할 수 있는 최소 iOS가 화면 빌드의 목표보다 낮지 않다', async () => {
    const versions = buildSettings('IPHONEOS_DEPLOYMENT_TARGET');
    const [major, minor] = await screenTargetIos();
    for (const version of versions) {
      const [appMajor, appMinor = 0] = version.split('.').map(Number);
      const enough = appMajor! > major || (appMajor === major && appMinor >= minor);
      expect(enough, `앱 최소 iOS ${version} < 화면 빌드 목표 ${major}.${minor}`).toBe(true);
    }
  });

  it('화면을 세로로 고정한다', () => {
    const orientations = infoPlist().top('UISupportedInterfaceOrientations');
    expect([...(orientations?.children ?? [])].map((el) => el.textContent)).toEqual(['UIInterfaceOrientationPortrait']);
  });

  // 개발 지역이 ko여야 사진 선택 창 같은 시스템 화면이 한국어로 나온다
  it('앱 이름은 ODO이고 개발 지역은 ko다', () => {
    const { top } = infoPlist();
    expect(top('CFBundleDisplayName')?.textContent).toBe('ODO');
    expect(top('CFBundleDevelopmentRegion')?.textContent).toBe('ko');
  });

  it('암호화하지 않은 통신을 허용하지 않는다', () => {
    const allowed = infoPlist().keys.filter(
      (el) => el.textContent?.startsWith('NSAllowsArbitraryLoads') && el.nextElementSibling?.tagName === 'true',
    );
    expect(allowed.map((el) => el.textContent)).toEqual([]);
  });
});
