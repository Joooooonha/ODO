import { describe, expect, it } from 'vitest';
import { VIDEO_MAX_BYTES, videoContentType, videoFormSchema } from './videoInput';

// 08_PracticeVideo_spec.md "1차의 규칙"(제목, 설명, 영상 파일)과 화면 섹션 "영상 올리기"의 보내기 전 확인

function file(name: string, bytes = 1000, type = 'video/mp4') {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: bytes });
  return f;
}

const valid = { songId: '12', title: 'Hype Boy 1절 정면', description: '', file: file('a.mp4') };
const parse = (patch: Partial<typeof valid>) => videoFormSchema.safeParse({ ...valid, ...patch });
const messageOf = (patch: Partial<typeof valid>, field: string) => {
  const result = parse(patch);
  return result.success ? null : (result.error.issues.find((i) => i.path[0] === field)?.message ?? null);
};

describe('제목', () => {
  it('1~100자(숫자와 특수문자 허용)면 통과한다', () => {
    expect(parse({ title: '1' }).success).toBe(true);
    expect(parse({ title: '가'.repeat(100) }).success).toBe(true);
    expect(parse({ title: 'Hype Boy (1절) #정면!' }).success).toBe(true);
  });

  it('비었거나 100자를 넘으면 칸 아래 문구로 거절한다', () => {
    expect(messageOf({ title: '' }, 'title')).toBe('이모지 없이 100자까지 써 주세요');
    expect(messageOf({ title: '가'.repeat(101) }, 'title')).toBe('이모지 없이 100자까지 써 주세요');
  });

  it('이모지가 있으면 거절한다', () => {
    expect(messageOf({ title: '후렴 😀' }, 'title')).toBe('이모지 없이 100자까지 써 주세요');
    expect(messageOf({ title: '👍' }, 'title')).toBe('이모지 없이 100자까지 써 주세요');
  });

  it('NFC로 합쳐 센다(자모로 풀린 한글 100자도 통과한다)', () => {
    const decomposed = '한'.repeat(100).normalize('NFD');
    expect(decomposed.length).toBeGreaterThan(100);
    expect(parse({ title: decomposed }).success).toBe(true);
  });
});

describe('설명', () => {
  it('비워도 되고, 100자까지, 줄바꿈도 쓸 수 있다', () => {
    expect(parse({ description: '' }).success).toBe(true);
    expect(parse({ description: '가'.repeat(100) }).success).toBe(true);
    expect(parse({ description: '0:40부터\n대형 이동' }).success).toBe(true);
  });

  it('100자를 넘거나 이모지가 있으면 거절한다', () => {
    expect(messageOf({ description: '가'.repeat(101) }, 'description')).toBe('이모지 없이 100자까지 써 주세요');
    expect(messageOf({ description: '여기 😀' }, 'description')).toBe('이모지 없이 100자까지 써 주세요');
  });
});

describe('곡', () => {
  it('고르지 않으면 거절한다', () => {
    expect(messageOf({ songId: null as unknown as string }, 'songId')).toBe('곡을 골라 주세요');
  });
});

describe('영상 파일', () => {
  it('mp4와 mov(video/quicktime)는 통과한다', () => {
    expect(parse({ file: file('a.mp4', 10, 'video/mp4') }).success).toBe(true);
    expect(parse({ file: file('a.mov', 10, 'video/quicktime') }).success).toBe(true);
  });

  it('고르지 않으면 "영상을 골라 주세요"', () => {
    expect(messageOf({ file: null as unknown as File }, 'file')).toBe('영상을 골라 주세요');
  });

  it('1GB(1,073,741,824바이트)까지는 통과하고, 1바이트라도 넘으면 거절한다', () => {
    expect(VIDEO_MAX_BYTES).toBe(1_073_741_824);
    expect(parse({ file: file('a.mp4', VIDEO_MAX_BYTES) }).success).toBe(true);
    expect(messageOf({ file: file('a.mp4', VIDEO_MAX_BYTES + 1) }, 'file')).toBe('1GB까지 올릴 수 있어요');
  });

  it('빈 파일(0바이트)은 거절한다', () => {
    expect(parse({ file: file('a.mp4', 0) }).success).toBe(false);
  });

  it('mp4나 mov가 아니면 거절한다', () => {
    expect(messageOf({ file: file('a.webm', 10, 'video/webm') }, 'file')).toBe('mp4나 mov 영상만 올릴 수 있어요');
    expect(messageOf({ file: file('a.avi', 10, 'video/x-msvideo') }, 'file')).toBe('mp4나 mov 영상만 올릴 수 있어요');
  });
});

describe('보낼 형식(contentType)', () => {
  it('브라우저가 준 형식을 쓴다', () => {
    expect(videoContentType(file('a.mp4', 10, 'video/mp4'))).toBe('video/mp4');
    expect(videoContentType(file('a.mov', 10, 'video/quicktime'))).toBe('video/quicktime');
  });

  it('형식을 비워 주면 확장자(대소문자 무시)로 정한다', () => {
    expect(videoContentType(file('IMG_0001.MOV', 10, ''))).toBe('video/quicktime');
    expect(videoContentType(file('clip.Mp4', 10, ''))).toBe('video/mp4');
    expect(parse({ file: file('IMG_0001.MOV', 10, '') }).success).toBe(true);
  });

  it('알 수 없는 형식과 확장자면 null이다', () => {
    expect(videoContentType(file('a.txt', 10, ''))).toBeNull();
    expect(videoContentType(file('a.webm', 10, 'video/webm'))).toBeNull();
  });
});
