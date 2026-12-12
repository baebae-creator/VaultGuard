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
import type { RiskLevel } from '../theme';
import { getJson } from './http';
import { networkOf, shortAddr, type NetId, type Network } from './networks';
import { fetchAddressRisk, scanWallet, type ApprovalFinding, type ChainId, type WalletReport } from './goplus';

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

const relTime = (ms?: number): string => {
  if (!ms || !Number.isFinite(ms)) return '';
  const diff = Date.now() - ms;
  if (diff < 0) return '방금';
  const m = Math.floor(diff / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  return `${d}일 전`;
};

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

async function solRpc<T>(method: string, params: unknown[]): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  let last = '네트워크에 연결하지 못했습니다';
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

async function scanSolana(address: string): Promise<WalletReport> {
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
    note: 'SOL · 토큰 위임(Delegate) 스캔',
  };

  const [bal, ...acctResults] = await Promise.all([
    solRpc<{ value: number }>('getBalance', [address]),
    ...TOKEN_PROGRAMS.map((programId) =>
      solRpc<{ value: SolTokenAccount[] }>('getTokenAccountsByOwner', [address, { programId }, { encoding: 'jsonParsed' }]),
    ),
  ]);

  if (!bal.ok) {
    return { ...base, error: '솔라나 RPC 응답을 받지 못했습니다. 잠시 후 다시 시도하세요.' };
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
      tokenSymbol: '확인 불가',
      tokenName: 'SPL 토큰 계정 조회 실패',
      tokenAddress: '',
      spender: '',
      spenderName: '공개 RPC 응답 없음',
      spenderTag: null,
      amountText: '미확인',
      unlimited: false,
      level: 'warn',
      deduct: 10,
      reasons: [
        '공개 Solana RPC가 토큰 계정 조회(getTokenAccountsByOwner)를 거부해 위임(Delegate) 여부를 확인하지 못했습니다.',
        '이 결과는 “위임 없음”이 아닙니다. 잠시 후 다시 조회하거나 팬텀·솔플레어의 승인된 앱 목록을 직접 확인하세요.',
      ],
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
      tokenName: 'SPL 토큰 위임',
      tokenAddress: mint,
      spender: info.delegate,
      spenderName: shortAddr(info.delegate, 6),
      spenderTag: '위임 주소',
      amountText: delegated ? trimAmount(fmtNum(delegated)) : '위임됨',
      unlimited: false,
      level: 'warn',
      deduct: 10,
      reasons: [
        '이 토큰 계정의 위임(delegate) 권한이 다른 주소에 열려 있습니다. 위임받은 주소는 승인 한도까지 토큰을 가져갈 수 있습니다.',
        '해제: 팬텀 → 설정 → 승인된 앱, 솔플레어 → 설정 → 승인된 앱에서 연결을 해제하세요.',
      ],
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
      bad.push('전송이 막힌 토큰(양도 불가)');
      level = 'danger';
      deduct = 25;
    }
    if (r.balance_mutable_authority?.status === '1') {
      bad.push('발행자가 잔액을 임의로 바꿀 수 있음');
      level = 'danger';
      deduct = Math.max(deduct, 25);
    }
    if (r.freezable?.status === '1') {
      bad.push('발행자가 계정을 동결할 수 있음');
      if (level !== 'danger') level = 'warn';
      deduct = Math.max(deduct, 10);
    }
    if (r.mintable?.status === '1' && level === 'safe') {
      bad.push('발행 권한이 남아 있어 수량이 늘어날 수 있음');
      level = 'warn';
      deduct = 8;
    }
    if (!bad.length) continue;
    findings.push({
      id: `sol-token-${g.mint}`,
      tokenSymbol: sym,
      tokenName: '보유 SPL 토큰',
      tokenAddress: g.mint,
      spender: g.mint,
      spenderName: '토큰 발행자',
      spenderTag: 'GoPlus',
      amountText: '보유 중',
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
    note: tokensUnknown
      ? `SOL 잔액 ${fmtNum(sol)} SOL · 토큰 계정 조회 실패 — 위임 여부 미확인`
      : `SOL 잔액 ${fmtNum(sol)} SOL · SPL 토큰 계정 ${accounts.length}개 · 위임 ${delegates}건`,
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

async function scanTron(address: string): Promise<WalletReport> {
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
    note: 'TRX · TRC-20 승인 스캔',
  };

  const [acct, approvals] = await Promise.all([
    getJson<{ data: TronAccount[] }>(`https://api.trongrid.io/v1/accounts/${address}`),
    getJson<{ total?: number; data?: TronApproveRow[] }>(
      `https://apilist.tronscanapi.com/api/account/approve/list?address=${address}&start=0&limit=30`,
    ),
  ]);

  if (!acct.ok) return { ...base, error: '트론 공개 노드 응답을 받지 못했습니다. 잠시 후 다시 시도하세요.' };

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
      tokenName: row.token_name || 'TRC-20 승인',
      tokenAddress: token || spender,
      spender: spender || '—',
      spenderName: spender ? shortAddr(spender, 6) : '확인 필요',
      spenderTag: row.approve_type ?? null,
      amountText: amount ? trimAmount(amount) : '승인됨',
      unlimited: /^(unlimited|max|115792089237316195423570985008687907853269984665640564039457584007913129639935)$/i.test(amount.trim()),
      level: 'warn',
      deduct: 8,
      reasons: [
        'TRC-20 승인은 승인받은 컨트랙트가 해당 토큰을 대신 옮길 수 있게 합니다.',
        '해제: TronScan → 지갑 연결 → Approvals에서 Revoke 하세요.',
      ],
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
    note: `TRX 잔액 ${fmtNum(trx)} TRX · TRC-20 승인 ${findings.length}건`,
    error: approvals.ok ? undefined : '트론 승인 목록(TronScan)을 불러오지 못했습니다. 잔액만 확인했습니다.',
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

async function scanBitcoin(address: string): Promise<AddressReport> {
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
    note: net.approve ? '' : '비트코인은 구조상 Approve(무제한 승인) 권한이 없습니다. 주소 잔액과 최근 출입금만 확인합니다.',
  };

  const [info, txs] = await Promise.all([
    getJson<MempoolAddress>(`https://mempool.space/api/address/${address}`),
    getJson<MempoolTx[]>(`https://mempool.space/api/address/${address}/txs`),
  ]);

  if (!info.ok) return { ...base, error: 'mempool.space 응답을 받지 못했습니다. 잠시 후 다시 시도하세요.' };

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
      const when = t.status?.block_time ? new Date(t.status.block_time * 1000).toISOString().slice(0, 10) : '확인 대기';
      if (out > inn) {
        recent.push({ dir: 'out', amount: `${fmtNum((out - inn) / 1e8)} BTC`, counter: [...peers][0] ? shortAddr([...peers][0], 5) : '여러 주소', when, hash: t.txid });
      } else if (inn > out) {
        recent.push({ dir: 'in', amount: `${fmtNum((inn - out) / 1e8)} BTC`, counter: [...peers][0] ? shortAddr([...peers][0], 5) : '여러 주소', when, hash: t.txid });
      }
    }
  }

  if (m.tx_count > 0) {
    findings.push({
      id: 'btc-pending',
      label: `확인 대기 중인 거래 ${m.tx_count}건`,
      detail: '아직 블록에 들어가지 않은 거래가 있습니다. 입금은 신뢰 확인(보통 1~3 블록) 후에 처리하세요.',
      level: 'warn',
      deduct: 8,
    });
  }

  const lastOut = recent.find((r) => r.dir === 'out');
  if (balance === 0 && s.tx_count > 0) {
    findings.push({
      id: 'btc-empty',
      label: '잔액 0 — 출금된 주소',
      detail: '과거 거래가 있는데 현재 잔액이 없습니다. 본인이 보낸 것이 맞는지, 지갑 앱의 거래 내역과 대조하세요.',
      level: 'warn',
      deduct: 15,
    });
  }
  if (lastOut && lastOut.when === '확인 대기') {
    findings.push({
      id: 'btc-out-pending',
      label: '최근 출금이 아직 확인되지 않음',
      detail: '본인이 보내지 않은 출금이라면 즉시 지갑 앱에서 취소·차단 방법을 확인하세요(RBF가 켜진 거래만 수수료를 올려 무효화할 수 있습니다).',
      level: 'warn',
      deduct: 12,
    });
  }
  if (s.tx_count === 0 && m.tx_count === 0) {
    findings.push({
      id: 'btc-unused',
      label: '아직 거래가 없는 주소',
      detail: '이 주소로는 아직 입금·출금 기록이 없습니다. 새 지갑 주소라면 정상입니다.',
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
    balanceSub: `전체 수령 ${fmtNum(received)} BTC · 전체 출금 ${fmtNum(sent)} BTC`,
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

async function scanBlockcypher(netId: NetId, address: string): Promise<AddressReport> {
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
    note: `${net.ko}는 구조상 Approve(무제한 승인) 권한이 없습니다. 주소 잔액과 최근 출입금만 확인합니다.`,
  };
  const r = await getJson<BcAddress>(`https://api.blockcypher.com/v1/${coin}/main/addrs/${address}?limit=10`);
  if (!r.ok) return { ...base, error: 'BlockCypher 응답을 받지 못했습니다. 잠시 후 다시 시도하세요.' };
  if (r.data.error) return { ...base, error: `주소를 찾을 수 없습니다 (${r.data.error})` };

  const balance = (r.data.balance ?? 0) / div;
  const received = (r.data.total_received ?? 0) / div;
  const sent = (r.data.total_sent ?? 0) / div;
  const recent: TxRow[] = (r.data.txrefs ?? []).slice(0, 6).map((t) => ({
    dir: t.value >= 0 ? 'in' : 'out',
    amount: `${fmtNum(Math.abs(t.value) / div)} ${unit}`,
    counter: t.tx_hash.slice(0, 10),
    when: t.confirmed ? new Date(t.confirmed).toISOString().slice(0, 10) : '확인 대기',
    hash: t.tx_hash,
  }));
  const findings: AddressFinding[] = [];
  if ((r.data.unconfirmed_n_tx ?? 0) > 0) {
    findings.push({
      id: `${netId}-pending`,
      label: `확인 대기 중인 거래 ${r.data.unconfirmed_n_tx}건`,
      detail: '아직 블록에 들어가지 않은 거래가 있습니다. 입금은 확인 후 처리하세요.',
      level: 'warn',
      deduct: 8,
    });
  }
  if (balance === 0 && (r.data.n_tx ?? 0) > 0) {
    findings.push({
      id: `${netId}-empty`,
      label: '잔액 0 — 출금된 주소',
      detail: '과거 거래가 있는데 잔액이 없습니다. 본인이 보낸 것이 맞는지 지갑 내역과 대조하세요.',
      level: 'warn',
      deduct: 12,
    });
  }
  if (!r.data.n_tx) {
    findings.push({ id: `${netId}-unused`, label: '아직 거래가 없는 주소', detail: '새 지갑 주소라면 정상입니다.', level: 'safe', deduct: 0 });
  }
  const score = Math.max(0, 100 - findings.reduce((sum, f) => sum + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    balanceText: `${fmtNum(balance)} ${unit}`,
    balanceSub: `전체 수령 ${fmtNum(received)} · 전체 출금 ${fmtNum(sent)} ${unit}`,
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

async function scanXrp(address: string): Promise<AddressReport> {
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
    note: 'XRP는 Approve(무제한 승인) 권한이 없는 계정형 원장입니다. 잔액·최근 거래와 "신뢰선(Trust Line)"만 확인합니다.',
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
  if (!info) return { ...base, error: 'XRP 원장(ripplecluster)에 연결하지 못했습니다.' };
  if (info.result?.account_data == null) {
    return {
      ...base,
      live: true,
      balanceText: '0 XRP',
      findings: [
        {
          id: 'xrp-unfunded',
          label: '아직 활성화되지 않은 주소',
          detail: 'XRP 원장에 계정이 없습니다. 최소 1 XRP를 받아야 계정이 활성화됩니다(예약금 1 XRP).',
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
        when: d.date ? relTime((d.date + 946684800) * 1000) : '',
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
    balanceSub: `계정 시퀀스 ${info.result.account_data.Sequence} · 예약금 1 XRP 포함`,
    txCount: recent.length,
    recent,
    findings: [
      {
        id: 'xrp-none',
        label: '승인(Approve) 권한 없음',
        detail: 'XRP에는 토큰 무제한 승인 개념이 없습니다. 대신 신뢰선(Trust Line)을 맺은 발행 자산만 확인하세요.',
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

async function scanStellar(address: string): Promise<AddressReport> {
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
    note: 'XLM은 Approve(무제한 승인) 권한이 없습니다. 잔액·최근 입출금과 신뢰선(Trustline)을 확인합니다.',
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
          { id: 'xlm-unfunded', label: '아직 활성화되지 않은 주소', detail: '스텔라 원장에 계정이 없습니다. 최소 1 XLM을 받아야 계정이 생깁니다.', level: 'safe', deduct: 0 },
        ],
      };
    }
    return { ...base, error: '스텔라 Horizon 응답을 받지 못했습니다.' };
  }
  const native = acc.data.balances?.find((b) => b.asset_type === 'native');
  const xlm = Number(native?.balance ?? 0);
  const others = (acc.data.balances ?? []).filter((b) => b.asset_type !== 'native');
  const recent: TxRow[] = (pay.ok ? pay.data._embedded?.records ?? [] : []).slice(0, 6).map((p) => ({
    dir: p.to === address ? 'in' : 'out',
    amount: `${p.amount ?? ''} ${p.asset_code ?? 'XLM'}`.trim(),
    counter: shortAddr((p.to === address ? p.from : p.to) ?? '—', 4),
    when: p.created_at ? relTime(new Date(p.created_at).getTime()) : '',
    hash: p.transaction_hash,
  }));
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(xlm)} XLM`,
    balanceSub: others.length ? `신뢰선 자산 ${others.length}종` : '신뢰선 없음',
    txCount: recent.length,
    recent,
    findings: [
      {
        id: 'xlm-info',
        label: '승인(Approve) 권한 없음',
        detail: '스텔라는 토큰 승인 대신 신뢰선(Trustline)으로 자산을 받습니다. 모르는 발행자의 신뢰선은 만들지 마세요.',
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

async function scanTon(address: string): Promise<AddressReport> {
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
    note: 'TON은 Approve(무제한 승인) 권한이 없습니다. 잔액과 계정 상태를 확인합니다.',
  };
  const r = await getJson<TonAccount>(`https://tonapi.io/v2/accounts/${encodeURIComponent(address)}`);
  if (!r.ok) return { ...base, error: 'TON API(tonapi.io) 응답을 받지 못했습니다.' };
  const ton = (r.data.balance ?? 0) / 1e9;
  const findings: AddressFinding[] = [];
  if (r.data.is_scam) {
    findings.push({ id: 'ton-scam', label: '스캠으로 신고된 주소', detail: 'tonapi가 이 주소를 스캠으로 표시합니다. 송금하지 마세요.', level: 'danger', deduct: 60 });
  }
  if (r.data.status === 'uninit') {
    findings.push({ id: 'ton-uninit', label: '아직 초기화되지 않은 계정', detail: '입금 전에는 계정이 활성화되지 않은 상태입니다. 새 지갑이면 정상입니다.', level: 'safe', deduct: 0 });
  }
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    balanceText: `${fmtNum(ton)} TON`,
    balanceSub: [r.data.name, r.data.is_wallet ? '지갑' : '컨트랙트', r.data.last_activity ? `최근 활동 ${relTime(r.data.last_activity * 1000)}` : '']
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

async function scanHbar(address: string): Promise<AddressReport> {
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
    note: 'HBAR은 Approve(무제한 승인) 권한이 없습니다. 잔액과 최근 이체만 확인합니다.',
  };
  const [acc, txs] = await Promise.all([
    getJson<HbarAccount>(`https://mainnet-public.mirrornode.hedera.com/api/v1/accounts/${address}`),
    getJson<{ transactions?: HbarTx[] }>(`https://mainnet-public.mirrornode.hedera.com/api/v1/accounts/${address}/transactions?limit=6&order=desc`),
  ]);
  if (!acc.ok) {
    if (acc.status === 404) return { ...base, live: true, balanceText: '0 HBAR', findings: [{ id: 'hbar-unfunded', label: '존재하지 않는 계정', detail: '이 ID의 계정이 없습니다. 주소를 다시 확인하세요.', level: 'warn', deduct: 20 }] };
    return { ...base, error: '헤데라 미러 노드 응답을 받지 못했습니다.' };
  }
  const hbar = (acc.data.balance?.balance ?? 0) / 1e8;
  const recent: TxRow[] = (txs.ok ? txs.data.transactions ?? [] : []).slice(0, 6).map((t) => {
    const net = (t.transfers ?? []).find((x) => x.account === address)?.amount ?? 0;
    return {
      dir: net >= 0 ? 'in' : 'out',
      amount: `${fmtNum(Math.abs(net) / 1e8)} HBAR`,
      counter: (t.transfers ?? []).find((x) => x.account !== address)?.account ?? '—',
      when: t.consensus_timestamp ? relTime(Number(t.consensus_timestamp.split('.')[0]) * 1000) : '',
      hash: t.transaction_id,
    };
  });
  const findings: AddressFinding[] = [];
  if (acc.data.deleted) findings.push({ id: 'hbar-deleted', label: '삭제된 계정', detail: '이 계정은 삭제되었습니다. 송금하지 마세요.', level: 'danger', deduct: 50 });
  const score = Math.max(0, 100 - findings.reduce((s, f) => s + f.deduct, 0));
  return {
    ...base,
    live: true,
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    balanceText: `${fmtNum(hbar)} HBAR`,
    balanceSub: acc.data.created_timestamp ? `생성 ${new Date(Number(acc.data.created_timestamp.split('.')[0]) * 1000).toISOString().slice(0, 10)}` : undefined,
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

async function scanNear(address: string): Promise<AddressReport> {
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
    note: 'NEAR는 Approve(무제한 승인) 권한이 없습니다. 잔액과 계정 상태를 확인합니다.',
  };
  try {
    const res = await fetch('https://rpc.mainnet.near.org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'query', params: { request_type: 'view_account', finality: 'final', account_id: address } }),
    });
    const json = (await res.json()) as NearAccount;
    if (!res.ok || json.error) {
      return { ...base, live: true, balanceText: '0 NEAR', findings: [{ id: 'near-unfunded', label: '존재하지 않는 계정', detail: '이 계정은 아직 생성되지 않았습니다.', level: 'warn', deduct: 15 }] };
    }
    const near = Number(json.result?.amount ?? 0) / 1e24;
    const isContract = json.result?.code_hash && json.result.code_hash !== '11111111111111111111111111111111';
    return {
      ...base,
      live: true,
      balanceText: `${fmtNum(near)} NEAR`,
      balanceSub: `${isContract ? '컨트랙트 계정' : '일반 계정'} · 저장소 ${fmtNum((json.result?.storage_usage ?? 0) / 1000)}KB`,
      findings: [{ id: 'near-info', label: '승인(Approve) 권한 없음', detail: 'NEAR에는 ERC-20식 무제한 승인이 없습니다. 대신 액세스 키(FullAccess) 권한에 주의하세요.', level: 'safe', deduct: 0 }],
    };
  } catch {
    return { ...base, error: 'NEAR RPC에 연결하지 못했습니다.' };
  }
}

// ---------------------------------------------------------------------------
// 앱토스 — fullnode
// ---------------------------------------------------------------------------
interface AptResource {
  type: string;
  data?: { coin?: { value?: string } };
}

async function scanAptos(address: string): Promise<AddressReport> {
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
    note: 'APT는 Approve(무제한 승인) 권한이 없습니다. 잔액과 계정 상태를 확인합니다.',
  };
  const [acc, res] = await Promise.all([
    getJson<{ sequence_number?: string }>(`https://fullnode.mainnet.aptoslabs.com/v1/accounts/${address}`),
    getJson<AptResource[]>(`https://fullnode.mainnet.aptoslabs.com/v1/accounts/${address}/resources`),
  ]);
  if (!acc.ok) return { ...base, error: '앱토스 노드 응답을 받지 못했습니다.' };
  let octas = 0;
  if (res.ok) {
    for (const r of res.data) if (r.type === '0x1::coin::CoinStore<0x1::aptos_coin::AptosCoin>') octas = Number(r.data?.coin?.value ?? 0);
  }
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(octas / 1e8)} APT`,
    balanceSub: `시퀀스 ${acc.data.sequence_number ?? '0'} · 계정 존재`,
    findings: [{ id: 'apt-info', label: '승인(Approve) 권한 없음', detail: '앱토스에는 ERC-20식 무제한 승인이 없습니다.', level: 'safe', deduct: 0 }],
  };
}

// ---------------------------------------------------------------------------
// 비체인 — thor REST
// ---------------------------------------------------------------------------
async function scanVet(address: string): Promise<AddressReport> {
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
    note: 'VET는 Approve(무제한 승인) 권한이 없습니다. 잔액·에너지를 확인합니다.',
  };
  const r = await getJson<{ balance?: string; energy?: string }>(`https://mainnet.vechain.org/accounts/${address}`);
  if (!r.ok) return { ...base, error: '비체인 노드 응답을 받지 못했습니다.' };
  const wei = r.data.balance ? parseInt(r.data.balance, 16) : 0;
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(wei / 1e18)} VET`,
    balanceSub: `에너지 ${fmtNum(parseInt(r.data.energy ?? '0x0', 16) / 1e18)} VTHO`,
    findings: [{ id: 'vet-info', label: '승인(Approve) 권한 없음', detail: '비체인은 ERC-20식 무제한 승인을 쓰지 않습니다.', level: 'safe', deduct: 0 }],
  };
}

// ---------------------------------------------------------------------------
// 알고랜드 — algonode indexer REST
// ---------------------------------------------------------------------------
async function scanAlgo(address: string): Promise<AddressReport> {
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
    note: 'ALGO는 Approve(무제한 승인) 권한이 없습니다. 잔액을 확인합니다.',
  };
  const r = await getJson<{ amount?: number; status?: string; 'min-balance'?: number }>(`https://mainnet-api.algonode.cloud/v2/accounts/${address}`);
  if (!r.ok) {
    if (r.status === 404) return { ...base, live: true, balanceText: '0 ALGO', findings: [{ id: 'algo-unfunded', label: '존재하지 않는 계정', detail: '이 주소의 계정이 없습니다.', level: 'warn', deduct: 12 }] };
    return { ...base, error: '알고랜드 노드 응답을 받지 못했습니다.' };
  }
  const algo = (r.data.amount ?? 0) / 1e6;
  return {
    ...base,
    live: true,
    balanceText: `${fmtNum(algo)} ALGO`,
    balanceSub: `최소 잔액 ${fmtNum((r.data['min-balance'] ?? 0) / 1e6)} ALGO · ${r.data.status ?? ''}`.trim(),
    findings: [{ id: 'algo-info', label: '승인(Approve) 권한 없음', detail: '알고랜드는 ERC-20식 무제한 승인을 쓰지 않습니다.', level: 'safe', deduct: 0 }],
  };
}

// ---------------------------------------------------------------------------
// 형식만 지원하는 코인
// ---------------------------------------------------------------------------
function formatOnly(net: Network, address: string): AddressReport {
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
    note: `${net.ko}(${net.ticker})는 주소 형식 검사·송금 주소 대조를 지원합니다. 온체인 실시간 잔액 조회는 연결 준비 중입니다.`,
  };
}

// ---------------------------------------------------------------------------
// 디스패치
// ---------------------------------------------------------------------------
export async function scanNetwork(netId: string, address: string): Promise<ScanReport> {
  const net = networkOf(netId);
  const a = address.trim();
  if (net.family === 'evm' && net.approve && net.goPlus) {
    const r = await scanWallet(net.goPlus as ChainId, a, net.id);
    return { ...r, netId: net.id, live: true };
  }
  if (net.family === 'evm' && net.live === 'goplusAddress' && net.goPlus) {
    // GoPlus 승인 API가 없는 EVM 체인(Optimism·Avalanche·ETC) → 주소 평판만 정직하게 조회
    const risk = await fetchAddressRisk(net.goPlus as ChainId, a);
    const flags = risk ? Object.entries(risk).filter(([k, v]) => v === '1' && k !== 'contract_address').map(([k]) => k.replace(/_/g, ' ')) : [];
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
        ? flags.map((f, i) => ({ id: `gp-${i}`, label: `평판 위험 · ${f}`, detail: 'GoPlus 공개 평판 데이터에 위험 신호가 있습니다. 송금·연결을 피하세요.', level: 'danger' as RiskLevel, deduct: 25 }))
        : [{ id: 'gp-ok', label: '평판 위험 신호 없음', detail: 'GoPlus 공개 평판 데이터에서 악성·피싱 이력이 발견되지 않았습니다.', level: 'safe' as RiskLevel, deduct: 0 }],
      phishingFlags: flags,
      note: `${net.ko}는 GoPlus 승인 API를 제공하지 않아 주소 평판만 조회했습니다. 이 체인의 잔액·승인 실시간 조회는 연결 준비 중입니다.`,
    };
  }
  switch (net.id) {
    case 'sol':
      return scanSolana(a);
    case 'trx':
      return scanTron(a);
    case 'btc':
      return scanBitcoin(a);
    case 'doge':
    case 'ltc':
    case 'bch':
      return scanBlockcypher(net.id, a);
    case 'xrp':
      return scanXrp(a);
    case 'xlm':
      return scanStellar(a);
    case 'ton':
      return scanTon(a);
    case 'hbar':
      return scanHbar(a);
    case 'near':
      return scanNear(a);
    case 'apt':
      return scanAptos(a);
    case 'vet':
      return scanVet(a);
    case 'algo':
      return scanAlgo(a);
    default:
      return formatOnly(net, a);
  }
}

export const reportScore = (r: ScanReport): number => (isAddressReport(r) ? r.score : r.score);
export { relTime, fmtNum };
