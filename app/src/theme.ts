/**
 * VaultGuard 디자인 토큰 — 구루픽과 같은 다크 핀테크 톤.
 *
 * 밤색 바탕(#0B0D12) 위에 살짝 떠오른 카드(#131722), 얇은 보더,
 * 에메랄드(안전)·앰버(주의)·레드(위험) 세 가지 상태색만 쓴다.
 * 둥근 카드(16)와 알약(999), 시스템 산세리프 본문 + 테크 산세리프(Oxanium) 숫자·워드마크. 명조체는 쓰지 않는다.
 */
import type { Lang } from './lib/i18n';

export const C = {
  bg: '#0B0D12',
  bgDeep: '#07080C',
  surface: '#131722',
  surfaceAlt: '#1A1F2B',
  surfaceHi: '#232A38',
  border: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.16)',

  text: '#F5F7FA',
  textSub: '#8B93A7',
  textFaint: '#5C6478',

  green: '#10B981',
  greenBright: '#34D399',
  greenBg: 'rgba(16,185,129,0.14)',
  greenLine: 'rgba(16,185,129,0.45)',
  red: '#EF4444',
  redBright: '#F87171',
  redBg: 'rgba(239,68,68,0.13)',
  amber: '#F59E0B',
  amberBright: '#FBBF24',
  amberBg: 'rgba(245,158,11,0.14)',
  blue: '#3B82F6',
  blueBg: 'rgba(59,130,246,0.16)',
  purple: '#8B5CF6',
  purpleBg: 'rgba(139,92,246,0.16)',
  cyan: '#06B6D4',
  cyanBg: 'rgba(6,182,212,0.14)',
  slate: '#64748B',

  white: '#FFFFFF',
  scrim: 'rgba(3,5,9,0.78)',
  navBg: 'rgba(11,13,18,0.97)',
} as const;

export const S = {
  screenX: 18,
  radius: 16,
  radiusSm: 12,
  pill: 999,
  rule: 1,
} as const;

/**
 * 브랜드 서체 — 테크 산세리프 Oxanium(Google Fonts).
 * 워드마크·큰 숫자처럼 '기계적인' 자리에만 쓰고, 한글 본문은 시스템 산세리프를 그대로 둔다.
 */
export const FONT = {
  tech: 'Oxanium_800ExtraBold',
  techSemi: 'Oxanium_600SemiBold',
} as const;

export const T = {
  display: { fontSize: 27, lineHeight: 35, letterSpacing: -0.7, fontWeight: '700' as const, color: C.text },
  h1: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontWeight: '700' as const, color: C.text },
  h2: { fontSize: 17, lineHeight: 23, letterSpacing: -0.2, fontWeight: '700' as const, color: C.text },
  h3: { fontSize: 15, lineHeight: 20, letterSpacing: -0.1, fontWeight: '600' as const, color: C.text },
  numLg: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.6,
    fontWeight: '700' as const,
    color: C.text,
    fontFamily: FONT.tech,
  },
  num: {
    fontSize: 21,
    lineHeight: 26,
    letterSpacing: -0.2,
    fontWeight: '700' as const,
    color: C.text,
    fontFamily: FONT.tech,
  },
  numSm: {
    fontSize: 16,
    lineHeight: 21,
    letterSpacing: 0,
    fontWeight: '700' as const,
    color: C.text,
    fontFamily: FONT.techSemi,
  },
  body: { fontSize: 14, lineHeight: 21, color: C.text },
  bodySm: { fontSize: 13, lineHeight: 19, color: C.textSub },
  meta: { fontSize: 12, lineHeight: 17, color: C.textSub },
  micro: { fontSize: 10.5, lineHeight: 14, letterSpacing: 1.1, fontWeight: '600' as const, color: C.textSub },
  tag: { fontSize: 11, lineHeight: 15, fontWeight: '600' as const, color: C.textSub },
  mono: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: 'monospace' as const,
    color: C.textSub,
    letterSpacing: 0.1,
  },
} as const;

/** 체인별 포인트 색. 배지·점·차트가 같은 색을 쓴다. */
export const CHAIN_COLORS: Record<string, string> = {
  '1': '#627EEA',
  '56': '#F0B90B',
  '137': '#8247E5',
  '8453': '#3B82F6',
  '42161': '#28A0F0',
  '43114': '#E84142',
};

export type RiskLevel = 'safe' | 'warn' | 'danger';

/** 위험 등급의 색·배경·언어별 라벨. */
export const LEVEL: Record<RiskLevel, { ko: string; en: string; fg: string; bg: string; line: string }> = {
  safe: { ko: '안전', en: 'Safe', fg: C.greenBright, bg: C.greenBg, line: C.greenLine },
  warn: { ko: '주의', en: 'Caution', fg: C.amberBright, bg: C.amberBg, line: 'rgba(245,158,11,0.45)' },
  danger: { ko: '위험', en: 'At risk', fg: C.redBright, bg: C.redBg, line: 'rgba(239,68,68,0.45)' },
};

/** 0~100 점수를 등급으로 바꾼다. */
export function levelOf(score: number): RiskLevel {
  if (score >= 80) return 'safe';
  if (score >= 55) return 'warn';
  return 'danger';
}

export const levelColor = (level: RiskLevel) => LEVEL[level].fg;

/** 언어별 등급 라벨(안전/주의/위험 ↔ Safe/Caution/At risk). */
export const levelLabel = (lang: Lang, level: RiskLevel) => (lang === 'ko' ? LEVEL[level].ko : LEVEL[level].en);
