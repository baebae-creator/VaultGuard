/**
 * ML-KEM-768 백업의 로컬 보관 — 키는 SecureStore, 암호문은 AsyncStorage.
 *
 * 왜 이렇게 나누는가
 *  · 백업을 열려면 ML-KEM-768 개인키가 필요하다. 개인키(2400B)를 그대로 저장하는 대신
 *    **시드(64B)** 만 SecureStore(안드로이드 Keystore 로 암호화)에 둔다. 키 쌍은
 *    FIPS 203 KeyGen 이 시드에서 결정적으로 다시 만든다 — 저장량이 적고 안전하다.
 *  · 암호문(AsyncStorage)은 공개키로 잠긴 AES-GCM 결과라, 기기 파일이 새도 본문은 열리지 않는다.
 *  · SecureStore 는 웹에서 지원되지 않는다 → 그때는 정직하게 실패 코드를 돌려준다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { randomBytes } from './rand';
import {
  PQC_NONCE_BYTES,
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
  type PqcEnvelope,
} from './pqc';

const SEED_KEY = 'vg.pqc.seed.v1';
const STORE_KEY = 'vg.pqc.backups.v1';

export interface StoredBackup {
  id: string;
  createdAt: number;
  label: string;
  /** 이 백업을 잠근 공개키 지문 */
  fingerprint: string;
  /** 암호문 크기(KB) */
  kb: number;
  envelope: PqcEnvelope;
}

export type LocalKey =
  | { ok: true; publicKey: Uint8Array; fingerprint: string; created: boolean }
  | { ok: false; error: 'SECURE_STORE_UNAVAILABLE' | 'NO_CSPRNG' };

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

async function readSeed(): Promise<Uint8Array | null> {
  try {
    const stored = await SecureStore.getItemAsync(SEED_KEY);
    if (!stored) return null;
    const seed = b64decode(stored);
    return seed.length === PQC_SEED_BYTES ? seed : null;
  } catch {
    return null;
  }
}

/** 기기에 있는 ML-KEM-768 키(공개키·지문). 없으면 새 시드로 만든다. */
export async function localKey(): Promise<LocalKey> {
  const existing = await readSeed();
  if (existing) {
    const kp = keyPairFromSeed(existing);
    return { ok: true, publicKey: kp.publicKey, fingerprint: fingerprint(kp.publicKey), created: false };
  }
  let seed: Uint8Array;
  try {
    seed = await randomBytes(PQC_SEED_BYTES);
  } catch {
    return { ok: false, error: 'NO_CSPRNG' };
  }
  try {
    await SecureStore.setItemAsync(SEED_KEY, b64encode(seed));
  } catch {
    return { ok: false, error: 'SECURE_STORE_UNAVAILABLE' };
  }
  const kp = keyPairFromSeed(seed);
  return { ok: true, publicKey: kp.publicKey, fingerprint: fingerprint(kp.publicKey), created: true };
}

/** 키를 지운다 — 이미 만든 백업은 열 수 없게 된다(경고 후 호출). */
export async function forgetKey(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SEED_KEY);
  } catch {
    /* 웹 등 미지원 환경 */
  }
}

export async function listBackups(): Promise<StoredBackup[]> {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as StoredBackup[];
    return Array.isArray(arr) ? arr.filter((b) => b && b.envelope) : [];
  } catch {
    return [];
  }
}

async function writeBackups(list: StoredBackup[]): Promise<void> {
  await AsyncStorage.setItem(STORE_KEY, JSON.stringify(list.slice(0, 12)));
}

export type CreateResult = { ok: true; backup: StoredBackup } | { ok: false; error: 'SECURE_STORE_UNAVAILABLE' | 'NO_CSPRNG' };

/** 본문을 지금 기기의 공개키로 잠가 로컬에 보관한다. */
export async function createBackup(label: string, payload: string): Promise<CreateResult> {
  const key = await localKey();
  if (!key.ok) return { ok: false, error: key.error };
  let m: Uint8Array;
  let nonce: Uint8Array;
  try {
    m = await randomBytes(32);
    nonce = await randomBytes(PQC_NONCE_BYTES);
  } catch {
    return { ok: false, error: 'NO_CSPRNG' };
  }
  const envelope = seal(payload, key.publicKey, { m, nonce }, label);
  const backup: StoredBackup = {
    id: newId(),
    createdAt: envelope.createdAt,
    label,
    fingerprint: key.fingerprint,
    kb: envelopeBytes(envelope),
    envelope,
  };
  const list = await listBackups();
  await writeBackups([backup, ...list]);
  return { ok: true, backup };
}

export async function deleteBackup(id: string): Promise<StoredBackup[]> {
  const list = (await listBackups()).filter((b) => b.id !== id);
  await writeBackups(list);
  return list;
}

export type RestoreResult =
  | { ok: true; text: string; label?: string; createdAt: number }
  | { ok: false; error: 'SECURE_STORE_UNAVAILABLE' | 'NO_CSPRNG' | 'BAD_FORMAT' | 'DECRYPT_FAILED' | 'UNSUPPORTED' };

/** 봉투(문자열 또는 객체)를 기기 개인키로 연다. */
export async function restore(input: string | PqcEnvelope): Promise<RestoreResult> {
  const envelope = typeof input === 'string' ? decodeEnvelope(input) : input;
  if (!envelope) return { ok: false, error: 'BAD_FORMAT' };
  const seed = await readSeed();
  if (!seed) return { ok: false, error: 'SECURE_STORE_UNAVAILABLE' };
  const kp = keyPairFromSeed(seed);
  const res = open(envelope, kp.secretKey);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, text: res.text, label: envelope.label, createdAt: envelope.createdAt };
}

/** 내보내기용 한 줄 문자열. */
export const exportText = (backup: StoredBackup): string => encodeEnvelope(backup.envelope);

/** 기기 키 지문(키가 없으면 null) — 화면 표시용. */
export async function currentFingerprint(): Promise<string | null> {
  const seed = await readSeed();
  if (!seed) return null;
  return fingerprint(keyPairFromSeed(seed).publicKey);
}
