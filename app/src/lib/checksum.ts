/**
 * 주소 검사 — EIP-55 체크섬(EVM)과 30개 코인 공통 '송금 주소 대조'.
 *
 * 개인키·시드구문은 이 앱 어디에서도 입력받지 않는다. 주소 문자열만 다룬다.
 */
import { keccak_256 } from '@noble/hashes/sha3';
import { detectNetwork, isValidAddress, networkOf, type NetId } from './networks';
import { translate, type Key, type Lang } from './i18n';

const HEX = /^0x[0-9a-fA-F]{40}$/;

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/^0x/i, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

/** EIP-55 표준 체크섬 표기로 바꾼다. */
export function toChecksum(address: string): string {
  const lower = address.replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(lower)) return address;
  const hash = toHex(keccak_256(new TextEncoder().encode(lower)));
  let out = '0x';
  for (let i = 0; i < 40; i++) {
    out += parseInt(hash[i], 16) >= 8 ? lower[i].toUpperCase() : lower[i];
  }
  return out;
}

/**
 * 체크섬 상태
 *  · valid: EVM 대소문자 혼용 주소가 EIP-55 와 일치
 *  · invalid: EVM 대소문자 혼용 주소가 EIP-55 와 불일치(오타 가능성)
 *  · no-case: EVM 전부 소문자/대문자라 체크섬 미적용
 *  · native: 비EVM 주소의 내장 체크섬(Base58Check·Bech32·StrKey 등) 통과
 *  · bad-format: 해당 네트워크 형식이 아님
 */
export type ChecksumState = 'valid' | 'invalid' | 'no-case' | 'native' | 'bad-format';

export function checksumStateFor(netId: string | null, address: string): ChecksumState {
  const a = address.trim();
  if (!netId) return 'bad-format';
  const net = networkOf(netId);
  if (net.family === 'evm' || net.id === 'vet') {
    if (!HEX.test(a)) return 'bad-format';
    const body = a.slice(2);
    const hasLower = /[a-f]/.test(body);
    const hasUpper = /[A-F]/.test(body);
    if (!hasLower || !hasUpper) return 'no-case';
    return toChecksum(a) === a ? 'valid' : 'invalid';
  }
  return isValidAddress(netId, a) ? 'native' : 'bad-format';
}

/** EVM 전용(기존 호출 호환) */
export function checksumState(address: string): ChecksumState {
  return checksumStateFor('eth', address);
}

export interface AddressCompare {
  validFormat: boolean;
  equal: boolean;
  originalChecksum: ChecksumState;
  pastedChecksum: ChecksumState;
  checksumMismatch: boolean;
  samePrefix: boolean;
  sameSuffix: boolean;
  /** 0~100. 두 주소가 얼마나 비슷한지(바꿔치기 탐지용). */
  similarity: number;
  diffIndexes: number[];
  firstDiff: number | null;
  level: 'safe' | 'warn' | 'danger';
  headline: string;
  reasons: string[];
  /** 자동 감지된 네트워크 키 */
  network: NetId | null;
  otherNetwork: NetId | null;
}

const normalize = (netId: string | null, a: string) => {
  const t = a.trim();
  if (!netId) return t;
  const f = networkOf(netId).family;
  return f === 'evm' || netId === 'vet' || netId === 'ada' ? t.toLowerCase() : t;
};

/** 두 주소를 비교해 '주소 바꿔치기' 위험을 판정한다. 모든 지원 코인에서 동작한다. */
export function compareAddresses(originalRaw: string, pastedRaw: string, lang: Lang = 'en'): AddressCompare {
  const T = (k: Key, vars?: Record<string, string | number>) => translate(lang, k, vars);
  const original = originalRaw.trim();
  const pasted = pastedRaw.trim();
  const od = detectNetwork(original);
  const pd = detectNetwork(pasted);
  const originalNet = od?.id ?? null;
  const pastedNet = pd?.id ?? null;
  const sameNet = !!originalNet && !!pastedNet && (originalNet === pastedNet || (od!.candidates.includes(pastedNet) && pd!.candidates.includes(originalNet)));
  const validFormat = !!originalNet && !!pastedNet && sameNet;

  const a = normalize(originalNet, original);
  const b = normalize(pastedNet, pasted);
  const equal = validFormat && a === b;
  const originalChecksum = checksumStateFor(originalNet, original);
  const pastedChecksum = checksumStateFor(pastedNet, pasted);
  const checksumMismatch = pastedChecksum === 'invalid' || originalChecksum === 'invalid';

  const samePrefix = a.slice(0, 6) === b.slice(0, 6) && a.length > 6;
  const sameSuffix = a.slice(-4) === b.slice(-4) && a.length > 8;
  const length = Math.max(a.length, b.length, 1);
  let same = 0;
  const diffIndexes: number[] = [];
  for (let i = 0; i < length; i++) {
    if (a[i] && a[i] === b[i]) same++;
    else diffIndexes.push(i);
  }
  const similarity = Math.round((same / length) * 100);
  const firstDiff = diffIndexes.length ? diffIndexes[0] : null;

  const netLabel = (id: NetId | null) =>
    id ? `${lang === 'ko' ? networkOf(id).ko : networkOf(id).en}(${networkOf(id).ticker})` : T('cmp.unknownNet');
  const reasons: string[] = [];
  let level: AddressCompare['level'] = 'safe';
  let headline = T('cmp.headEqual');

  if (!originalNet || !pastedNet) {
    level = 'danger';
    headline = T('cmp.headUnknown');
    reasons.push(T('cmp.rUnknown', { a: netLabel(originalNet), b: netLabel(pastedNet) }));
  } else if (!sameNet) {
    level = 'danger';
    headline = T('cmp.headOtherNet');
    reasons.push(T('cmp.rOtherNet', { a: netLabel(originalNet), b: netLabel(pastedNet) }));
  } else if (!equal) {
    level = 'danger';
    headline = T('cmp.headDiffers');
    reasons.push(T('cmp.rDiffers'));
    if (samePrefix && sameSuffix) {
      reasons.push(T('cmp.rLookalike'));
    } else if (similarity >= 90) {
      reasons.push(T('cmp.rSimilar', { n: similarity }));
    }
    reasons.push(
      T('cmp.rFirstDiff', { pos: firstDiff != null ? T('cmp.posChar', { n: firstDiff + 1 }) : T('cmp.posNone') }),
    );
  } else {
    if (checksumMismatch) {
      level = 'warn';
      headline = T('cmp.headChecksum');
      reasons.push(T('cmp.rChecksum'));
    } else {
      headline = T('cmp.headEqual');
      reasons.push(T('cmp.rEqualNet', { net: netLabel(originalNet) }));
      if (pastedChecksum === 'no-case') {
        reasons.push(T('cmp.rNoCase'));
      } else if (pastedChecksum === 'native') {
        reasons.push(T('cmp.rNative'));
      }
    }
  }

  return {
    validFormat,
    equal,
    originalChecksum,
    pastedChecksum,
    checksumMismatch,
    samePrefix,
    sameSuffix,
    similarity,
    diffIndexes,
    firstDiff,
    level,
    headline,
    reasons,
    network: originalNet,
    otherNetwork: pastedNet,
  };
}

/** 주소를 4자리씩 끊어 읽기 쉽게 만든다(상세 보기용). */
export function chunkAddress(address: string): string {
  const body = address.replace(/^0x/i, '');
  return body.match(/.{1,8}/g)?.join(' ') ?? body;
}
