/**
 * 지원 코인·네트워크 레지스트리 (시가총액 상위 30여 종).
 *
 * 이 파일이 하는 일
 *  · 주소 형식 검사 (EVM·비트코인 계열 Base58/Bech32·리플·스텔라·트론·톤·수이·HBAR …)
 *  · 주소를 붙여 넣었을 때 코인 자동 감지
 *  · 코인별로 '무엇을 실제로 할 수 있는지' 구분
 *      - approve: 무제한 승인(Approve/Delegate)이 존재해 권한 스캔이 의미 있는 체인
 *      - address: Approve 개념이 없는 체인 → 주소·잔액·최근 출입금 점검
 *  · live 가 null 이면 온체인 실시간 조회를 아직 붙이지 않았다는 뜻이다.
 *    그때 UI 는 '형식·주소 대조 지원, 온체인 조회 연결 준비 중'이라고 정직하게 적는다(가짜 값 금지).
 *
 * 개인키·시드구문은 이 앱 어디에서도 입력받지 않는다. 주소 문자열만 다룬다.
 */
import { sha256 } from '@noble/hashes/sha256';
import { sha512_256 } from '@noble/hashes/sha2';
import { blake2b } from '@noble/hashes/blake2b';
import { translate, type Lang } from './i18n';

export type Family =
  | 'evm'
  | 'solana'
  | 'tron'
  | 'btc'
  | 'ltc'
  | 'doge'
  | 'bch'
  | 'xrp'
  | 'xlm'
  | 'ada'
  | 'ton'
  | 'sui'
  | 'apt'
  | 'dot'
  | 'hbar'
  | 'near'
  | 'vet'
  | 'algo'
  | 'icp'
  | 'fil'
  | 'xmr';

/** 온체인 실시간 조회에 쓰는 공개 API 묶음. null 이면 형식 검사만 지원. */
export type LiveSource =
  | 'goplus'
  | 'goplusAddress'
  | 'solana'
  | 'tron'
  | 'mempool'
  | 'blockcypher'
  | 'xrp'
  | 'stellar'
  | 'ton'
  | 'hbar'
  | 'near'
  | 'aptos'
  | 'vet'
  | 'algo'
  | null;

export type NetId =
  | 'btc'
  | 'eth'
  | 'usdt'
  | 'xrp'
  | 'bnb'
  | 'sol'
  | 'usdc'
  | 'doge'
  | 'ada'
  | 'trx'
  | 'avax'
  | 'ton'
  | 'sui'
  | 'xlm'
  | 'link'
  | 'shib'
  | 'dot'
  | 'bch'
  | 'ltc'
  | 'hbar'
  | 'uni'
  | 'near'
  | 'apt'
  | 'arb'
  | 'op'
  | 'pol'
  | 'xmr'
  | 'etc'
  | 'icp'
  | 'fil'
  | 'algo'
  | 'vet'
  | 'base';

export interface Network {
  id: NetId;
  /** 통화 심볼 */
  ticker: string;
  ko: string;
  en: string;
  family: Family;
  /** 구조상 Approve/Delegate 권한이 존재하는가 */
  approve: boolean;
  live: LiveSource;
  /** GoPlus EVM 체인 ID */
  goPlus?: string;
  /** 토큰 항목(USDT·USDC 등)은 이더리움 위 ERC-20 컨트랙트로 검사한다. */
  token?: { address: string; chain: string };
  explorer?: string;
  color: string;
  /** 상단 빠른 전환 pill 노출 */
  primary?: boolean;
}

export const NETWORKS: Network[] = [
  { id: 'btc', ticker: 'BTC', ko: '비트코인', en: 'Bitcoin', family: 'btc', approve: false, live: 'mempool', explorer: 'https://mempool.space', color: '#F7931A', primary: true },
  { id: 'eth', ticker: 'ETH', ko: '이더리움', en: 'Ethereum', family: 'evm', approve: true, live: 'goplus', goPlus: '1', explorer: 'https://etherscan.io', color: '#627EEA', primary: true },
  { id: 'usdt', ticker: 'USDT', ko: '테더', en: 'Tether USD', family: 'evm', approve: true, live: 'goplus', goPlus: '1', explorer: 'https://etherscan.io', color: '#26A17B', token: { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', chain: '1' } },
  { id: 'xrp', ticker: 'XRP', ko: '리플', en: 'XRP Ledger', family: 'xrp', approve: false, live: 'xrp', explorer: 'https://xrpscan.com', color: '#23292F', primary: true },
  { id: 'bnb', ticker: 'BNB', ko: 'BNB 체인', en: 'BNB Chain', family: 'evm', approve: true, live: 'goplus', goPlus: '56', explorer: 'https://bscscan.com', color: '#F3BA2F' },
  { id: 'sol', ticker: 'SOL', ko: '솔라나', en: 'Solana', family: 'solana', approve: true, live: 'solana', explorer: 'https://solscan.io', color: '#9945FF', primary: true },
  { id: 'usdc', ticker: 'USDC', ko: 'USD 코인', en: 'USD Coin', family: 'evm', approve: true, live: 'goplus', goPlus: '1', explorer: 'https://etherscan.io', color: '#2775CA', token: { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', chain: '1' } },
  { id: 'doge', ticker: 'DOGE', ko: '도지코인', en: 'Dogecoin', family: 'doge', approve: false, live: 'blockcypher', explorer: 'https://dogechain.info', color: '#C2A633' },
  { id: 'ada', ticker: 'ADA', ko: '카르다노', en: 'Cardano', family: 'ada', approve: false, live: null, explorer: 'https://cardanoscan.io', color: '#0033AD' },
  { id: 'trx', ticker: 'TRX', ko: '트론', en: 'Tron', family: 'tron', approve: true, live: 'tron', explorer: 'https://tronscan.org', color: '#EF0027' },
  { id: 'avax', ticker: 'AVAX', ko: '아발란체', en: 'Avalanche', family: 'evm', approve: false, live: 'goplusAddress', goPlus: '43114', explorer: 'https://snowtrace.io', color: '#E84142' },
  { id: 'ton', ticker: 'TON', ko: '톤코인', en: 'Toncoin', family: 'ton', approve: false, live: 'ton', explorer: 'https://tonviewer.com', color: '#0098EA' },
  { id: 'sui', ticker: 'SUI', ko: '수이', en: 'Sui', family: 'sui', approve: false, live: null, explorer: 'https://suiscan.xyz', color: '#4DA2FF' },
  { id: 'xlm', ticker: 'XLM', ko: '스텔라', en: 'Stellar', family: 'xlm', approve: false, live: 'stellar', explorer: 'https://stellar.expert', color: '#7D00FF' },
  { id: 'link', ticker: 'LINK', ko: '체인링크', en: 'Chainlink', family: 'evm', approve: true, live: 'goplus', goPlus: '1', explorer: 'https://etherscan.io', color: '#2A5ADA', token: { address: '0x514910771AF9Ca656af840dff83E8264EcF986CA', chain: '1' } },
  { id: 'shib', ticker: 'SHIB', ko: '시바이누', en: 'Shiba Inu', family: 'evm', approve: true, live: 'goplus', goPlus: '1', explorer: 'https://etherscan.io', color: '#F00500', token: { address: '0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE', chain: '1' } },
  { id: 'dot', ticker: 'DOT', ko: '폴카도트', en: 'Polkadot', family: 'dot', approve: false, live: null, explorer: 'https://polkadot.subscan.io', color: '#E6007A' },
  { id: 'bch', ticker: 'BCH', ko: '비트코인캐시', en: 'Bitcoin Cash', family: 'bch', approve: false, live: 'blockcypher', explorer: 'https://blockchair.com/bitcoin-cash', color: '#8DC351' },
  { id: 'ltc', ticker: 'LTC', ko: '라이트코인', en: 'Litecoin', family: 'ltc', approve: false, live: 'blockcypher', explorer: 'https://blockchair.com/litecoin', color: '#A6A9AA' },
  { id: 'hbar', ticker: 'HBAR', ko: '헤데라', en: 'Hedera', family: 'hbar', approve: false, live: 'hbar', explorer: 'https://hashscan.io', color: '#222222' },
  { id: 'uni', ticker: 'UNI', ko: '유니스왑', en: 'Uniswap', family: 'evm', approve: true, live: 'goplus', goPlus: '1', explorer: 'https://etherscan.io', color: '#FF007A', token: { address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', chain: '1' } },
  { id: 'near', ticker: 'NEAR', ko: '니어', en: 'NEAR Protocol', family: 'near', approve: false, live: 'near', explorer: 'https://nearblocks.io', color: '#00EC97' },
  { id: 'apt', ticker: 'APT', ko: '앱토스', en: 'Aptos', family: 'apt', approve: false, live: 'aptos', explorer: 'https://explorer.aptoslabs.com', color: '#2DD8A3' },
  { id: 'arb', ticker: 'ARB', ko: '아비트럼', en: 'Arbitrum', family: 'evm', approve: true, live: 'goplus', goPlus: '42161', explorer: 'https://arbiscan.io', color: '#28A0F0' },
  { id: 'op', ticker: 'OP', ko: '옵티미즘', en: 'Optimism', family: 'evm', approve: false, live: 'goplusAddress', goPlus: '10', explorer: 'https://optimistic.etherscan.io', color: '#FF0420' },
  { id: 'pol', ticker: 'POL', ko: '폴리곤', en: 'Polygon', family: 'evm', approve: true, live: 'goplus', goPlus: '137', explorer: 'https://polygonscan.com', color: '#8247E5' },
  { id: 'xmr', ticker: 'XMR', ko: '모네로', en: 'Monero', family: 'xmr', approve: false, live: null, explorer: 'https://xmrchain.net', color: '#FF6600' },
  { id: 'etc', ticker: 'ETC', ko: '이더리움클래식', en: 'Ethereum Classic', family: 'evm', approve: false, live: 'goplusAddress', goPlus: '61', explorer: 'https://etc.blockscout.com', color: '#328332' },
  { id: 'icp', ticker: 'ICP', ko: '인터넷컴퓨터', en: 'Internet Computer', family: 'icp', approve: false, live: null, explorer: 'https://dashboard.internetcomputer.org', color: '#29ABE2' },
  { id: 'fil', ticker: 'FIL', ko: '파일코인', en: 'Filecoin', family: 'fil', approve: false, live: null, explorer: 'https://filfox.info', color: '#0090FF' },
  { id: 'algo', ticker: 'ALGO', ko: '알고랜드', en: 'Algorand', family: 'algo', approve: false, live: 'algo', explorer: 'https://allo.info', color: '#000000' },
  { id: 'vet', ticker: 'VET', ko: '비체인', en: 'VeChain', family: 'vet', approve: false, live: 'vet', explorer: 'https://explore.vechain.org', color: '#15BDFF' },
  { id: 'base', ticker: 'BASE', ko: '베이스', en: 'Base', family: 'evm', approve: true, live: 'goplus', goPlus: '8453', explorer: 'https://basescan.org', color: '#0052FF' },
];

export const networkOf = (id: string): Network => NETWORKS.find((n) => n.id === id) ?? NETWORKS[1];

/** 상단 빠른 전환 (최대 4개) */
export const QUICK_NETS: NetId[] = ['eth', 'btc', 'sol', 'xrp'];

/** Approve 스캔/주소 점검 두 묶음 — 선택 시트 정렬에 쓴다. */
export const APPROVE_NETS = NETWORKS.filter((n) => n.approve);
export const ADDRESS_NETS = NETWORKS.filter((n) => !n.approve);

/** 화면 표기용 이름 — 영어권은 영문 코인명, 한국어권은 한글명. */
export const netName = (n: Network, lang: Lang): string => (lang === 'ko' ? n.ko : n.en);

export const capabilityLabel = (n: Network, lang: Lang = 'en') =>
  translate(lang, n.approve ? 'net.capApprove' : 'net.capAddress');

// ---------------------------------------------------------------------------
// 인코딩 도구 (외부 의존성 없이 주소 검사에 필요한 것만)
// ---------------------------------------------------------------------------
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const B58_MAP: Record<string, number> = {};
for (let i = 0; i < B58.length; i++) B58_MAP[B58[i]] = i;

function b58decode(s: string): Uint8Array | null {
  if (!s) return null;
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  const bytes: number[] = [];
  for (const ch of s) {
    const v = B58_MAP[ch];
    if (v === undefined) return null;
    let carry = v;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  const out = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) out[zeros + i] = bytes[bytes.length - 1 - i];
  return out;
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const cat = (...parts: Uint8Array[]) => {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const sha256d = (b: Uint8Array) => sha256(sha256(b));

/** Base58Check — 비트코인 계열·트론 주소. version 바이트까지 확인한다. */
function b58check(s: string): { version: number; payload: Uint8Array } | null {
  const raw = b58decode(s);
  if (!raw || raw.length < 5) return null;
  const body = raw.slice(0, raw.length - 4);
  const sum = raw.slice(raw.length - 4);
  const want = sha256d(body).slice(0, 4);
  for (let i = 0; i < 4; i++) if (sum[i] !== want[i]) return null;
  return { version: body[0], payload: body.slice(1) };
}

// Bech32 / Bech32m (BIP-173 / BIP-350)
const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32_MAP: Record<string, number> = {};
for (let i = 0; i < BECH32_CHARSET.length; i++) BECH32_MAP[BECH32_CHARSET[i]] = i;

function bech32Polymod(values: number[]): number {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >> i) & 1) chk ^= GEN[i];
  }
  return chk;
}

function bech32Decode(s: string): { hrp: string; words: number[]; bech32m: boolean } | null {
  const lower = s.toLowerCase();
  if (lower !== s && s.toUpperCase() !== s) return null; // 대소문자 혼용 금지
  const pos = lower.lastIndexOf('1');
  if (pos < 1 || pos + 7 > lower.length) return null;
  const hrp = lower.slice(0, pos);
  const words: number[] = [];
  for (const ch of lower.slice(pos + 1)) {
    const v = BECH32_MAP[ch];
    if (v === undefined) return null;
    words.push(v);
  }
  const expanded = [...hrp.split('').map((c) => c.charCodeAt(0) >> 5), 0, ...hrp.split('').map((c) => c.charCodeAt(0) & 31)];
  const poly = bech32Polymod([...expanded, ...words]);
  if (poly === 1) return { hrp, words, bech32m: false };
  if (poly === 0x2bc830a3) return { hrp, words, bech32m: true };
  return null;
}

function bech32Valid(s: string, hrpPrefix: string): boolean {
  const d = bech32Decode(s);
  return !!d && d.hrp.startsWith(hrpPrefix) && d.words.length >= 6;
}

// Stellar StrKey (base32 + CRC16-XModem)
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32decode(s: string): Uint8Array | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of s.replace(/=+$/, '')) {
    const idx = B32.indexOf(ch.toUpperCase());
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function crc16xmodem(data: Uint8Array): number {
  let crc = 0;
  for (const b of data) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc & 0xffff;
}

function crc16ccitt(data: Uint8Array): number {
  let crc = 0;
  for (const b of data) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc & 0xffff;
}

function stellarValid(s: string): boolean {
  if (!/^[GMC][A-Z2-7]{55}$/.test(s)) return false;
  const raw = base32decode(s);
  if (!raw || raw.length !== 35) return false;
  const crc = raw[33] | (raw[34] << 8);
  return crc16xmodem(raw.slice(0, 33)) === crc;
}

// XRP — Ripple 전용 Base58 알파벳 + SHA-512Half 체크섬
const RIPPLE_ALPHABET = 'rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz';

function xrpValid(s: string): boolean {
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(s)) return false;
  let zeros = 0;
  while (zeros < s.length && s[zeros] === 'r') zeros++;
  const bytes: number[] = [];
  for (const ch of s) {
    const v = RIPPLE_ALPHABET.indexOf(ch);
    if (v < 0) return false;
    let carry = v;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  const out: number[] = new Array(zeros).fill(0);
  for (let i = bytes.length - 1; i >= 0; i--) out.push(bytes[i]);
  if (out.length !== 25) return false;
  if (out[0] !== 0) return false;
  // 리플은 이중 SHA-256 체크섬(Base58Check)을 쓴다.
  const sum = sha256d(new Uint8Array(out.slice(0, 21))).slice(0, 4);
  for (let i = 0; i < 4; i++) if (sum[i] !== out[21 + i]) return false;
  return true;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** atob 이 없는 런타임(Hermes 일부)에서도 동작하는 base64url 디코더. */
function b64urlDecode(s: string): Uint8Array | null {
  const clean = s.replace(/-/g, '+').replace(/_/g, '/');
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const idx = B64.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function tonValid(s: string): boolean {
  if (/^-?\d+:[0-9a-fA-F]{64}$/.test(s)) return true;
  if (!/^[A-Za-z0-9_-]{48}$/.test(s)) return false;
  const raw = b64urlDecode(s);
  if (!raw || raw.length !== 36) return false;
  const crc = (raw[34] << 8) | raw[35];
  return crc16ccitt(raw.slice(0, 34)) === crc;
}

function ss58Valid(s: string): boolean {
  const raw = b58decode(s);
  if (!raw || raw.length !== 35) return false;
  // SS58 체크섬 = blake2b-512("SS58PRE" + 주소 바이트) 앞 2바이트
  const pre = new Uint8Array([0x53, 0x53, 0x35, 0x38, 0x50, 0x52, 0x45]);
  const sum = blake2b(cat(pre, raw.slice(0, 33)), { dkLen: 64 }).slice(0, 2);
  return sum[0] === raw[33] && sum[1] === raw[34];
}

function algoValid(s: string): boolean {
  if (!/^[A-Z2-7]{58}$/.test(s)) return false;
  const raw = base32decode(s);
  if (!raw || raw.length !== 36) return false;
  const sum = sha512_256(raw.slice(0, 32)).slice(28, 32);
  for (let i = 0; i < 4; i++) if (sum[i] !== raw[32 + i]) return false;
  return true;
}

function cashaddrValid(s: string): boolean {
  const body = s.replace(/^bitcoincash:/i, '').toLowerCase();
  if (!/^[qp][a-z0-9]{41}$/.test(body)) return false;
  return bech32Valid(`bitcoincash:${body}`, 'bitcoincash');
}

// ---------------------------------------------------------------------------
// 형식 검사
// ---------------------------------------------------------------------------
const EVM_RE = /^0x[0-9a-fA-F]{40}$/;

export function isValidAddress(netId: string, raw: string): boolean {
  const a = raw.trim();
  if (!a) return false;
  switch (networkOf(netId).family) {
    case 'evm':
    case 'vet':
      return EVM_RE.test(a);
    case 'solana': {
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return false;
      const raw58 = b58decode(a);
      return !!raw58 && raw58.length === 32;
    }
    case 'tron': {
      const d = b58check(a);
      return !!d && d.version === 0x41 && a.startsWith('T') && d.payload.length === 20;
    }
    case 'btc': {
      if (a.toLowerCase().startsWith('bc1')) return bech32Valid(a, 'bc');
      const d = b58check(a);
      return !!d && (d.version === 0x00 || d.version === 0x05) && (a.startsWith('1') || a.startsWith('3'));
    }
    case 'ltc': {
      if (a.toLowerCase().startsWith('ltc1')) return bech32Valid(a, 'ltc');
      const d = b58check(a);
      return !!d && (d.version === 0x30 || d.version === 0x32 || d.version === 0x05);
    }
    case 'doge': {
      const d = b58check(a);
      return !!d && d.version === 0x1e && a.startsWith('D');
    }
    case 'bch': {
      if (/^bitcoincash:/i.test(a) || /^[qp][a-z0-9]{41}$/.test(a)) return cashaddrValid(a);
      const d = b58check(a);
      return !!d && (d.version === 0x00 || d.version === 0x05);
    }
    case 'xrp':
      return xrpValid(a);
    case 'xlm':
      return stellarValid(a);
    case 'ada':
      return /^addr1|^addr_test1|^stake1/i.test(a) && bech32Valid(a, a.toLowerCase().startsWith('stake') ? 'stake' : 'addr');
    case 'ton':
      return tonValid(a);
    case 'sui':
      return /^0x[0-9a-fA-F]{64}$/.test(a);
    case 'apt':
      return /^0x[0-9a-fA-F]{1,64}$/.test(a);
    case 'dot':
      return /^[1-9A-HJ-NP-Za-km-z]{47,48}$/.test(a) && ss58Valid(a);
    case 'hbar':
      return /^0\.0\.\d{1,10}$/.test(a);
    case 'near':
      return /^(([a-z\d]+[-_])*[a-z\d]+)(\.(near|tg|aurora))?$/.test(a) && a.length >= 2 && a.length <= 64;
    case 'algo':
      return algoValid(a);
    case 'icp':
      return /^[a-z2-7]{5}(-[a-z2-7]{5}){4,}$/i.test(a);
    case 'fil':
      return /^f[0-4][0-9a-zA-Z]{15,}$/.test(a);
    case 'xmr':
      return /^[48][1-9A-HJ-NP-Za-km-z]{94,105}$/.test(a);
    default:
      return false;
  }
}

export interface Detection {
  id: NetId;
  /** 같은 형식을 쓰는 다른 코인들(EVM 계열 등) */
  candidates: NetId[];
}

const EVM_CANDIDATES: NetId[] = ['eth', 'bnb', 'pol', 'base', 'arb', 'op', 'avax', 'etc'];

/** 주소만 보고 코인을 추정한다. 확실하지 않으면 null. */
export function detectNetwork(input: string): Detection | null {
  const a = input.trim().replace(/\s/g, '');
  if (!a) return null;

  if (/^0\.0\.\d+$/.test(a)) return { id: 'hbar', candidates: ['hbar'] };
  // 0x + 64 hex → 수이/앱토스
  if (/^0x[0-9a-fA-F]{64}$/.test(a)) return { id: 'sui', candidates: ['sui', 'apt'] };
  // 0x + 40 hex → EVM 계열(비체인 포함)
  if (EVM_RE.test(a)) return { id: 'eth', candidates: EVM_CANDIDATES };
  // 0x + 그 밖의 hex → 앱토스(짧은 주소 허용)
  if (/^0x[0-9a-fA-F]{1,64}$/.test(a)) return { id: 'apt', candidates: ['apt'] };

  if (/^bc1/i.test(a) && bech32Valid(a, 'bc')) return { id: 'btc', candidates: ['btc'] };
  if (/^ltc1/i.test(a) && bech32Valid(a, 'ltc')) return { id: 'ltc', candidates: ['ltc'] };
  if (/^bitcoincash:/i.test(a) || /^[qp][a-z0-9]{41}$/i.test(a)) {
    if (cashaddrValid(a)) return { id: 'bch', candidates: ['bch'] };
  }
  if (/^EQ|^UQ|^-?\d+:/i.test(a) && tonValid(a)) return { id: 'ton', candidates: ['ton'] };
  if (xrpValid(a)) return { id: 'xrp', candidates: ['xrp'] };
  if (stellarValid(a)) return { id: 'xlm', candidates: ['xlm'] };
  if (tonValid(a) && /^[A-Za-z0-9_-]{48}$/.test(a)) return { id: 'ton', candidates: ['ton'] };
  if (/^addr1|^addr_test1|^stake1/i.test(a)) return { id: 'ada', candidates: ['ada'] };
  if (ss58Valid(a)) return { id: 'dot', candidates: ['dot'] };
  if (algoValid(a)) return { id: 'algo', candidates: ['algo'] };
  if (/^f[1-4][0-9a-zA-Z]{20,}$/.test(a)) return { id: 'fil', candidates: ['fil'] };

  const d = b58check(a);
  if (d) {
    if (d.version === 0x41 && a.startsWith('T')) return { id: 'trx', candidates: ['trx'] };
    if (d.version === 0x1e) return { id: 'doge', candidates: ['doge'] };
    if (d.version === 0x30 || d.version === 0x32) return { id: 'ltc', candidates: ['ltc'] };
    if (d.version === 0x00 || d.version === 0x05) return { id: 'btc', candidates: ['btc', 'bch', 'ltc'] };
  }

  // 남은 Base58 32바이트 → 솔라나
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) {
    const raw = b58decode(a);
    if (raw && raw.length === 32) return { id: 'sol', candidates: ['sol'] };
  }
  if (/(\.near|\.tg|\.aurora)$/i.test(a)) return { id: 'near', candidates: ['near'] };
  if (/^[a-z2-7]{5}(-[a-z2-7]{5}){4,}$/i.test(a)) return { id: 'icp', candidates: ['icp'] };
  if (/^[48][1-9A-HJ-NP-Za-km-z]{94,105}$/.test(a)) return { id: 'xmr', candidates: ['xmr'] };
  return null;
}

/** 지금 선택된 코인이 같은 주소 형식 계열이면 그대로 유지한다(EVM에서 BNB를 골랐는데 ETH로 튀지 않게). */
export function resolveAutoSwitch(current: string, addr: string): NetId | null {
  const d = detectNetwork(addr);
  if (!d) return null;
  if (d.candidates.includes(current as NetId)) return null;
  if (isValidAddress(current, addr)) return null;
  return d.id;
}

export const explorerUrl = (netId: string, address: string): string | null => {
  const n = networkOf(netId);
  if (!n.explorer) return null;
  if (n.family === 'evm' || n.id === 'vet') return `${n.explorer}/address/${address}`;
  if (n.id === 'btc') return `${n.explorer}/address/${address}`;
  if (n.id === 'trx') return `${n.explorer}/#/address/${address}`;
  if (n.id === 'xrp') return `${n.explorer}/account/${address}`;
  if (n.id === 'xlm') return `${n.explorer}/account/${address}`;
  if (n.id === 'ton') return `${n.explorer}/${address}`;
  if (n.id === 'hbar') return `${n.explorer}/mainnet/account/${address}`;
  if (n.id === 'near') return `${n.explorer}/address/${address}`;
  if (n.id === 'apt') return `${n.explorer}/account/${address}`;
  if (n.id === 'doge') return `${n.explorer}/address/${address}`;
  if (n.id === 'ltc' || n.id === 'bch') return `${n.explorer}/address/${address}`;
  if (n.id === 'dot') return `${n.explorer}/account/${address}`;
  if (n.id === 'ada') return `${n.explorer}/address/${address}`;
  if (n.id === 'sui') return `${n.explorer}/account/${address}`;
  if (n.id === 'algo') return `${n.explorer}/account/${address}`;
  return n.explorer;
};

/** 트론 USDT처럼 '어느 네트워크의 토큰인지'를 사람이 읽을 수 있게. */
export const networkNote = (n: Network, lang: Lang = 'en'): string => {
  if (n.token) return translate(lang, 'net.token');
  if (n.family === 'evm' && n.approve) return translate(lang, 'net.evmApprove');
  if (n.family === 'evm') return translate(lang, 'net.evmRep');
  if (n.id === 'sol') return translate(lang, 'net.sol');
  if (n.id === 'trx') return translate(lang, 'net.trx');
  if (n.approve) return translate(lang, 'net.approve');
  return translate(lang, 'net.noApprove');
};

/** 짧게 보여 줄 주소 */
export const shortAddr = (a: string, n = 6) => (a.length <= n * 2 + 2 ? a : `${a.slice(0, n + 2)}…${a.slice(-n)}`);
