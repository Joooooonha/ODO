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
};
