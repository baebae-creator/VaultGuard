/**
 * 실시간 지갑 감시 — 푸시 등록 지점.
 *
 *  1) 이 기기의 Expo Push 토큰을 발급받고(권한 요청 포함),
 *  2) 감시할 지갑 목록과 알림 설정을 Supabase `vg_sync_watch` RPC 로 올린다.
 *  3) 서버 워커(`supabase/functions/watch-check`)가 주기적으로 GoPlus 승인 목록을 다시 조회해
 *     새 승인·무제한 승인·악성 승인을 찾고 Expo Push 로 보낸다.
 *
 * 백엔드가 없어도 앱은 그대로 동작한다 — 감시 목록은 기기에만 저장되고 화면에 '서버 미연결'로 표시된다.
 * 웹 빌드에서는 푸시 토큰을 받지 않는다(웹 푸시 미지원).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { SUPABASE_ANON, SUPABASE_URL, backendConfigured } from './config';
import { translate, type Lang } from './i18n';

export interface WatchWallet {
  address: string;
  chainId: string;
  label: string;
}

export interface WatchSettings {
  alerts: { accessibility: boolean; approval: boolean; phishing: boolean };
  intervalMin: number;
}

export type PushState =
  | { kind: 'unsupported' }
  | { kind: 'local'; reason: 'no-backend' | 'no-token' | 'denied' }
  | { kind: 'synced'; at: string }
  | { kind: 'error'; message: string };

const DEVICE_KEY = 'vaultguard.push.device';
const TOKEN_KEY = 'vaultguard.push.token';

export const pushBackendConfigured = () => backendConfigured();
export const pushSupported = () => Platform.OS !== 'web' && Device.isDevice;

let tokenCache: string | null = null;

/** 계정이 없는 앱이라 기기마다 임의 ID 를 만들어 구독 단위로 쓴다. */
export async function getDeviceId(): Promise<string> {
  const saved = await AsyncStorage.getItem(DEVICE_KEY);
  if (saved) return saved;
  const id =
    Platform.OS === 'web' && typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `vg_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  await AsyncStorage.setItem(DEVICE_KEY, id);
  return id;
}

/** 앱이 열려 있을 때도 알림 배너가 보이게 한다. App 시작 시 1회. */
export function configurePush() {
  if (Platform.OS === 'web') return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // 푸시 모듈이 없는 환경(웹 등)에서는 조용히 넘어간다.
  }
}

export async function ensurePushToken(interactive = false): Promise<string | null> {
  if (tokenCache) return tokenCache;
  const saved = await AsyncStorage.getItem(TOKEN_KEY);
  if (saved) {
    tokenCache = saved;
    return saved;
  }
  if (!pushSupported()) return null;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('vaultguard-alerts', {
        name: 'VaultGuard alerts',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 220, 120, 220],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && interactive) {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== 'granted') return null;

    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
      Constants.easConfig?.projectId ??
      undefined;
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const value = token?.data ?? null;
    if (value) {
      tokenCache = value;
      await AsyncStorage.setItem(TOKEN_KEY, value);
    }
    return value;
  } catch {
    return null;
  }
}

export async function permissionGranted(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

/** 감시 목록·알림 설정을 서버에 올린다. 실패는 상태로 돌려주고 로컬 저장은 유지된다. */
export async function syncWatch(
  wallets: WatchWallet[],
  settings: WatchSettings,
  isPro: boolean,
  enabled: boolean,
  interactive = false,
): Promise<PushState> {
  if (Platform.OS === 'web') return { kind: 'unsupported' };
  if (!backendConfigured()) return { kind: 'local', reason: 'no-backend' };

  const token = await ensurePushToken(interactive);
  if (!token) {
    const granted = await permissionGranted();
    return { kind: 'local', reason: granted ? 'no-token' : 'denied' };
  }

  try {
    const deviceId = await getDeviceId();
    const payload = {
        p_device_id: deviceId,
        p_token: token,
        p_platform: Platform.OS,
        p_is_pro: isPro,
        p_watch_enabled: enabled && isPro,
        p_interval_min: settings.intervalMin,
        p_alert_access: settings.alerts.accessibility,
        p_alert_approval: settings.alerts.approval,
        p_alert_phishing: settings.alerts.phishing,
        p_wallets: wallets,
    };
    const post = (fn: string, body: unknown) =>
      fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON,
          Authorization: `Bearer ${SUPABASE_ANON}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    // 002 마이그레이션(v2: 토큰 변경 가드)이 있으면 그걸 쓰고, 없으면 001 함수로 내려간다.
    let res = await post('vg_sync_watch_v2', { ...payload, p_prev_token: token });
    if (res.status === 404) res = await post('vg_sync_watch', payload);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { kind: 'error', message: `${res.status} ${text.slice(0, 120)}`.trim() };
    }
    return { kind: 'synced', at: new Date().toISOString() };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

export async function removeWatch(): Promise<void> {
  if (Platform.OS === 'web' || !backendConfigured()) return;
  try {
    const deviceId = await getDeviceId();
    const token = tokenCache ?? (await AsyncStorage.getItem(TOKEN_KEY));
    // 002 이후 서버는 device_id + 푸시 토큰이 모두 맞아야 지운다.
    const del = (body: unknown) =>
      fetch(`${SUPABASE_URL}/rest/v1/rpc/vg_delete_watch`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON,
          Authorization: `Bearer ${SUPABASE_ANON}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    const res = await del(token ? { p_device_id: deviceId, p_token: token } : { p_device_id: deviceId });
    if (res.status === 404 && token) await del({ p_device_id: deviceId }); // 001 서버 호환
  } catch {
    // 서버가 없어도 기기 설정은 지워진다.
  }
}

export function pushStateLabel(state: PushState | null, lang: Lang = 'en'): string {
  if (!state) return translate(lang, 'push.checking');
  switch (state.kind) {
    case 'synced':
      return translate(lang, 'push.synced');
    case 'unsupported':
      return translate(lang, 'push.web');
    case 'local':
      if (state.reason === 'denied') return translate(lang, 'push.denied');
      if (state.reason === 'no-token') return translate(lang, 'push.noToken');
      return translate(lang, 'push.localOnly');
    case 'error':
      return translate(lang, 'push.failed');
  }
}
