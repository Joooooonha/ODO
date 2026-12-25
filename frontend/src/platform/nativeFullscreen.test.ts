/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// 영상 전체 화면과 촬영에 필요한 네이티브 설정(15_MobileApp_spec.md "작업 6").
// 네이티브 코드는 여기서 실행할 수 없어 있는지만 확인한다. 동작은 기기에서 확인한다.

const ROOT = resolve(import.meta.dirname, '../..');
const JAVA = 'android/app/src/main/java/site/odostudio/app';

function read(file: string) {
  const path = resolve(ROOT, file);
  if (!existsSync(path)) throw new Error(`${file} 파일이 없다`);
  return readFileSync(path, 'utf8');
}

const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

describe('Android의 영상 전체 화면', () => {
  // Capacitor의 클래스는 전체 화면을 받자마자 끝낸다. 이를 상속한 클래스를 찾는다
  function client() {
    const files = readdirSync(resolve(ROOT, JAVA)).map((name) => code(`${JAVA}/${name}`));
    const found = files.find((text) => /\bextends\s+BridgeWebChromeClient\b/.test(text));
    if (!found) throw new Error('BridgeWebChromeClient를 상속한 클래스가 없다');
    return { text: found, name: /\bclass\s+(\w+)\s+extends\s+BridgeWebChromeClient\b/.exec(found)?.[1] };
  }

  it('전체 화면을 직접 처리하는 클래스를 웹 화면에 등록한다', () => {
    const { text, name } = client();
    expect(text).toMatch(/\bvoid\s+onShowCustomView\s*\(/);
    expect(text).toMatch(/\bvoid\s+onHideCustomView\s*\(/);
    expect(text, 'Capacitor의 처리를 부르면 바로 끝난다').not.toMatch(/\bsuper\s*\.\s*onShowCustomView\b/);
    const activity = code(`${JAVA}/MainActivity.java`);
    expect(activity).toMatch(new RegExp(`\\bnew\\s+${name}\\s*\\(`));
    expect(activity).toMatch(/\.\s*setWebChromeClient\s*\(/);
  });

  // SENSOR는 휴대폰에서 자동 회전을 꺼도 돈다
  it('전체 화면에서는 휴대폰의 회전 설정을 따르고, 끝나면 세로로 돌아온다', () => {
    const { text } = client();
    const values = [...text.matchAll(/\bSCREEN_ORIENTATION_(\w+)/g)].map((match) => match[1]);
    expect(values.filter((value) => value !== 'PORTRAIT')).toEqual([expect.stringMatching(/^(FULL_)?USER$/)]);
    expect(values).toContain('PORTRAIT');
  });

  it('재생하기 전에 WebView의 기본 그림을 보이지 않는다', () => {
    const body = /\bBitmap\s+getDefaultVideoPoster\s*\(\s*\)\s*\{([^}]*)\}/.exec(client().text)?.[1];
    expect(body, 'getDefaultVideoPoster가 없다').toBeDefined();
    expect(body, 'null이면 기본 그림이 보인다').not.toMatch(/\breturn\s+null\b|\bsuper\b/);
  });

  // 빠지면 돌릴 때마다 화면을 새로 만들어 재생하던 영상과 쓰던 내용이 사라진다
  it('가로로 돌려도 화면을 새로 만들지 않는다', () => {
    const doc = new DOMParser().parseFromString(read('android/app/src/main/AndroidManifest.xml'), 'application/xml');
    const main = [...doc.querySelectorAll('activity')].find((element) =>
      element.getAttribute('android:name')?.endsWith('.MainActivity'),
    );
    const changes = main?.getAttribute('android:configChanges')?.split('|') ?? [];
    expect(changes).toEqual(
      expect.arrayContaining(['orientation', 'screenSize', 'smallestScreenSize', 'screenLayout']),
    );
  });
});

describe('아이폰의 영상 전체 화면', () => {
  // 웹 방식으로 열면 앱 내부 주소가 적힌 안내가 뜬다
  it('웹 방식 대신 iOS 기본 플레이어로 연다', () => {
    const text = code('ios/App/App/AppViewController.swift');
    expect(text).toMatch(/\boverride\s+func\s+webViewConfiguration\s*\(\s*for\b/);
    expect(text, 'Capacitor의 다른 설정은 그대로 쓴다').toMatch(/\bsuper\s*\.\s*webViewConfiguration\s*\(/);
    expect(text).toMatch(/\bisElementFullscreenEnabled\s*=\s*false\b/);
  });

  it('앱의 창은 세로로 두고, 다른 창(기본 플레이어)은 가로를 허용한다', () => {
    const text = code('ios/App/App/AppDelegate.swift');
    const body = /\bsupportedInterfaceOrientationsFor\s+window\b[^{]*\{([^}]*)\}/.exec(text)?.[1];
    expect(body, 'supportedInterfaceOrientationsFor가 없다').toBeDefined();
    expect(body).toMatch(/\bAppViewController\b/);
    expect(body).toMatch(/\.portrait\b/);
    expect(body).toMatch(/\.(allButUpsideDown|landscape|all)\b/);
  });
});

describe('아이폰의 촬영', () => {
  // 이유가 없으면 "촬영"을 누르는 순간 iOS가 앱을 끈다
  it.each(['NSCameraUsageDescription', 'NSMicrophoneUsageDescription'])('%s가 한국어로 있다', (name) => {
    const doc = new DOMParser().parseFromString(read('ios/App/App/Info.plist'), 'application/xml');
    const key = [...doc.querySelectorAll('key')].find((element) => element.textContent === name);
    expect(key?.nextElementSibling?.textContent ?? '없음', name).toMatch(/[가-힣]{2,}.*[가-힣]{2,}/);
  });
});
