import { useCanGoBack, useRouter } from '@tanstack/react-router';
import { ArrowLeft, Maximize, Minimize, Pause, Play } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { formatVideoTime } from '../time/format';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import type { PlayerClock, PlayerHandle } from './playerClock';
import { VideoMarkers, type MarkerThread } from './VideoMarkers';
import styles from './videoPlayer.module.css';

/** 컨트롤은 재생 중 이만큼 가만히 두면 숨긴다. DESIGN.md 6번 "영상 플레이어" */
const HIDE_AFTER_MS = 3_000;
const SKIP_SECONDS = 5;

export interface Playback {
  url: string;
  expiresAt: string;
}

interface VideoPlayerProps {
  playback: Playback;
  /** 앞 화면이 없을 때 뒤로가 가는 곳 */
  fallback: string;
  /** 영상 위 오른쪽 위에 둘 더 보기(올린 디렉터만). 컨트롤과 함께 숨는다 */
  more?: ReactNode;
  /** 재생 주소를 새로 받는다. 못 받으면 null */
  onRefresh: () => Promise<Playback | null>;
  /** 이 화면에서 처음 재생할 때 한 번 */
  onFirstPlay: () => void;
  /** 재생 위치를 알린다(코멘트 버튼과 스레드 강조가 읽는다) */
  clock: PlayerClock;
  /** 진행 막대 위에 점으로 찍을 스레드(시점 순) */
  markers: MarkerThread[];
  /** 점을 눌렀다. 영상은 그 시점으로 옮겨 두었다 */
  onMarkerPress: (threadId: number) => void;
  /** 밖에서 영상을 옮기거나 멈출 때 쓴다 */
  ref?: Ref<PlayerHandle>;
}

const absoluteUrl = (url: string) => new URL(url, window.location.href).href;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * 영상 플레이어(브라우저 기본 컨트롤 없이 직접 그린다). 08_PracticeVideo_spec.md "영상 상세", "기록과 재생 주소".
 * 위: 영상과 겹친 컨트롤(뒤로, 더 보기, 가운데 재생, 전체 화면). 아래: 진행 막대와 시각
 */
export function VideoPlayer({
  playback,
  fallback,
  more,
  onRefresh,
  onFirstPlay,
  clock,
  markers,
  onMarkerPress,
  ref,
}: VideoPlayerProps) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const playerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  // 재생 주소는 처음 받은 것을 쓰고, 만료되어 새로 받을 때만 바꾼다(다른 이유로 상세를 다시 읽어도 재생이 끊기지 않게)
  const [source, setSource] = useState(playback);
  const [reloadKey, setReloadKey] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [visible, setVisible] = useState(true);
  const [activity, setActivity] = useState(0);
  const [failed, setFailed] = useState(false);
  const [full, setFull] = useState(false);
  const [playerHeight, setPlayerHeight] = useState(0);
  const [ratio, setRatio] = useState<number | null>(null);

  const playedOnce = useRef(false);
  const playAfterSource = useRef(false);
  const resume = useRef<{ at: number; play: boolean } | null>(null);
  // 가장 최근에 영상 요소에 건 주소와, 이미 새로 받아 본 주소(재생이 시작되면 비운다)
  const latestUrl = useRef(playback.url);
  const retried = useRef(new Set<string>());
  const refreshing = useRef(false);
  const dragging = useRef(false);

  const isExpired = () => Date.parse(source.expiresAt) <= Date.now();

  /** 컨트롤을 보이고, 숨기기까지 세는 시간을 다시 시작한다 */
  const touch = useCallback(() => {
    setVisible(true);
    setActivity((count) => count + 1);
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = setTimeout(() => setVisible(false), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [playing, visible, activity]);

  // 영상 높이를 알려 진행 막대가 영상 바로 아래에 붙어 따라오게 한다
  useEffect(() => {
    const node = playerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setPlayerHeight(node.offsetHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  function playVideo() {
    const video = videoRef.current;
    if (!video) return;
    void Promise.resolve(video.play()).catch(() => {});
  }

  /** 새 주소를 받는다. 받으면 영상 요소가 새 주소로 다시 불러온다 */
  async function refresh() {
    // 이미 받는 중이면 그 결과를 같이 쓴다(재생을 누르자마자 오류가 겹쳐도 한 번만 받는다)
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const next = await onRefresh();
      if (!next) {
        setFailed(true);
        return;
      }
      // 새로 받은 주소도 이미 받아 본 것으로 친다(그 주소도 안 되면 더 받지 않고 안내한다)
      latestUrl.current = next.url;
      retried.current.add(next.url);
      setFailed(false);
      setSource(next);
    } finally {
      refreshing.current = false;
    }
  }

  // 새 주소가 영상 요소에 걸린 뒤에 이어서 재생한다
  useEffect(() => {
    if (!playAfterSource.current) return;
    playAfterSource.current = false;
    playVideo();
  }, [source]);

  function togglePlay() {
    const video = videoRef.current;
    if (!video || failed) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    if (isExpired()) {
      playAfterSource.current = true;
      void refresh();
      return;
    }
    playVideo();
  }

  function seek(seconds: number) {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = clamp(seconds, 0, duration > 0 ? duration : Number.MAX_SAFE_INTEGER);
  }

  function onTimeChange(seconds: number) {
    setTime(seconds);
    clock.set(seconds);
  }

  function enterFullscreen() {
    const player = playerRef.current;
    if (player?.requestFullscreen) {
      void player.requestFullscreen().catch(() => {});
      return;
    }
    // 아이폰은 영상 요소만 iOS 기본 플레이어로 전체 화면이 된다
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!video?.webkitEnterFullscreen) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      video.webkitEnterFullscreen();
      return;
    }
    // 보여 줄 장면을 아직 받지 않았으면 바로 열리지 않고, 재생할 때 열려도 가로로 돌리면 커지지 않는다. 재생이 시작된 다음에 연다
    void video
      .play()
      .then(() => video.webkitEnterFullscreen?.())
      .catch(() => {});
  }

  const leaveFullscreen = () => void document.exitFullscreen().catch(() => {});

  function back() {
    if (full) leaveFullscreen();
    else if (canGoBack) router.history.back();
    else void router.navigate({ href: fallback, replace: true });
  }

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement != null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // 화면 어디서든: 스페이스는 재생과 일시 정지, 좌우 화살표는 5초 이동. 입력칸이나 다른 컨트롤에 있을 때는 그쪽이 쓴다
  const latest = useRef({ togglePlay, seek, time, touch });
  useEffect(() => {
    latest.current = { togglePlay, seek, time, touch };
  });
  useImperativeHandle(ref, () => ({
    seekTo: (seconds) => latest.current.seek(seconds),
    pause: () => {
      const video = videoRef.current;
      if (video && !video.paused) video.pause();
    },
  }));
  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (
        target?.closest(
          'input, textarea, select, button, a, [role="slider"], [role="dialog"], [role="alertdialog"], [contenteditable]',
        )
      )
        return;
      const { togglePlay: toggle, seek: move, time: now, touch: show } = latest.current;
      if (event.key === ' ') toggle();
      else if (event.key === 'ArrowRight') move(now + SKIP_SECONDS);
      else if (event.key === 'ArrowLeft') move(now - SKIP_SECONDS);
      else return;
      event.preventDefault();
      show();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  function onVideoClick() {
    if (!visible) touch();
    else if (playing) setVisible(false);
  }

  function onLoadedMetadata() {
    const video = videoRef.current;
    if (!video) return;
    setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    if (video.videoWidth > 0 && video.videoHeight > 0) setRatio(video.videoWidth / video.videoHeight);
    const saved = resume.current;
    if (saved) {
      resume.current = null;
      video.currentTime = saved.at;
      if (saved.play) playVideo();
    }
  }

  function onError() {
    const video = videoRef.current;
    if (!video) return;
    // 옛 주소의 늦은 오류는 무시한다(새 주소를 받은 뒤에 도착한 것)
    const failing = video.currentSrc || video.getAttribute('src');
    if (failing && absoluteUrl(failing) !== absoluteUrl(latestUrl.current)) return;
    // 받는 중에 겹친 오류는 그 결과로 이어 간다
    if (refreshing.current) {
      resume.current = { at: video.currentTime, play: !video.paused || playAfterSource.current };
      return;
    }
    // 주소 오류로 멈췄을 수 있어, 이 주소로 아직 새로 받아 본 적이 없으면 한 번은 새로 받아 보던 곳부터 이어 간다.
    // 기기 시계로는 만료로 보이지 않아도 저장소는 만료로 볼 수 있다. 같은 주소가 다시 실패하면 재생할 수 없는 영상이다
    if (!retried.current.has(latestUrl.current)) {
      retried.current.add(latestUrl.current);
      resume.current = { at: video.currentTime, play: !video.paused || playAfterSource.current };
      void refresh();
      return;
    }
    setPlaying(false);
    setFailed(true);
  }

  function onPlay() {
    setPlaying(true);
    if (!playedOnce.current) {
      playedOnce.current = true;
      onFirstPlay();
    }
  }

  function seekFromPointer(event: PointerEvent<HTMLDivElement>) {
    if (duration <= 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    seek(clamp((event.clientX - rect.left) / rect.width, 0, 1) * duration);
  }

  function onSliderKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = {
      ArrowRight: SKIP_SECONDS,
      ArrowUp: SKIP_SECONDS,
      ArrowLeft: -SKIP_SECONDS,
      ArrowDown: -SKIP_SECONDS,
    }[event.key];
    if (step !== undefined) seek(time + step);
    else if (event.key === 'Home') seek(0);
    else if (event.key === 'End') seek(duration);
    else return;
    event.preventDefault();
    touch();
  }

  const played = duration > 0 ? clamp(time / duration, 0, 1) * 100 : 0;
  const controls = visible || !playing;

  return (
    <>
      <div
        ref={playerRef}
        data-testid="video-player"
        data-controls={controls ? 'visible' : 'hidden'}
        className={styles.player}
        style={ratio ? { aspectRatio: String(ratio) } : undefined}
      >
        <video
          key={reloadKey}
          ref={videoRef}
          src={source.url}
          className={styles.video}
          playsInline
          preload="metadata"
          onClick={onVideoClick}
          onPlay={onPlay}
          onPlaying={() => {
            setPlaying(true);
            retried.current.clear();
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(event) => onTimeChange(event.currentTarget.currentTime)}
          onSeeking={(event) => onTimeChange(event.currentTarget.currentTime)}
          onLoadedMetadata={onLoadedMetadata}
          onDurationChange={(event) =>
            setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)
          }
          onError={onError}
        />
        <div className={styles.overlay}>
          <div className={styles.top}>
            <IconButton label="뒤로" icon={ArrowLeft} tone="video" onClick={back} />
            {/* 더 보기 메뉴는 플레이어 밖에 그려져 전체 화면에서는 보이지 않는다 */}
            {controls && !full && more}
          </div>
          {failed ? (
            <div className={styles.failed}>
              <p className={styles.failedText}>이 브라우저에서 재생할 수 없는 영상이에요</p>
              <Button
                variant="secondary"
                onClick={async () => {
                  setFailed(false);
                  retried.current.clear();
                  setReloadKey((key) => key + 1);
                  await refresh();
                }}
              >
                다시 불러오기
              </Button>
            </div>
          ) : (
            controls && (
              <>
                <button
                  type="button"
                  className={styles.center}
                  aria-label={playing ? '일시 정지' : '재생'}
                  onClick={() => {
                    togglePlay();
                    touch();
                  }}
                >
                  {playing ? <Pause size={32} aria-hidden="true" /> : <Play size={32} aria-hidden="true" />}
                </button>
                <div className={styles.bottom}>
                  <IconButton
                    label={full ? '전체 화면 끝내기' : '전체 화면'}
                    icon={full ? Minimize : Maximize}
                    tone="video"
                    onClick={() => {
                      if (full) leaveFullscreen();
                      else enterFullscreen();
                      touch();
                    }}
                  />
                </div>
              </>
            )
          )}
        </div>
      </div>
      <div className={styles.barRow} style={{ top: playerHeight }}>
        <div className={styles.markerSlot}>
          <VideoMarkers
            threads={markers}
            duration={duration}
            onPress={(threadId, position) => {
              seek(position);
              touch();
              onMarkerPress(threadId);
            }}
          />
        </div>
        <span className={styles.time}>{formatVideoTime(time)}</span>
        <div
          role="slider"
          tabIndex={0}
          aria-label="재생 위치"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={Math.floor(time)}
          aria-valuetext={`${formatVideoTime(time)} / ${formatVideoTime(duration)}`}
          className={styles.slider}
          onKeyDown={onSliderKeyDown}
          onPointerDown={(event) => {
            dragging.current = true;
            event.currentTarget.setPointerCapture?.(event.pointerId);
            seekFromPointer(event);
          }}
          onPointerMove={(event) => dragging.current && seekFromPointer(event)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          <span className={styles.track}>
            <span className={styles.played} style={{ width: `${played}%` }} />
          </span>
          <span className={styles.handle} style={{ left: `${played}%` }} />
        </div>
        <span className={styles.time}>{formatVideoTime(duration)}</span>
      </div>
    </>
  );
}
