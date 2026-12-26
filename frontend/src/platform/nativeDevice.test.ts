/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// 기기 동작에 필요한 플러그인과 네이티브 설정(15_MobileApp_spec.md "화면별 구성").
// 외부 주소로 이동하지 않는 설정(server.allowNavigation)은 nativeProject.test.ts가 확인한다.

const ROOT = resolve(import.meta.dirname, '../..');
const RES = 'android/app/src/main/res';

function read(file: string) {
  const path = resolve(ROOT, file);
  if (!existsSync(path)) throw new Error(`${file} 파일이 없다`);
  return readFileSync(path, 'utf8');
}

describe('키보드 플러그인', () => {
  it('버전을 정확히 고정한다', () => {
    const { dependencies } = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
    expect(dependencies['@capacitor/keyboard']).toBe('8.0.7');
  });

  it('cap sync 결과에 있다', () => {
    expect(read('android/capacitor.settings.gradle')).toContain("include ':capacitor-keyboard'");
    expect(read('android/app/capacitor.build.gradle')).toContain("project(':capacitor-keyboard')");
    expect(read('ios/App/CapApp-SPM/Package.swift')).toContain(
      '.product(name: "CapacitorKeyboard", package: "CapacitorKeyboard")',
    );
  });
});

type CapacitorConfig = {
  backgroundColor?: string;
  ios?: { backgroundColor?: string };
  android?: { backgroundColor?: string };
  plugins?: {
    Keyboard?: { resize?: string; resizeOnFullScreen?: boolean; autoBackdropColor?: string };
    SystemBars?: { insetsHandling?: string; style?: string };
    App?: { disableBackButtonHandler?: boolean };
  };
};

describe('Capacitor 설정', () => {
  it('키보드, 안전 영역, 뒤로 가기의 기본 동작을 바꾸지 않는다', async () => {
    const path = resolve(ROOT, 'capacitor.config.ts');
    const { default: config } = (await import(/* @vite-ignore */ path)) as { default: CapacitorConfig };
    expect([undefined, 'native']).toContain(config.plugins?.Keyboard?.resize);
    expect(config.plugins?.Keyboard?.resizeOnFullScreen).not.toBe(true);
    expect([undefined, 'css']).toContain(config.plugins?.SystemBars?.insetsHandling);
    expect(config.plugins?.App?.disableBackButtonHandler).not.toBe(true);
  });
});

describe('상태 표시줄', () => {
  // 화면을 열지 못했을 때의 안내 페이지에서는 글자색을 정하는 화면 코드가 돌지 않는다
  it('화면 코드가 정하기 전에도 휴대폰의 다크 모드와 관계없이 어두운 글자다', async () => {
    const path = resolve(ROOT, 'capacitor.config.ts');
    const { default: config } = (await import(/* @vite-ignore */ path)) as { default: CapacitorConfig };
    expect(config.plugins?.SystemBars?.style).toBe('LIGHT');
  });
});

describe('화면 뒤의 바탕', () => {
  // 정하지 않으면 다크 모드에서 검은색이라, 키보드 둘레 같은 화면 밖이 검게 보인다
  it('휴대폰의 다크 모드와 관계없이 흰색이다', async () => {
    const path = resolve(ROOT, 'capacitor.config.ts');
    const { default: config } = (await import(/* @vite-ignore */ path)) as { default: CapacitorConfig };
    for (const platform of ['ios', 'android'] as const) {
      expect((config[platform]?.backgroundColor ?? config.backgroundColor)?.toUpperCase(), platform).toBe('#FFFFFF');
    }
  });

  it('아이폰 키보드의 둥근 귀퉁이 뒤에도 칠한다', async () => {
    const path = resolve(ROOT, 'capacitor.config.ts');
    const { default: config } = (await import(/* @vite-ignore */ path)) as { default: CapacitorConfig };
    expect(config.plugins?.Keyboard?.autoBackdropColor).toBe('auto');
  });
});

describe('아이폰', () => {
  it('화면 왼쪽 끝에서 밀면 앞 화면으로 간다', () => {
    const code = read('ios/App/App/AppViewController.swift').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).toMatch(/\ballowsBackForwardNavigationGestures\s*=\s*true\b/);
  });
});

describe('Android', () => {
  // 앱을 연 뒤 BridgeActivity가 쓰는 테마
  const THEME = 'AppTheme.NoActionBar';

  /** values, values-night 같은 폴더의 모든 리소스. base는 조건이 없는 values 폴더인지 */
  const resources = () =>
    readdirSync(resolve(ROOT, RES))
      .filter((folder) => folder === 'values' || folder.startsWith('values-'))
      .flatMap((folder) =>
        readdirSync(resolve(ROOT, RES, folder)).flatMap((file) => {
          const doc = new DOMParser().parseFromString(read(`${RES}/${folder}/${file}`), 'application/xml');
          return [...doc.documentElement.children].map((element) => ({
            base: folder === 'values',
            tag: element.tagName,
            name: element.getAttribute('name'),
            element,
          }));
        }),
      );

  // 상태 표시줄 자리가 화면 밖일 때(Android 16의 오래된 WebView) 보이는 색이다
  it('창 바탕이 흰색이고, 다크 모드에서도 바뀌지 않는다', () => {
    const all = resources();
    const find = (tag: string, name: string) => all.filter((item) => item.tag === tag && item.name === name);
    const styles = find('style', THEME);
    expect(
      styles.map((style) => style.base),
      `${THEME}는 values 폴더에만 둔다`,
    ).toEqual([true]);

    let color = styles[0]!.element.querySelector('item[name="android:windowBackground"]')?.textContent?.trim();
    while (color?.startsWith('@color/')) {
      const defined = find('color', color.slice('@color/'.length));
      expect(
        defined.map((item) => item.base),
        `${color}는 values 폴더에만 둔다`,
      ).toEqual([true]);
      color = defined[0]!.element.textContent?.trim();
    }
    expect((color ?? '없음').toUpperCase(), 'android:windowBackground').toMatch(
      /^(@ANDROID:COLOR\/WHITE|#(FF)?FFFFFF|#F?FFF)$/,
    );
  });
});
