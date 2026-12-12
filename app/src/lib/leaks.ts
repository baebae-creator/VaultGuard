/**
 * 이메일 유출 이력 조회.
 *
 * 1순위: 서버(Supabase Edge Function `vaultguard-hibp`)가 연결돼 있으면 HIBP 로 조회한다(유료 키는 서버에만).
 * 2순위: 서버가 없거나 실패하면 무료·무키 공개 API XposedOrNot 로 직접 조회한다.
 *        → 유료 구독 없이도 유출 조회가 동작한다. (무료 한도: IP당 시간 25회 · 하루 100회)
 *
 * 개인정보: 조회할 때 이메일 주소가 조회 서비스(HIBP 또는 XposedOrNot)로 전송된다.
 * 앱은 이 주소를 우리 서버에 저장하지 않는다. 화면에도 어느 서비스로 조회했는지 표시한다.
 */
import { SUPABASE_ANON, SUPABASE_URL, backendConfigured } from './config';
import { translate, type Lang } from './i18n';
import { getJson } from './http';

export interface Breach {
  name: string;
  title: string;
  date: string;
  dataClasses: string[];
}

export type LeakSource = 'hibp' | 'xposedornot';

export type LeakResult =
  | { status: 'unconfigured' }
  | { status: 'clean'; checkedAt: number; source: LeakSource }
  | { status: 'breached'; count: number; breaches: Breach[]; checkedAt: number; source: LeakSource }
  | { status: 'error'; message: string };

/** 무료 공개 API 가 있어 항상 조회 가능하다. */
export const leaksConfigured = () => true;

export const leakSourceLabel = (s: LeakSource, lang: Lang = 'en') =>
  translate(lang, s === 'hibp' ? 'leak.sourceHibp' : 'leak.sourceXon');

async function viaServer(email: string, lang: Lang): Promise<LeakResult> {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/vaultguard-hibp`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON,
        Authorization: `Bearer ${SUPABASE_ANON}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email }),
      signal: ctrl ? ctrl.signal : undefined,
    });
    if (!res.ok) return { status: 'error', message: translate(lang, 'leak.serverStatus', { status: res.status }) };
    const data = (await res.json()) as { breaches?: Breach[]; count?: number; error?: string };
    if (data.error) return { status: 'error', message: data.error };
    const breaches = data.breaches ?? [];
    if (!breaches.length) return { status: 'clean', checkedAt: Date.now(), source: 'hibp' };
    return { status: 'breached', count: data.count ?? breaches.length, breaches, checkedAt: Date.now(), source: 'hibp' };
  } catch {
    return { status: 'error', message: translate(lang, 'leak.noServer') };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

interface XonCheck {
  breaches?: string[][] | string[];
  Error?: string;
}

interface XonAnalytics {
  ExposedBreaches?: {
    breaches_details?: {
      breach?: string;
      xposed_date?: string;
      xposed_data?: string;
    }[];
  } | null;
}

async function viaXposedOrNot(email: string, lang: Lang): Promise<LeakResult> {
  const e = encodeURIComponent(email);
  const r = await getJson<XonCheck>(`https://api.xposedornot.com/v1/check-email/${e}`, { timeout: 10000, cacheMs: 10 * 60000, lang });
  if (!r.ok) {
    if (r.status === 404) return { status: 'clean', checkedAt: Date.now(), source: 'xposedornot' };
    if (r.status === 429) return { status: 'error', message: translate(lang, 'leak.tooMany') };
    return { status: 'error', message: translate(lang, 'leak.failed', { error: r.error ?? r.status }) };
  }
  if (r.data.Error) return { status: 'clean', checkedAt: Date.now(), source: 'xposedornot' };
  const names = (r.data.breaches ?? []).flat().filter((x): x is string => typeof x === 'string' && x.length > 0);
  if (!names.length) return { status: 'clean', checkedAt: Date.now(), source: 'xposedornot' };

  // 날짜·유출 항목은 분석 API 에서 보강한다(실패해도 이름만으로 표시).
  const detail = new Map<string, { date: string; data: string[] }>();
  const a = await getJson<XonAnalytics>(`https://api.xposedornot.com/v1/breach-analytics?email=${e}`, {
    timeout: 10000,
    cacheMs: 10 * 60000,
    retries: 0,
  });
  if (a.ok) {
    for (const b of a.data.ExposedBreaches?.breaches_details ?? []) {
      if (!b.breach) continue;
      detail.set(b.breach, {
        date: b.xposed_date ?? '',
        data: (b.xposed_data ?? '').split(';').map((x) => x.trim()).filter(Boolean),
      });
    }
  }
  const breaches: Breach[] = Array.from(new Set(names)).map((n) => ({
    name: n,
    title: n,
    date: detail.get(n)?.date ?? '',
    dataClasses: detail.get(n)?.data ?? [],
  }));
  return { status: 'breached', count: breaches.length, breaches, checkedAt: Date.now(), source: 'xposedornot' };
}

export async function checkLeaks(email: string, lang: Lang = 'en'): Promise<LeakResult> {
  if (backendConfigured()) {
    const s = await viaServer(email, lang);
    if (s.status !== 'error') return s;
  }
  return viaXposedOrNot(email, lang);
}
