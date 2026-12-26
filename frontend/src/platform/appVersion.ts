import { create } from 'zustand';
import { fetchPublic } from '../api/http';

// 오래된 앱 버전의 확인. 15_MobileApp_spec.md "오래된 앱 버전"
// 앱에서만 동작하고, 웹 빌드에서는 내용이 빠진다.

/** 확인한 뒤 이만큼 지나야 앱으로 돌아올 때 다시 확인한다 */
const RECHECK_MS = 60 * 60 * 1000;
const TIMEOUT_MS = 5_000;

/** 업데이트가 필요하면 스토어 주소, 아니면 null */
export const useRequiredUpdate = create<{ storeUrl: string | null }>(() => ({ storeUrl: null }));

export const updateRequired = () => useRequiredUpdate.getState().storeUrl !== null;

/** 서버에 묻는다. 답을 읽을 수 없으면 오류를 던진다 */
async function askServer(): Promise<string | null> {
  const [{ App }, { Capacitor }] = await Promise.all([import('@capacitor/app'), import('@capacitor/core')]);
  const { build } = await App.getInfo();
  const query = new URLSearchParams({ platform: Capacitor.getPlatform() === 'ios' ? 'IOS' : 'ANDROID', build });
  // 만료된 토큰이 함께 가면 401로 끝나 확인하지 못하므로 로그인 정보를 싣지 않는다
  const response = await fetchPublic(`/api/app/version-check?${query}`, AbortSignal.timeout(TIMEOUT_MS));
  if (response.status !== 200) throw new Error(`version check: ${response.status}`);
  const answer = (await response.json()) as { updateRequired?: unknown; storeUrl?: unknown };
  if (answer.updateRequired === false) return null;
  const { storeUrl } = answer;
  if (answer.updateRequired === true && typeof storeUrl === 'string' && storeUrl.startsWith('https://'))
    return storeUrl;
  throw new Error('version check: unreadable answer');
}

/** 앱을 켤 때와 앱으로 돌아올 때 확인한다. 확인하지 못하면 지금 상태를 그대로 둔다 */
export function connectAppVersion(): void {
  if (__NATIVE_APP__) {
    /** 마지막으로 확인한 시각. 확인하지 못했으면 null이라 다음에 돌아올 때 다시 확인한다 */
    let checkedAt: number | null = null;
    let checking = false;
    useRequiredUpdate.setState({ storeUrl: null });

    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        useRequiredUpdate.setState({ storeUrl: await askServer() });
        checkedAt = Date.now();
      } catch {
        checkedAt = null;
      } finally {
        checking = false;
      }
    };

    void check();
    void import('@capacitor/app')
      .then(({ App }) =>
        App.addListener('resume', () => {
          const recent = checkedAt !== null && Date.now() - checkedAt < RECHECK_MS;
          if (!recent || updateRequired()) void check();
        }),
      )
      .catch(() => {});
  }
}
