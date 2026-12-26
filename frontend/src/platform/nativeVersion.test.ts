/// <reference types="node" />
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

// 빌드 번호와 오래된 WebView 안내의 네이티브 설정(15_MobileApp_spec.md "오래된 앱 버전", "앱 화면을 열지 못할 때")

const ROOT = resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(resolve(ROOT, file), 'utf8');

/** 이름이 pattern의 첫 번째 묶음과 맞는 값 전부 */
const values = (file: string, pattern: RegExp) => [...read(file).matchAll(pattern)].map((match) => match[1]!);

describe('빌드 번호', () => {
  const gradle = 'android/app/build.gradle';
  const project = 'ios/App/App.xcodeproj/project.pbxproj';

  // 서버는 두 플랫폼의 빌드 번호를 같은 뜻으로 읽는다. 한쪽만 올리고 스토어에 올리는 실수를 막는다
  it('안드로이드와 아이폰이 같은 번호와 같은 버전 이름을 쓴다', () => {
    const [versionCode, ...moreCodes] = values(gradle, /^\s*versionCode\s*=?\s*(\d+)\s*$/gm);
    const [versionName, ...moreNames] = values(gradle, /^\s*versionName\s*=?\s*"([^"]+)"\s*$/gm);
    expect([...moreCodes, ...moreNames]).toEqual([]);
    expect(Number(versionCode)).toBeGreaterThanOrEqual(1);
    expect(versionName).toMatch(/^\d+(\.\d+){1,2}$/);

    const builds = values(project, /^\s*CURRENT_PROJECT_VERSION\s*=\s*"?([^";]*)"?;/gm);
    const names = values(project, /^\s*MARKETING_VERSION\s*=\s*"?([^";]*)"?;/gm);
    expect([...new Set(builds)]).toEqual([versionCode]);
    expect([...new Set(names)]).toEqual([versionName]);
  });

  // 숫자를 직접 적으면 위에서 확인한 값이 앱에 쓰이지 않는다
  it('아이폰 앱은 프로젝트에 적은 번호를 그대로 쓴다', () => {
    const doc = new DOMParser().parseFromString(read('ios/App/App/Info.plist'), 'application/xml');
    const value = (name: string) =>
      [...doc.querySelectorAll('key')].find((key) => key.textContent === name)?.nextElementSibling?.textContent;
    expect(value('CFBundleVersion')).toBe('$(CURRENT_PROJECT_VERSION)');
    expect(value('CFBundleShortVersionString')).toBe('$(MARKETING_VERSION)');
  });
});

describe('오래된 WebView', () => {
  async function screenTargetChrome() {
    const script = `
      import { resolveConfig } from 'vite';
      const config = await resolveConfig({ mode: 'app', logLevel: 'silent' }, 'build', 'production', 'production');
      process.stdout.write(JSON.stringify([config.build.target].flat()));
    `;
    const env = { ...process.env, NODE_ENV: 'production' };
    const args = ['--input-type=module', '-e', script];
    const { stdout } = await promisify(execFile)(process.execPath, args, { cwd: ROOT, env });
    const targets = JSON.parse(stdout) as string[];
    const chrome = targets.map((target) => /^chrome(\d+)/.exec(target)?.[1]).find(Boolean);
    expect(chrome, `빌드 목표에 Chrome이 없다: ${targets.join(', ')}`).toBeTruthy();
    return Number(chrome);
  }

  it('화면을 그릴 수 있는 최소 WebView 버전이 화면 빌드의 목표보다 낮지 않다', async () => {
    const path = resolve(ROOT, 'capacitor.config.ts');
    const { default: config } = (await import(/* @vite-ignore */ path)) as {
      default: { android?: { minWebViewVersion?: number } };
    };
    expect(config.android?.minWebViewVersion ?? 0).toBeGreaterThanOrEqual(await screenTargetChrome());
  });

  // 안내 페이지에는 뒤로 가기를 받는 화면 코드가 없다. 앱을 끝내지 않고 홈 화면으로 내보낸다
  it('안내 페이지에서 뒤로 가기를 누르면 앱을 나가도록 MainActivity가 받는다', () => {
    const file = 'android/app/src/main/java/site/odostudio/app/MainActivity.java';
    const code = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).toMatch(/\bnew OnBackPressedCallback\(false\)/);
    expect(code).toMatch(/\bmoveTaskToBack\(true\)/);
    expect(code).toMatch(/\bsetEnabled\([^;]*getErrorUrl\(\)/);
  });
});
