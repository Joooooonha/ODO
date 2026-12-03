import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMedia } from '../test/fakeMedia';
import { threadAt } from '../test/videoApi';
import { loadVideo, openVideoDetail } from '../test/videoDetailPage';

// 08_PracticeVideo_spec.md "스레드 동작"의 시점 표시, DESIGN.md 6번 "영상 플레이어"의 시점 표시와 11번(누르는 영역 44px)
// jsdom에는 배치가 없어, 점 줄(marker-row)의 너비를 250px로 알려 준다. 영상 길이 125초면 1초가 2px이다

const WIDTH = 250;
let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  FakeMedia.install();
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as never;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const width = this.getAttribute('data-testid') === 'marker-row' ? WIDTH : 0;
    return { x: 0, y: 0, left: 0, top: 0, width, height: 0, right: width, bottom: 0, toJSON: () => ({}) };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  FakeMedia.restore();
});

async function open(threads: ReturnType<typeof threadAt>[] | undefined = undefined) {
  const opened = await openVideoDetail(threads ? { threads } : {});
  if (!threads || threads.length > 0) await screen.findAllByTestId('thread');
  else await screen.findByRole('heading', { name: '아직 코멘트가 없어요' });
  act(() => loadVideo(opened.video, 125));
  return opened;
}

const row = () => screen.getByTestId('marker-row');
const markers = () => within(row()).queryAllByTestId('marker');
const press = (x: number) => fireEvent.click(row(), { clientX: x });
const expandedPositions = () =>
  screen
    .getAllByTestId('thread')
    .filter((node) => node.dataset.expanded === 'true')
    .map((node) => node.dataset.position);

describe('점 그리기', () => {
  it('스레드가 있는 시점마다 점이 있고, 점은 영상 길이에서의 위치에 놓인다', async () => {
    await open();
    expect(markers().map((node) => node.dataset.position)).toEqual(['8', '42']);
    expect(markers().map((node) => node.style.left)).toEqual([`${(8 / 125) * 100}%`, `${(42 / 125) * 100}%`]);
    // 점 하나는 개수를 쓰지 않는다
    expect(markers().map((node) => node.dataset.count)).toEqual(['1', '1']);
    expect(within(row()).queryByText(/^\d+$/)).not.toBeInTheDocument();
  });

  it('점은 보조 표시라 화면 읽기 프로그램에는 숨긴다(스레드는 목록에서 읽힌다)', async () => {
    await open();
    expect(row()).toHaveAttribute('aria-hidden', 'true');
  });

  it('영상 길이를 알기 전에는 점을 그리지 않는다', async () => {
    await openVideoDetail();
    await screen.findAllByTestId('thread');
    expect(screen.queryAllByTestId('marker')).toHaveLength(0);
  });

  it('스레드가 없으면 점이 없다', async () => {
    await open([]);
    expect(markers()).toHaveLength(0);
  });
});

describe('가까운 점 합치기: 화면에서 12px보다 가까우면 하나로 합치고 위에 개수를 쓴다', () => {
  it('2px 떨어진 점 둘은 하나로 합쳐 "2"를 쓰고, 합친 점의 시점은 첫 스레드다', async () => {
    await open([threadAt(1, 42), threadAt(2, 43), threadAt(3, 90)]);
    expect(markers().map((node) => [node.dataset.position, node.dataset.count])).toEqual([
      ['42', '2'],
      ['90', '1'],
    ]);
    expect(within(markers()[0]).getByText('2')).toBeInTheDocument();
  });

  it('같은 시점의 스레드 여럿도 하나로 합친다', async () => {
    await open([threadAt(1, 30), threadAt(2, 30), threadAt(3, 30)]);
    expect(markers()).toHaveLength(1);
    expect(markers()[0]).toHaveAttribute('data-count', '3');
  });

  it('11px 떨어진 점은 합치고(5.5초), 12px 떨어진 점은 합치지 않는다(6초)', async () => {
    await open([threadAt(1, 20), threadAt(2, 25.5), threadAt(3, 60), threadAt(4, 66)]);
    expect(markers().map((node) => node.dataset.count)).toEqual(['2', '1', '1']);
  });

  it('영상이 길어 점이 몰리면 더 많이 합친다', async () => {
    const { video } = await open([threadAt(1, 40), threadAt(2, 80)]);
    expect(markers()).toHaveLength(2);
    // 영상이 125초일 때 40초와 80초 사이는 80px, 2,000초면 5px다
    act(() => loadVideo(video, 2000));
    expect(markers().map((node) => node.dataset.count)).toEqual(['2']);
  });
});

describe('점 줄 누르기: 누른 가로 위치에서 좌우 22px 안의 가장 가까운 점', () => {
  it('점 위를 누르면 그 시점으로 이동하고 그 스레드를 펼친 뒤 목록에서 보이게 스크롤한다', async () => {
    const { video } = await open();
    press(84);
    expect(FakeMedia.currentTime(video)).toBe(42);
    expect(expandedPositions()).toEqual(['42']);
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView.mock.contexts[0]).toBe(
      screen.getAllByTestId('thread').find((n) => n.dataset.position === '42'),
    );
  });

  it('두 점 사이를 누르면 더 가까운 점을 고른다', async () => {
    const { video } = await open([threadAt(1, 42), threadAt(2, 60)]);
    // 42초는 84px, 60초는 120px. 100px은 16px과 20px 떨어져 있다
    press(100);
    expect(FakeMedia.currentTime(video)).toBe(42);
    press(106);
    expect(FakeMedia.currentTime(video)).toBe(60);
  });

  it('22px 안이면 누른다(점에서 정확히 22px)', async () => {
    const { video } = await open();
    press(84 + 22);
    expect(FakeMedia.currentTime(video)).toBe(42);
  });

  it('22px 안에 점이 없으면 아무 일도 하지 않는다', async () => {
    const { video } = await open();
    act(() => FakeMedia.timeUpdate(video, 100));
    scrollIntoView.mockClear();
    press(84 + 23);
    press(200);
    expect(FakeMedia.currentTime(video)).toBe(100);
    expect(expandedPositions()).toEqual([]);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('합친 점을 누르면 그중 첫 스레드를 펼친다', async () => {
    const { video } = await open([threadAt(1, 42), threadAt(2, 43), threadAt(3, 90)]);
    press(85);
    expect(FakeMedia.currentTime(video)).toBe(42);
    expect(expandedPositions()).toEqual(['42']);
  });

  it('다른 스레드가 펼쳐져 있었으면 닫고 누른 점의 스레드만 펼친다', async () => {
    await open();
    press(16);
    expect(expandedPositions()).toEqual(['8']);
    press(84);
    expect(expandedPositions()).toEqual(['42']);
  });
});
