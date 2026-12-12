/**
 * GoPlus Security 공개 API — 지갑 승인(Approve)·주소·토큰 위험 조회.
 *
 * 쓰는 엔드포인트(모두 무인증·무키 공개):
 *  · GET /api/v2/token_approval_security/{chainId}?addresses={wallet}   지갑이 각 토큰에 허용한 승인 목록
 *  · GET /api/v1/address_security/{address}?chain_id={chainId}         주소 평판(피싱·자금세탁 등)
 *  · GET /api/v1/token_security/{chainId}?contract_addresses={token}   토큰 위험(허니팟·세금·권한)
 *  · GET /api/v1/approval_security/{chainId}?contract_addresses={c}    승인 대상 컨트랙트 위험
 *
 * 키가 필요한 유료 플랜으로 옮길 때도 키는 앱 번들에 넣지 말고 서버 프록시로 옮긴다.
 * 여기서는 무키 한도(대략 분당 수십 회)를 넘지 않도록 스캔 1회에 최대 5~6회만 호출한다.
 */
import { translate, type Key, type Lang } from './i18n';
import type { RiskLevel } from '../theme';
import { getJson } from './http';

export type ChainId = '1' | '10' | '56' | '61' | '137' | '8453' | '42161' | '43114';

export interface Chain {
  id: ChainId;
  ko: string;
  en: string;
  short: string;
  explorer: string;
}

export const CHAINS: Chain[] = [
  { id: '1', ko: '이더리움', en: 'Ethereum', short: 'ETH', explorer: 'https://etherscan.io' },
  { id: '56', ko: 'BNB 체인', en: 'BNB Chain', short: 'BSC', explorer: 'https://bscscan.com' },
  { id: '137', ko: '폴리곤', en: 'Polygon', short: 'POL', explorer: 'https://polygonscan.com' },
  { id: '8453', ko: '베이스', en: 'Base', short: 'BASE', explorer: 'https://basescan.org' },
  { id: '42161', ko: '아비트럼', en: 'Arbitrum', short: 'ARB', explorer: 'https://arbiscan.io' },
  { id: '10', ko: '옵티미즘', en: 'Optimism', short: 'OP', explorer: 'https://optimistic.etherscan.io' },
  { id: '43114', ko: '아발란체', en: 'Avalanche', short: 'AVAX', explorer: 'https://snowtrace.io' },
  { id: '61', ko: '이더리움클래식', en: 'Ethereum Classic', short: 'ETC', explorer: 'https://etc.blockscout.com' },
];

export const chainOf = (id: string): Chain => CHAINS.find((c) => c.id === id) ?? CHAINS[0];
export const chainName = (id: string, lang: Lang) => {
  const c = chainOf(id);
  return lang === 'ko' ? c.ko : c.en;
};
export const explorerAddress = (chain: string, address: string) => `${chainOf(chain).explorer}/address/${address}`;

/** 공식 Revoke.cash 로 보낸다. 앱은 서명하지 않는다 — 사용자가 지갑에서 직접 회수한다. */
export const revokeUrl = (chain: string, address: string) =>
  `https://revoke.cash/address/${address}?chainId=${chain}`;

/** GoPlus 가 돌려주는 위험 행동 코드의 표기. 사전에 없으면 코드를 읽기 좋게 편다. */
export const BEHAVIOR_CODES = new Set([
  'honeypot_related_address',
  'fake_standard_interface',
  'stealing_attack',
  'phishing_activities',
  'blacklist_doubt',
  'money_laundering',
  'cybercrime',
  'darkweb_transactions',
  'mixer',
  'sanctioned',
  'fake_kyc',
  'financial_crime',
  'gas_abuse',
  'malicious_mining_activities',
  'fake_token',
  'reinit',
  'contract_address',
  'number_of_malicious_contracts_created',
  'honeypot_related',
  'transfer_pausable',
]);

export const behaviorLabel = (code: string, lang: Lang): string =>
  BEHAVIOR_CODES.has(code) ? translate(lang, `gp.behavior.${code}` as Key) : code.replace(/_/g, ' ');

// ---------------------------------------------------------------------------
// 응답 타입 (필요한 필드만)
// ---------------------------------------------------------------------------
interface GpEnvelope<T> {
  code: number;
  message: string;
  result: T | null;
}

interface GpApproval {
  approved_contract: string;
  approved_amount: string;
  approved_time?: number;
  initial_approval_time?: number;
  hash?: string;
  address_info?: {
    contract_name?: string | null;
    tag?: string | null;
    is_contract?: number;
    doubt_list?: number;
    trust_list?: number;
    is_open_source?: number;
    malicious_behavior?: string[] | null;
    deployed_time?: number;
  } | null;
}

export interface GpApprovalToken {
  token_address: string;
  chain_id: string;
  token_name: string;
  token_symbol: string;
  decimals: number;
  balance: string;
  is_open_source: number;
  malicious_address: number;
  malicious_behavior: string[] | null;
  approved_list: GpApproval[];
}

export interface GpAddressRisk {
  contract_address?: string;
  phishing_activities?: string;
  stealing_attack?: string;
  blacklist_doubt?: string;
  sanctioned?: string;
  money_laundering?: string;
  cybercrime?: string;
  darkweb_transactions?: string;
  mixer?: string;
  fake_kyc?: string;
  financial_crime?: string;
  gas_abuse?: string;
  malicious_mining_activities?: string;
  honeypot_related_address?: string;
  fake_token?: string;
  fake_standard_interface?: string;
  reinit?: string;
  number_of_malicious_contracts_created?: string;
  [k: string]: string | undefined;
}

export interface GpTokenSecurity {
  token_name?: string;
  token_symbol?: string;
  total_supply?: string;
  holder_count?: string;
  is_honeypot?: string;
  honeypot_with_same_creator?: string;
  buy_tax?: string;
  sell_tax?: string;
  is_mintable?: string;
  hidden_owner?: string;
  can_take_back_ownership?: string;
  selfdestruct?: string;
  is_proxy?: string;
  is_open_source?: string;
  is_blacklisted?: string;
  transfer_pausable?: string;
  trading_cooldown?: string;
  personal_slippage_modifiable?: string;
  cannot_buy?: string;
  owner_change_balance?: string;
  is_anti_whale?: string;
  anti_whale_modifiable?: string;
  slippage_modifiable?: string;
  external_call?: string;
  trust_list?: string;
  is_in_cex?: { listed?: string; cex_list?: string[] };
  is_in_dex?: string;
}

interface GpContractApproval {
  contract_name?: string;
  tag?: string;
  is_open_source?: number;
  is_proxy?: number;
  trust_list?: number;
  doubt_list?: number;
  malicious_behavior?: string[] | null;
  contract_scan?: {
    approval_abuse?: number;
    blacklist?: number;
    selfdestruct?: number;
    privilege_withdraw?: number;
    withdraw_missing?: number;
  } | null;
  risky_approval?: { risk?: string | null; value?: number } | null;
}

// ---------------------------------------------------------------------------
// 위험 분석 결과
// ---------------------------------------------------------------------------
export interface ApprovalFinding {
  id: string;
  tokenSymbol: string;
  tokenName: string;
  tokenAddress: string;
  spender: string;
  spenderName: string;
  spenderTag: string | null;
  amountText: string;
  unlimited: boolean;
  level: RiskLevel;
  deduct: number;
  reasons: string[];
  malicious: boolean;
  verified: boolean;
  doubt: boolean;
  trusted: boolean;
  approvedAt?: number;
  hash?: string;
  decimals: number;
}

export interface WalletReport {
  kind: 'wallet';
  address: string;
  /** EVM 체인 ID 또는 'sol'·'trx' 같은 네트워크 키 */
  chainId: string;
  /** networks.ts 의 NetId (ETH·SOL·TRX …) */
  netId?: string;
  /** 공개 API로 실제 조회했는가 */
  live?: boolean;
  scannedAt: number;
  score: number;
  level: RiskLevel;
  total: number;
  dangerCount: number;
  warnCount: number;
  safeCount: number;
  findings: ApprovalFinding[];
  phishing: GpAddressRisk | null;
  phishingFlags: string[];
  /** 화면 상단에 한 줄로 보여 줄 요약(잔액·위임 건수 등) */
  note?: string;
  balanceText?: string;
  error?: string;
}

export interface TokenFinding {
  label: string;
  detail: string;
  level: RiskLevel;
  deduct: number;
}

export interface ContractReport {
  kind: 'contract';
  address: string;
  chainId: ChainId;
  scannedAt: number;
  score: number;
  level: RiskLevel;
  name: string;
  symbol: string;
  isToken: boolean;
  findings: TokenFinding[];
  phishingFlags: string[];
  error?: string;
}

const ZERO_ADDRESS = /^0x0{40}$/i;
export const isEvmAddress = (v: string) => /^0x[0-9a-fA-F]{40}$/.test(v.trim());
export const shortAddr = (a: string, n = 6) =>
  a.length <= n * 2 + 2 ? a : `${a.slice(0, n + 2)}…${a.slice(-n)}`;

/** 2^128 이상은 실사용에서 무제한 승인으로 본다. */
function isUnlimited(amount: string, decimals: number): boolean {
  if (!amount) return false;
  const t = amount.trim();
  if (/^(unlimited|infinite|max)$/i.test(t)) return true;
  const digits = t.replace(/^0+/, '');
  if (digits.length >= 40) return true;
  const n = Number(t) / Math.pow(10, Math.max(0, decimals || 0));
  return Number.isFinite(n) && n > 1e18;
}

function amountText(amount: string, decimals: number, unlimited: boolean, lang: Lang): string {
  if (unlimited) return translate(lang, 'gp.amount.unlimited');
  const d = Math.max(0, Math.min(30, decimals || 0));
  const n = Number(amount) / Math.pow(10, d);
  if (!Number.isFinite(n)) return translate(lang, 'gp.amount.raw', { amount });
  if (lang === 'ko') {
    if (n >= 1e12) return `${(n / 1e12).toFixed(2)}조`;
    if (n >= 1e8) return `${(n / 1e8).toFixed(2)}억`;
  } else {
    if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  }
  if (n >= 1e4) return `${Math.round(n).toLocaleString('en-US')}`;
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n === 0) return '0';
  return n.toPrecision(3);
}

function riskOfApproval(a: GpApproval, token: GpApprovalToken, decimals: number, lang: Lang): ApprovalFinding {
  const info = a.address_info ?? {};
  const malicious = Number(info.doubt_list ?? 0) > 0 || Number(token.malicious_address ?? 0) > 0;
  const behaviors = Array.from(
    new Set([...(info.malicious_behavior ?? []), ...(token.malicious_behavior ?? [])].filter(Boolean)),
  );
  const verified = Number(info.is_open_source ?? token.is_open_source ?? 0) > 0;
  const trusted = Number(info.trust_list ?? 0) > 0;
  const unlimited = isUnlimited(a.approved_amount ?? '', decimals);

  const reasons: string[] = [];
  let deduct = 0;

  if (malicious) {
    deduct += 34;
    const label = behaviors.length
      ? behaviors.map((b) => behaviorLabel(b, lang)).join(', ')
      : lang === 'ko'
        ? '악성 주소'
        : 'malicious address';
    reasons.push(translate(lang, 'gp.reason.malicious', { label }));
  }
  if (unlimited) {
    deduct += 13;
    reasons.push(translate(lang, 'gp.reason.unlimited'));
  }
  if (!verified && !trusted) {
    deduct += 6;
    reasons.push(translate(lang, 'gp.reason.unverified'));
  }

  const level: RiskLevel = deduct >= 30 ? 'danger' : deduct >= 10 ? 'warn' : 'safe';

  return {
    id: `${token.token_address}-${a.approved_contract}`,
    tokenSymbol: token.token_symbol || shortAddr(token.token_address, 4),
    tokenName: token.token_name || translate(lang, 'gp.token.unnamed'),
    tokenAddress: token.token_address,
    spender: a.approved_contract,
    spenderName: info.contract_name || info.tag || shortAddr(a.approved_contract, 5),
    spenderTag: info.tag ?? null,
    amountText: amountText(a.approved_amount ?? '', decimals, unlimited, lang),
    unlimited,
    level,
    deduct,
    reasons,
    malicious,
    verified,
    doubt: Number(info.doubt_list ?? 0) > 0,
    trusted,
    approvedAt: a.approved_time,
    hash: a.hash,
    decimals,
  };
}

/** 주소 평판 응답에서 켜진 항목만 뽑는다. */
export function phishingFlags(risk: GpAddressRisk | null, lang: Lang = 'en'): string[] {
  if (!risk) return [];
  const out: string[] = [];
  const skip = new Set(['contract_address', 'data_source', 'number_of_malicious_contracts_created']);
  for (const [k, v] of Object.entries(risk)) {
    if (skip.has(k)) continue;
    if (v === '1') out.push(behaviorLabel(k, lang));
  }
  return out;
}

function scoreFrom(findings: ApprovalFinding[], phishing: string[]): number {
  let s: number;
  if (!findings.length) {
    s = 100;
  } else {
    // 승인 건수에 따라 위험 비율로 계산한다. 승인이 100건이라고 무조건 0점이 되지 않게,
    // '전체 중 위험한 승인의 비중'을 제곱근으로 눌러 점수에 반영한다.
    const weighted = findings.reduce((sum, f) => sum + f.deduct, 0);
    const ratio = Math.min(1, weighted / (findings.length * 34));
    s = Math.round(100 - 92 * Math.sqrt(ratio));
  }
  if (phishing.length) s = Math.min(s, 45);
  return Math.max(0, Math.min(100, s));
}

/** 화면(홈)에서 승인 영역만 따로 볼 때 쓰는 점수. */
export function approvalScoreOf(findings: ApprovalFinding[], phishing: string[]): number {
  return scoreFrom(findings, phishing);
}

// ---------------------------------------------------------------------------
// 공개 호출
// ---------------------------------------------------------------------------

/** 지갑이 허용한 토큰 승인 목록을 실제로 조회한다. */
export async function fetchWalletApprovals(chainId: ChainId, address: string) {
  const url = `https://api.gopluslabs.io/api/v2/token_approval_security/${chainId}?addresses=${address.toLowerCase()}`;
  // 회수 후 바로 다시 스캔하는 경우가 많아 승인 목록은 10초만 재사용한다.
  const r = await getJson<GpEnvelope<GpApprovalToken[]>>(url, { cacheMs: 10000, timeout: 15000 });
  if (!r.ok) return { ok: false as const, error: r.error, code: 0 };
  if (r.data.code !== 1) {
    // GoPlus 는 한도 초과를 HTTP 200 + code(4029 등)로 돌려줄 때가 있다.
    const limited = /limit|too many|frequen/i.test(r.data.message ?? '') || r.data.code === 4029;
    return { ok: false as const, error: r.data.message || '', code: r.data.code, limited };
  }
  return { ok: true as const, tokens: r.data.result ?? [], code: 1, limited: false };
}

export async function fetchAddressRisk(chainId: ChainId, address: string) {
  const url = `https://api.gopluslabs.io/api/v1/address_security/${address.toLowerCase()}?chain_id=${chainId}`;
  const r = await getJson<GpEnvelope<GpAddressRisk>>(url, { cacheMs: 5 * 60000 });
  if (!r.ok) return null;
  if (r.data.code !== 1) return null;
  return r.data.result;
}

export async function fetchTokenSecurity(chainId: ChainId, contract: string) {
  const url = `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${contract}`;
  const r = await getJson<GpEnvelope<Record<string, GpTokenSecurity>>>(url, { cacheMs: 5 * 60000 });
  if (!r.ok) return null;
  if (r.data.code !== 1 || !r.data.result) return null;
  return r.data.result[contract.toLowerCase()] ?? Object.values(r.data.result)[0] ?? null;
}

export async function fetchContractApproval(chainId: ChainId, contract: string) {
  const url = `https://api.gopluslabs.io/api/v1/approval_security/${chainId}?contract_addresses=${contract}`;
  const r = await getJson<GpEnvelope<GpContractApproval>>(url, { cacheMs: 5 * 60000 });
  if (!r.ok) return null;
  if (r.data.code !== 1) return null;
  return r.data.result;
}

/** 지갑 스캔 한 번. 승인 목록 + 주소 평판을 함께 조회해 점수·사유를 만든다. */
export async function scanWallet(
  chainId: ChainId,
  address: string,
  netId?: string,
  lang: Lang = 'en',
): Promise<WalletReport> {
  const [approvals, risk] = await Promise.all([
    fetchWalletApprovals(chainId, address),
    fetchAddressRisk(chainId, address),
  ]);

  if (!approvals.ok) {
    const error = approvals.limited
      ? translate(lang, 'gp.error.limit')
      : translate(lang, 'gp.error.failed', { code: approvals.code || 0 });
    return {
      kind: 'wallet',
      address,
      chainId,
      netId,
      live: true,
      scannedAt: Date.now(),
      score: 0,
      level: 'warn',
      total: 0,
      dangerCount: 0,
      warnCount: 0,
      safeCount: 0,
      findings: [],
      phishing: risk,
      phishingFlags: phishingFlags(risk, lang),
      error,
    };
  }

  const findings: ApprovalFinding[] = [];
  for (const t of approvals.tokens) {
    const decimals = Number(t.decimals ?? 0);
    for (const a of t.approved_list ?? []) {
      findings.push(riskOfApproval(a, t, decimals, lang));
    }
  }

  // 위험 → 주의 → 안전 순, 같은 등급은 최근 승인 순.
  const order: Record<RiskLevel, number> = { danger: 0, warn: 1, safe: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level] || (b.approvedAt ?? 0) - (a.approvedAt ?? 0));

  const flags = phishingFlags(risk, lang);
  const score = scoreFrom(findings, flags);
  return {
    kind: 'wallet',
    address,
    chainId,
    netId,
    live: true,
    scannedAt: Date.now(),
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    total: findings.length,
    dangerCount: findings.filter((f) => f.level === 'danger').length,
    warnCount: findings.filter((f) => f.level === 'warn').length,
    safeCount: findings.filter((f) => f.level === 'safe').length,
    findings,
    phishing: risk,
    phishingFlags: flags,
    error: undefined,
  };
}

/** 토큰·컨트랙트 주소를 토큰 위험 + 승인 위험 두 관점에서 본다. */
export async function scanContract(chainId: ChainId, address: string, lang: Lang = 'en'): Promise<ContractReport> {
  const [token, approval, risk] = await Promise.all([
    fetchTokenSecurity(chainId, address),
    fetchContractApproval(chainId, address),
    fetchAddressRisk(chainId, address),
  ]);

  const findings: TokenFinding[] = [];
  let name = '';
  let symbol = '';
  let isToken = false;
  let score = 100;

  const add = (label: string, detail: string, level: RiskLevel, deduct: number) => {
    findings.push({ label, detail, level, deduct });
    score -= deduct;
  };
  const T = (k: Key, vars?: Record<string, string | number>) => translate(lang, k, vars);

  if (token) {
    isToken = true;
    name = token.token_name ?? '';
    symbol = token.token_symbol ?? '';
    if (token.is_honeypot === '1') add(T('gp.c.honeypot'), T('gp.c.honeypotDetail'), 'danger', 45);
    const buy = Number(token.buy_tax ?? 0) * 100;
    const sell = Number(token.sell_tax ?? 0) * 100;
    if (buy >= 10 || sell >= 10) {
      add(T('gp.c.tax'), T('gp.c.taxDetail', { buy: buy.toFixed(0), sell: sell.toFixed(0) }), 'danger', 25);
    }
    if (token.hidden_owner === '1') add(T('gp.c.hiddenOwner'), T('gp.c.hiddenOwnerDetail'), 'danger', 25);
    if (token.can_take_back_ownership === '1') add(T('gp.c.reclaim'), T('gp.c.reclaimDetail'), 'danger', 20);
    if (token.selfdestruct === '1') add(T('gp.c.selfdestruct'), T('gp.c.selfdestructDetail'), 'danger', 20);
    if (token.is_mintable === '1') add(T('gp.c.mintable'), T('gp.c.mintableDetail'), 'warn', 12);
    if (token.is_blacklisted === '1') add(T('gp.c.blacklist'), T('gp.c.blacklistDetail'), 'warn', 10);
    if (token.transfer_pausable === '1') add(T('gp.c.pausable'), T('gp.c.pausableDetail'), 'warn', 8);
    if (token.trading_cooldown === '1') add(T('gp.c.cooldown'), T('gp.c.cooldownDetail'), 'warn', 5);
    if (token.personal_slippage_modifiable === '1' || token.slippage_modifiable === '1')
      add(T('gp.c.slippage'), T('gp.c.slippageDetail'), 'warn', 8);
    if (token.cannot_buy === '1') add(T('gp.c.cannotBuy'), T('gp.c.cannotBuyDetail'), 'warn', 8);
    if (token.is_open_source === '0') add(T('gp.c.closedSource'), T('gp.c.closedSourceDetail'), 'warn', 10);
    if (token.owner_change_balance === '1') add(T('gp.c.ownerBalance'), T('gp.c.ownerBalanceDetail'), 'danger', 25);
    if (token.is_in_cex?.listed === '1' && findings.length === 0) {
      add(
        T('gp.c.listed'),
        T('gp.c.listedDetail', { cex: (token.is_in_cex.cex_list ?? []).slice(0, 3).join(', ') }),
        'safe',
        0,
      );
    }
  }

  if (approval) {
    isToken = isToken || Number(approval.is_open_source ?? 0) === 1;
    if ((approval.malicious_behavior ?? []).length) {
      add(
        T('gp.c.maliciousHistory'),
        (approval.malicious_behavior ?? []).map((b) => behaviorLabel(b, lang)).join(', '),
        'danger',
        40,
      );
    }
    const abuse = Number(approval.contract_scan?.approval_abuse ?? 0);
    if (abuse > 0) add(T('gp.c.approvalAbuse'), T('gp.c.approvalAbuseDetail'), 'danger', 30);
    const risky = approval.risky_approval?.risk;
    if (risky && /[1-9]/.test(risky)) add(T('gp.c.riskyApproval'), `risky_approval=${risky}`, 'warn', 15);
    if (Number(approval.doubt_list ?? 0) > 0) add(T('gp.c.doubtList'), T('gp.c.doubtListDetail'), 'warn', 15);
    if (Number(approval.trust_list ?? 0) > 0 && findings.length === 0)
      add(T('gp.c.trusted'), T('gp.c.trustedDetail'), 'safe', 0);
    if (!approval.contract_name && !isToken) {
      add(T('gp.c.unknown'), T('gp.c.unknownDetail'), 'warn', 10);
    }
  }

  const flags = phishingFlags(risk, lang);
  if (flags.length) score -= 45;

  // 주요 거래소에 상장됐거나 GoPlus 신뢰 목록에 있는 토큰은 소유자 권한(발행·정지·블랙리스트)이
  // 있어도 '사기'로 단정하지 않는다. 점수를 주의 하한으로 눌러 준다.
  const wellKnown =
    token?.is_in_cex?.listed === '1' || token?.trust_list === '1' || Number(approval?.trust_list ?? 0) > 0;
  const hardDanger = findings.some((f) => f.level === 'danger' && f.deduct >= 40);
  if (wellKnown && !hardDanger) {
    if (!findings.some((f) => f.label === T('gp.c.wellKnown'))) {
      findings.push({
        label: T('gp.c.wellKnown'),
        detail: T('gp.c.wellKnownDetail'),
        level: 'safe',
        deduct: 0,
      });
    }
    score = Math.max(score, 55);
  }

  const s = Math.max(0, Math.min(100, Math.round(score)));
  const order: Record<RiskLevel, number> = { danger: 0, warn: 1, safe: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level] || b.deduct - a.deduct);
  return {
    kind: 'contract',
    address,
    chainId,
    scannedAt: Date.now(),
    score: s,
    level: s >= 80 ? 'safe' : s >= 55 ? 'warn' : 'danger',
    name: name || approval?.contract_name || T('gp.contract.unnamed'),
    symbol: symbol || (approval?.tag ?? ''),
    isToken,
    findings,
    phishingFlags: flags,
    error: !token && !approval ? T('gp.contract.notFound') : undefined,
  };
}
