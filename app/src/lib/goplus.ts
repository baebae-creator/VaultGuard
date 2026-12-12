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
import type { RiskLevel } from '../theme';
import { getJson } from './http';

export type ChainId = '1' | '10' | '56' | '61' | '137' | '8453' | '42161' | '43114';

export interface Chain {
  id: ChainId;
  ko: string;
  short: string;
  explorer: string;
}

export const CHAINS: Chain[] = [
  { id: '1', ko: '이더리움', short: 'ETH', explorer: 'https://etherscan.io' },
  { id: '56', ko: 'BNB 체인', short: 'BSC', explorer: 'https://bscscan.com' },
  { id: '137', ko: '폴리곤', short: 'POL', explorer: 'https://polygonscan.com' },
  { id: '8453', ko: '베이스', short: 'BASE', explorer: 'https://basescan.org' },
  { id: '42161', ko: '아비트럼', short: 'ARB', explorer: 'https://arbiscan.io' },
  { id: '10', ko: '옵티미즘', short: 'OP', explorer: 'https://optimistic.etherscan.io' },
  { id: '43114', ko: '아발란체', short: 'AVAX', explorer: 'https://snowtrace.io' },
  { id: '61', ko: '이더리움클래식', short: 'ETC', explorer: 'https://etc.blockscout.com' },
];

export const chainOf = (id: string): Chain => CHAINS.find((c) => c.id === id) ?? CHAINS[0];
export const explorerAddress = (chain: string, address: string) => `${chainOf(chain).explorer}/address/${address}`;

/** 공식 Revoke.cash 로 보낸다. 앱은 서명하지 않는다 — 사용자가 지갑에서 직접 회수한다. */
export const revokeUrl = (chain: string, address: string) =>
  `https://revoke.cash/address/${address}?chainId=${chain}`;

export const BEHAVIOR_KO: Record<string, string> = {
  honeypot_related_address: '허니팟 연관 주소',
  fake_standard_interface: '가짜 토큰 인터페이스',
  stealing_attack: '자산 탈취 공격 이력',
  phishing_activities: '피싱 활동',
  blacklist_doubt: '블랙리스트 의심',
  money_laundering: '자금세탁',
  cybercrime: '사이버 범죄',
  darkweb_transactions: '다크웹 거래',
  mixer: '믹서 사용',
  sanctioned: '제재 대상',
  fake_kyc: '가짜 KYC',
  financial_crime: '금융 범죄',
  gas_abuse: '가스 어뷰징',
  malicious_mining_activities: '악성 채굴',
  fake_token: '가짜 토큰',
  reinit: '재초기화 취약점',
  contract_address: '컨트랙트 주소',
  number_of_malicious_contracts_created: '악성 컨트랙트 배포',
  honeypot_related: '허니팟 연관',
  transfer_pausable: '전송 일시정지 가능',
};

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

function amountText(amount: string, decimals: number, unlimited: boolean): string {
  if (unlimited) return '무제한 승인';
  const d = Math.max(0, Math.min(30, decimals || 0));
  const n = Number(amount) / Math.pow(10, d);
  if (!Number.isFinite(n)) return `${amount} (원시값)`;
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}조`;
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}억`;
  if (n >= 1e4) return `${Math.round(n).toLocaleString('en-US')}`;
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n === 0) return '0';
  return n.toPrecision(3);
}

function riskOfApproval(a: GpApproval, token: GpApprovalToken, decimals: number): ApprovalFinding {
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
    const label = behaviors.length ? behaviors.map((b) => BEHAVIOR_KO[b] ?? b).join(', ') : '악성 주소';
    reasons.push(`승인 대상이 악성·의심 주소로 표시됨 (${label})`);
  }
  if (unlimited) {
    deduct += 13;
    reasons.push('금액 제한 없는 무제한 승인 — 지갑의 토큰 전량을 가져갈 수 있음');
  }
  if (!verified && !trusted) {
    deduct += 6;
    reasons.push('소스가 검증되지 않은 컨트랙트');
  }

  const level: RiskLevel = deduct >= 30 ? 'danger' : deduct >= 10 ? 'warn' : 'safe';

  return {
    id: `${token.token_address}-${a.approved_contract}`,
    tokenSymbol: token.token_symbol || shortAddr(token.token_address, 4),
    tokenName: token.token_name || '이름 없는 토큰',
    tokenAddress: token.token_address,
    spender: a.approved_contract,
    spenderName: info.contract_name || info.tag || shortAddr(a.approved_contract, 5),
    spenderTag: info.tag ?? null,
    amountText: amountText(a.approved_amount ?? '', decimals, unlimited),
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
export function phishingFlags(risk: GpAddressRisk | null): string[] {
  if (!risk) return [];
  const out: string[] = [];
  const skip = new Set(['contract_address', 'data_source', 'number_of_malicious_contracts_created']);
  for (const [k, v] of Object.entries(risk)) {
    if (skip.has(k)) continue;
    if (v === '1') out.push(BEHAVIOR_KO[k] ?? k.replace(/_/g, ' '));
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
  if (!r.ok) return { ok: false as const, error: r.error };
  if (r.data.code !== 1) {
    // GoPlus 는 한도 초과를 HTTP 200 + code(4029 등)로 돌려줄 때가 있다.
    const limited = /limit|too many|frequen/i.test(r.data.message ?? '') || r.data.code === 4029;
    return {
      ok: false as const,
      error: limited ? 'GoPlus 조회 한도 초과 — 1분 뒤 다시 시도하세요' : r.data.message || `조회 실패(code ${r.data.code})`,
    };
  }
  return { ok: true as const, tokens: r.data.result ?? [] };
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
export async function scanWallet(chainId: ChainId, address: string, netId?: string): Promise<WalletReport> {
  const [approvals, risk] = await Promise.all([
    fetchWalletApprovals(chainId, address),
    fetchAddressRisk(chainId, address),
  ]);

  if (!approvals.ok) {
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
      phishingFlags: phishingFlags(risk),
      error: approvals.error,
    };
  }

  const findings: ApprovalFinding[] = [];
  for (const t of approvals.tokens) {
    const decimals = Number(t.decimals ?? 0);
    for (const a of t.approved_list ?? []) {
      findings.push(riskOfApproval(a, t, decimals));
    }
  }

  // 위험 → 주의 → 안전 순, 같은 등급은 최근 승인 순.
  const order: Record<RiskLevel, number> = { danger: 0, warn: 1, safe: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level] || (b.approvedAt ?? 0) - (a.approvedAt ?? 0));

  const flags = phishingFlags(risk);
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
export async function scanContract(chainId: ChainId, address: string): Promise<ContractReport> {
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

  if (token) {
    isToken = true;
    name = token.token_name ?? '';
    symbol = token.token_symbol ?? '';
    if (token.is_honeypot === '1') add('허니팟', '사고 팔 수는 있지만 되팔 수 없는 토큰입니다.', 'danger', 45);
    const buy = Number(token.buy_tax ?? 0) * 100;
    const sell = Number(token.sell_tax ?? 0) * 100;
    if (buy >= 10 || sell >= 10) {
      add('과도한 거래 세금', `매수 ${buy.toFixed(0)}% · 매도 ${sell.toFixed(0)}% 세금이 붙습니다.`, 'danger', 25);
    }
    if (token.hidden_owner === '1') add('숨은 소유자', '소유자 권한이 숨겨져 있어 언제든 조작될 수 있습니다.', 'danger', 25);
    if (token.can_take_back_ownership === '1') add('소유권 회수 가능', '내 지갑으로 보낸 토큰을 회수할 수 있는 권한이 남아 있습니다.', 'danger', 20);
    if (token.selfdestruct === '1') add('자기 파괴 함수', '컨트랙트가 스스로 파괴될 수 있는 함수가 있습니다.', 'danger', 20);
    if (token.is_mintable === '1') add('무한 발행 가능', '소유자가 토큰을 계속 찍어낼 수 있습니다.', 'warn', 12);
    if (token.is_blacklisted === '1') add('블랙리스트 기능', '소유자가 특정 지갑의 전송을 막을 수 있습니다.', 'warn', 10);
    if (token.transfer_pausable === '1') add('전송 일시정지', '소유자가 모든 전송을 멈출 수 있습니다.', 'warn', 8);
    if (token.trading_cooldown === '1') add('매매 쿨다운', '매매 후 일정 시간 동안 다시 거래할 수 없습니다.', 'warn', 5);
    if (token.personal_slippage_modifiable === '1' || token.slippage_modifiable === '1')
      add('슬리피지 조작 가능', '소유자가 슬리피지를 임의로 바꿀 수 있습니다.', 'warn', 8);
    if (token.cannot_buy === '1') add('매수 불가', '일반 지갑에서 매수할 수 없는 상태입니다.', 'warn', 8);
    if (token.is_open_source === '0') add('소스 미공개', '컨트랙트 소스가 공개되지 않아 동작을 검증할 수 없습니다.', 'warn', 10);
    if (token.owner_change_balance === '1') add('소유자 잔액 변경', '소유자가 다른 지갑의 잔액을 바꿀 수 있습니다.', 'danger', 25);
    if (token.is_in_cex?.listed === '1' && findings.length === 0) {
      add('주요 거래소 상장', `거래소 상장: ${(token.is_in_cex.cex_list ?? []).slice(0, 3).join(', ')}`, 'safe', 0);
    }
  }

  if (approval) {
    isToken = isToken || Number(approval.is_open_source ?? 0) === 1;
    if ((approval.malicious_behavior ?? []).length) {
      add(
        '악성 컨트랙트 이력',
        (approval.malicious_behavior ?? []).map((b) => BEHAVIOR_KO[b] ?? b).join(', '),
        'danger',
        40,
      );
    }
    const abuse = Number(approval.contract_scan?.approval_abuse ?? 0);
    if (abuse > 0) add('승인 남용 위험', '승인 후 자산을 빼갈 수 있는 함수 패턴이 발견됐습니다.', 'danger', 30);
    const risky = approval.risky_approval?.risk;
    if (risky && /[1-9]/.test(risky)) add('위험한 승인 패턴', `risky_approval=${risky}`, 'warn', 15);
    if (Number(approval.doubt_list ?? 0) > 0) add('의심 목록', 'GoPlus 의심 주소 목록에 있습니다.', 'warn', 15);
    if (Number(approval.trust_list ?? 0) > 0 && findings.length === 0)
      add('신뢰 목록', 'GoPlus 신뢰 목록에 등록된 컨트랙트입니다.', 'safe', 0);
    if (!approval.contract_name && !isToken) {
      add('확인되지 않은 컨트랙트', '토큰·승인 정보가 없습니다. 주소를 다시 확인하세요.', 'warn', 10);
    }
  }

  const flags = phishingFlags(risk);
  if (flags.length) score -= 45;

  // 주요 거래소에 상장됐거나 GoPlus 신뢰 목록에 있는 토큰은 소유자 권한(발행·정지·블랙리스트)이
  // 있어도 '사기'로 단정하지 않는다. 점수를 주의 하한으로 눌러 준다.
  const wellKnown =
    token?.is_in_cex?.listed === '1' || token?.trust_list === '1' || Number(approval?.trust_list ?? 0) > 0;
  if (wellKnown && !findings.some((f) => f.level === 'danger' && /허니팟|탈취|자기 파괴/.test(f.label))) {
    if (!findings.some((f) => f.label === '주요 거래소 상장 · 신뢰 목록')) {
      findings.push({
        label: '주요 거래소 상장 · 신뢰 목록',
        detail: '여러 거래소에 상장되어 있고 GoPlus 신뢰/상장 목록에 있습니다. 위 항목은 소유자 권한이며 사기 이력과는 다릅니다.',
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
    name: name || approval?.contract_name || '이름 없는 컨트랙트',
    symbol: symbol || (approval?.tag ?? ''),
    isToken,
    findings,
    phishingFlags: flags,
    error: !token && !approval ? '이 체인에서 컨트랙트 정보를 찾지 못했습니다.' : undefined,
  };
}
