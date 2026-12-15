/**
 * 암호학적 난수 — 백업 키·nonce 를 만드는 유일한 통로.
 *
 * · 웹·Node: WebCrypto(`crypto.getRandomValues`)
 * · 안드로이드: expo-crypto 의 네이티브 CSPRNG (`getRandomBytes`)
 * · 난수를 만들 수 없으면 '약한 난수'로 대체하지 않고 실패한다. 백업을 조용히
 *   위험하게 만들 바에야 만들지 않는 편이 낫다.
 */
import * as ExpoCrypto from 'expo-crypto';

export async function randomBytes(n: number): Promise<Uint8Array> {
  if (!Number.isInteger(n) || n <= 0) throw new Error('BAD_LENGTH');
  const web = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (web && typeof web.getRandomValues === 'function') {
    return new Uint8Array(web.getRandomValues(new Uint8Array(n)));
  }
  const out = ExpoCrypto.getRandomBytes(n);
  if (!out || out.length !== n) throw new Error('NO_CSPRNG');
  return new Uint8Array(out);
}

/** 난수를 쓸 수 있는 환경인가(웹 미리보기·테스트 안내용). */
export const hasCsprng = (): boolean => {
  const web = (globalThis as { crypto?: { getRandomValues?: unknown } }).crypto;
  return typeof web?.getRandomValues === 'function' || typeof ExpoCrypto.getRandomBytes === 'function';
};
