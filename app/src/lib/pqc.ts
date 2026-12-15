/**
 * NIST FIPS 203 (ML-KEM-768) 하이브리드 암호화 — 진단 리포트·복구 체크리스트 백업용.
 *
 * 구조 (왜 하이브리드인가)
 *   · ML-KEM-768 은 '키를 나르는' 알고리즘(KEM)이다. 상대의 공개키로 캡슐을 만들어
 *     32바이트 공유 비밀을 합의하고, 그 비밀에서 HKDF-SHA256 으로 AES-256 키를 만든다.
 *   · 본문 암호화는 AES-256-GCM(무결성 포함)이 맡는다. ML-KEM 만으로는 큰 데이터를
 *     직접 암호화하지 않기 때문에, KEM + 대칭키 조합이 FIPS 203 이 의도한 사용법이다.
 *   · 그래서 이 백업은 '양자컴퓨터가 공개키를 보고 개인키를 계산해도 본문을 열 수 없는'
 *     구조다(ML-KEM 은 격자 문제 기반). 다만 AES 는 여전히 고전 컴퓨터 공격에 대해
 *     256비트 보안을 유지한다.
 *
 * 이 파일은 React Native·Expo 를 import 하지 않는다 — 순수 JS 만 쓴다(단위 테스트 가능).
 * 난수는 호출하는 쪽이 넘긴다(pqc-store.ts 가 WebCrypto/expo-crypto 로 채운다).
 */
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { gcm } from '@noble/ciphers/aes';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';

export const PQC_ALG = 'ML-KEM-768+AES-256-GCM';
/** FIPS 203 ML-KEM-768 규격 크기(바이트). 화면·테스트가 이 값을 근거로 쓴다. */
export const ML_KEM_768 = { publicKey: 1184, secretKey: 2400, cipherText: 1088, sharedSecret: 32 } as const;
/** 키 쌍을 결정적으로 만드는 시드(d‖z) 길이. */
export const PQC_SEED_BYTES = 64;
/** AES-GCM nonce 길이. */
export const PQC_NONCE_BYTES = 12;
/** 내보내기 문자열 앞에 붙는 표식 — 붙여넣었을 때 우리 백업인지 바로 안다. */
export const PQC_PREFIX = 'VGQ1:';
const HKDF_INFO = 'vaultguard/pqc/v1 ML-KEM-768 AES-256-GCM';
const AAD = 'vaultguard:pqc:v1';

export interface PqcKeyPair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

/** 파일·클립보드로 나가는 봉투. 본문은 AES-GCM 암호문이다. */
export interface PqcEnvelope {
  /** 형식 버전 */
  v: 1;
  alg: typeof PQC_ALG;
  createdAt: number;
  /** ML-KEM-768 캡슐(1088B) — base64 */
  kem: string;
  /** AES-GCM nonce(12B) — base64 */
  nonce: string;
  /** AES-GCM 암호문(태그 포함) — base64 */
  data: string;
  label?: string;
}

export type OpenResult = { ok: true; text: string; envelope: PqcEnvelope } | { ok: false; error: OpenError };
export type OpenError = 'BAD_FORMAT' | 'UNSUPPORTED' | 'DECRYPT_FAILED';

// ---------------------------------------------------------------------------
// base64 — Hermes 에 btoa/atob 가 없다고 가정하고 직접 구현한다.
// ---------------------------------------------------------------------------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP: Record<string, number> = (() => {
  const m: Record<string, number> = {};
  for (let i = 0; i < B64.length; i++) m[B64[i]] = i;
  m['-'] = 62;
  m['_'] = 63;
  return m;
})();

export function b64encode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;
    out += B64[b0 >> 2];
    out += B64[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += b1 == null ? '=' : B64[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    out += b2 == null ? '=' : B64[b2 & 63];
  }
  return out;
}

export function b64decode(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/=_-]/g, '');
  const body = clean.replace(/=+$/, '');
  const bytes: number[] = [];
  for (let i = 0; i < body.length; i += 4) {
    const c0 = B64_LOOKUP[body[i]] ?? -1;
    const c1 = B64_LOOKUP[body[i + 1]] ?? -1;
    const c2 = body[i + 2] != null ? (B64_LOOKUP[body[i + 2]] ?? -1) : -1;
    const c3 = body[i + 3] != null ? (B64_LOOKUP[body[i + 3]] ?? -1) : -1;
    if (c0 < 0 || c1 < 0) throw new Error('BAD_BASE64');
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
  }
  return Uint8Array.from(bytes);
}

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const fromUtf8 = (b: Uint8Array): string => new TextDecoder().decode(b);

// ---------------------------------------------------------------------------
// 키
// ---------------------------------------------------------------------------

/** 시드(64B)에서 ML-KEM-768 키 쌍을 결정적으로 만든다 — FIPS 203 KeyGen(d, z). */
export function keyPairFromSeed(seed: Uint8Array): PqcKeyPair {
  if (seed.length !== PQC_SEED_BYTES) throw new Error('BAD_SEED');
  const kp = ml_kem768.keygen(seed);
  return { publicKey: kp.publicKey, secretKey: kp.secretKey };
}

/** 공개키 지문 — 화면에서 '이 키로 잠갔다'를 눈으로 맞춰 보는 용도. */
export function fingerprint(publicKey: Uint8Array): string {
  if (publicKey.length !== ML_KEM_768.publicKey) throw new Error('BAD_PUBLIC_KEY');
  const h = sha256(publicKey);
  return Array.from(h.slice(0, 6))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/** 공유 비밀 → AES-256 키. */
const deriveKey = (sharedSecret: Uint8Array): Uint8Array => hkdf(sha256, sharedSecret, undefined, utf8(HKDF_INFO), 32);

// ---------------------------------------------------------------------------
// 봉인·해제
// ---------------------------------------------------------------------------

export interface SealRandom {
  /** 캡슐화 시드(m) 32바이트 */
  m: Uint8Array;
  /** AES-GCM nonce 12바이트 */
  nonce: Uint8Array;
}

/** 본문(문자열)을 공개키로 봉인한다. */
export function seal(plain: string, publicKey: Uint8Array, random: SealRandom, label?: string): PqcEnvelope {
  if (publicKey.length !== ML_KEM_768.publicKey) throw new Error('BAD_PUBLIC_KEY');
  if (random.m.length !== 32) throw new Error('BAD_SEED');
  if (random.nonce.length !== PQC_NONCE_BYTES) throw new Error('BAD_NONCE');
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(publicKey, random.m);
  const key = deriveKey(sharedSecret);
  const data = gcm(key, random.nonce, utf8(AAD)).encrypt(utf8(plain));
  return {
    v: 1,
    alg: PQC_ALG,
    createdAt: Date.now(),
    kem: b64encode(cipherText),
    nonce: b64encode(random.nonce),
    data: b64encode(data),
    ...(label ? { label } : {}),
  };
}

/** 봉투를 개인키로 연다. 실패는 던지지 않고 코드로 돌려준다. */
export function open(envelope: PqcEnvelope, secretKey: Uint8Array): OpenResult {
  if (secretKey.length !== ML_KEM_768.secretKey) return { ok: false, error: 'BAD_FORMAT' };
  if (envelope.v !== 1 || envelope.alg !== PQC_ALG) return { ok: false, error: 'UNSUPPORTED' };
  try {
    const ct = b64decode(envelope.kem);
    const nonce = b64decode(envelope.nonce);
    const data = b64decode(envelope.data);
    if (ct.length !== ML_KEM_768.cipherText || nonce.length !== PQC_NONCE_BYTES || data.length < 16) {
      return { ok: false, error: 'BAD_FORMAT' };
    }
    const sharedSecret = ml_kem768.decapsulate(ct, secretKey);
    const key = deriveKey(sharedSecret);
    const plain = gcm(key, nonce, utf8(AAD)).decrypt(data);
    return { ok: true, text: fromUtf8(plain), envelope };
  } catch {
    return { ok: false, error: 'DECRYPT_FAILED' };
  }
}

// ---------------------------------------------------------------------------
// 문자열로 내보내기 / 붙여넣기로 읽기
// ---------------------------------------------------------------------------

export function encodeEnvelope(envelope: PqcEnvelope): string {
  return `${PQC_PREFIX}${b64encode(utf8(JSON.stringify(envelope)))}`;
}

/** 붙여넣은 문자열을 봉투로 되돌린다. 줄바꿈·공백이 섞여도 받는다. */
export function decodeEnvelope(text: string): PqcEnvelope | null {
  const raw = text.replace(/\s+/g, '');
  const body = raw.startsWith(PQC_PREFIX) ? raw.slice(PQC_PREFIX.length) : raw;
  try {
    const json = JSON.parse(fromUtf8(b64decode(body))) as PqcEnvelope;
    if (!json || json.v !== 1 || typeof json.kem !== 'string' || typeof json.data !== 'string') return null;
    return json;
  } catch {
    return null;
  }
}

/** 봉투의 암호문 크기 — 화면에 '몇 KB'로 보여 준다. */
export function envelopeBytes(envelope: PqcEnvelope): number {
  return Math.ceil((b64decode(envelope.kem).length + b64decode(envelope.nonce).length + b64decode(envelope.data).length) / 1024);
}
