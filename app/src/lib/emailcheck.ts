/**
 * 이메일·계정 보안 점검.
 *
 *  · 도메인 쪽은 실제 공개 데이터로 확인한다 — Cloudflare DNS over HTTPS 로 MX·SPF·DMARC 레코드를 읽고,
 *    RDAP 로 도메인 나이를 본다(둘 다 무키·공개).
 *  · 유출 이력(HIBP)은 유료 키가 필요하므로 앱에 키를 넣지 않는다. Supabase Edge Function
 *    `vaultguard-hibp` 가 서버에서 키를 들고 조회하고, 앱은 그 함수만 부른다.
 *    서버가 아직 연결되지 않았으면 도메인·2FA 점수만으로 동작한다(기능이 막히지 않는다).
 *  · 2FA 는 사용자가 직접 확인한 체크리스트로 점수를 낸다 — 앱이 계정에 로그인할 수 없기 때문에
 *    '확인 질문' 방식이 유일하게 정직한 방법이다.
 */
import { translate, type Lang } from './i18n';
import type { RiskLevel } from '../theme';
import { getJson } from './http';
import { lookupDomain } from './phishing';

const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org',
  'yopmail.com', 'throwawaymail.com', 'dispostable.com', 'trashmail.com', 'fakeinbox.com',
  'sharklasers.com', 'maildrop.cc', 'getnada.com', 'mohmal.com', 'emailondeck.com', 'burnermail.io',
]);

const PROVIDERS: { domains: string[]; name: { en: string; ko: string }; secure: boolean }[] = [
  { domains: ['gmail.com', 'googlemail.com'], name: { en: 'Gmail (Google)', ko: 'Gmail (Google)' }, secure: true },
  { domains: ['naver.com'], name: { en: 'Naver Mail', ko: '네이버 메일' }, secure: true },
  { domains: ['daum.net', 'hanmail.net', 'kakao.com'], name: { en: 'Daum · Kakao Mail', ko: '다음·카카오 메일' }, secure: true },
  { domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'], name: { en: 'Outlook (Microsoft)', ko: 'Outlook (Microsoft)' }, secure: true },
  { domains: ['icloud.com', 'me.com', 'mac.com'], name: { en: 'iCloud (Apple)', ko: 'iCloud (Apple)' }, secure: true },
  { domains: ['proton.me', 'protonmail.com'], name: { en: 'Proton Mail', ko: 'Proton Mail' }, secure: true },
  { domains: ['yahoo.com'], name: { en: 'Yahoo Mail', ko: 'Yahoo 메일' }, secure: false },
  { domains: ['nate.com'], name: { en: 'Nate Mail', ko: '네이트 메일' }, secure: false },
];

const ROLE_LOCAL = ['admin', 'info', 'support', 'help', 'master', 'webmaster', 'postmaster', 'no-reply', 'noreply', 'test'];

export interface EmailEvidence {
  k: string;
  v: string;
  state: 'good' | 'bad' | 'neutral';
}

export interface EmailCheck {
  email: string;
  valid: boolean;
  local: string;
  domain: string;
  provider: string | null;
  disposable: boolean;
  role: string | null;
  plusTag: boolean;
  mx: boolean;
  spf: boolean;
  dmarc: { present: boolean; policy: string | null };
  domainAgeDays: number | null;
  score: number;
  level: RiskLevel;
  evidence: EmailEvidence[];
  reasons: string[];
  checkedAt: number;
}

async function dns(name: string, type: 'MX' | 'TXT'): Promise<{ ok: boolean; answers: string[] }> {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
  const r = await getJson<{ Status: number; Answer?: { data?: string }[] }>(url, {
    accept: 'application/dns-json',
    timeout: 8000,
  });
  if (!r.ok) return { ok: false, answers: [] };
  return { ok: true, answers: (r.data.Answer ?? []).map((a) => a.data ?? '') };
}

export function parseEmail(raw: string): { valid: boolean; local: string; domain: string } {
  const email = raw.trim().toLowerCase();
  const m = /^([a-z0-9.!#$%&'*+/=?^_`{|}~-]+)@([a-z0-9-]+(\.[a-z0-9-]+)+)$/.exec(email);
  if (!m) return { valid: false, local: '', domain: '' };
  return { valid: true, local: m[1], domain: m[2] };
}

/** 이메일 입력 → 도메인 기준 '계정 보안 점수'(0~100). 2FA 는 화면에서 따로 합산한다. */
export async function analyzeEmail(raw: string, lang: Lang = 'en'): Promise<EmailCheck> {
  const { valid, local, domain } = parseEmail(raw);
  const T = (k: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, k, vars);
  if (!valid) {
    return {
      email: raw.trim(),
      valid: false,
      local: '',
      domain: '',
      provider: null,
      disposable: false,
      role: null,
      plusTag: false,
      mx: false,
      spf: false,
      dmarc: { present: false, policy: null },
      domainAgeDays: null,
      score: 0,
      level: 'danger',
      evidence: [],
      reasons: [T('email.reason.invalid')],
      checkedAt: Date.now(),
    };
  }

  const provider = PROVIDERS.find((p) => p.domains.includes(domain))?.name[lang] ?? null;
  const disposable = DISPOSABLE.has(domain);
  const role = ROLE_LOCAL.includes(local.split('+')[0]) ? local.split('+')[0] : null;
  const plusTag = local.includes('+');

  const [mx, txt, dmarcTxt, info] = await Promise.all([
    dns(domain, 'MX'),
    dns(domain, 'TXT'),
    dns(`_dmarc.${domain}`, 'TXT'),
    provider ? Promise.resolve(null) : lookupDomain(domain),
  ]);

  const hasMx = mx.answers.some((a) => /mail|smtp|mx|google|outlook|naver|kakao/i.test(a) || a.length > 0);
  const spf = txt.answers.some((a) => /v=spf1/i.test(a));
  const dmarcRaw = dmarcTxt.answers.find((a) => /v=DMARC1/i.test(a)) ?? null;
  const policy = dmarcRaw ? (/p=([a-z]+)/i.exec(dmarcRaw)?.[1]?.toLowerCase() ?? null) : null;
  const ageDays = info?.ageDays ?? null;

  const evidence: EmailEvidence[] = [];
  const reasons: string[] = [];
  let score = 45;

  evidence.push({ k: T('email.evDomain'), v: domain, state: 'neutral' });
  if (provider) evidence.push({ k: T('email.evProvider'), v: provider, state: 'good' });

  if (!mx.ok) {
    evidence.push({ k: T('email.evMx'), v: T('email.evMxFail'), state: 'neutral' });
  } else if (hasMx) {
    score += 15;
    evidence.push({ k: T('email.evMx'), v: T('email.evMxOk'), state: 'good' });
  } else {
    score -= 25;
    evidence.push({ k: T('email.evMx'), v: T('email.evMxNone'), state: 'bad' });
    reasons.push(T('email.reason.noMx'));
  }

  if (!txt.ok) {
    evidence.push({ k: T('email.evSpf'), v: T('email.evMxFail'), state: 'neutral' });
  } else if (spf) {
    score += 12;
    evidence.push({ k: T('email.evSpf'), v: T('email.evSpfOk'), state: 'good' });
  } else {
    score -= 8;
    evidence.push({ k: T('email.evSpf'), v: T('email.evSpfNone'), state: 'bad' });
    reasons.push(T('email.reason.noSpf'));
  }

  if (!dmarcTxt.ok) {
    evidence.push({ k: T('email.evDmarc'), v: T('email.evMxFail'), state: 'neutral' });
  } else if (dmarcRaw) {
    if (policy === 'reject') {
      score += 18;
      evidence.push({ k: T('email.evDmarc'), v: T('email.evDmarcReject'), state: 'good' });
    } else if (policy === 'quarantine') {
      score += 13;
      evidence.push({ k: T('email.evDmarc'), v: T('email.evDmarcQuarantine'), state: 'good' });
    } else {
      score += 6;
      evidence.push({ k: T('email.evDmarc'), v: T('email.evDmarcMonitor', { policy: policy ?? 'none' }), state: 'neutral' });
    }
  } else {
    score -= 10;
    evidence.push({ k: T('email.evDmarc'), v: T('email.evDmarcNone'), state: 'bad' });
    reasons.push(T('email.reason.noDmarc'));
  }

  if (ageDays != null) {
    const v = ageDays < 365 ? T('email.evAgeDays', { n: ageDays }) : T('email.evAgeYears', { n: Math.floor(ageDays / 365) });
    evidence.push({ k: T('email.evAge'), v, state: ageDays < 90 ? 'bad' : 'good' });
    if (ageDays < 90) {
      score -= 25;
      reasons.push(T('email.reason.young', { n: ageDays }));
    } else if (ageDays > 730) {
      score += 10;
    }
  }

  if (disposable) {
    score -= 45;
    evidence.push({ k: T('email.evDisposable'), v: T('email.evDisposableYes'), state: 'bad' });
    reasons.push(T('email.reason.disposable'));
  }
  if (role) {
    score -= 5;
    reasons.push(T('email.reason.role', { role }));
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  return {
    email: raw.trim().toLowerCase(),
    valid: true,
    local,
    domain,
    provider,
    disposable,
    role,
    plusTag,
    mx: hasMx,
    spf,
    dmarc: { present: !!dmarcRaw, policy },
    domainAgeDays: ageDays,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    evidence,
    reasons,
    checkedAt: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// 2FA 체크리스트
// ---------------------------------------------------------------------------
export interface TwofaItem {
  key: string;
  label: string;
  hint: string;
  weight: number;
}

/** 언어권에 맞는 2FA 체크리스트. 순서·가중치는 언어와 무관하게 같다. */
export function twofaItems(lang: Lang = 'en'): TwofaItem[] {
  const T = (k: Parameters<typeof translate>[1]) => translate(lang, k);
  return [
    { key: 'exchange', label: T('email.twofa.exchange'), hint: T('email.twofa.exchangeHint'), weight: 22 },
    { key: 'google', label: T('email.twofa.google'), hint: T('email.twofa.googleHint'), weight: 22 },
    { key: 'unique', label: T('email.twofa.unique'), hint: T('email.twofa.uniqueHint'), weight: 16 },
    { key: 'manager', label: T('email.twofa.manager'), hint: T('email.twofa.managerHint'), weight: 14 },
    { key: 'recovery', label: T('email.twofa.recovery'), hint: T('email.twofa.recoveryHint'), weight: 14 },
    { key: 'email2fa', label: T('email.twofa.email2fa'), hint: T('email.twofa.email2faHint'), weight: 12 },
  ];
}

export function twofaScore(selected: Record<string, boolean>): number {
  return twofaItems('en').reduce((s, it) => s + (selected[it.key] ? it.weight : 0), 0);
}

export function twofaLevel(score: number): RiskLevel {
  return score >= 80 ? 'safe' : score >= 50 ? 'warn' : 'danger';
}
