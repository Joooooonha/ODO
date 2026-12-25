/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// 앱 로그인에 필요한 플러그인과 네이티브 설정(15_MobileApp_spec.md "로그인 창과 앱으로 돌아오기", "앱의 토큰 보관").

const ROOT = resolve(import.meta.dirname, '../..');
const SCHEME = 'site.odostudio.app';
const STORAGE_PLUGIN = '@aparajita/capacitor-secure-storage';

const PLUGINS = [
  {
    name: STORAGE_PLUGIN,
    version: '8.0.1',
    gradle: 'aparajita-capacitor-secure-storage',
    spm: 'AparajitaCapacitorSecureStorage',
  },
  { name: '@capacitor/browser', version: '8.0.6', gradle: 'capacitor-browser', spm: 'CapacitorBrowser' },
  { name: '@capacitor/app', version: '8.1.3', gradle: 'capacitor-app', spm: 'CapacitorApp' },
];

function read(file: string) {
  const path = resolve(ROOT, file);
  if (!existsSync(path)) throw new Error(`${file} 파일이 없다`);
  return readFileSync(path, 'utf8');
}

function readXml(file: string) {
  const doc = new DOMParser().parseFromString(read(file), 'application/xml');
  expect(doc.querySelector('parsererror'), `${file}을 XML로 읽을 수 없다`).toBeNull();
  return doc;
}

const filesUnder = (folder: string) =>
  readdirSync(resolve(ROOT, folder), { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'));

describe('플러그인', () => {
  it('세 플러그인의 버전을 정확히 고정한다', () => {
    const { dependencies } = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
    for (const { name, version } of PLUGINS) expect(dependencies[name], name).toBe(version);
  });

  it('cap sync 결과에 세 플러그인이 있다', () => {
    const gradle = read('android/app/capacitor.build.gradle');
    const swiftPackage = read('ios/App/CapApp-SPM/Package.swift');
    for (const plugin of PLUGINS) {
      expect(gradle).toContain(`project(':${plugin.gradle}')`);
      expect(swiftPackage).toContain(`.product(name: "${plugin.spm}", package: "${plugin.spm}")`);
    }
  });
});

describe('Android 설정', () => {
  const MANIFEST = 'android/app/src/main/AndroidManifest.xml';

  it('MainActivity가 site.odostudio.app://login을 받는다', () => {
    const activities = [...readXml(MANIFEST).querySelectorAll('activity')];
    const main = activities.find((el) => el.getAttribute('android:name')?.endsWith('.MainActivity'));
    const receives = [...(main?.querySelectorAll('intent-filter') ?? [])].some((filter) => {
      const values = (tag: string, attribute: string) =>
        [...filter.querySelectorAll(tag)].map((el) => el.getAttribute(attribute));
      const categories = values('category', 'android:name');
      return (
        values('action', 'android:name').includes('android.intent.action.VIEW') &&
        categories.includes('android.intent.category.DEFAULT') &&
        categories.includes('android.intent.category.BROWSABLE') &&
        values('data', 'android:scheme').includes(SCHEME) &&
        values('data', 'android:host').includes('login')
      );
    });
    expect(receives, '조건을 모두 갖춘 intent-filter가 없다').toBe(true);
  });

  it('클라우드 백업과 기기 간 이전에서 앱 데이터를 모두 제외한다', () => {
    const rules = readXml(MANIFEST).querySelector('application')?.getAttribute('android:dataExtractionRules');
    expect(rules).toMatch(/^@xml\/\w+$/);
    const doc = readXml(`android/app/src/main/res/xml/${rules!.replace('@xml/', '')}.xml`);
    for (const section of ['cloud-backup', 'device-transfer']) {
      const element = doc.querySelector(section);
      expect(element, section).not.toBeNull();
      const excluded = [...element!.querySelectorAll('exclude[path="."]')].map((el) => el.getAttribute('domain'));
      expect(excluded, section).toEqual(expect.arrayContaining(['root', 'file', 'database', 'sharedpref', 'external']));
      expect(element!.querySelector('include'), section).toBeNull();
    }
  });
});

describe('iOS 설정', () => {
  const APP = 'ios/App/App';
  const swiftFiles = () => filesUnder(APP).filter((file) => file.endsWith('.swift'));
  const swiftSource = () =>
    swiftFiles()
      .map((file) => read(`${APP}/${file}`))
      .join('\n');

  // 창이 돌아오는 주소를 직접 받는다. 등록하면 다른 경로로도 앱이 열린다
  it('Info.plist에 주소 형식을 등록하지 않는다', () => {
    expect(read(`${APP}/Info.plist`)).not.toContain('CFBundleURLTypes');
  });

  it('첫 화면이 로그인 창 플러그인을 등록하는 우리 화면이다', () => {
    const root = /rootViewController\s*=\s*(\w+)\(/.exec(read(`${APP}/SceneDelegate.swift`))?.[1];
    expect(root).toBeDefined();
    expect(root).not.toBe('CAPBridgeViewController');

    const declaration = new RegExp(`class\\s+${root}\\s*:\\s*CAPBridgeViewController\\b`);
    const file = swiftFiles().find((name) => declaration.test(read(`${APP}/${name}`)));
    expect(file, `${root}: CAPBridgeViewController를 상속한 클래스가 없다`).toBeDefined();
    expect(read(`${APP}/${file}`)).toMatch(/func\s+capacitorDidLoad\s*\(\s*\)[^}]*registerPluginInstance\s*\(/);
  });

  it('LoginWindow 플러그인은 브라우저의 로그인 상태를 쓰는 ASWebAuthenticationSession이다', () => {
    const source = swiftSource();
    expect(source).toMatch(/jsName\b[^=\n]*=\s*"LoginWindow"/);
    expect(source).toContain('ASWebAuthenticationSession');
    expect(source).not.toMatch(/prefersEphemeralWebBrowserSession\s*=\s*true/);
  });

  it('모든 Swift 파일이 앱 빌드에 들어간다', () => {
    const project = read('ios/App/App.xcodeproj/project.pbxproj');
    const sources = /Begin PBXSourcesBuildPhase section([\s\S]*?)End PBXSourcesBuildPhase section/.exec(project)?.[1];
    for (const file of swiftFiles()) expect(sources).toContain(`/* ${file.split('/').pop()} in Sources */`);
  });
});

describe('앱 전용 코드를 두는 곳', () => {
  const sources = () =>
    filesUnder('src')
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file) && !file.startsWith('test/'))
      .map((file) => ({ file, code: read(`src/${file}`) }));
  const filesWith = (pattern: RegExp) =>
    sources()
      .filter(({ code }) => pattern.test(code))
      .map(({ file }) => file);

  it('저장 플러그인은 platform/의 파일 하나에서만 부른다', () => {
    const files = filesWith(new RegExp(STORAGE_PLUGIN));
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^platform\//);
  });

  it('Capacitor는 platform/에서만 import한다', () => {
    const files = filesWith(/(?:\bfrom|\bimport)\s*\(?\s*['"]@(?:aparajita\/)?capacitor/);
    expect(files.filter((file) => !file.startsWith('platform/'))).toEqual([]);
  });

  // 새 코드가 fetch('/api/…')처럼 경로만 넘기면 앱에서만 동작하지 않는다
  it('fetch는 정한 파일에서만 부른다', () => {
    const allowed = ['api/http.ts', 'auth/session.ts', 'auth/appAuth.ts', 'notification/notificationStream.ts'];
    expect(filesWith(/(?<![\w$])fetch\(/).filter((file) => !allowed.includes(file))).toEqual([]);
  });
});
