/**
 * 양자 내성(Quantum Readiness) 판정의 '순수 규칙'.
 *
 * 이 파일은 네트워크도, 언어도, React 도 쓰지 않는다 — 그래서 단위 테스트가
 * 규칙만 골라 검증할 수 있다. 실제 조회는 `quantum.ts` 가 공개 RPC·익스플로러로
 * 하고, 여기서는 그 결과(사실)만 받아 0~100 점과 등급, 대응 가이드를 만든다.
 *
 * ── 왜 '송금 횟수'가 기준인가 ─────────────────────────────────────────────
 *  · 비트코인·이더리움·트론 같은 ECDSA(secp256k1) 체인은 주소가 공개키의 해시다.
 *    입금만 받는 동안에는 공개키가 온체인에 없지만, 이 주소로 '한 번이라도 서명해
 *    보내면' 서명 안에 공개키가 들어가 블록에 영구히 남는다.
 *  · 공개키가 드러난 주소는, 충분히 큰 양자컴퓨터가 나오면 개인키를 계산해
 *    잔액을 그대로 가져갈 수 있다(쇼어 알고리즘). 그래서 '공개키 노출 여부'가
 *    양자 내성의 첫 기준이고, 노출된 뒤에는 '얼마를 그 주소에 두고 있는가'가
 *    두 번째 기준이다.
 *  · 솔라나·니어 암시적 계정은 주소 자체가 Ed25519 공개키다. 서명 여부와 무관하게
 *    공개키가 이미 공개돼 있으므로 '구조적 노출'로 따로 계산한다.
 *  · 컨트랙트 계정(스마트 컨트랙트)은 개인키가 없다 → 노출될 키가 없다.
 *
 * 과장하지 않는다: 이 점수는 '지금 당장 뚫린다'는 뜻이 아니라, 충분한 양자컴퓨터가
 * 생겼을 때 그 주소의 자금이 안전한가를 나타내는 준비도다.
 */
import { levelOf, type RiskLevel } from '../theme';

/** 주소에서 공개키가 어떻게 드러나는가. */
export type PubKeyModel =
  /** 서명(송금)하는 순간 공개키가 영구히 온체인에 남는다 — BTC·ETH·TRX 등 ECDSA */
  | 'revealed-on-sign'
  /** 주소 자체가 공개키다 — 솔라나·니어 암시적 계정(Ed25519) */
  | 'always-onchain'
  /** 개인키가 없는 컨트랙트 계정 */
  | 'no-key'
  /** 판정 규칙을 붙이지 못한 체인 */
  | 'unknown';

/** 노출 상태. */
export type PubKeyExposure = 'hidden' | 'exposed' | 'structural' | 'none' | 'unknown';

/** 온체인에서 읽어 온 '사실'. 네트워크 응답을 해석한 결과다. */
export interface QuantumFacts {
  model: PubKeyModel;
  /** 이 주소가 한 번이라도 서명(송금)했는가. null = 알 수 없음 */
  signed: boolean | null;
  /** 서명/송금 횟수 — 재사용(무거운 노출 이력) 판단에만 쓴다. */
  outgoing: number | null;
  /** 입금 횟수(주소 재사용). 알 수 없으면 null */
  incoming: number | null;
  /** 지금 이 주소에 자금이 있는가 */
  balanceAtRisk: boolean | null;
  /** EIP-7702 로 위임된 EOA — 코드가 붙었지만 개인키는 그대로 살아 있다 */
  delegated: boolean;
}

export type DeductionId = 'exposed' | 'structural' | 'reuse-incoming' | 'value-at-risk' | 'heavy-reuse' | 'delegated';

export interface QuantumDeduction {
  id: DeductionId;
  points: number;
}

export interface QuantumVerdict {
  /** 0~100. 판정 불가면 null */
  score: number | null;
  level: RiskLevel;
  exposure: PubKeyExposure;
  deductions: QuantumDeduction[];
}

/** 감점 가중치 — 화면의 '왜 이 점수인가'에 그대로 노출된다. */
export const QUANTUM_WEIGHTS = {
  /** 한 번이라도 서명해 공개키가 영구 노출된 주소 */
  exposedBySigning: 55,
  /** 주소 자체가 공개키인 체인(솔라나) */
  structuralExposure: 40,
  /** 서명은 안 했지만 같은 주소로 계속 받아 온 경우(재사용) */
  incomeReuse: 8,
  /** 노출된 주소에 자금이 남아 있는 경우 */
  valueExposed: 10,
  /** 노출된 주소로 10건 이상 서명 — 옮겨 가야 할 이력이 많다 */
  heavyReuse: 8,
  /** EIP-7702 위임 EOA — 코드가 붙어도 키는 그대로 살아 있다 */
  delegated: 5,
} as const;

/** 주소가 한 번이라도 서명했는지로 노출 상태를 정한다. */
export function exposureOf(f: QuantumFacts): PubKeyExposure {
  if (f.model === 'no-key') return 'none';
  if (f.model === 'unknown') return 'unknown';
  if (f.model === 'always-onchain') return 'structural';
  if (f.signed === true) return 'exposed';
  if (f.signed === false) return 'hidden';
  return 'unknown';
}

/** 사실 → 점수·등급·감점 내역. */
export function scoreQuantum(f: QuantumFacts): QuantumVerdict {
  const exposure = exposureOf(f);
  if (exposure === 'unknown') return { score: null, level: 'warn', exposure, deductions: [] };
  if (exposure === 'none') return { score: 100, level: 'safe', exposure, deductions: [] };

  const deductions: QuantumDeduction[] = [];
  if (exposure === 'exposed') deductions.push({ id: 'exposed', points: QUANTUM_WEIGHTS.exposedBySigning });
  if (exposure === 'structural') deductions.push({ id: 'structural', points: QUANTUM_WEIGHTS.structuralExposure });
  if (exposure === 'hidden' && (f.incoming ?? 0) > 0) {
    deductions.push({ id: 'reuse-incoming', points: QUANTUM_WEIGHTS.incomeReuse });
  }
  if (exposure === 'exposed' || exposure === 'structural') {
    if (f.balanceAtRisk) deductions.push({ id: 'value-at-risk', points: QUANTUM_WEIGHTS.valueExposed });
    if ((f.outgoing ?? 0) >= 10) deductions.push({ id: 'heavy-reuse', points: QUANTUM_WEIGHTS.heavyReuse });
  }
  if (f.delegated) deductions.push({ id: 'delegated', points: QUANTUM_WEIGHTS.delegated });

  const penalty = deductions.reduce((sum, d) => sum + d.points, 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  return { score, level: levelOf(score), exposure, deductions };
}

/** 화면에 보여 줄 대응 가이드 항목. 문구는 i18n 의 `q.g.*` 키로 만든다. */
export type GuidanceId =
  | 'keep-hidden'
  | 'per-payment'
  | 'move-funds'
  | 'fresh-address'
  | 'pq-wallet'
  | 'smart-wallet'
  | 'no-key'
  | 'delegated';

export function guidanceFor(f: QuantumFacts, v: QuantumVerdict): GuidanceId[] {
  const out: GuidanceId[] = [];
  switch (v.exposure) {
    case 'none':
      out.push('no-key');
      break;
    case 'hidden':
      out.push('keep-hidden');
      if ((f.incoming ?? 0) > 0) out.push('per-payment');
      out.push('pq-wallet');
      break;
    case 'exposed':
      if (f.balanceAtRisk) out.push('move-funds');
      out.push('fresh-address', 'pq-wallet');
      break;
    case 'structural':
      if (f.balanceAtRisk) out.push('move-funds');
      out.push('fresh-address', 'per-payment', 'pq-wallet');
      break;
    default:
      break;
  }
  if (f.delegated) out.push('delegated');
  if (f.model === 'always-onchain' && v.exposure === 'structural') out.push('smart-wallet');
  return out;
}

// ---------------------------------------------------------------------------
// 체인별 사실 해석 — 응답에서 필요한 값만 꺼낸다(네트워크 호출 없음)
// ---------------------------------------------------------------------------

/** 네트워크 계열 → 공개키 노출 방식. */
export function modelForFamily(family: string, address = ''): PubKeyModel {
  if (family === 'solana') return 'always-onchain';
  // 니어의 암시적 계정은 64자리 16진수 = Ed25519 공개키 그 자체다.
  if (family === 'near') return /^[0-9a-f]{64}$/i.test(address.trim()) ? 'always-onchain' : 'revealed-on-sign';
  if (family === 'evm' || family === 'btc' || family === 'tron' || family === 'doge' || family === 'ltc' || family === 'bch' || family === 'xrp') {
    return 'revealed-on-sign';
  }
  return 'unknown';
}

export const hexToBigInt = (hex: string | undefined | null): bigint => {
  if (!hex) return 0n;
  const clean = hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
  if (!clean || !/^[0-9a-f]+$/i.test(clean)) return 0n;
  try {
    return BigInt(`0x${clean}`);
  } catch {
    return 0n;
  }
};

export const hexToNumber = (hex: string | undefined | null): number | null => {
  if (hex == null) return null;
  const clean = hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
  if (!clean || !/^[0-9a-f]+$/i.test(clean)) return null;
  const n = Number.parseInt(clean, 16);
  return Number.isFinite(n) ? n : null;
};

/** EVM — eth_getTransactionCount / eth_getBalance / eth_getCode 결과. */
export function evmFacts(r: { nonce?: string | null; balance?: string | null; code?: string | null }): QuantumFacts {
  const code = (r.code ?? '0x').toLowerCase();
  const hasCode = code !== '0x' && code !== '0x0' && code.length > 2;
  // EIP-7702 위임 표식: 코드가 0xef0100 + 주소(20바이트)로 시작한다.
  const delegated = hasCode && code.startsWith('0xef0100');
  const outgoing = hexToNumber(r.nonce);
  const balance = hexToBigInt(r.balance);
  if (hasCode && !delegated) {
    return { model: 'no-key', signed: null, outgoing: null, incoming: null, balanceAtRisk: balance > 0n, delegated: false };
  }
  return {
    model: 'revealed-on-sign',
    signed: outgoing == null ? null : outgoing > 0,
    outgoing,
    incoming: null,
    balanceAtRisk: balance > 0n,
    delegated,
  };
}

/** 비트코인 — mempool.space /api/address/:addr (chain_stats). */
export function mempoolFacts(r: {
  chain_stats?: { funded_txo_count?: number; funded_txo_sum?: number; spent_txo_count?: number; spent_txo_sum?: number; tx_count?: number };
}): QuantumFacts {
  const s = r.chain_stats ?? {};
  const funded = s.funded_txo_sum ?? 0;
  const spent = s.spent_txo_sum ?? 0;
  const spends = s.spent_txo_count ?? 0;
  return {
    model: 'revealed-on-sign',
    signed: spends > 0,
    outgoing: spends,
    incoming: s.funded_txo_count ?? null,
    balanceAtRisk: funded - spent > 0,
    delegated: false,
  };
}

/** 도지·라이트코인·비트코인캐시 — BlockCypher /addrs/:addr. */
export function blockcypherFacts(r: {
  total_sent?: number;
  total_received?: number;
  balance?: number;
  n_tx?: number;
}): QuantumFacts {
  const sent = r.total_sent ?? 0;
  return {
    model: 'revealed-on-sign',
    signed: sent > 0,
    outgoing: null,
    incoming: r.n_tx ?? null,
    balanceAtRisk: (r.balance ?? 0) > 0,
    delegated: false,
  };
}

/** 트론 — TronScan /api/account?address=. */
export function tronscanFacts(r: {
  transactions_out?: number;
  transactions_in?: number;
  balance?: number;
  trc20token_balances?: unknown[];
}): QuantumFacts {
  const out = r.transactions_out ?? 0;
  const tokens = Array.isArray(r.trc20token_balances) ? r.trc20token_balances.length : 0;
  return {
    model: 'revealed-on-sign',
    signed: out > 0,
    outgoing: out,
    incoming: r.transactions_in ?? null,
    balanceAtRisk: (r.balance ?? 0) > 0 || tokens > 0,
    delegated: false,
  };
}

/** XRP — account_info.result.account_data (Sequence = 서명 횟수). */
export function xrpFacts(r: { account_data?: { Sequence?: number | string; Balance?: string } | null }): QuantumFacts {
  const d = r.account_data;
  if (!d) {
    // 아직 활성화되지 않은 계정 — 서명 이력이 없다.
    return { model: 'revealed-on-sign', signed: false, outgoing: 0, incoming: 0, balanceAtRisk: false, delegated: false };
  }
  const seq = typeof d.Sequence === 'string' ? Number(d.Sequence) : d.Sequence ?? 0;
  return {
    model: 'revealed-on-sign',
    signed: (seq ?? 0) > 0,
    outgoing: Number.isFinite(seq) ? (seq as number) : null,
    incoming: null,
    balanceAtRisk: Number(d.Balance ?? 0) > 0,
    delegated: false,
  };
}

/** 솔라나 — getBalance + getSignaturesForAddress 길이. 주소가 곧 공개키다. */
export function solanaFacts(r: { lamports?: number | null; signatures?: number | null }): QuantumFacts {
  return {
    model: 'always-onchain',
    signed: null,
    outgoing: null,
    incoming: r.signatures ?? null,
    balanceAtRisk: (r.lamports ?? 0) > 0,
    delegated: false,
  };
}
