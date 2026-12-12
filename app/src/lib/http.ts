/**
 * 바깥 공개 API 호출 도우미.
 *
 * · 모든 호출에 타임아웃을 둔다(모바일 네트워크에서 무한 대기 방지).
 * · 실패는 던지지 않고 `{ ok: false, error }` 로 돌려준다 — 화면이 안내 문구를 그린다.
 * · 여기에는 어떤 비밀 키도 넣지 않는다. 쓰는 API 는 모두 무인증 공개 엔드포인트다.
 */
export type HttpResult<T> = { ok: true; data: T; status: number } | { ok: false; error: string; status?: number };

export async function getJson<T>(
  url: string,
  opts: { timeout?: number; headers?: Record<string, string>; accept?: string } = {},
): Promise<HttpResult<T>> {
  const timeout = opts.timeout ?? 12000;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: opts.accept ?? 'application/json', ...(opts.headers ?? {}) },
      signal: ctrl ? ctrl.signal : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}`, status: res.status };
    }
    try {
      return { ok: true, data: JSON.parse(text) as T, status: res.status };
    } catch {
      return { ok: false, error: '응답을 해석하지 못했습니다' };
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const aborted = /abort/i.test(msg);
    return { ok: false, error: aborted ? '응답 시간이 초과됐습니다' : '네트워크에 연결하지 못했습니다' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
