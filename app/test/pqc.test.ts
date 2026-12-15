/**
 * ML-KEM-768 하이브리드 백업 테스트 — 규격 크기, 결정적 키 생성, 봉인/해제, 변조 탐지.
 */
import { describe, expect, it } from 'vitest';
import {
  ML_KEM_768,
  PQC_ALG,
  PQC_PREFIX,
  PQC_SEED_BYTES,
  b64decode,
  b64encode,
  decodeEnvelope,
  encodeEnvelope,
  envelopeBytes,
  fingerprint,
  keyPairFromSeed,
  open,
  seal,
} from '../src/lib/pqc';

const seed = (fill: number): Uint8Array => {
  const s = new Uint8Array(PQC_SEED_BYTES);
  for (let i = 0; i < s.length; i++) s[i] = (fill + i) & 0xff;
  return s;
};
const bytes32 = (fill: number): Uint8Array => {
  const s = new Uint8Array(32);
  for (let i = 0; i < s.length; i++) s[i] = (fill + i * 7) & 0xff;
  return s;
};
const nonce = (fill: number): Uint8Array => {
  const s = new Uint8Array(12);
  for (let i = 0; i < s.length; i++) s[i] = (fill + i) & 0xff;
  return s;
};

describe('base64', () => {
  it('길이 0~4 를 왕복한다', () => {
    for (let n = 0; n <= 4; n++) {
      const src = Uint8Array.from(Array.from({ length: n }, (_, i) => i + 250));
      expect(Array.from(b64decode(b64encode(src)))).toEqual(Array.from(src));
    }
  });

  it('큰 바이트열도 왕복한다', () => {
    const src = Uint8Array.from(Array.from({ length: 1184 }, (_, i) => (i * 31) & 0xff));
    const back = b64decode(b64encode(src));
    expect(back.length).toBe(1184);
    expect(Array.from(back)).toEqual(Array.from(src));
  });
});

describe('ML-KEM-768 키', () => {
  it('시드 하나로 같은 키 쌍을 다시 만든다(결정적)', () => {
    const a = keyPairFromSeed(seed(1));
    const b = keyPairFromSeed(seed(1));
    expect(Array.from(a.publicKey)).toEqual(Array.from(b.publicKey));
    expect(Array.from(a.secretKey)).toEqual(Array.from(b.secretKey));
  });

  it('FIPS 203 규격 크기를 지킨다', () => {
    const kp = keyPairFromSeed(seed(9));
    expect(kp.publicKey.length).toBe(ML_KEM_768.publicKey);
    expect(kp.secretKey.length).toBe(ML_KEM_768.secretKey);
  });

  it('다른 시드는 다른 키', () => {
    expect(Array.from(keyPairFromSeed(seed(1)).publicKey)).not.toEqual(
      Array.from(keyPairFromSeed(seed(2)).publicKey),
    );
  });

  it('시드 길이가 틀리면 거부한다', () => {
    expect(() => keyPairFromSeed(new Uint8Array(32))).toThrow('BAD_SEED');
  });

  it('지문은 12자리 16진 대문자이고 공개키에 따라 달라진다', () => {
    const f1 = fingerprint(keyPairFromSeed(seed(1)).publicKey);
    const f2 = fingerprint(keyPairFromSeed(seed(2)).publicKey);
    expect(f1).toMatch(/^[0-9A-F]{12}$/);
    expect(f1).not.toBe(f2);
  });
});

describe('봉인 · 해제', () => {
  const kp = keyPairFromSeed(seed(3));
  const payload = JSON.stringify({ kind: 'vaultguard.backup', scores: { device: 88, wallet: 100 } });

  it('같은 키로 열면 원문이 그대로 나온다', () => {
    const env = seal(payload, kp.publicKey, { m: bytes32(5), nonce: nonce(7) }, 'test');
    expect(env.alg).toBe(PQC_ALG);
    expect(env.v).toBe(1);
    expect(env.label).toBe('test');
    // 캡슐은 FIPS 203 규격 그대로 1088바이트
    expect(b64decode(env.kem).length).toBe(ML_KEM_768.cipherText);
    expect(b64decode(env.nonce).length).toBe(12);

    const res = open(env, kp.secretKey);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.text).toBe(payload);
  });

  it('다른 키로는 열리지 않는다', () => {
    const env = seal(payload, kp.publicKey, { m: bytes32(5), nonce: nonce(7) });
    const other = keyPairFromSeed(seed(4));
    const res = open(env, other.secretKey);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe('DECRYPT_FAILED');
  });

  it('암호문을 한 글자라도 바꾸면 열리지 않는다(GCM 무결성)', () => {
    const env = seal(payload, kp.publicKey, { m: bytes32(5), nonce: nonce(7) });
    const data = b64decode(env.data);
    data[3] ^= 0x01;
    const tampered = { ...env, data: b64encode(data) };
    const res = open(tampered, kp.secretKey);
    expect(res.ok).toBe(false);
  });

  it('헤더(알고리즘)를 바꾸면 거부한다', () => {
    const env = seal(payload, kp.publicKey, { m: bytes32(5), nonce: nonce(7) });
    const res = open({ ...env, alg: 'AES-128-CBC' as typeof PQC_ALG }, kp.secretKey);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe('UNSUPPORTED');
  });

  it('캡슐 길이가 규격과 다르면 형식 오류', () => {
    const env = seal(payload, kp.publicKey, { m: bytes32(5), nonce: nonce(7) });
    const res = open({ ...env, kem: b64encode(new Uint8Array(16)) }, kp.secretKey);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe('BAD_FORMAT');
  });

  it('한글·이모지 본문도 그대로 왕복한다', () => {
    const text = '진단 리포트: 지갑 승인 3건 위험 · 잔액 0.51 ETH 🔐';
    const env = seal(text, kp.publicKey, { m: bytes32(11), nonce: nonce(13) });
    const res = open(env, kp.secretKey);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.text).toBe(text);
  });
});

describe('내보내기 문자열', () => {
  const kp = keyPairFromSeed(seed(21));
  const env = seal('{"a":1}', kp.publicKey, { m: bytes32(2), nonce: nonce(3) }, 'backup');

  it('VGQ1: 표식이 붙고 다시 읽힌다', () => {
    const text = encodeEnvelope(env);
    expect(text.startsWith(PQC_PREFIX)).toBe(true);
    const back = decodeEnvelope(text);
    expect(back?.kem).toBe(env.kem);
    expect(back?.label).toBe('backup');
  });

  it('줄바꿈·공백이 섞여도 읽는다', () => {
    const text = encodeEnvelope(env);
    const wrapped = `${text.slice(0, 40)}\n  ${text.slice(40, 120)}\n${text.slice(120)}`;
    expect(decodeEnvelope(wrapped)?.data).toBe(env.data);
  });

  it('다른 문자열은 null', () => {
    expect(decodeEnvelope('hello world')).toBeNull();
    expect(decodeEnvelope('')).toBeNull();
    expect(decodeEnvelope(PQC_PREFIX + b64encode(new TextEncoder().encode('{"v":9}')))).toBeNull();
  });

  it('크기를 KB 로 알려 준다', () => {
    expect(envelopeBytes(env)).toBeGreaterThanOrEqual(1);
    expect(envelopeBytes(env)).toBeLessThan(4);
  });
});
