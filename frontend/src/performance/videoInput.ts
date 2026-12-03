import { z } from 'zod';
import { countChars } from '../ui/form/countChars';

// 연습 영상 올리기의 입력 규칙. 08_PracticeVideo_spec.md "1차의 규칙"
// 제목과 설명의 글자 규칙은 곡 이름과 내용이 같지만 따로 둔다(둘 중 하나만 바뀔 수 있다)

export const VIDEO_TEXT_ERROR = '이모지 없이 100자까지 써 주세요';
export const VIDEO_FILE_REQUIRED = '영상을 골라 주세요';
export const VIDEO_TYPE_ERROR = 'mp4나 mov 영상만 올릴 수 있어요';
export const VIDEO_SIZE_ERROR = '1GB까지 올릴 수 있어요';
export const VIDEO_SONG_REQUIRED = '곡을 골라 주세요';

/** 1GB. 서버와 같다(1,073,741,824바이트) */
export const VIDEO_MAX_BYTES = 1_073_741_824;
export const VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime'] as const;
export const VIDEO_EXTENSIONS = ['.mp4', '.mov'] as const;

const FORBIDDEN =
  /[\p{Emoji_Presentation}\p{Emoji_Modifier}\u{FE0F}\u{20E3}\u{1F1E6}-\u{1F1FF}\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;

/** NFC로 합친 뒤 min~100자이고 금지된 글자가 없어야 한다. 줄바꿈은 allowNewline일 때만 쓸 수 있다 */
function textSchema(min: number, allowNewline: boolean) {
  return z
    .string()
    .transform((value) => value.normalize('NFC'))
    .refine((value) => {
      const length = countChars(value);
      const checked = allowNewline ? value.replace(/[\r\n]/g, '') : value;
      return length >= min && length <= 100 && !FORBIDDEN.test(checked);
    }, VIDEO_TEXT_ERROR);
}

/** 브라우저가 준 형식을 쓰고, 비워 주면 확장자로 정한다. 둘 다 아니면 null */
export function videoContentType(file: File): (typeof VIDEO_MIME_TYPES)[number] | null {
  if (file.type) return (VIDEO_MIME_TYPES as readonly string[]).includes(file.type) ? (file.type as never) : null;
  const name = file.name.toLowerCase();
  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.mov')) return 'video/quicktime';
  return null;
}

export const videoFormSchema = z.object({
  songId: z
    .string()
    .nullable()
    .refine((value) => value !== null && value !== '', VIDEO_SONG_REQUIRED),
  title: textSchema(1, false),
  description: textSchema(0, true),
  file: z
    .instanceof(File)
    .nullable()
    .superRefine((file, ctx) => {
      if (!file) return ctx.addIssue({ code: 'custom', message: VIDEO_FILE_REQUIRED });
      if (videoContentType(file) === null) return ctx.addIssue({ code: 'custom', message: VIDEO_TYPE_ERROR });
      if (file.size < 1) return ctx.addIssue({ code: 'custom', message: VIDEO_FILE_REQUIRED });
      if (file.size > VIDEO_MAX_BYTES) ctx.addIssue({ code: 'custom', message: VIDEO_SIZE_ERROR });
    }),
});

/** 영상 정보 수정: 제목과 설명만 고친다(규칙은 올리기와 같다) */
export const videoEditSchema = videoFormSchema.pick({ title: true, description: true });
