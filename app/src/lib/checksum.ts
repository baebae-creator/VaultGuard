/**
 * 주소 검사 — EIP-55 체크섬(EVM)과 30개 코인 공통 '송금 주소 대조'.
 *
 * 개인키·시드구문은 이 앱 어디에서도 입력받지 않는다. 주소 문자열만 다룬다.
 */
import { keccak_256 } from '@noble/hashes/sha3';
import { detectNetwork, isValidAddress, networkOf, type NetId } from './networks';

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
export function compareAddresses(originalRaw: string, pastedRaw: string): AddressCompare {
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

  const netLabel = (id: NetId | null) => (id ? `${networkOf(id).ko}(${networkOf(id).ticker})` : '알 수 없는 형식');
  const reasons: string[] = [];
  let level: AddressCompare['level'] = 'safe';
  let headline = '같은 주소입니다';

  if (!originalNet || !pastedNet) {
    level = 'danger';
    headline = '주소 형식을 알아보지 못했습니다';
    reasons.push(
      `${netLabel(originalNet)} · ${netLabel(pastedNet)} — 지원하는 30개 코인 형식과 맞지 않습니다. 복사가 잘렸는지 확인하세요.`,
    );
  } else if (!sameNet) {
    level = 'danger';
    headline = '서로 다른 네트워크의 주소입니다';
    reasons.push(`${netLabel(originalNet)} 주소와 ${netLabel(pastedNet)} 주소입니다. 같은 코인 주소인지 다시 확인하세요.`);
  } else if (!equal) {
    level = 'danger';
    headline = '주소가 원본과 다릅니다';
    reasons.push('송금 전에 반드시 원본 주소를 다시 확인하세요. 클립보드 하이재킹(주소 바꿔치기)의 전형적인 형태입니다.');
    if (samePrefix && sameSuffix) {
      reasons.push('앞 6자리와 뒤 4자리가 같습니다 — 사람이 눈으로 구분하기 어렵게 만든 유사 주소일 가능성이 높습니다.');
    } else if (similarity >= 90) {
      reasons.push(`두 주소가 ${similarity}% 일치합니다. 한두 글자만 바뀐 유사 주소입니다.`);
    }
    reasons.push(`차이가 나는 첫 글자: ${firstDiff != null ? `${firstDiff + 1}번째` : '없음'}`);
  } else {
    if (checksumMismatch) {
      level = 'warn';
      headline = '주소는 같지만 체크섬 오류';
      reasons.push('대소문자 체크섬(EIP-55)이 어긋납니다. 주소 자체는 같지만, 입력 과정에서 글자가 바뀌었을 수 있습니다.');
    } else {
      headline = '같은 주소입니다';
      reasons.push(`${netLabel(originalNet)} 주소로 인식했고 원본과 붙여넣은 주소가 일치합니다.`);
      if (pastedChecksum === 'no-case') {
        reasons.push('EVM 주소에 체크섬 표기(대소문자)가 없습니다. 지갑이 흔히 내보내는 형태이며 비교에는 영향이 없습니다.');
      } else if (pastedChecksum === 'native') {
        reasons.push(
          '주소 형식 검사를 통과했습니다. 체크섬 포함 여부는 코인마다 다릅니다(비트코인 Bech32·트론 Base58Check는 포함, 솔라나는 길이·문자 집합 검사).',
        );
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
