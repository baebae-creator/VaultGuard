/**
 * 지갑 양자 취약점 스캔 — '읽기 전용' 온체인 조회 + 판정 연결.
 *
 * 하는 일
 *  1) 체인별 공개 RPC·익스플로러에서 '이 주소가 서명(송금)한 적이 있는가'와
 *     '지금 자금이 남아 있는가'만 읽는다.
 *  2) quantum-core 의 순수 규칙으로 0~100 Quantum Readiness Score 를 만든다.
 *  3) 화면이 그대로 그릴 수 있는 사실 문구·가이드 목록을 붙인다.
 *
 * 지키는 선
 *  · 개인키·시드구문은 절대 받지 않는다. 주소 문자열만 다룬다.
 *  · 조회에 실패하면 점수를 만들어 내지 않는다. `error` 를 돌려주고 화면이 안내한다.
 *  · 지원하지 않는 체인은 '연결 준비 중'이라고 정확히 쓴다(가짜 값 금지).
 */
import { translate, type Lang, type Key } from './i18n';
import { getJson } from './http';
import { networkOf, shortAddr, type NetId } from './networks';
import { relTime } from './format';
import {
  blockcypherFacts,
  evmFacts,
  guidanceFor,
  mempoolFacts,
  modelForFamily,
  scoreQuantum,
  solanaFacts,
  tronscanFacts,
  xrpFacts,
  type GuidanceId,
  type QuantumFacts,
  type QuantumVerdict,
} from './quantum-core';

export type { GuidanceId, QuantumFacts, QuantumVerdict } from './quantum-core';
export { QUANTUM_WEIGHTS, scoreQuantum, guidanceFor, exposureOf } from './quantum-core';

export interface QuantumReport {
  netId: NetId;
  address: string;
  scannedAt: number;
  /** 온체인 실시간 조회를 실제로 했는가 */
  live: boolean;
  facts: QuantumFacts | null;
  verdict: QuantumVerdict | null;
  guidance: GuidanceId[];
  /** '0.8123 ETH' 처럼 그대로 쓰는 잔액 */
  balanceText?: string;
  /** 화면용 사실 문구 */
  signedText?: string;
  incomingText?: string;
  note?: string;
  error?: string;
}

/** 체인별 조회 결과 — 공통 필드는 호출하는 쪽(scanQuantum)이 붙인다. */
type ChainLookup = { facts: QuantumFacts; balanceText?: string; live: true };

const fmt = (n: number, unit: string): string => {
  if (!Number.isFinite(n)) return `— ${unit}`;
  if (n === 0) return `0 ${unit}`;
  if (Math.abs(n) >= 1e9) return `${(n / 1e9).toFixed(2)}B ${unit}`;
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(2)}M ${unit}`;
  if (Math.abs(n) >= 1e4) return `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${unit}`;
  if (Math.abs(n) >= 1) return `${n.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${unit}`;
  return `${n.toPrecision(3)} ${unit}`;
};

// ---------------------------------------------------------------------------
// JSON-RPC 도우미 — 무인증 공개 엔드포인트만 쓴다.
// ---------------------------------------------------------------------------

const RPC_TIMEOUT = 12000;

async function rpc<T>(urls: string[], method: string, params: unknown[]): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  let last = 'RPC';
  for (const url of urls) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), RPC_TIMEOUT) : null;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
      if (timer) clearTimeout(timer);
      if (!res.ok) {
        last = `HTTP ${res.status}`;
        continue;
      }
      const json = (await res.json()) as { result?: T; error?: { message?: string } };
      if (json.error) {
        last = json.error.message ?? 'RPC error';
        continue;
      }
      if (json.result === undefined) {
        last = 'empty result';
        continue;
      }
      return { ok: true, result: json.result };
    } catch (e) {
      if (timer) clearTimeout(timer);
      last = e instanceof Error ? e.message : String(e);
    }
  }
  return { ok: false, error: last };
}

/** EVM 체인별 공개 RPC(무인증). GoPlus chain id 로 고른다. */
const EVM_RPC: Record<string, string[]> = {
  '1': ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'],
  '56': ['https://bsc-rpc.publicnode.com', 'https://bsc.drpc.org'],
  '137': ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org'],
  '42161': ['https://arbitrum-one-rpc.publicnode.com', 'https://arbitrum.drpc.org'],
  '8453': ['https://base-rpc.publicnode.com', 'https://base.drpc.org'],
  '10': ['https://optimism-rpc.publicnode.com', 'https://optimism.drpc.org'],
  '43114': ['https://avalanche-c-chain-rpc.publicnode.com', 'https://avalanche.drpc.org'],
};

/** EVM 체인의 네이티브 코인 — 잔액은 이 단위로 표기한다(토큰 티커와 다르다). */
const EVM_NATIVE: Record<string, string> = {
  '1': 'ETH',
  '56': 'BNB',
  '137': 'POL',
  '42161': 'ETH',
  '8453': 'ETH',
  '10': 'ETH',
  '43114': 'AVAX',
  '61': 'ETC',
};

/** 코인 단위·소수 자릿수 — 화면의 잔액 표기에만 쓴다. */
const UNIT: Partial<Record<NetId, number>> = { btc: 8, doge: 8, ltc: 8, bch: 8, sol: 9, trx: 6, xrp: 6 };

// ---------------------------------------------------------------------------
// 체인별 조회
// ---------------------------------------------------------------------------

async function scanEvm(chainId: string, address: string, ticker: string): Promise<ChainLookup> {
  const urls = EVM_RPC[chainId];
  if (!urls) throw new Error('no-rpc');
  const [nonce, balance, code] = await Promise.all([
    rpc<string>(urls, 'eth_getTransactionCount', [address, 'latest']),
    rpc<string>(urls, 'eth_getBalance', [address, 'latest']),
    rpc<string>(urls, 'eth_getCode', [address, 'latest']),
  ]);
  if (!nonce.ok) throw new Error(nonce.error);
  const facts = evmFacts({
    nonce: nonce.result,
    balance: balance.ok ? balance.result : null,
    code: code.ok ? code.result : null,
  });
  const wei = balance.ok ? Number(BigInt(balance.result || '0x0')) : 0;
  return { facts, balanceText: balance.ok ? fmt(wei / 1e18, ticker) : undefined, live: true };
}

async function scanBitcoin(address: string): Promise<ChainLookup> {
  const r = await getJson<{ chain_stats?: Record<string, number> }>(`https://mempool.space/api/address/${address}`);
  if (!r.ok) throw new Error(r.error);
  const facts = mempoolFacts(r.data);
  const s = r.data.chain_stats ?? {};
  const bal = ((s.funded_txo_sum ?? 0) - (s.spent_txo_sum ?? 0)) / 1e8;
  return { facts, balanceText: fmt(bal, 'BTC'), live: true };
}

async function scanBlockcypher(netId: NetId, address: string): Promise<ChainLookup> {
  const coin = netId === 'doge' ? 'doge' : netId === 'ltc' ? 'ltc' : 'bch';
  const ticker = networkOf(netId).ticker;
  const r = await getJson<{ total_sent?: number; total_received?: number; balance?: number; n_tx?: number; error?: string }>(
    `https://api.blockcypher.com/v1/${coin}/main/addrs/${address}`,
  );
  if (!r.ok) throw new Error(r.error);
  if (r.data.error) throw new Error(r.data.error);
  const facts = blockcypherFacts(r.data);
  return { facts, balanceText: fmt((r.data.balance ?? 0) / 1e8, ticker), live: true };
}

const SOL_RPCS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];

async function scanSolana(address: string): Promise<ChainLookup> {
  const [bal, sigs] = await Promise.all([
    rpc<{ value: number }>(SOL_RPCS, 'getBalance', [address]),
    rpc<unknown[]>(SOL_RPCS, 'getSignaturesForAddress', [address, { limit: 100 }]),
  ]);
  if (!bal.ok) throw new Error(bal.error);
  const lamports = bal.result?.value ?? 0;
  const facts = solanaFacts({ lamports, signatures: sigs.ok ? sigs.result.length : null });
  return { facts, balanceText: fmt(lamports / 1e9, 'SOL'), live: true };
}

async function scanTron(address: string): Promise<ChainLookup> {
  const r = await getJson<{
    transactions_out?: number;
    transactions_in?: number;
    balance?: number;
    trc20token_balances?: unknown[];
  }>(`https://apilist.tronscanapi.com/api/account?address=${encodeURIComponent(address)}`);
  if (!r.ok) throw new Error(r.error);
  const facts = tronscanFacts(r.data);
  return { facts, balanceText: fmt((r.data.balance ?? 0) / 1e6, 'TRX'), live: true };
}

async function scanXrp(address: string): Promise<ChainLookup> {
  const r = await rpc<{ account_data?: { Sequence?: number; Balance?: string } | null; error?: string }>(
    ['https://xrplcluster.com', 'https://s1.ripple.com:51234'],
    'account_info',
    [{ account: address, ledger_index: 'validated' }],
  );
  if (!r.ok) throw new Error(r.error);
  // 활성화되지 않은 계정은 result.error = 'actNotFound' 로 온다 — 서명 이력 0으로 본다.
  const data = (r.result as { account_data?: { Sequence?: number; Balance?: string } | null }).account_data ?? null;
  const facts = xrpFacts({ account_data: data });
  const bal = data ? Number(data.Balance ?? 0) / 1e6 : 0;
  return { facts, balanceText: fmt(bal, 'XRP'), live: true };
}

// ---------------------------------------------------------------------------
// 공개 진입점
// ---------------------------------------------------------------------------

/**
 * 지갑 주소 하나를 양자 내성 관점에서 점검한다.
 * 지원하지 않는 체인은 `live:false` 로 돌려주고 화면이 '연결 준비 중'이라고 쓴다.
 */
export async function scanQuantum(netId: NetId, address: string, lang: Lang = 'en'): Promise<QuantumReport> {
  const t = (k: Key, vars?: Record<string, string | number>) => translate(lang, k, vars);
  const net = networkOf(netId);
  const a = address.trim();
  const base: QuantumReport = {
    netId,
    address: a,
    scannedAt: Date.now(),
    live: false,
    facts: null,
    verdict: null,
    guidance: [],
  };

  const model = modelForFamily(net.family, a);
  if (model === 'unknown') {
    return { ...base, error: t('q.chainSoon', { net: lang === 'ko' ? net.ko : net.en }) };
  }

  let part: ChainLookup;
  try {
    if (net.family === 'evm') {
      const chainId = net.goPlus ?? '1';
      part = await scanEvm(chainId, a, EVM_NATIVE[chainId] ?? net.ticker);
    } else if (netId === 'btc') {
      part = await scanBitcoin(a);
    } else if (netId === 'doge' || netId === 'ltc' || netId === 'bch') {
      part = await scanBlockcypher(netId, a);
    } else if (net.family === 'solana') {
      part = await scanSolana(a);
    } else if (netId === 'trx') {
      part = await scanTron(a);
    } else if (netId === 'xrp') {
      part = await scanXrp(a);
    } else {
      return { ...base, error: t('q.chainSoon', { net: lang === 'ko' ? net.ko : net.en }) };
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ...base, error: t('q.lookupFailed', { error: msg }) };
  }

  if (!part.facts) return { ...base, ...part, error: t('q.lookupFailed', { error: 'no facts' }) };

  const verdict = scoreQuantum(part.facts);
  const guidance = guidanceFor(part.facts, verdict);
  const f = part.facts;

  const signedText =
    f.model === 'always-onchain'
      ? t('q.factAddressIsKey')
      : f.signed == null
        ? t('q.unknownShort')
        : f.signed
          ? f.outgoing == null
            ? t('q.signedYesAny')
            : t('q.signedYes', { n: f.outgoing })
          : t('q.signedNo');
  // 솔라나는 서명 목록을 100건까지만 받는다 — 100건이면 '100+'로 정확히 쓴다.
  const capped = f.incoming != null && f.incoming >= 100;
  const incomingText =
    f.incoming == null
      ? undefined
      : f.model === 'always-onchain'
        ? capped
          ? t('q.factSeenMore', { n: f.incoming })
          : t('q.factSeen', { n: f.incoming })
        : capped
          ? t('q.factIncomingMore', { n: f.incoming })
          : t('q.factIncoming', { n: f.incoming });

  return {
    ...base,
    ...part,
    verdict,
    guidance,
    signedText,
    incomingText,
    note: t('q.footNote'),
    error: undefined,
  };
}

/** 화면 머리에 쓰는 짧은 요약. */
export const quantumHeadline = (r: QuantumReport, lang: Lang): string => {
  if (!r.verdict || r.verdict.exposure === 'unknown') return translate(lang, 'q.unknownShort');
  switch (r.verdict.exposure) {
    case 'exposed':
      return translate(lang, 'q.headExposed');
    case 'structural':
      return translate(lang, 'q.headStructural');
    case 'hidden':
      return translate(lang, 'q.headHidden');
    case 'none':
      return translate(lang, 'q.headNone');
    default:
      return translate(lang, 'q.unknownShort');
  }
};

/** 이력 카드에 쓰는 제목. */
export const quantumHistoryTitle = (r: QuantumReport, lang: Lang): string =>
  `${translate(lang, 'q.title')} · ${shortAddr(r.address, 4)} · ${relTime(r.scannedAt, lang)}`;
