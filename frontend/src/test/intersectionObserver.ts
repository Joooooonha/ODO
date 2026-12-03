import { vi } from 'vitest';

// jsdom에는 IntersectionObserver가 없다. 목록 끝에 닿았다는 신호를 테스트가 직접 보낸다.
// install()은 테스트 안에서 부르고, 전역 흉내는 setup.ts가 테스트마다 되돌린다(vi.unstubAllGlobals)

interface Watcher {
  callback: IntersectionObserverCallback;
  active: boolean;
}

const watchers: Watcher[] = [];

export const FakeIntersection = {
  install() {
    watchers.length = 0;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly watcher: Watcher;
        constructor(callback: IntersectionObserverCallback) {
          this.watcher = { callback, active: true };
          watchers.push(this.watcher);
        }
        observe() {}
        unobserve() {}
        takeRecords() {
          return [];
        }
        disconnect() {
          this.watcher.active = false;
        }
      },
    );
  },
  /** 목록 끝이 화면에 들어왔다 */
  reachEnd() {
    for (const watcher of watchers.filter((item) => item.active)) {
      watcher.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  },
};
