/**
 * EVM 주소 검사 — EIP-55 체크섬과 원본/붙여넣기 주소 대조.
 *
 * 개인키·시드구문은 이 앱 어디에서도 입력받지 않는다. 주소 문자열만 다룬다.
 */
import { keccak_256 } from '@noble/hashes/sha3';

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

export type ChecksumState = 'valid' | 'invalid' | 'no-case' | 'bad-format';

/**
 * 입력 주소의 체크섬 상태.
 *  · valid: 대소문자가 섞여 있고 EIP-55 와 일치
 *  · invalid: 대소문자가 섞였는데 EIP-55 와 불일치(오타 가능성)
 *  · no-case: 전부 소문자/대문자라 체크섬 미적용(지갑이 흔히 내보내는 형태)
 *  · bad-format: 0x + 40자리 16진수가 아님
 */
export function checksumState(address: string): ChecksumState {
  const a = address.trim();
  if (!HEX.test(a)) return 'bad-format';
  const body = a.slice(2);
  const hasLower = /[a-f]/.test(body);
  const hasUpper = /[A-F]/.test(body);
  if (!hasLower || !hasUpper) return 'no-case';
  return toChecksum(a) === a ? 'valid' : 'invalid';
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
}

/** 두 주소를 비교해 '주소 바꿔치기' 위험을 판정한다. */
export function compareAddresses(originalRaw: string, pastedRaw: string): AddressCompare {
  const original = originalRaw.trim();
  const pasted = pastedRaw.trim();
  const validFormat = HEX.test(original) && HEX.test(pasted);
  const equal = validFormat && original.toLowerCase() === pasted.toLowerCase();
  const originalChecksum = checksumState(original);
  const pastedChecksum = checksumState(pasted);
  const checksumMismatch = pastedChecksum === 'invalid' || originalChecksum === 'invalid';

  const a = original.toLowerCase().replace(/^0x/, '');
  const b = pasted.toLowerCase().replace(/^0x/, '');
  const samePrefix = a.slice(0, 6) === b.slice(0, 6);
  const sameSuffix = a.slice(-4) === b.slice(-4);
  const length = Math.max(a.length, b.length, 1);
  let same = 0;
  const diffIndexes: number[] = [];
  for (let i = 0; i < length; i++) {
    if (a[i] && a[i] === b[i]) same++;
    else diffIndexes.push(i);
  }
  const similarity = Math.round((same / length) * 100);
  const firstDiff = diffIndexes.length ? diffIndexes[0] : null;

  const reasons: string[] = [];
  let level: AddressCompare['level'] = 'safe';
  let headline = '같은 주소입니다';

  if (!validFormat) {
    level = 'danger';
    headline = '주소 형식이 잘못됐습니다';
    reasons.push('0x로 시작하는 40자리 16진수 주소가 아닙니다. 복사가 잘렸거나 다른 체인의 주소일 수 있습니다.');
  } else if (!equal) {
    level = 'danger';
    headline = '주소가 원본과 다릅니다';
    reasons.push('송금 전에 반드시 원본 주소를 다시 확인하세요. 클립보드 하이재킹(주소 바꿔치기)의 전형적인 형태입니다.');
    if (samePrefix && sameSuffix) {
      reasons.push('앞 6자리와 뒤 4자리가 같습니다 — 사람이 눈으로 구분하기 어렵게 만든 유사 주소일 가능성이 높습니다.');
    } else if (similarity >= 90) {
      reasons.push(`두 주소가 ${similarity}% 일치합니다. 한두 글자만 바뀐 유사 주소입니다.`);
    }
  } else {
    if (checksumMismatch) {
      level = 'warn';
      headline = '주소는 같지만 체크섬 오류';
      reasons.push('대소문자 체크섬(EIP-55)이 어긋납니다. 주소 자체는 같지만, 입력 과정에서 글자가 바뀌었을 수 있습니다.');
    } else {
      headline = '같은 주소입니다';
      reasons.push('원본과 붙여넣은 주소가 일치합니다.');
      if (pastedChecksum === 'no-case') {
        reasons.push('체크섬 표기(대소문자)가 없는 주소입니다. 지갑이 내보내는 일반적인 형태이며, 주소 비교에는 영향이 없습니다.');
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
  };
}

/** 주소를 4자리씩 끊어 읽기 쉽게 만든다(상세 보기용). */
export function chunkAddress(address: string): string {
  const body = address.replace(/^0x/i, '');
  return body.match(/.{1,8}/g)?.join(' ') ?? body;
}
