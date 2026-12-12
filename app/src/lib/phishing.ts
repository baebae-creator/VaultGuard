/**
 * 스미싱·피싱 링크 검사 — 붙여넣은 문자·링크를 실제로 분석한다.
 *
 * 하는 일
 *  1) 문자 안의 링크를 뽑아 도메인·경로를 분해한다.
 *  2) RDAP(rdap.org, 공개·무키)로 도메인 등록일을 조회해 '만든 지 며칠'인지 본다.
 *  3) 단축URL·유사 도메인(호모그래프)·의심 TLD·브랜드 사칭·IP 주소·스미싱 키워드를 함께 채점한다.
 *
 * 링크를 클릭하지 않는다. 문자열만 읽는다.
 */
import { translate, type Key, type Lang } from './i18n';
import type { RiskLevel } from '../theme';
import { getJson } from './http';

const URL_RE =
  /((?:https?:\/\/)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{2,})(?::\d{2,5})?(?:\/[^\s<>"'{}|\\^`[\]]*)?)/gi;

const SHORTENERS = new Set([
  'bit.ly', 't.co', 'goo.gl', 'tinyurl.com', 'me2.do', 'url.kr', 'vo.la', 'han.gl', 'buly.kr',
  'cutt.ly', 'is.gd', 'ow.ly', 'buff.ly', 'rebrand.ly', 's.id', 't.ly', 'shorturl.at', 'nanoid.kr',
  'abit.ly', 'link.kt', 'lurl.kr', 'qt.ax', 'zrr.kr', 'han.gl',
]);

const SUSPICIOUS_TLDS = new Set([
  'zip', 'mov', 'top', 'xyz', 'click', 'work', 'gq', 'tk', 'ml', 'ga', 'cf', 'icu', 'buzz',
  'rest', 'cam', 'monster', 'cfd', 'loan', 'men', 'date', 'quest', 'sbs', 'surf', 'bar', 'best',
  'life', 'lol', 'bond', 'cyou', 'fit', 'shop', 'store', 'live', 'online', 'site', 'space', 'website',
]);

const SMISHING_KEYWORDS = [
  '대출', '환급', '지원금', '당첨', '미납', '과태료', '범칙금', '압류', '소송', '채권',
  '검찰', '경찰', '법원', '수사', '고소', '계좌', '송금', '입금', '본인확인', '인증번호',
  '배송', '택배', '주소지', '반송', '보안', '잠금', '해외결제', '승인취소', '카드정지',
  '고객센터', '상담원', '투자', '수익', '리딩방', '코인', '에어드랍', '무료', '이벤트',
  '최대', '100%', '긴급', '즉시', '폐업', '세무', '국세청', '건강보험', '요금', '연체',
];

/** 브랜드 사칭 판정에 쓰는 실제 공식 도메인. */
const BRANDS: Record<string, string[]> = {
  kb: ['kbstar.com', 'kbbank.co.kr', 'kbcard.com'],
  국민: ['kbstar.com', 'kbbank.co.kr'],
  신한: ['shinhan.com', 'shinhanbank.net', 'shinhancard.com'],
  하나: ['hanabank.com', 'hanacard.co.kr'],
  우리: ['wooribank.com', 'wooricard.com'],
  농협: ['nonghyup.com', 'nhcard.co.kr'],
  ibk: ['ibk.co.kr'],
  기업은행: ['ibk.co.kr'],
  카카오: ['kakao.com', 'kakaobank.com', 'kakaopay.com'],
  카카오뱅크: ['kakaobank.com'],
  네이버: ['naver.com', 'naver.me'],
  토스: ['toss.im', 'tossbank.com'],
  쿠팡: ['coupang.com'],
  배달의민족: ['baemin.com'],
  업비트: ['upbit.com'],
  빗썸: ['bithumb.com'],
  코인원: ['coinone.co.kr'],
  바이낸스: ['binance.com'],
  구글: ['google.com', 'goo.gl'],
  애플: ['apple.com'],
  삼성: ['samsung.com'],
  마이크로소프트: ['microsoft.com', 'live.com'],
  페이팔: ['paypal.com'],
  우체국: ['epost.go.kr', 'koreapost.go.kr'],
  정부24: ['gov.kr'],
  경찰: ['police.go.kr'],
  검찰: ['spo.go.kr'],
  국세청: ['nts.go.kr'],
  건강보험: ['nhis.or.kr'],
  코레일: ['korail.com', 'letskorail.com'],
  넷플릭스: ['netflix.com'],
  인스타그램: ['instagram.com'],
};

/**
 * 도메인·경로에 들어가는 영문 브랜드 토큰 → 공식 도메인.
 * 한글 브랜드명은 URL 에서 퍼센트 인코딩되므로 위 BRANDS 는 경로를 디코딩한 뒤에만 맞는다.
 * 짧은 토큰(kb·nh 등)은 오탐이 많아 '-', '.', '/' 로 끊긴 단어일 때만 본다.
 */
const BRAND_TOKENS: Record<string, string[]> = {
  kbstar: ['kbstar.com'],
  kbbank: ['kbstar.com', 'kbbank.co.kr'],
  kbcard: ['kbcard.com'],
  shinhan: ['shinhan.com', 'shinhanbank.net', 'shinhancard.com'],
  hanabank: ['hanabank.com'],
  woori: ['wooribank.com', 'wooricard.com', 'woorifg.com'],
  nonghyup: ['nonghyup.com', 'nhcard.co.kr'],
  kakao: ['kakao.com', 'kakaobank.com', 'kakaopay.com', 'kakaocorp.com'],
  kakaobank: ['kakaobank.com'],
  kakaopay: ['kakaopay.com'],
  naver: ['naver.com', 'naver.me', 'navercorp.com'],
  tossbank: ['tossbank.com'],
  coupang: ['coupang.com'],
  baemin: ['baemin.com'],
  upbit: ['upbit.com'],
  bithumb: ['bithumb.com'],
  coinone: ['coinone.co.kr'],
  korbit: ['korbit.co.kr'],
  binance: ['binance.com'],
  metamask: ['metamask.io'],
  google: ['google.com', 'google.co.kr', 'goo.gl'],
  apple: ['apple.com', 'icloud.com'],
  icloud: ['icloud.com', 'apple.com'],
  samsung: ['samsung.com'],
  microsoft: ['microsoft.com', 'live.com'],
  paypal: ['paypal.com'],
  epost: ['epost.go.kr', 'koreapost.go.kr'],
  korail: ['korail.com', 'letskorail.com'],
  netflix: ['netflix.com'],
  instagram: ['instagram.com'],
  hometax: ['hometax.go.kr'],
  nhis: ['nhis.or.kr'],
  cjlogistics: ['cjlogistics.com'],
  hanjin: ['hanjin.com', 'hanjin.co.kr'],
};
const SHORT_BRAND_TOKENS: Record<string, string[]> = {
  kb: ['kbstar.com', 'kbbank.co.kr', 'kbcard.com'],
  nh: ['nonghyup.com', 'nhcard.co.kr', 'nhqv.com'],
  ibk: ['ibk.co.kr'],
  toss: ['toss.im', 'tossbank.com'],
  hana: ['hanabank.com', 'hanacard.co.kr'],
  cj: ['cjlogistics.com', 'cj.net'],
  nts: ['nts.go.kr'],
};

/** 유사 도메인(타이포스쿼팅) 비교 대상 — 자주 사칭되는 공식 도메인. */
const LOOKALIKE_TARGETS = Array.from(
  new Set([...Object.values(BRANDS).flat(), ...Object.values(BRAND_TOKENS).flat()]),
).filter((d) => !SHORTENERS.has(d));

/** 두 문자열의 편집 거리(작은 문자열 전용). */
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** 0↔o, 1↔l, rn↔m 같은 눈속임 문자를 펴서 비교한다. */
const deconfuse = (s: string) =>
  s.replace(/rn/g, 'm').replace(/vv/g, 'w').replace(/0/g, 'o').replace(/[1i|]/g, 'l').replace(/5/g, 's').replace(/3/g, 'e');

/** 공식 도메인과 1~2글자만 다른 도메인이면 그 공식 도메인을 돌려준다. */
export function lookalikeOf(domain: string): string | null {
  const name = domain.split('.')[0];
  if (name.length < 4) return null;
  for (const official of LOOKALIKE_TARGETS) {
    if (domain === official || domain.endsWith(`.${official}`)) return null;
  }
  for (const official of LOOKALIKE_TARGETS) {
    const oname = official.split('.')[0];
    if (oname.length < 4) continue;
    if (name === oname) return official; // 같은 이름, 다른 TLD (naver.top 등)
    if (deconfuse(name) === deconfuse(oname)) return official;
    const d = editDistance(name, oname);
    if (d === 1 || (d === 2 && oname.length >= 7)) return official;
  }
  return null;
}

export interface DomainInfo {
  registeredAt: string | null;
  ageDays: number | null;
  registrar: string | null;
  status: string | null;
  notFound: boolean;
}

export interface LinkEvidence {
  k: string;
  v: string;
  bad?: boolean;
}

export interface LinkCheck {
  url: string;
  host: string;
  domain: string;
  https: boolean;
  ipLiteral: boolean;
  shortener: boolean;
  punycode: boolean;
  suspiciousTld: boolean;
  brand: string | null;
  lookalike: string | null;
  keywordHits: string[];
  domainInfo: DomainInfo | null;
  score: number;
  level: RiskLevel;
  reasons: string[];
  evidence: LinkEvidence[];
}

export interface TextCheck {
  links: LinkCheck[];
  textKeywords: string[];
  score: number;
  level: RiskLevel;
  summary: string;
  checkedAt: number;
}

const cache = new Map<string, DomainInfo>();

/** 도메인의 등록 정보(RDAP). 실패하면 null — 점수에는 '확인 불가'로 반영한다. */
export async function lookupDomain(domain: string): Promise<DomainInfo | null> {
  const hit = cache.get(domain);
  if (hit) return hit;
  const r = await getJson<Record<string, unknown>>(`https://rdap.org/domain/${domain}`, {
    timeout: 9000,
    accept: 'application/rdap+json, application/json',
    cacheMs: 0,
  });
  if (!r.ok) {
    // 404 만 '등록 정보 없음'으로 확정해 기억한다. 일시적인 네트워크 실패는 기억하지 않는다(다음에 다시 조회).
    if (r.status === 404) {
      const info: DomainInfo = { registeredAt: null, ageDays: null, registrar: null, status: null, notFound: true };
      cache.set(domain, info);
      return info;
    }
    return null;
  }
  const d = r.data as {
    events?: { eventAction?: string; eventDate?: string }[];
    entities?: { roles?: string[]; vcardArray?: unknown[] }[];
    status?: string[];
  };
  const reg = (d.events ?? []).find((e) => (e.eventAction ?? '').toLowerCase() === 'registration');
  const registeredAt = reg?.eventDate ?? null;
  let ageDays: number | null = null;
  if (registeredAt) {
    const t = Date.parse(registeredAt);
    if (Number.isFinite(t)) ageDays = Math.max(0, Math.floor((Date.now() - t) / 86400000));
  }
  let registrar: string | null = null;
  for (const ent of d.entities ?? []) {
    if ((ent.roles ?? []).includes('registrar')) {
      const vcard = ent.vcardArray as unknown[] | undefined;
      const card = Array.isArray(vcard) && Array.isArray(vcard[1]) ? (vcard[1] as unknown[][]) : [];
      const fn = card.find((row) => Array.isArray(row) && row[0] === 'fn');
      if (fn && Array.isArray(fn) && typeof fn[3] === 'string') registrar = fn[3];
      break;
    }
  }
  const info: DomainInfo = {
    registeredAt,
    ageDays,
    registrar,
    status: (d.status ?? []).slice(0, 2).join(', ') || null,
    notFound: false,
  };
  cache.set(domain, info);
  return info;
}

/** 마지막 두 단계(예: co.kr 은 세 단계)를 등록 도메인으로 본다. */
export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().split('.');
  if (labels.length <= 2) return host.toLowerCase();
  const second = labels[labels.length - 2];
  const tld = labels[labels.length - 1];
  const krSecond = ['co', 'or', 'go', 'ac', 'ne', 'pe', 're', 'hs', 'ms', 'es', 'sc', 'kg'];
  if (tld.length === 2 && krSecond.includes(second)) return labels.slice(-3).join('.');
  return labels.slice(-2).join('.');
}

function safeUrl(raw: string): URL | null {
  const trimmed = raw.replace(/[),.;'"\]]+$/g, '');
  try {
    return new URL(trimmed.startsWith('http') ? trimmed : `http://${trimmed}`);
  } catch {
    return null;
  }
}

/** 문자 본문에서 링크를 뽑는다(최대 3개). */
export function extractUrls(text: string): string[] {
  const out: string[] = [];
  const re = new RegExp(URL_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const u = m[1];
    if (!u.includes('.') || u.length < 4) continue;
    if (out.some((x) => x === u)) continue;
    out.push(u);
    if (out.length >= 3) break;
  }
  return out;
}

export function smishingKeywords(text: string): string[] {
  const t = text.toLowerCase();
  return SMISHING_KEYWORDS.filter((k) => t.includes(k.toLowerCase())).slice(0, 6);
}

async function analyzeLink(raw: string, text: string, lang: Lang): Promise<LinkCheck | null> {
  const u = safeUrl(raw);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const cleanHost = host.replace(/^www\./, '');
  const domain = registrableDomain(cleanHost);
  const tld = domain.split('.').pop() ?? '';
  const ipLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost);
  const shortener = SHORTENERS.has(domain);
  const punycode = cleanHost.includes('xn--');
  const suspiciousTld = SUSPICIOUS_TLDS.has(tld);
  const keywordHits = smishingKeywords(text);

  // 브랜드 사칭: 공식 도메인이 아닌데 브랜드 이름이 도메인/경로에 들어간 경우.
  let brand: string | null = null;
  let path = u.pathname;
  try {
    path = decodeURIComponent(u.pathname);
  } catch {
    // 잘못된 인코딩은 원문 그대로 본다.
  }
  const haystack = `${cleanHost}${path}`.toLowerCase();
  const isOfficial = (official: string[]) => official.some((o) => domain === o || domain.endsWith(`.${o}`));
  for (const [name, official] of Object.entries(BRANDS)) {
    if (name.length < 2 || /^[a-z]+$/.test(name)) continue; // 영문은 아래 토큰 규칙으로 본다
    if (!haystack.includes(name)) continue;
    if (isOfficial(official)) continue;
    brand = name;
    break;
  }
  if (!brand) {
    for (const [name, official] of Object.entries(BRAND_TOKENS)) {
      if (haystack.includes(name) && !isOfficial(official)) {
        brand = name;
        break;
      }
    }
  }
  if (!brand) {
    const words = new Set(haystack.split(/[^a-z0-9]+/).filter(Boolean));
    for (const [name, official] of Object.entries(SHORT_BRAND_TOKENS)) {
      if (words.has(name) && !isOfficial(official)) {
        brand = name;
        break;
      }
    }
  }
  const lookalike = ipLiteral ? null : lookalikeOf(domain);

  const info = ipLiteral ? null : await lookupDomain(domain);
  const T = (k: Key, vars?: Record<string, string | number>) => translate(lang, k, vars);

  const reasons: string[] = [];
  const evidence: LinkEvidence[] = [];
  let score = 100;

  evidence.push({ k: T('link.evidenceDomain'), v: domain, bad: suspiciousTld || punycode });
  evidence.push({
    k: T('link.evidenceProtocol'),
    v: u.protocol === 'https:' ? T('link.evidenceHttps') : T('link.evidenceHttp'),
    bad: u.protocol !== 'https:',
  });

  if (info && !info.notFound && info.ageDays != null) {
    const days = info.ageDays;
    const v =
      days < 1
        ? T('ph.age.today')
        : days < 365
          ? T('ph.age.days', { n: days })
          : T('ph.age.years', { y: Math.floor(days / 365), m: Math.floor((days % 365) / 30) });
    evidence.push({ k: T('link.evidenceAge'), v, bad: days < 90 });
    if (days < 30) {
      score -= 45;
      reasons.push(T('ph.reason.newDomain', { n: days }));
    } else if (days < 90) {
      score -= 30;
      reasons.push(T('ph.reason.young90', { n: days }));
    } else if (days < 365) {
      score -= 12;
      reasons.push(T('ph.reason.underYear', { n: days }));
    }
    if (info.registrar) evidence.push({ k: T('link.evidenceRegistrar'), v: info.registrar });
  } else if (info?.notFound) {
    score -= 25;
    reasons.push(T('ph.reason.notFound'));
    evidence.push({ k: T('link.evidenceAge'), v: T('link.evidenceAgeNone'), bad: true });
  } else {
    score -= 5;
    evidence.push({ k: T('link.evidenceAge'), v: T('link.evidenceAgeFail'), bad: false });
  }

  if (!ipLiteral && u.protocol !== 'https:') {
    score -= 12;
    reasons.push(T('ph.reason.noHttps'));
  }
  if (shortener) {
    score -= 18;
    reasons.push(T('ph.reason.shortener'));
    evidence.push({ k: T('link.evidenceShort'), v: T('link.evidenceShortYes'), bad: true });
  }
  if (punycode) {
    score -= 30;
    reasons.push(T('ph.reason.punycode'));
  }
  if (suspiciousTld) {
    score -= 20;
    reasons.push(T('ph.reason.tld', { tld }));
  }
  if (ipLiteral) {
    score -= 30;
    reasons.push(T('ph.reason.ip'));
  }
  if (u.username || raw.includes('@') && /@.*\//.test(raw)) {
    score -= 25;
    reasons.push(T('ph.reason.at'));
  }
  if (brand) {
    score -= 28;
    reasons.push(T('ph.reason.brand', { brand }));
    evidence.push({ k: T('link.evidenceBrand'), v: T('link.evidenceBrandVal', { brand }), bad: true });
  }
  // 2년 넘게 운영된 도메인은 우연히 이름이 비슷한 정상 사이트일 수 있어 덜 깎는다.
  const oldDomain = (info?.ageDays ?? 0) > 730;
  if (lookalike && !brand) {
    score -= oldDomain ? 12 : 35;
    reasons.push(T(oldDomain ? 'ph.reason.lookalikeWeak' : 'ph.reason.lookalike', { official: lookalike }));
    evidence.push({ k: T('link.evidenceLookalike'), v: T('link.evidenceLookalikeVal', { official: lookalike }), bad: true });
  } else if (lookalike) {
    score -= 10;
    evidence.push({ k: T('link.evidenceLookalike'), v: T('link.evidenceLookalikeVal', { official: lookalike }), bad: true });
  }
  if (cleanHost.length > 32) {
    score -= 8;
    reasons.push(T('ph.reason.long'));
  }
  if (keywordHits.length) {
    score -= Math.min(24, keywordHits.length * 6);
    reasons.push(T('ph.reason.keywords', { words: keywordHits.join(', ') }));
  }

  if (!reasons.length) {
    reasons.push(T('ph.reason.clean'));
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    url: u.toString(),
    host: cleanHost,
    domain,
    https: u.protocol === 'https:',
    ipLiteral,
    shortener,
    punycode,
    suspiciousTld,
    brand,
    lookalike,
    keywordHits,
    domainInfo: info,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    reasons,
    evidence,
  };
}

/** 붙여넣은 문자·링크 전체를 검사한다. */
export async function analyzeText(input: string, lang: Lang = 'en'): Promise<TextCheck> {
  const T = (k: Key, vars?: Record<string, string | number>) => translate(lang, k, vars);
  const urls = extractUrls(input);
  // 링크 여러 개의 도메인 조회를 동시에 한다(순차로 하면 최대 3×9초).
  const links = (await Promise.all(urls.map((u) => analyzeLink(u, input, lang)))).filter(
    (l): l is LinkCheck => l !== null,
  );
  const keywords = smishingKeywords(input);
  let score = links.length ? Math.min(...links.map((l) => l.score)) : 100;
  if (!links.length) {
    score -= Math.min(30, keywords.length * 8);
    if (keywords.length >= 3) score -= 10;
  }
  score = Math.max(0, Math.min(100, Math.round(score)));

  let summary: string;
  if (!urls.length) {
    summary = keywords.length ? T('ph.summary.noLinkKeywords') : T('ph.summary.noLink');
  } else if (score >= 80) {
    summary = T('ph.summary.safe');
  } else if (score >= 55) {
    summary = T('ph.summary.warn');
  } else {
    summary = T('ph.summary.danger');
  }

  return {
    links,
    textKeywords: keywords,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    summary,
    checkedAt: Date.now(),
  };
}
