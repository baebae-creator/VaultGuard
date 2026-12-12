/**
 * 이메일 유출 이력 조회 — 서버(Edge Function) 경유.
 *
 * HIBP(Have I Been Pwned)는 유료 API 키가 필요하다. 그 키를 앱 번들에 넣으면 누구나 꺼내 쓸 수 있으므로
 * 앱은 키를 모른다. Supabase Edge Function `vaultguard-hibp` 가 서버 환경변수 HIBP_API_KEY 로 조회하고,
 * 앱은 그 함수에 이메일만 보낸다.
 *
 * 서버가 연결되지 않은 MVP 에서도 화면은 막히지 않는다 — '유출 조회는 서버 연결 후' 로 표시하고
 * 도메인·2FA 점수만으로 평가한다.
 */
import { SUPABASE_ANON, SUPABASE_URL, backendConfigured } from './config';

export interface Breach {
  name: string;
  title: string;
  date: string;
  dataClasses: string[];
}

export type LeakResult =
  | { status: 'unconfigured' }
  | { status: 'clean'; checkedAt: number }
  | { status: 'breached'; count: number; breaches: Breach[]; checkedAt: number }
  | { status: 'error'; message: string };

export const leaksConfigured = () => backendConfigured();

export async function checkLeaks(email: string): Promise<LeakResult> {
  if (!backendConfigured()) return { status: 'unconfigured' };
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
    if (!res.ok) {
      return { status: 'error', message: `조회 서버 응답 ${res.status}` };
    }
    const data = (await res.json()) as { breaches?: Breach[]; count?: number; error?: string };
    if (data.error) return { status: 'error', message: data.error };
    const breaches = data.breaches ?? [];
    if (!breaches.length) return { status: 'clean', checkedAt: Date.now() };
    return { status: 'breached', count: data.count ?? breaches.length, breaches, checkedAt: Date.now() };
  } catch {
    return { status: 'error', message: '유출 조회 서버에 연결하지 못했습니다' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
