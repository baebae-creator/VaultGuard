/**
 * 코인별 '실제로 되는' 점검 — 가짜 데이터를 만들지 않는다.
 *
 *  · EVM 계열: GoPlus 승인/평판 API (기존 goplus.ts)
 *  · 솔라나: 공개 RPC getTokenAccountsByOwner → 위임(Delegate) + GoPlus Solana 토큰 위험
 *  · 트론: TronGrid 계정 + TronScan 승인 목록
 *  · 비트코인: mempool.space 주소·거래
 *  · 도지·라이트코인·비트코인캐시: BlockCypher
 *  · 리플·스텔라·톤·헤데라·니어·앱토스·비체인·알고랜드: 각 공개 API
 *  · 그 외(카르다노·수이·폴카도트·모네로·ICP·파일코인): 주소 형식 검사만.
 *    이때는 live=false 로 돌려주고 화면은 "온체인 실시간 조회 연결 준비 중"이라고 정확히 쓴다.
 */
import { translate, type Lang } from './i18n';
import type { RiskLevel } from '../theme';
import { getJson } from './http';
import { relTime as relTimeFmt } from './format';
import { networkOf, shortAddr, type NetId, type Network } from './networks';
import { BEHAVIOR_CODES, fetchAddressRisk, scanWallet, type ApprovalFinding, type ChainId, type WalletReport } from './goplus';

// ---------------------------------------------------------------------------
// 공통 타입
// ---------------------------------------------------------------------------
export interface AddressFinding {
  id: string;
  label: string;
  detail: string;
  level: RiskLevel;
  deduct: number;
}

export interface TxRow {
  dir: 'in' | 'out';
  amount: string;
  counter: string;
  when: string;
  hash?: string;
}

export interface AddressReport {
  kind: 'address';
  netId: NetId;
  address: string;
  scannedAt: number;
  /** 온체인 실시간 조회를 실제로 했는가 */
  live: boolean;
  score: number;
  level: RiskLevel;
  balanceText?: string;
  balanceSub?: string;
  receivedText?: string;
  sentText?: string;
  txCount?: number;
  recent: TxRow[];
  findings: AddressFinding[];
  phishingFlags: string[];
  note?: string;
  error?: string;
}

export type ScanReport = WalletReport | AddressReport;

export const isAddressReport = (r: ScanReport): r is AddressReport => r.kind === 'address';

const now = () => Date.now();
const fmtNum = (n: number, digits = 4): string => {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  if (Math.abs(n) >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (Math.abs(n) >= 1e4) return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: digits });
  return n.toPrecision(3);
};

const relTime = (ms: number | undefined, lang: Lang): string => (ms ? relTimeFmt(ms, lang) : '');

const trimAmount = (s: string, max = 14) => (s.length > max ? s.slice(0, max) : s);

// ---------------------------------------------------------------------------
// 응답 타입(필요한 필드만)
// ---------------------------------------------------------------------------
interface SolAccountInfo {
  jsonrpc: string;
  result?: {
    context?: { slot: number };
    value?: number | { value: SolTokenAccount[] } | null;
  };
  error?: { code: number; message: string };
}

interface SolTokenAccount {
  pubkey: string;
  account: {
    data: {
      parsed: {
        info: {
          mint: string;
          owner?: string;
          tokenAmount?: { amount: string; decimals: number; uiAmountString?: string; uiAmount?: number };
          delegate?: string;
          delegatedAmount?: { amount: string; decimals: number; uiAmountString?: string; uiAmount?: number };
        };
      };
    };
  };
}

interface GpSolToken {
  metadata?: { name?: string; symbol?: string } | null;
  trusted_token?: number;
  non_transferable?: string;
  freezable?: { status?: string; authority?: { address: string; malicious_address?: number }[] };
  mintable?: { status?: string };
  balance_mutable_authority?: { status?: string };
  closable?: { status?: string };
  transfer_fee?: { fee?: string } | Record<string, unknown>;
  holder_count?: string;
}

const SOL_RPCS = ['https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'];

async function solRpc<T>(
  method: string,
  params: unknown[],
  lang: Lang,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  let last = translate(lang, 'mc.sol.rpcFail');
  for (const url of SOL_RPCS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      if (!res.ok) {
        last = `HTTP ${res.status}`;
        continue;
      }
      const json = (await res.json()) as SolAccountInfo & { result: T; error?: { message: string } };
      if (json.error) {
        last = json.error.message;
        continue;
      }
      return { ok: true, data: json.result };
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
  }
  return { ok: false, error: last };
}

// ---------------------------------------------------------------------------
// 솔라나 — 위임(Delegate) 스캔
// ---------------------------------------------------------------------------
const TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
];

async function scanSolana(address: string, lang: Lang): Promise<WalletReport> {
  const base: WalletReport = {
    kind: 'wallet',
    address,
    chainId: 'sol',
    netId: 'sol',
    live: false,
    scannedAt: now(),
    score: 0,
    level: 'warn',
    total: 0,
    dangerCount: 0,
    warnCount: 0,
    safeCount: 0,
    findings: [],
    phishing: null,
    phishingFlags: [],
    note: translate(lang, 'mc.sol.note'),
  };

  const [bal, ...acctResults] = await Promise.all([
    solRpc<{ value: number }>('getBalance', [address], lang),
    ...TOKEN_PROGRAMS.map((programId) =>
      solRpc<{ value: SolTokenAccount[] }>('getTokenAccountsByOwner', [address, { programId }, { encoding: 'jsonParsed' }], lang),
    ),
  ]);

  if (!bal.ok) {
    return { ...base, error: translate(lang, 'mc.sol.rpcFail') };
  }

  const accounts: SolTokenAccount[] = [];
  let tokenCallsFailed = 0;
  for (const r of acctResults) {
    if (r.ok) accounts.push(...(r.data.value ?? []));
    else tokenCallsFailed++;
  }
  const tokensUnknown = tokenCallsFailed === acctResults.length;

  const sol = (bal.data.value ?? 0) / 1e9;
  const findings: ApprovalFinding[] = [];
  let delegates = 0;

  if (tokensUnknown) {
    // 토큰 계정·위임 조회가 실패했는데 '0건'이라고 단정하면 거짓 안심이 된다.
    findings.push({
      id: 'sol-token-unknown',
      tokenSymbol: translate(lang, 'mc.sol.unknownSymbol'),
      tokenName: translate(lang, 'mc.sol.unknownName'),
      tokenAddress: '',
      spender: '',
      spenderName: translate(lang, 'mc.sol.noRpc'),
      spenderTag: null,
      amountText: translate(lang, 'mc.sol.unconfirmed'),
      unlimited: false,
      level: 'warn',
      deduct: 10,
      reasons: [translate(lang, 'mc.sol.unknownR1'), translate(lang, 'mc.sol.unknownR2')],
      malicious: false,
      verified: false,
      doubt: false,
      trusted: false,
      decimals: 0,
    });
  }

  const decimalsOf = (v?: { decimals: number }) => (v && Number.isFinite(v.decimals) ? v.decimals : 0);
  const uiOf = (v?: { uiAmount?: number; amount: string; decimals: number }) => {
    if (!v) return 0;
    if (Number.isFinite(v.uiAmount)) return v.uiAmount as number;
    return Number(v.amount) / Math.pow(10, decimalsOf(v));
  };

  for (const a of accounts) {
    const info = a.account?.data?.parsed?.info;
    if (!info?.delegate) continue;
    delegates++;
    const mint = info.mint;
    const delegated = uiOf(info.delegatedAmount);
    findings.push({
      id: `sol-${a.pubkey}`,
      tokenSymbol: shortAddr(mint, 4),
      tokenName: translate(lang, 'mc.sol.delegateName'),
      tokenAddress: mint,
      spender: info.delegate,
      spenderName: shortAddr(info.delegate, 6),
      spenderTag: translate(lang, 'mc.sol.delegateTag'),
      amountText: delegated ? trimAmount(fmtNum(delegated)) : translate(lang, 'mc.sol.delegated'),
      unlimited: false,
      level: 'warn',
      deduct: 10,
      reasons: [translate(lang, 'mc.sol.delegateR1'), translate(lang, 'mc.sol.delegateR2')],
      malicious: false,
      verified: true,
      doubt: false,
      trusted: false,
      decimals: decimalsOf(info.delegatedAmount),
    });
  }

  // 위임이 많은 상위 3개 토큰만 GoPlus Solana 토큰 위험을 추가로 본다(공개 API 호출 수 제한).
  const biggest = accounts
    .map((a) => ({ mint: a.account?.data?.parsed?.info?.mint, amount: uiOf(a.account?.data?.parsed?.info?.tokenAmount) }))
    .filter((x): x is { mint: string; amount: number } => !!x.mint)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3);

  const gp = await Promise.all(
    biggest.map(async (t) => {
      const r = await getJson<{ code: number; result: Record<string, GpSolToken> | null }>(
        `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${t.mint}`,
      );
      if (!r.ok || r.data.code !== 1 || !r.data.result) return null;
      const v = r.data.result[t.mint] ?? Object.values(r.data.result)[0];
      return v ? { mint: t.mint, risk: v } : null;
    }),
  );

  for (const g of gp) {
    if (!g) continue;
    const r = g.risk;
    const sym = r.metadata?.symbol || shortAddr(g.mint, 4);
    const bad: string[] = [];
    let level: RiskLevel = 'safe';
    let deduct = 0;
    if (r.non_transferable === '1') {
      bad.push(translate(lang, 'mc.sol.riskNonTransferable'));
      level = 'danger';
      deduct = 25;
    }
    if (r.balance_mutable_authority?.status === '1') {
      bad.push(translate(lang, 'mc.sol.riskMutable'));
      level = 'danger';
      deduct = Math.max(deduct, 25);
    }
    if (r.freezable?.status === '1') {
      bad.push(translate(lang, 'mc.sol.riskFreeze'));
      if (level !== 'danger') level = 'warn';
      deduct = Math.max(deduct, 10);
    }
    if (r.mintable?.status === '1' && level === 'safe') {
      bad.push(translate(lang, 'mc.sol.riskMint'));
      level = 'warn';
      deduct = 8;
    }
    if (!bad.length) continue;
    findings.push({
      id: `sol-token-${g.mint}`,
      tokenSymbol: sym,
      tokenName: translate(lang, 'mc.sol.tokenName'),
      tokenAddress: g.mint,
      spender: g.mint,
      spenderName: translate(lang, 'mc.sol.issuer'),
      spenderTag: 'GoPlus',
      amountText: translate(lang, 'mc.sol.held'),
      unlimited: false,
      level,
      deduct,
      reasons: bad,
      malicious: level === 'danger',
      verified: true,
      doubt: false,
      trusted: false,
      decimals: 0,
    });
  }

  const danger = findings.filter((f) => f.level === 'danger').length;
  const warn = findings.filter((f) => f.level === 'warn').length;
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + f.deduct, 0));

  return {
    ...base,
    live: true,
    score,
    level: danger ? 'danger' : warn ? 'warn' : 'safe',
    total: findings.length,
    dangerCount: danger,
    warnCount: warn,
    safeCount: findings.filter((f) => f.level === 'safe').length,
    findings,
    note: translate(lang, tokensUnknown ? 'mc.sol.summaryUnknown' : 'mc.sol.summaryOk', {
      bal: fmtNum(sol),
      n: accounts.length,
      d: delegates,
    }),
    balanceText: `${fmtNum(sol)} SOL`,
  };
}

// ---------------------------------------------------------------------------
// 트론 — TRC-20 승인 + 계정
// ---------------------------------------------------------------------------
interface TronAccount {
  balance?: number;
  trc20?: Record<string, string>[];
  date_created?: number;
}

interface TronApproveRow {
  tokenId?: string;
  token_id?: string;
  approved_contract?: string;
  contract_address?: string;
  spender?: string;
  amount?: string;
  approved_amount?: string;
  token_name?: string;
  token_symbol?: string;
  approve_type?: string;
}

async function scanTron(address: string, lang: Lang): Promise<WalletReport> {
  const base: WalletReport = {
    kind: 'wallet',
    address,
    chainId: 'trx',
    netId: 'trx',
    live: false,
    scannedAt: now(),
    score: 0,
    level: 'warn',
    total: 0,
    dangerCount: 0,
    warnCount: 0,
    safeCount: 0,
    findings: [],
    phishing: null,
    phishingFlags: [],
    note: translate(lang, 'mc.trx.note'),
  };

  const [acct, approvals] = await Promise.all([
    getJson<{ data: TronAccount[] }>(`https://api.trongrid.io/v1/accounts/${address}`),
    getJson<{ total?: number; data?: TronApproveRow[] }>(
      `https://apilist.tronscanapi.com/api/account/approve/list?address=${address}&start=0&limit=30`,
    ),
  ]);

  if (!acct.ok) return { ...base, error: translate(lang, 'mc.trx.rpcFail') };

  const a = acct.data.data?.[0];
  const trx = (a?.balance ?? 0) / 1e6;
  const findings: ApprovalFinding[] = [];

  for (const [i, row] of (approvals.ok ? approvals.data.data ?? [] : []).entries()) {
    const spender = row.approved_contract ?? row.contract_address ?? row.spender ?? '';
    const token = row.tokenId ?? row.token_id ?? '';
    const amount = row.approved_amount ?? row.amount ?? '';
    findings.push({
      id: `trx-${spender || i}`,
      tokenSymbol: row.token_symbol || (token ? shortAddr(token, 4) : 'TRC-20'),
      tokenName: row.token_name || translate(lang, 'mc.trx.tokenName'),
      tokenAddress: token || spender,
      spender: spender || '—',
      spenderName: spender ? shortAddr(spender, 6) : translate(lang, 'mc.trx.needsCheck'),
      spenderTag: row.approve_type ?? null,
      amountText: amount ? trimAmount(amount) : translate(lang, 'mc.trx.approved'),
      unlimited: /^(unlimited|max|115792089237316195423570985008687907853269984665640564039457584007913129639935)$/i.test(amount.trim()),
      level: 'warn',
      deduct: 8,
      reasons: [translate(lang, 'mc.trx.r1'), translate(lang, 'mc.trx.r2')],
      malicious: false,
      verified: true,
      doubt: false,
      trusted: false,
      decimals: 0,
    });
  }

  const score = Math.max(0, 100 - findings.reduce((s, f) => s + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    total: findings.length,
    dangerCount: 0,
    warnCount: findings.length,
    safeCount: 0,
    findings,
    balanceText: `${fmtNum(trx)} TRX`,
    note: translate(lang, 'mc.trx.summary', { bal: fmtNum(trx), n: findings.length }),
    error: approvals.ok ? undefined : translate(lang, 'mc.trx.approvalsFail'),
  };
}

// ---------------------------------------------------------------------------
// 비트코인 — mempool.space
// ---------------------------------------------------------------------------
interface MempoolAddress {
  chain_stats: { funded_txo_count: number; funded_txo_sum: number; spent_txo_count: number; spent_txo_sum: number; tx_count: number };
  mempool_stats: { funded_txo_count: number; funded_txo_sum: number; spent_txo_count: number; spent_txo_sum: number; tx_count: number };
}

interface MempoolTx {
  txid: string;
  status?: { confirmed?: boolean; block_time?: number };
  vin?: { prevout?: { scriptpubkey_address?: string; value?: number } }[];
  vout?: { scriptpubkey_address?: string; value?: number }[];
}

async function scanBitcoin(address: string, lang: Lang): Promise<AddressReport> {
  const net = networkOf('btc');
  const base: AddressReport = {
    kind: 'address',
    netId: 'btc',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: net.approve ? '' : translate(lang, 'mc.btc.note'),
  };

  const [info, txs] = await Promise.all([
    getJson<MempoolAddress>(`https://mempool.space/api/address/${address}`),
    getJson<MempoolTx[]>(`https://mempool.space/api/address/${address}/txs`),
  ]);

  if (!info.ok) return { ...base, error: translate(lang, 'mc.btc.error') };

  const s = info.data.chain_stats;
  const m = info.data.mempool_stats;
  const balance = (s.funded_txo_sum - s.spent_txo_sum) / 1e8;
  const received = s.funded_txo_sum / 1e8;
  const sent = s.spent_txo_sum / 1e8;
  const recent: TxRow[] = [];
  const findings: AddressFinding[] = [];

  if (txs.ok) {
    for (const t of txs.data.slice(0, 6)) {
      let out = 0;
      let inn = 0;
      const peers = new Set<string>();
      for (const v of t.vin ?? []) {
        if ((v.prevout?.scriptpubkey_address ?? '').toLowerCase() === address.toLowerCase()) out += v.prevout?.value ?? 0;
      }
      for (const v of t.vout ?? []) {
        const addr = v.scriptpubkey_address ?? '';
        if (addr.toLowerCase() === address.toLowerCase()) inn += v.value ?? 0;
        else if (addr) peers.add(addr);
      }
      const when = t.status?.block_time
        ? new Date(t.status.block_time * 1000).toISOString().slice(0, 10)
        : translate(lang, 'mc.pending');
      const many = translate(lang, 'mc.multiAddr');
      if (out > inn) {
        recent.push({ dir: 'out', amount: `${fmtNum((out - inn) / 1e8)} BTC`, counter: [...peers][0] ? shortAddr([...peers][0], 5) : many, when, hash: t.txid });
      } else if (inn > out) {
        recent.push({ dir: 'in', amount: `${fmtNum((inn - out) / 1e8)} BTC`, counter: [...peers][0] ? shortAddr([...peers][0], 5) : many, when, hash: t.txid });
      }
    }
  }

  if (m.tx_count > 0) {
    findings.push({
      id: 'btc-pending',
      label: translate(lang, 'mc.pendingTitle', { n: m.tx_count }),
      detail: translate(lang, 'mc.btc.pendingDetail'),
      level: 'warn',
      deduct: 8,
    });
  }

  const lastOut = recent.find((r) => r.dir === 'out');
  if (balance === 0 && s.tx_count > 0) {
    findings.push({
      id: 'btc-empty',
      label: translate(lang, 'mc.emptyTitle'),
      detail: translate(lang, 'mc.emptyDetail'),
      level: 'warn',
      deduct: 15,
    });
  }
  if (lastOut && lastOut.when === translate(lang, 'mc.pending')) {
    findings.push({
      id: 'btc-out-pending',
      label: translate(lang, 'mc.btc.pendingOutTitle'),
      detail: translate(lang, 'mc.btc.pendingOutDetail'),
      level: 'warn',
      deduct: 12,
    });
  }
  if (s.tx_count === 0 && m.tx_count === 0) {
    findings.push({
      id: 'btc-unused',
      label: translate(lang, 'mc.unusedTitle'),
      detail: translate(lang, 'mc.unusedDetail'),
      level: 'safe',
      deduct: 0,
    });
  }

  const score = Math.max(0, 100 - findings.reduce((sum, f) => sum + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    balanceText: `${fmtNum(balance)} BTC`,
    balanceSub: translate(lang, 'mc.receivedSub', { r: fmtNum(received), s: fmtNum(sent), unit: 'BTC' }),
    receivedText: `${fmtNum(received)} BTC`,
    sentText: `${fmtNum(sent)} BTC`,
    txCount: s.tx_count,
    recent,
    findings,
  };
}

// ---------------------------------------------------------------------------
// BlockCypher — 도지·라이트코인·비트코인캐시
// ---------------------------------------------------------------------------
interface BcAddress {
  address?: string;
  balance?: number;
  total_received?: number;
  total_sent?: number;
  n_tx?: number;
  unconfirmed_balance?: number;
  unconfirmed_n_tx?: number;
  txrefs?: { tx_hash: string; value: number; confirmed?: number; double_spend?: boolean }[];
  error?: string;
}

async function scanBlockcypher(netId: NetId, address: string, lang: Lang): Promise<AddressReport> {
  const net = networkOf(netId);
  const coin = netId === 'doge' ? 'doge' : netId === 'ltc' ? 'ltc' : 'bch';
  const unit = net.ticker;
  const div = 1e8;
  const base: AddressReport = {
    kind: 'address',
    netId,
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.chain.note', { net: lang === 'ko' ? net.ko : net.en }),
  };
  const r = await getJson<BcAddress>(`https://api.blockcypher.com/v1/${coin}/main/addrs/${address}?limit=10`);
  if (!r.ok) return { ...base, error: translate(lang, 'mc.bc.error') };
  if (r.data.error) return { ...base, error: translate(lang, 'mc.bc.notFound', { error: r.data.error }) };

  const balance = (r.data.balance ?? 0) / div;
  const received = (r.data.total_received ?? 0) / div;
  const sent = (r.data.total_sent ?? 0) / div;
  const recent: TxRow[] = (r.data.txrefs ?? []).slice(0, 6).map((t) => ({
    dir: t.value >= 0 ? 'in' : 'out',
    amount: `${fmtNum(Math.abs(t.value) / div)} ${unit}`,
    counter: t.tx_hash.slice(0, 10),
    when: t.confirmed ? new Date(t.confirmed).toISOString().slice(0, 10) : translate(lang, 'mc.pending'),
    hash: t.tx_hash,
  }));
  const findings: AddressFinding[] = [];
  if ((r.data.unconfirmed_n_tx ?? 0) > 0) {
    findings.push({
      id: `${netId}-pending`,
      label: translate(lang, 'mc.pendingTitle', { n: r.data.unconfirmed_n_tx ?? 0 }),
      detail: translate(lang, 'mc.btc.pendingDetail'),
      level: 'warn',
      deduct: 8,
    });
  }
  if (balance === 0 && (r.data.n_tx ?? 0) > 0) {
    findings.push({
      id: `${netId}-empty`,
      label: translate(lang, 'mc.emptyTitle'),
      detail: translate(lang, 'mc.bc.emptyDetail'),
      level: 'warn',
      deduct: 12,
    });
  }
  if (!r.data.n_tx) {
    findings.push({ id: `${netId}-unused`, label: translate(lang, 'mc.unusedTitle'), detail: translate(lang, 'mc.blankDetail'), level: 'safe', deduct: 0 });
  }
  const score = Math.max(0, 100 - findings.reduce((sum, f) => sum + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    balanceText: `${fmtNum(balance)} ${unit}`,
    balanceSub: translate(lang, 'mc.receivedSub', { r: fmtNum(received), s: fmtNum(sent), unit }),
    receivedText: `${fmtNum(received)} ${unit}`,
    sentText: `${fmtNum(sent)} ${unit}`,
    txCount: r.data.n_tx,
    recent,
    findings,
  };
}

// ---------------------------------------------------------------------------
// 리플 — xrplcluster
// ---------------------------------------------------------------------------
interface XrpAccountInfo {
  result?: { account_data?: { Balance: string; Sequence: number }; error?: string; error_message?: string };
  error?: { message: string };
}

interface XrpTx {
  tx?: { TransactionType?: string; Account?: string; Destination?: string; Amount?: string | { value: string }; date?: number };
  meta?: { delivered_amount?: string | { value: string } };
  hash?: string;
}

async function scanXrp(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'xrp',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.xrp.note'),
  };
  const post = async <T,>(body: unknown): Promise<T | null> => {
    try {
      const res = await fetch('https://xrplcluster.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...(body as object) }),
      });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    }
  };
  const [info, tx] = await Promise.all([
    post<XrpAccountInfo>({ method: 'account_info', params: [{ account: address, ledger_index: 'validated' }] }),
    post<{ result?: { transactions?: XrpTx[] } }>({
      method: 'account_tx',
      params: [{ account: address, ledger_index_min: -1, ledger_index_max: -1, limit: 6, binary: false }],
    }),
  ]);
  if (!info) return { ...base, error: translate(lang, 'mc.xrp.error') };
  if (info.result?.account_data == null) {
    return {
      ...base,
      live: true,
      balanceText: '0 XRP',
      findings: [
        {
          id: 'xrp-unfunded',
          label: translate(lang, 'mc.xrp.unfundedTitle'),
          detail: translate(lang, 'mc.xrp.unfundedDetail'),
          level: 'safe',
          deduct: 0,
        },
      ],
    };
  }
  const drops = Number(info.result.account_data.Balance ?? 0);
  const xrp = drops / 1e6;
  const recent: TxRow[] = (tx?.result?.transactions ?? [])
    .map((t) => {
      const d = t.tx ?? {};
      const amt = typeof d.Amount === 'string' ? Number(d.Amount) / 1e6 : Number(d.Amount?.value ?? 0);
      const out = d.Account === address;
      return {
        dir: out ? ('out' as const) : ('in' as const),
        amount: `${fmtNum(amt)} XRP`,
        counter: shortAddr((out ? d.Destination : d.Account) ?? '—', 4),
        when: d.date ? relTime((d.date + 946684800) * 1000, lang) : '',
        hash: t.hash,
      };
    })
    .filter((r) => r.amount !== '0 XRP');
  return {
    ...base,
    live: true,
    score: 100,
    level: 'safe',
    balanceText: `${fmtNum(xrp)} XRP`,
    balanceSub: translate(lang, 'mc.xrp.summary', { n: info.result.account_data.Sequence }),
    txCount: recent.length,
    recent,
    findings: [
      {
        id: 'xrp-none',
        label: translate(lang, 'mc.noApprovalTitle'),
        detail: translate(lang, 'mc.xrp.noApprovalDetail'),
        level: 'safe',
        deduct: 0,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 스텔라 — horizon
// ---------------------------------------------------------------------------
interface StellarAccount {
  balances?: { asset_type: string; balance: string; asset_code?: string }[];
  sequence?: string;
  subentry_count?: number;
}

interface StellarPayment {
  type: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
  from?: string;
  to?: string;
  created_at?: string;
  transaction_hash?: string;
}

async function scanStellar(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'xlm',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.xlm.note'),
  };
  const [acc, pay] = await Promise.all([
    getJson<StellarAccount>(`https://horizon.stellar.org/accounts/${address}`),
    getJson<{ _embedded?: { records?: StellarPayment[] } }>(
      `https://horizon.stellar.org/accounts/${address}/payments?order=desc&limit=6`,
    ),
  ]);
  if (!acc.ok) {
    if (acc.status === 404) {
      return {
        ...base,
        live: true,
        balanceText: '0 XLM',
        findings: [
          { id: 'xlm-unfunded', label: translate(lang, 'mc.xlm.unfundedTitle'), detail: translate(lang, 'mc.xlm.unfundedDetail'), level: 'safe', deduct: 0 },
        ],
      };
    }
    return { ...base, error: translate(lang, 'mc.xlm.error') };
  }
  const native = acc.data.balances?.find((b) => b.asset_type === 'native');
  const xlm = Number(native?.balance ?? 0);
  const others = (acc.data.balances ?? []).filter((b) => b.asset_type !== 'native');
  const recent: TxRow[] = (pay.ok ? pay.data._embedded?.records ?? [] : []).slice(0, 6).map((p) => ({
    dir: p.to === address ? 'in' : 'out',
    amount: `${p.amount ?? ''} ${p.asset_code ?? 'XLM'}`.trim(),
    counter: shortAddr((p.to === address ? p.from : p.to) ?? '—', 4),
    when: p.created_at ? relTime(new Date(p.created_at).getTime(), lang) : '',
    hash: p.transaction_hash,
  }));
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(xlm)} XLM`,
    balanceSub: others.length ? translate(lang, 'mc.xlm.trustlines', { n: others.length }) : translate(lang, 'mc.xlm.noTrustlines'),
    txCount: recent.length,
    recent,
    findings: [
      {
        id: 'xlm-info',
        label: translate(lang, 'mc.noApprovalTitle'),
        detail: translate(lang, 'mc.xlm.noApprovalDetail'),
        level: 'safe',
        deduct: 0,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 톤 — tonapi
// ---------------------------------------------------------------------------
interface TonAccount {
  balance?: number;
  status?: string;
  name?: string;
  is_scam?: boolean;
  is_wallet?: boolean;
  last_activity?: number;
  interfaces?: string[];
}

async function scanTon(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'ton',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.ton.note'),
  };
  const r = await getJson<TonAccount>(`https://tonapi.io/v2/accounts/${encodeURIComponent(address)}`);
  if (!r.ok) return { ...base, error: translate(lang, 'mc.ton.error') };
  const ton = (r.data.balance ?? 0) / 1e9;
  const findings: AddressFinding[] = [];
  if (r.data.is_scam) {
    findings.push({ id: 'ton-scam', label: translate(lang, 'mc.ton.scamTitle'), detail: translate(lang, 'mc.ton.scamDetail'), level: 'danger', deduct: 60 });
  }
  if (r.data.status === 'uninit') {
    findings.push({ id: 'ton-uninit', label: translate(lang, 'mc.ton.uninitTitle'), detail: translate(lang, 'mc.ton.uninitDetail'), level: 'safe', deduct: 0 });
  }
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    balanceText: `${fmtNum(ton)} TON`,
    balanceSub: [
      r.data.name,
      r.data.is_wallet ? translate(lang, 'mc.ton.wallet') : translate(lang, 'mc.ton.contract'),
      r.data.last_activity ? translate(lang, 'mc.ton.lastActive', { time: relTime(r.data.last_activity * 1000, lang) }) : '',
    ]
      .filter(Boolean)
      .join(' · '),
    findings,
  };
}

// ---------------------------------------------------------------------------
// 헤데라 — mirror node
// ---------------------------------------------------------------------------
interface HbarAccount {
  account?: string;
  balance?: { balance: number };
  deleted?: boolean;
  created_timestamp?: string;
  memo?: string;
}

interface HbarTx {
  transaction_id?: string;
  consensus_timestamp?: string;
  result?: string;
  transfers?: { account: string; amount: number }[];
}

async function scanHbar(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'hbar',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.hbar.note'),
  };
  const [acc, txs] = await Promise.all([
    getJson<HbarAccount>(`https://mainnet-public.mirrornode.hedera.com/api/v1/accounts/${address}`),
    getJson<{ transactions?: HbarTx[] }>(`https://mainnet-public.mirrornode.hedera.com/api/v1/accounts/${address}/transactions?limit=6&order=desc`),
  ]);
  if (!acc.ok) {
    if (acc.status === 404)
      return {
        ...base,
        live: true,
        balanceText: '0 HBAR',
        findings: [
          {
            id: 'hbar-unfunded',
            label: translate(lang, 'mc.hbar.unfundedTitle'),
            detail: translate(lang, 'mc.hbar.unfundedDetail'),
            level: 'warn',
            deduct: 20,
          },
        ],
      };
    return { ...base, error: translate(lang, 'mc.hbar.error') };
  }
  const hbar = (acc.data.balance?.balance ?? 0) / 1e8;
  const recent: TxRow[] = (txs.ok ? txs.data.transactions ?? [] : []).slice(0, 6).map((t) => {
    const net = (t.transfers ?? []).find((x) => x.account === address)?.amount ?? 0;
    return {
      dir: net >= 0 ? 'in' : 'out',
      amount: `${fmtNum(Math.abs(net) / 1e8)} HBAR`,
      counter: (t.transfers ?? []).find((x) => x.account !== address)?.account ?? '—',
      when: t.consensus_timestamp ? relTime(Number(t.consensus_timestamp.split('.')[0]) * 1000, lang) : '',
      hash: t.transaction_id,
    };
  });
  const findings: AddressFinding[] = [];
  if (acc.data.deleted)
    findings.push({
      id: 'hbar-deleted',
      label: translate(lang, 'mc.hbar.deletedTitle'),
      detail: translate(lang, 'mc.hbar.deletedDetail'),
      level: 'danger',
      deduct: 50,
    });
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    balanceText: `${fmtNum(hbar)} HBAR`,
    balanceSub: acc.data.created_timestamp
      ? translate(lang, 'mc.hbar.created', {
          date: new Date(Number(acc.data.created_timestamp.split('.')[0]) * 1000).toISOString().slice(0, 10),
        })
      : undefined,
    recent,
    findings,
  };
}

// ---------------------------------------------------------------------------
// 니어 — RPC
// ---------------------------------------------------------------------------
interface NearAccount {
  result?: { amount: string; code_hash: string; storage_usage: number };
  error?: { cause?: { name?: string }; message?: string };
}

async function scanNear(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'near',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.near.note'),
  };
  try {
    const res = await fetch('https://rpc.mainnet.near.org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'query', params: { request_type: 'view_account', finality: 'final', account_id: address } }),
    });
    const json = (await res.json()) as NearAccount;
    if (!res.ok || json.error) {
      return {
        ...base,
        live: true,
        balanceText: '0 NEAR',
        findings: [
          {
            id: 'near-unfunded',
            label: translate(lang, 'mc.near.unfundedTitle'),
            detail: translate(lang, 'mc.near.unfundedDetail'),
            level: 'warn',
            deduct: 15,
          },
        ],
      };
    }
    const near = Number(json.result?.amount ?? 0) / 1e24;
    const isContract = json.result?.code_hash && json.result.code_hash !== '11111111111111111111111111111111';
    return {
      ...base,
      live: true,
      balanceText: `${fmtNum(near)} NEAR`,
      balanceSub: `${isContract ? translate(lang, 'mc.near.contractAccount') : translate(lang, 'mc.near.normalAccount')} · ${translate(lang, 'mc.near.storage', { n: fmtNum((json.result?.storage_usage ?? 0) / 1000) })}`,
      findings: [
        {
          id: 'near-info',
          label: translate(lang, 'mc.noApprovalTitle'),
          detail: translate(lang, 'mc.near.noApprovalDetail'),
          level: 'safe',
          deduct: 0,
        },
      ],
    };
  } catch {
    return { ...base, error: translate(lang, 'mc.near.error') };
  }
}

// ---------------------------------------------------------------------------
// 앱토스 — fullnode
// ---------------------------------------------------------------------------
interface AptResource {
  type: string;
  data?: { coin?: { value?: string } };
}

async function scanAptos(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'apt',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.apt.note'),
  };
  const [acc, res] = await Promise.all([
    getJson<{ sequence_number?: string }>(`https://fullnode.mainnet.aptoslabs.com/v1/accounts/${address}`),
    getJson<AptResource[]>(`https://fullnode.mainnet.aptoslabs.com/v1/accounts/${address}/resources`),
  ]);
  if (!acc.ok) return { ...base, error: translate(lang, 'mc.apt.error') };
  let octas = 0;
  if (res.ok) {
    for (const r of res.data) if (r.type === '0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>') octas = Number(r.data?.coin?.value ?? 0);
  }
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(octas / 1e8)} APT`,
    balanceSub: translate(lang, 'mc.apt.summary', { n: acc.data.sequence_number ?? '0' }),
    findings: [
      {
        id: 'apt-info',
        label: translate(lang, 'mc.noApprovalTitle'),
        detail: translate(lang, 'mc.apt.noApprovalDetail'),
        level: 'safe',
        deduct: 0,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 비체인 — thor REST
// ---------------------------------------------------------------------------
async function scanVet(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'vet',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.vet.note'),
  };
  const r = await getJson<{ balance?: string; energy?: string }>(`https://mainnet.vechain.org/accounts/${address}`);
  if (!r.ok) return { ...base, error: translate(lang, 'mc.vet.error') };
  const wei = r.data.balance ? parseInt(r.data.balance, 16) : 0;
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(wei / 1e18)} VET`,
    balanceSub: translate(lang, 'mc.vet.energy', { n: fmtNum(parseInt(r.data.energy ?? '0x0', 16) / 1e18) }),
    findings: [
      {
        id: 'vet-info',
        label: translate(lang, 'mc.noApprovalTitle'),
        detail: translate(lang, 'mc.vet.noApprovalDetail'),
        level: 'safe',
        deduct: 0,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 알고랜드 — algonode indexer REST
// ---------------------------------------------------------------------------
async function scanAlgo(address: string, lang: Lang): Promise<AddressReport> {
  const base: AddressReport = {
    kind: 'address',
    netId: 'algo',
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.algo.note'),
  };
  const r = await getJson<{ amount?: number; status?: string; 'min-balance'?: number }>(`https://mainnet-api.algonode.cloud/v2/accounts/${address}`);
  if (!r.ok) {
    if (r.status === 404)
      return {
        ...base,
        live: true,
        balanceText: '0 ALGO',
        findings: [
          {
            id: 'algo-unfunded',
            label: translate(lang, 'mc.algo.unfundedTitle'),
            detail: translate(lang, 'mc.algo.unfundedDetail'),
            level: 'warn',
            deduct: 12,
          },
        ],
      };
    return { ...base, error: translate(lang, 'mc.algo.error') };
  }
  const algo = (r.data.amount ?? 0) / 1e6;
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(algo)} ALGO`,
    balanceSub: `${translate(lang, 'mc.algo.minBalance', { n: fmtNum((r.data['min-balance'] ?? 0) / 1e6) })} · ${r.data.status ?? ''}`.trim(),
    findings: [
      {
        id: 'algo-info',
        label: translate(lang, 'mc.noApprovalTitle'),
        detail: translate(lang, 'mc.algo.noApprovalDetail'),
        level: 'safe',
        deduct: 0,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 형식만 지원하는 코인
// ---------------------------------------------------------------------------
function formatOnly(net: Network, address: string, lang: Lang): AddressReport {
  return {
    kind: 'address',
    netId: net.id,
    address,
    scannedAt: now(),
    live: false,
    score: 100,
    level: 'safe',
    recent: [],
    findings: [],
    phishingFlags: [],
    note: translate(lang, 'mc.format.note', { net: lang === 'ko' ? net.ko : net.en, ticker: net.ticker }),
  };
}

// ---------------------------------------------------------------------------
// 디스패치
// ---------------------------------------------------------------------------
export async function scanNetwork(netId: string, address: string, lang: Lang = 'en'): Promise<ScanReport> {
  const net = networkOf(netId);
  const a = address.trim();
  if (net.family === 'evm' && net.approve && net.goPlus) {
    const r = await scanWallet(net.goPlus as ChainId, a, net.id, lang);
    return { ...r, netId: net.id, live: true };
  }
  if (net.family === 'evm' && net.live === 'goplusAddress' && net.goPlus) {
    // GoPlus 승인 API가 없는 EVM 체인(Optimism·Avalanche·ETC) → 주소 평판만 정직하게 조회
    const risk = await fetchAddressRisk(net.goPlus as ChainId, a);
    const flags = risk
      ? Object.entries(risk)
          .filter(([k, v]) => v === '1' && k !== 'contract_address')
          .map(([k]) => (BEHAVIOR_CODES.has(k) ? translate(lang, `gp.behavior.${k}` as Parameters<typeof translate>[1]) : k.replace(/_/g, ' ')))
      : [];
    const score = flags.length ? Math.max(10, 100 - flags.length * 25) : 100;
    return {
      kind: 'address',
      netId: net.id,
      address: a,
      scannedAt: now(),
      live: true,
      score,
      level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
      recent: [],
      findings: flags.length
        ? flags.map((f, i) => ({
            id: `gp-${i}`,
            label: translate(lang, 'mc.gp.riskTitle', { flag: f }),
            detail: translate(lang, 'mc.gp.riskDetail'),
            level: 'danger' as RiskLevel,
            deduct: 25,
          }))
        : [
            {
              id: 'gp-ok',
              label: translate(lang, 'mc.gp.okTitle'),
              detail: translate(lang, 'mc.gp.okDetail'),
              level: 'safe' as RiskLevel,
              deduct: 0,
            },
          ],
      phishingFlags: flags,
      note: translate(lang, 'mc.gp.note', { net: lang === 'ko' ? net.ko : net.en }),
    };
  }
  switch (net.id) {
    case 'sol':
      return scanSolana(a, lang);
    case 'trx':
      return scanTron(a, lang);
    case 'btc':
      return scanBitcoin(a, lang);
    case 'doge':
    case 'ltc':
    case 'bch':
      return scanBlockcypher(net.id, a, lang);
    case 'xrp':
      return scanXrp(a, lang);
    case 'xlm':
      return scanStellar(a, lang);
    case 'ton':
      return scanTon(a, lang);
    case 'hbar':
      return scanHbar(a, lang);
    case 'near':
      return scanNear(a, lang);
    case 'apt':
      return scanAptos(a, lang);
    case 'vet':
      return scanVet(a, lang);
    case 'algo':
      return scanAlgo(a, lang);
    default:
      return formatOnly(net, a, lang);
  }
}

export const reportScore = (r: ScanReport): number => (isAddressReport(r) ? r.score : r.score);
export { relTime, fmtNum };
