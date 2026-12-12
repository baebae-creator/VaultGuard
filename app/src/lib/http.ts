/**
 * 바깥 공개 API 호출 도우미.
 *
 * · 모든 호출에 타임아웃을 둔다(모바일 네트워크에서 무한 대기 방지).
 * · 실패는 던지지 않고 `{ ok: false, error }` 로 돌려준다 — 화면이 안내 문구를 그린다.
 * · 429(한도 초과)·5xx·네트워크 끊김은 짧게 기다렸다가 1번 더 시도한다.
 * · 같은 주소를 동시에 부르면 요청 하나로 합치고, 성공한 응답은 잠깐(기본 60초) 재사용한다.
 *   → 홈 통합 진단·지갑 탭·컨트랙트 검사가 같은 GoPlus 주소를 연달아 불러도 무키 한도를 아낀다.
 * · 여기에는 어떤 비밀 키도 넣지 않는다. 쓰는 API 는 모두 무인증 공개 엔드포인트다.
 */
import { translate, type Lang } from './i18n';

export type HttpResult<T> = { ok: true; data: T; status: number } | { ok: false; error: string; status?: number };

interface Opts {
  /** 오류 문구 언어. 없으면 영어(미국 출시 기준). */
  lang?: Lang;
  timeout?: number;
  headers?: Record<string, string>;
  accept?: string;
  /** 성공 응답 재사용 시간(ms). 0 이면 캐시하지 않는다. */
  cacheMs?: number;
  /** 실패 시 재시도 횟수(기본 1). */
  retries?: number;
}

const MAX_CACHE = 80;
const cache = new Map<string, { at: number; ttl: number; value: HttpResult<unknown> }>();
const inflight = new Map<string, Promise<HttpResult<unknown>>>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function once<T>(url: string, opts: Opts): Promise<HttpResult<T>> {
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
      const error =
        res.status === 429 ? translate(opts.lang ?? 'en', 'http.rateLimited') : `HTTP ${res.status}`;
      return { ok: false, error, status: res.status };
    }
    try {
      return { ok: true, data: JSON.parse(text) as T, status: res.status };
    } catch {
      return { ok: false, error: translate(opts.lang ?? 'en', 'http.badResponse'), status: res.status };
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const aborted = /abort/i.test(msg);
    return { ok: false, error: translate(opts.lang ?? 'en', aborted ? 'http.timeout' : 'http.offline') };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const retryable = (r: HttpResult<unknown>) =>
  !r.ok && (r.status === undefined || r.status === 429 || (r.status >= 500 && r.status < 600));

export async function getJson<T>(url: string, opts: Opts = {}): Promise<HttpResult<T>> {
  const ttl = opts.cacheMs ?? 60000;
  const key = `${opts.accept ?? ''}|${url}`;

  if (ttl > 0) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < hit.ttl) return hit.value as HttpResult<T>;
  }
  const pending = inflight.get(key);
  if (pending) return pending as Promise<HttpResult<T>>;

  const run = (async () => {
    const retries = opts.retries ?? 1;
    let r = await once<T>(url, opts);
    for (let i = 0; i < retries && retryable(r as HttpResult<unknown>); i++) {
      // 429 는 조금 더 길게 쉰다.
      await sleep((r as { status?: number }).status === 429 ? 1500 : 700);
      r = await once<T>(url, opts);
    }
    if (r.ok && ttl > 0) {
      if (cache.size >= MAX_CACHE) {
        const first = cache.keys().next().value;
        if (first !== undefined) cache.delete(first);
      }
      cache.set(key, { at: Date.now(), ttl, value: r as HttpResult<unknown> });
    }
    return r as HttpResult<unknown>;
  })();

  inflight.set(key, run);
  try {
    return (await run) as HttpResult<T>;
  } finally {
    inflight.delete(key);
  }
}

/** '새로고침'처럼 반드시 최신 값을 봐야 할 때 캐시를 비운다. */
export function clearHttpCache(prefix?: string) {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const k of Array.from(cache.keys())) if (k.includes(prefix)) cache.delete(k);
}
