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
import type { RiskLevel } from '../theme';
import { getJson } from './http';
import { lookupDomain } from './phishing';

const DISPOSABLE = new Set([
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org',
  'yopmail.com', 'throwawaymail.com', 'dispostable.com', 'trashmail.com', 'fakeinbox.com',
  'sharklasers.com', 'maildrop.cc', 'getnada.com', 'mohmal.com', 'emailondeck.com', 'burnermail.io',
]);

const PROVIDERS: { domains: string[]; name: string; secure: boolean }[] = [
  { domains: ['gmail.com', 'googlemail.com'], name: 'Gmail (Google)', secure: true },
  { domains: ['naver.com'], name: '네이버 메일', secure: true },
  { domains: ['daum.net', 'hanmail.net', 'kakao.com'], name: '다음·카카오 메일', secure: true },
  { domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'], name: 'Outlook (Microsoft)', secure: true },
  { domains: ['icloud.com', 'me.com', 'mac.com'], name: 'iCloud (Apple)', secure: true },
  { domains: ['proton.me', 'protonmail.com'], name: 'Proton Mail', secure: true },
  { domains: ['yahoo.com'], name: 'Yahoo 메일', secure: false },
  { domains: ['nate.com'], name: '네이트 메일', secure: false },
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
export async function analyzeEmail(raw: string): Promise<EmailCheck> {
  const { valid, local, domain } = parseEmail(raw);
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
      reasons: ['이메일 주소 형식이 올바르지 않습니다.'],
      checkedAt: Date.now(),
    };
  }

  const provider = PROVIDERS.find((p) => p.domains.includes(domain))?.name ?? null;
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

  evidence.push({ k: '메일 도메인', v: domain, state: 'neutral' });
  if (provider) evidence.push({ k: '메일 서비스', v: provider, state: 'good' });

  if (!mx.ok) {
    evidence.push({ k: 'MX 레코드', v: '조회하지 못했습니다(네트워크)', state: 'neutral' });
  } else if (hasMx) {
    score += 15;
    evidence.push({ k: 'MX 레코드', v: '있음 — 메일을 받을 수 있는 도메인', state: 'good' });
  } else {
    score -= 25;
    evidence.push({ k: 'MX 레코드', v: '없음', state: 'bad' });
    reasons.push('메일을 받을 수 없는 도메인입니다. 주소를 다시 확인하세요.');
  }

  if (!txt.ok) {
    evidence.push({ k: 'SPF', v: '조회하지 못했습니다(네트워크)', state: 'neutral' });
  } else if (spf) {
    score += 12;
    evidence.push({ k: 'SPF', v: '설정됨 — 발신 위조를 줄이는 레코드', state: 'good' });
  } else {
    score -= 8;
    evidence.push({ k: 'SPF', v: '없음', state: 'bad' });
    reasons.push('SPF 레코드가 없어 이 도메인을 사칭한 메일이 발송될 수 있습니다.');
  }

  if (!dmarcTxt.ok) {
    evidence.push({ k: 'DMARC', v: '조회하지 못했습니다(네트워크)', state: 'neutral' });
  } else if (dmarcRaw) {
    if (policy === 'reject') {
      score += 18;
      evidence.push({ k: 'DMARC', v: 'p=reject (가장 강함)', state: 'good' });
    } else if (policy === 'quarantine') {
      score += 13;
      evidence.push({ k: 'DMARC', v: 'p=quarantine', state: 'good' });
    } else {
      score += 6;
      evidence.push({ k: 'DMARC', v: `p=${policy ?? 'none'} (모니터링 단계)`, state: 'neutral' });
    }
  } else {
    score -= 10;
    evidence.push({ k: 'DMARC', v: '없음', state: 'bad' });
    reasons.push('DMARC 정책이 없습니다. 사칭 메일이 스팸함으로 걸러지지 않을 수 있습니다.');
  }

  if (ageDays != null) {
    const v = ageDays < 365 ? `${ageDays}일 전 등록` : `${Math.floor(ageDays / 365)}년 전 등록`;
    evidence.push({ k: '도메인 나이', v, state: ageDays < 90 ? 'bad' : 'good' });
    if (ageDays < 90) {
      score -= 25;
      reasons.push(`도메인을 만든 지 ${ageDays}일밖에 되지 않았습니다. 임시로 만든 메일 도메인일 수 있습니다.`);
    } else if (ageDays > 730) {
      score += 10;
    }
  }

  if (disposable) {
    score -= 45;
    evidence.push({ k: '일회용 메일', v: '예 — 계정 복구·인증에 부적합', state: 'bad' });
    reasons.push('일회용(임시) 메일 서비스입니다. 계정 인증·복구용으로 쓰지 마세요.');
  }
  if (role) {
    score -= 5;
    reasons.push(`'${role}'는 여러 사람이 함께 쓰는 대표 주소입니다. 개인 계정 인증에는 쓰지 마세요.`);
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

export const TWOFA_ITEMS: TwofaItem[] = [
  { key: 'exchange', label: '거래소·은행 앱에 2단계 인증(OTP)', hint: '업비트·빗썸·은행 앱의 OTP/보안카드', weight: 22 },
  { key: 'google', label: '구글 계정에 2단계 인증 또는 패스키', hint: '비밀번호만으로 로그인되지 않게', weight: 22 },
  { key: 'unique', label: '사이트마다 다른 비밀번호', hint: '한 곳이 유출돼도 다른 곳은 안전하게', weight: 16 },
  { key: 'manager', label: '비밀번호 관리자 사용', hint: '기억 대신 생성·보관', weight: 14 },
  { key: 'recovery', label: '복구 코드를 오프라인에 보관', hint: '종이·암호화된 메모', weight: 14 },
  { key: 'email2fa', label: '이메일 계정에도 2단계 인증', hint: '모든 계정 복구의 출발점', weight: 12 },
];

export function twofaScore(selected: Record<string, boolean>): number {
  return TWOFA_ITEMS.reduce((s, it) => s + (selected[it.key] ? it.weight : 0), 0);
}

export function twofaLevel(score: number): RiskLevel {
  return score >= 80 ? 'safe' : score >= 50 ? 'warn' : 'danger';
}
