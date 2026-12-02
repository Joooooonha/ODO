import { vi } from 'vitest';

/**
 * R2로 파일을 보내는 XMLHttpRequest 흉내. 진행률을 알려면 XHR로 보내야 해서(08 spec "영상 올리기"),
 * 테스트가 진행, 끝남, 실패를 직접 일으킨다. 구현은 addEventListener만 쓴다.
 */
export class FakeXhr extends EventTarget {
  static instances: FakeXhr[] = [];

  static install() {
    FakeXhr.instances = [];
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
  }

  static get last() {
    return FakeXhr.instances.at(-1)!;
  }

  upload = new EventTarget();
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown = null;
  status = 0;
  aborted = false;

  constructor() {
    super();
    FakeXhr.instances.push(this);
  }

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  send(body: unknown) {
    this.body = body;
  }

  abort() {
    this.aborted = true;
    this.dispatchEvent(new Event('abort'));
  }

  /** 테스트가 부른다: loaded/total만큼 보냈다 */
  progress(loaded: number, total: number) {
    this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded, total }));
  }

  /** 테스트가 부른다: R2가 응답했다 */
  finish(status = 200) {
    this.status = status;
    this.dispatchEvent(new Event('load'));
  }

  /** 테스트가 부른다: 연결이 끊겼다 */
  fail() {
    this.dispatchEvent(new Event('error'));
  }
}
