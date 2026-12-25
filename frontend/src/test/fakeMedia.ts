// jsdom에는 영상 재생이 없다(play, pause, currentTime, duration). 테스트가 재생 상태와 시각을 직접 움직인다.
// 사용: beforeEach에서 FakeMedia.install(), afterEach에서 FakeMedia.restore()

interface MediaState {
  currentTime: number;
  duration: number;
  paused: boolean;
  error: { code: number } | null;
  plays: number;
  pauses: number;
}

const states = new WeakMap<HTMLMediaElement, MediaState>();
const stateOf = (element: HTMLMediaElement): MediaState => {
  let state = states.get(element);
  if (!state) {
    state = { currentTime: 0, duration: NaN, paused: true, error: null, plays: 0, pauses: 0 };
    states.set(element, state);
  }
  return state;
};

const proto = HTMLMediaElement.prototype as unknown as Record<string, unknown>;
const names = ['play', 'pause', 'load', 'currentTime', 'duration', 'paused', 'error'];
const originals = new Map<string, PropertyDescriptor | undefined>();
const undoFullscreen: (() => void)[] = [];

/** 속성을 바꾸고, restore()에서 되돌린다 */
function replace(target: object, name: string, descriptor: PropertyDescriptor) {
  const before = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, ...descriptor });
  undoFullscreen.push(() => {
    if (before) Object.defineProperty(target, name, before);
    else delete (target as Record<string, unknown>)[name];
  });
}

export const FakeMedia = {
  install() {
    for (const name of names) originals.set(name, Object.getOwnPropertyDescriptor(proto, name));
    Object.defineProperty(proto, 'play', {
      configurable: true,
      value(this: HTMLMediaElement) {
        const state = stateOf(this);
        state.paused = false;
        state.plays += 1;
        this.dispatchEvent(new Event('play'));
        this.dispatchEvent(new Event('playing'));
        return Promise.resolve();
      },
    });
    Object.defineProperty(proto, 'pause', {
      configurable: true,
      value(this: HTMLMediaElement) {
        const state = stateOf(this);
        state.paused = true;
        state.pauses += 1;
        this.dispatchEvent(new Event('pause'));
      },
    });
    Object.defineProperty(proto, 'load', { configurable: true, value: () => {} });
    Object.defineProperty(proto, 'currentTime', {
      configurable: true,
      get(this: HTMLMediaElement) {
        return stateOf(this).currentTime;
      },
      set(this: HTMLMediaElement, value: number) {
        stateOf(this).currentTime = value;
        this.dispatchEvent(new Event('seeking'));
        this.dispatchEvent(new Event('timeupdate'));
      },
    });
    for (const key of ['duration', 'paused', 'error'] as const) {
      Object.defineProperty(proto, key, {
        configurable: true,
        get(this: HTMLMediaElement) {
          return stateOf(this)[key];
        },
      });
    }
  },
  restore() {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(proto, name, descriptor);
      else delete proto[name];
    }
    originals.clear();
    for (const undo of undoFullscreen.splice(0)) undo();
  },
  /** 화면에 있는 영상 요소 */
  element(): HTMLVideoElement {
    const video = document.querySelector('video');
    if (!video) throw new Error('영상 요소가 없다');
    return video;
  },
  /** 영상 정보를 읽었다(전체 길이를 안다) */
  loadMetadata(element: HTMLMediaElement, duration: number) {
    stateOf(element).duration = duration;
    element.dispatchEvent(new Event('loadedmetadata'));
    element.dispatchEvent(new Event('durationchange'));
  },
  /** 재생 위치가 바뀌었다 */
  timeUpdate(element: HTMLMediaElement, seconds: number) {
    stateOf(element).currentTime = seconds;
    element.dispatchEvent(new Event('timeupdate'));
  },
  /** 재생이 오류로 멈췄다(code 2: 네트워크, 4: 형식을 지원하지 않거나 주소 오류) */
  fail(element: HTMLMediaElement, code: number) {
    stateOf(element).error = { code };
    element.dispatchEvent(new Event('error'));
  },
  playCount: (element: HTMLMediaElement) => stateOf(element).plays,
  pauseCount: (element: HTMLMediaElement) => stateOf(element).pauses,
  currentTime: (element: HTMLMediaElement) => stateOf(element).currentTime,
  isPaused: (element: HTMLMediaElement) => stateOf(element).paused,
  /** 전체 화면 요청을 흉내 낸다. 부른 요소를 모은다 */
  stubFullscreen() {
    const calls: Element[] = [];
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value(this: HTMLElement) {
        calls.push(this);
        return Promise.resolve();
      },
    });
    return calls;
  },
  /** 전체 화면이 되는 브라우저(안드로이드, 데스크톱). 지금 전체 화면인 요소를 돌려준다 */
  fullscreen() {
    let current: Element | null = null;
    const change = (element: Element | null) => {
      current = element;
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    };
    replace(HTMLElement.prototype, 'requestFullscreen', {
      value(this: HTMLElement) {
        return change(this);
      },
    });
    replace(document, 'fullscreenElement', { get: () => current });
    replace(document, 'exitFullscreen', {
      value: () => (current ? change(null) : Promise.reject(new TypeError('전체 화면이 아니다'))),
    });
    return { element: () => current };
  },
  /** 영상만 기본 플레이어로 전체 화면이 되는 아이폰. 재생을 부른 뒤 begin()이나 refuse()를 불러야 재생 결과가 나온다 */
  nativeFullscreen({ played }: { played: boolean }) {
    let ready = played;
    let opened = 0;
    let settle: { begin: () => void; refuse: () => void } | null = null;
    // 앞의 테스트가 남긴 값이 있어도 아이폰처럼 없는 것으로 본다
    replace(HTMLElement.prototype, 'requestFullscreen', { value: undefined });
    replace(HTMLVideoElement.prototype, 'readyState', {
      get: () => (ready ? HTMLMediaElement.HAVE_ENOUGH_DATA : HTMLMediaElement.HAVE_METADATA),
    });
    replace(HTMLVideoElement.prototype, 'webkitEnterFullscreen', { value: () => void (opened += 1) });
    replace(HTMLVideoElement.prototype, 'play', {
      value(this: HTMLVideoElement) {
        const state = stateOf(this);
        state.paused = false;
        state.plays += 1;
        this.dispatchEvent(new Event('play'));
        return new Promise<void>((resolve, reject) => {
          settle = {
            begin: () => {
              ready = true;
              for (const type of ['loadeddata', 'canplay', 'playing']) this.dispatchEvent(new Event(type));
              resolve();
            },
            refuse: () => {
              state.paused = true;
              this.dispatchEvent(new Event('pause'));
              reject(new DOMException('재생할 수 없다', 'NotAllowedError'));
            },
          };
        });
      },
    });
    return { opened: () => opened, begin: () => settle?.begin(), refuse: () => settle?.refuse() };
  },
};
