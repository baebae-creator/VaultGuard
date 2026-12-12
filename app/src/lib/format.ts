/** 화면 표기용 포맷 도우미. */
import { translate, type Lang } from './i18n';

export function relTime(ts: number | null | undefined, lang: Lang = 'en'): string {
  if (!ts) return translate(lang, 'fmt.noRecord');
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return translate(lang, 'fmt.justNow');
  if (min < 60) return translate(lang, 'fmt.minAgo', { n: min });
  const hr = Math.floor(min / 60);
  if (hr < 24) return translate(lang, 'fmt.hrAgo', { n: hr });
  const d = new Date(ts);
  const md = `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;
  if (hr < 48) return translate(lang, 'fmt.yesterday', { md });
  return `${md} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function dateTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(
    d.getHours(),
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function shortAddr(a: string, n = 5): string {
  if (!a) return '';
  return a.length <= n * 2 + 2 ? a : `${a.slice(0, n + 2)}…${a.slice(-n)}`;
}

export function clamp(n: number, lo = 0, hi = 100): number {
  return Math.max(lo, Math.min(hi, n));
}

/** 큰 수를 짧게. 영어권은 K/M/B, 한국어는 만/억. */
export function compact(n: number, lang: Lang = 'en'): string {
  if (!Number.isFinite(n)) return '—';
  if (lang === 'ko') {
    if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(1)}억`;
    if (Math.abs(n) >= 1e4) return `${(n / 1e4).toFixed(1)}만`;
  } else {
    if (Math.abs(n) >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
    if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    if (Math.abs(n) >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  }
  if (Math.abs(n) >= 1000) return n.toLocaleString('en-US');
  return String(Math.round(n * 100) / 100);
}

export function pct(n: number): string {
  return `${Math.round(n)}%`;
}

/** 'yyyy-mm-dd' 형태의 날짜만 남긴다. */
export const dateOnly = (iso?: string | null): string => (iso ? iso.slice(0, 10) : '');
