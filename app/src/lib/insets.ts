/**
 * 화면 안전여백(상태바·내비게이션 바·컷아웃) 계산.
 *
 * 왜 라이브러리 값만 쓰지 않는가
 *  · 엣지투엣지(Android 15+) + New Architecture 조합에서 react-native-safe-area-context 가
 *    insets.top 을 0 으로 보고하는 기기가 있다(갤럭시 S23+ 실측 — 헤더가 상태바에 반쯤 잘렸다).
 *  · StatusBar.currentHeight 는 브리지가 모듈 상수를 만드는 시점(창이 붙기 전)에 읽혀 0 이 된다.
 * 그래서 (1) 네이티브로 창의 rootWindowInsets 를 직접 읽은 값, (2) 라이브러리 인셋 순으로 믿고,
 * 둘 다 없을 때만 시스템 리소스(status_bar_height)로 보강한다.
 *
 * 네이티브 값은 '앱 내용 뷰' 기준이다(엣지투엣지면 상태바 높이, 창이 이미 들어가 있으면 0).
 * 그래서 창이 시스템 바만큼 들어가 있는 기기에서 여백을 과하게 밀지 않는다.
 * 읽기 전용이며 어떤 권한도 요구하지 않는다.
 */
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { AppState, Platform, StatusBar as RNStatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface Insets {
  top: number;
  bottom: number;
}

/** 네이티브가 돌려주는 값(dp). 측정 불가면 null. */
export interface NativeInsets {
  top: number;
  bottom: number;
  imeBottom: number;
  /** 앱이 시스템 바 뒤까지 그리는지. false 면 위·아래 값이 0 인 것이 정상이다. */
  edgeToEdge: boolean;
}

interface ScannerModule {
  windowInsets?: () => Promise<Record<string, unknown> | undefined | null>;
}

let nativeModule: ScannerModule | null | undefined;

function loadNative(): ScannerModule | null {
  if (nativeModule !== undefined) return nativeModule;
  if (Platform.OS !== 'android') {
    nativeModule = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../../modules/vaultguard-scanner') as { default?: ScannerModule } & ScannerModule;
    nativeModule = (mod.default ?? mod) as ScannerModule;
  } catch {
    nativeModule = null;
  }
  return nativeModule;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);

/** 지금 창의 실제 안전여백을 읽는다. 네이티브가 아직 준비되지 않았으면 null(JS 가 재시도). */
export async function readWindowInsets(): Promise<NativeInsets | null> {
  const mod = loadNative();
  if (!mod?.windowInsets) return null;
  try {
    const raw = await mod.windowInsets();
    // 빈 맵 = 창이 아직 안 붙었거나 읽지 못함. 값이 0 인 정상 측정과 구분한다.
    if (!raw || Object.keys(raw).length === 0) return null;
    return {
      top: num(raw.top),
      bottom: num(raw.bottom),
      imeBottom: num(raw.imeBottom),
      edgeToEdge: raw.edgeToEdge !== false,
    };
  } catch {
    return null;
  }
}

/** 상태바 높이 리소스(dp). 측정값이 하나도 없을 때만 쓴다. */
function resourceStatusBarHeight(): number {
  const fromRn = num(RNStatusBar.currentHeight);
  const fromConst = num((Constants as unknown as { statusBarHeight?: number }).statusBarHeight);
  // 어느 기기든 상태바는 있다 — 둘 다 0 이면 안드로이드의 흔한 값으로 둔다.
  return Math.max(fromRn, fromConst, 24);
}

const MIN_TOP = 12;
const MIN_BOTTOM = 10;

/**
 * 화면 안전여백. 상단은 상태바·컷아웃, 하단은 내비게이션 바(3버튼·제스처)를 모두 덮는다.
 * 앱이 다시 활성화될 때마다(회전·키보드·멀티윈도우) 다시 측정한다.
 */
export function useSafeInsets(): Insets {
  const insets = useSafeAreaInsets();
  const [native, setNative] = useState<NativeInsets | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let alive = true;

    const read = async () => {
      const next = await readWindowInsets();
      if (!alive || !next) return;
      setNative((prev) => {
        if (!prev) return next;
        // 회전·멀티윈도우로 줄어든 값도 반영되게 마지막 측정을 그대로 쓴다.
        return next;
      });
    };

    // 첫 프레임에는 창이 아직 안 붙어 0 이 올 수 있어 몇 번 더 읽는다.
    void read();
    const timers = [setTimeout(read, 350), setTimeout(read, 1200), setTimeout(read, 2600)];
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void read();
    });

    return () => {
      alive = false;
      timers.forEach(clearTimeout);
      sub.remove();
    };
  }, []);

  if (Platform.OS !== 'android') {
    // iOS 는 라이브러리 값이 정확하다. 웹은 브라우저 safe-area-inset-* 값을 그대로 쓴다.
    return { top: insets.top, bottom: insets.bottom };
  }

  if (native) {
    // 엣지투엣지면 두 값을 함께 보고 큰 쪽을, 아니면 네이티브 값(보통 0)을 그대로 쓴다.
    return {
      top: native.edgeToEdge ? Math.max(native.top, insets.top) : native.top,
      bottom: native.edgeToEdge ? Math.max(native.bottom, insets.bottom) : native.bottom,
    };
  }

  return {
    top: insets.top > 0 ? insets.top : resourceStatusBarHeight(),
    bottom: insets.bottom,
  };
}

/** 바텀시트·탭바처럼 '최소한 이만큼은' 띄워야 하는 하단 여백. */
export const padBottomOf = (bottom: number) => Math.max(bottom, MIN_BOTTOM);
/** 화면 본문이 상태바에 붙지 않게 하는 최소 상단 여백. */
export const padTopOf = (top: number) => Math.max(top, MIN_TOP);
