/**
 * 기기 점검 — 안드로이드 실기기에서는 네이티브 모듈로 실제 값을 읽고,
 * 웹 미리보기·iOS 에서는 예시 데이터로 화면만 보여 준다(항상 '예시' 라벨).
 *
 * 이 앱은 접근성 서비스나 화면 덮기 권한을 **요구하지 않는다.**
 * 이미 켜져 있는 권한을 읽어서 알려 주고, 끄는 일은 사용자가 설정에서 직접 한다.
 */
import { Platform } from 'react-native';
import type { RiskLevel } from '../theme';

export interface AccessibilityService {
  id: string;
  packageName: string;
  label: string;
  system: boolean;
}

export interface PackageState {
  packageName: string;
  label: string;
  installed: boolean;
  versionName?: string;
}

export interface DeviceReport {
  platform: 'android' | 'ios' | 'web';
  real: boolean;
  manufacturer: string;
  model: string;
  androidVersion: string;
  sdkInt: number;
  accessibility: AccessibilityService[];
  remoteApps: PackageState[];
  overlayGranted: boolean;
  installUnknown: boolean;
  developerOptions: boolean;
  adbEnabled: boolean;
  screenLock: boolean;
  scannedAt: number;
}

export interface DeviceFinding {
  id: string;
  title: string;
  detail: string;
  level: RiskLevel;
  deduct: number;
  action?: 'accessibility' | 'overlay' | 'settings' | 'app';
  packageName?: string;
  actionLabel?: string;
}

/** 원격제어·화면공유 앱 목록(공개 패키지명, Play 스토어에서 확인한 ID). 설치 여부만 확인한다. */
export const REMOTE_APPS: { packageName: string; label: string }[] = [
  { packageName: 'com.teamviewer.teamviewer.market.mobile', label: 'TeamViewer' },
  { packageName: 'com.teamviewer.quicksupport.market', label: 'TeamViewer QuickSupport' },
  { packageName: 'com.teamviewer.host.market', label: 'TeamViewer Host' },
  { packageName: 'com.anydesk.anydeskandroid', label: 'AnyDesk' },
  { packageName: 'com.anydesk.adcontrol.ad1', label: 'AnyDesk Add-On (ad1)' },
  { packageName: 'com.carriez.flutter_hbb', label: 'RustDesk' },
  { packageName: 'com.google.chromeremotedesktop', label: 'Chrome 원격 데스크톱' },
  { packageName: 'com.microsoft.rdc.androidx', label: 'Microsoft 원격 데스크톱' },
  { packageName: 'com.splashtop.remote.pad.v2', label: 'Splashtop' },
  { packageName: 'com.sand.airdroid', label: 'AirDroid' },
  { packageName: 'com.sand.airmirror', label: 'AirMirror' },
  { packageName: 'com.apowersoft.mirror', label: 'ApowerMirror' },
  { packageName: 'com.zoho.assist.agent', label: 'Zoho Assist' },
  { packageName: 'it.nanosystems.Supremo', label: 'Supremo' },
  { packageName: 'com.hoptodesk.app', label: 'HopToDesk' },
  { packageName: 'youqu.android.todesk', label: 'ToDesk' },
  { packageName: 'com.oray.sunlogin', label: 'Sunlogin / AweSun' },
  { packageName: 'com.goto.resolve.customer', label: 'LogMeIn Resolve (GoTo)' },
  { packageName: 'com.koushikdutta.vysor', label: 'Vysor' },
  { packageName: 'com.realvnc.viewer.android', label: 'RealVNC Viewer' },
  { packageName: 'tv.parsec.client', label: 'Parsec' },
  { packageName: 'com.limelight', label: 'Moonlight (화면 스트리밍)' },
];

/** 안드로이드 기본 접근성 서비스 — 켜져 있어도 정상으로 본다. */
const SYSTEM_ACCESSIBILITY = new Set([
  'com.google.android.marvin.talkback',
  'com.samsung.accessibility',
  'com.samsung.android.accessibility.talkback',
  'com.android.switchaccess',
  'com.google.android.accessibility.switchaccess',
  'com.android.server.accessibility',
  'com.samsung.android.app.talkback',
]);

interface NativeScan {
  manufacturer?: string;
  model?: string;
  androidVersion?: string;
  sdkInt?: number;
  accessibility?: { id: string; packageName: string; label: string }[];
  remoteApps?: { packageName: string; label: string; installed: boolean; versionName?: string }[];
  overlayGranted?: boolean;
  installUnknown?: boolean;
  developerOptions?: boolean;
  adbEnabled?: boolean;
  screenLock?: boolean;
}

type NativeModule = {
  scan?: () => Promise<NativeScan>;
  openAccessibilitySettings?: () => void;
  openOverlaySettings?: () => void;
  openDeveloperSettings?: () => void;
  openAppDetails?: (pkg: string) => void;
};

let nativeModule: NativeModule | null | undefined;

function loadNative(): NativeModule | null {
  if (nativeModule !== undefined) return nativeModule;
  if (Platform.OS !== 'android') {
    nativeModule = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../../modules/vaultguard-scanner') as { default?: NativeModule } & NativeModule;
    nativeModule = (mod.default ?? mod) as NativeModule;
  } catch {
    nativeModule = null;
  }
  return nativeModule;
}

/** 실기기 측정이 가능한지(안드로이드 + 네이티브 모듈). */
export const deviceScanReal = () => Platform.OS === 'android' && !!loadNative()?.scan;

/** 웹 미리보기용 예시 — 화면 확인용이며 실제 측정값이 아니다. */
function demoReport(): DeviceReport {
  return {
    platform: Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'android',
    real: false,
    manufacturer: 'Samsung',
    model: 'Galaxy S23+',
    androidVersion: 'Android 15',
    sdkInt: 35,
    accessibility: [
      { id: 'com.google.android.marvin.talkback/.TalkBackService', packageName: 'com.google.android.marvin.talkback', label: 'TalkBack', system: true },
      { id: 'com.samsung.accessibility/.ui.switchaccess.SwitchAccessService', packageName: 'com.samsung.accessibility', label: '스위치 제어', system: true },
      { id: 'com.lazyclick.autotap/.AutoTapService', packageName: 'com.lazyclick.autotap', label: '자동 탭 (Auto Tap)', system: false },
    ],
    remoteApps: REMOTE_APPS.map((a) => ({ ...a, installed: false })),
    overlayGranted: false,
    installUnknown: true,
    developerOptions: false,
    adbEnabled: false,
    screenLock: true,
    scannedAt: Date.now(),
  };
}

/** 기기 점검 실행. 실기기에서는 네이티브 값, 그 외에는 예시값. */
export async function scanDevice(): Promise<DeviceReport> {
  const mod = loadNative();
  if (!mod?.scan) return demoReport();
  try {
    const raw = await mod.scan();
    const list = (raw.accessibility ?? []).map((a) => ({
      ...a,
      label: a.label || a.packageName,
      system: SYSTEM_ACCESSIBILITY.has(a.packageName),
    }));
    const remote = raw.remoteApps?.length
      ? raw.remoteApps
      : REMOTE_APPS.map((a) => ({ ...a, installed: false }));
    return {
      platform: 'android',
      real: true,
      manufacturer: raw.manufacturer || 'Android',
      model: raw.model || '기기',
      androidVersion: raw.androidVersion || 'Android',
      sdkInt: raw.sdkInt ?? 0,
      accessibility: list,
      remoteApps: remote,
      overlayGranted: !!raw.overlayGranted,
      installUnknown: !!raw.installUnknown,
      developerOptions: !!raw.developerOptions,
      adbEnabled: !!raw.adbEnabled,
      screenLock: raw.screenLock !== false,
      scannedAt: Date.now(),
    };
  } catch {
    return demoReport();
  }
}

const ACTION_LABEL: Record<string, string> = {
  accessibility: '접근성 설정 열기',
  overlay: '화면 덮기 설정 열기',
  settings: '개발자 설정 열기',
  app: '앱 정보 열기',
};

/** 원격제어 앱 안내 — '목록에 없는 변종'까지 정확히 설명한다. */
export const REMOTE_SECTION_NOTE =
  '대표 원격제어 앱 22종을 확인합니다. 목록에 없는 사기범 전용 변종 APK는 위의 접근성 권한과 출처를 알 수 없는 앱 설치 항목에서 함께 걸러집니다.';

/**
 * 실제 보이스피싱·악성 APK 탈취에 동시에 쓰이는 조합.
 * 하나만으로는 정상일 수 있지만, 함께 켜져 있으면 원격 조작 + 앱 설치가 동시에 가능한 상태다.
 */
export interface DangerCombo {
  active: boolean;
  reasons: string[];
  /** 조합을 만든 항목 키 */
  keys: ('accessibility' | 'unknown' | 'remote')[];
}

export function dangerCombos(r: DeviceReport): DangerCombo {
  const thirdParty = r.accessibility.filter((a) => !a.system).length;
  const remote = r.remoteApps.filter((a) => a.installed).length;
  const keys: DangerCombo['keys'] = [];
  const reasons: string[] = [];
  if (thirdParty > 0 && r.installUnknown) {
    keys.push('accessibility', 'unknown');
    reasons.push('비시스템 접근성 서비스가 켜진 상태에서 출처를 알 수 없는 앱 설치가 허용돼 있습니다.');
  }
  if (thirdParty > 0 && remote > 0) {
    if (!keys.includes('accessibility')) keys.push('accessibility');
    if (!keys.includes('remote')) keys.push('remote');
    reasons.push('원격제어 앱이 설치돼 있고 접근성 권한까지 켜져 있습니다 — 상대가 화면을 보며 직접 조작할 수 있습니다.');
  }
  if (remote > 0 && r.installUnknown) {
    if (!keys.includes('remote')) keys.push('remote');
    if (!keys.includes('unknown')) keys.push('unknown');
    reasons.push('원격제어 앱과 출처 미상 설치가 함께 허용돼 있습니다 — 원격 연결 후 악성 APK를 설치하는 수법입니다.');
  }
  return { active: reasons.length > 0, reasons, keys };
}
export function analyzeDevice(r: DeviceReport): {
  score: number;
  level: RiskLevel;
  findings: DeviceFinding[];
  stats: { thirdPartyAccessibility: number; installedRemote: number; exposed: number };
} {
  const findings: DeviceFinding[] = [];
  const thirdParty = r.accessibility.filter((a) => !a.system);
  const installedRemote = r.remoteApps.filter((a) => a.installed);

  for (const a of thirdParty) {
    findings.push({
      id: `acc-${a.packageName}`,
      title: `접근성 권한 사용 중 · ${a.label}`,
      detail:
        '접근성 권한은 화면 내용을 읽고 버튼을 대신 누를 수 있습니다. 은행·지갑 앱을 조작하는 데 악용될 수 있어, 직접 설치한 앱이 맞는지 확인하세요.',
      level: 'danger',
      deduct: 30,
      action: 'accessibility',
      packageName: a.packageName,
      actionLabel: ACTION_LABEL.accessibility,
    });
  }

  for (const a of installedRemote) {
    findings.push({
      id: `remote-${a.packageName}`,
      title: `원격제어 앱 설치됨 · ${a.label}`,
      detail:
        '원격제어 앱은 상대방이 이 폰 화면을 보거나 조작할 수 있게 합니다. 쓰지 않는다면 삭제하고, 쓰더라도 9자리 세션 코드를 아무에게도 알려 주지 마세요.',      level: 'warn',
      deduct: 12,
      action: 'app',
      packageName: a.packageName,
      actionLabel: ACTION_LABEL.app,
    });
  }

  if (r.overlayGranted) {
    findings.push({
      id: 'overlay',
      title: '화면 덮기(다른 앱 위에 표시) 권한 허용',
      detail: '다른 앱 위에 가짜 로그인 창을 띄워 비밀번호를 가로챌 수 있는 권한입니다. 쓰지 않는 앱은 꺼 두세요.',
      level: 'warn',
      deduct: 12,
      action: 'overlay',
      actionLabel: ACTION_LABEL.overlay,
    });
  }

  if (r.installUnknown) {
    findings.push({
      id: 'unknown',
      title: '출처를 알 수 없는 앱 설치 허용',
      detail: '문자 링크로 받은 APK가 그대로 설치될 수 있습니다. 설치가 끝나면 이 허용을 꺼 두세요.',
      level: 'warn',
      deduct: 10,
      action: 'settings',
      actionLabel: '보안 설정 열기',
    });
  }

  if (r.developerOptions) {
    findings.push({
      id: 'dev',
      title: '개발자 옵션 켜짐',
      detail: 'USB 디버깅과 함께 켜 두면 연결된 컴퓨터가 폰을 제어할 수 있습니다. 필요할 때만 켜세요.',
      level: r.adbEnabled ? 'danger' : 'warn',
      deduct: r.adbEnabled ? 20 : 8,
      action: 'settings',
      actionLabel: ACTION_LABEL.settings,
    });
  }

  if (!r.screenLock) {
    findings.push({
      id: 'lock',
      title: '화면 잠금이 설정되지 않음',
      detail: '분실 시 저장된 지갑 주소·메일·인증 앱을 그대로 볼 수 있습니다. PIN이나 생체 잠금을 설정하세요.',
      level: 'danger',
      deduct: 25,
    });
  }

  let score = 100;
  for (const f of findings) score -= f.deduct;
  score = Math.max(0, Math.min(100, Math.round(score)));

  const order: Record<RiskLevel, number> = { danger: 0, warn: 1, safe: 2 };
  findings.sort((a, b) => order[a.level] - order[b.level] || b.deduct - a.deduct);

  return {
    score,
    level: score >= 80 ? 'safe' : score >= 55 ? 'warn' : 'danger',
    findings,
    stats: {
      thirdPartyAccessibility: thirdParty.length,
      installedRemote: installedRemote.length,
      exposed: findings.length,
    },
  };
}

/** 설정 화면 열기 — 실기기에서만 동작한다. */
export function openDeviceSetting(kind: 'accessibility' | 'overlay' | 'settings' | 'app', pkg?: string) {
  const mod = loadNative();
  if (!mod) return false;
  try {
    if (kind === 'accessibility') mod.openAccessibilitySettings?.();
    else if (kind === 'overlay') mod.openOverlaySettings?.();
    else if (kind === 'settings') mod.openDeveloperSettings?.();
    else if (kind === 'app' && pkg) mod.openAppDetails?.(pkg);
    return true;
  } catch {
    return false;
  }
}
