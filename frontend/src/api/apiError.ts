export type ApiErrorKind = 'http' | 'network';

/** API 오류. 화면은 code로 나눈다(서버의 message는 개발자용이라 보여 주지 않는다) */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  /** HTTP 상태. 서버에 닿지 못했으면 null */
  readonly status: number | null;
  /** 오류 본문의 code. 본문이 없거나 JSON이 아니면 null */
  readonly code: string | null;

  constructor({ kind, status, code }: { kind: ApiErrorKind; status: number | null; code: string | null }) {
    super(code ?? (kind === 'network' ? 'NETWORK_ERROR' : `HTTP_${status}`));
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

/** 오류 응답에서 ApiError를 만든다. 본문이 JSON이 아니면 code는 null */
export async function apiErrorOf(response: Response): Promise<ApiError> {
  let code: string | null = null;
  try {
    const body = (await response.json()) as { code?: unknown };
    if (typeof body.code === 'string') code = body.code;
  } catch {
    // 본문이 없거나 JSON이 아니다
  }
  return new ApiError({ kind: 'http', status: response.status, code });
}
