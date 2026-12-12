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
  /** 설치 출처 패키지(Play 스토어 등). 모르면 null. */
  installer?: string | null;
  /** 공식 스토어에서 설치됐는지. v1 네이티브에서는 알 수 없어 undefined. */
  fromStore?: boolean;
  /** 이 앱이 다른 앱 위에 그리기(화면 덮기)까지 허용돼 있는지. */
  overlay?: boolean;
}

export interface AppRef {
  packageName: string;
  label: string;
}

export interface PackageState {
  packageName: string;
  label: string;
  installed: boolean;
  versionName?: string;
  overlay?: boolean;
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
  /** 화면 덮기가 허용된 앱(조회 가능한 앱만). */
  overlayApps?: AppRef[];
  /** 출처 미상 앱 설치가 허용된 앱(브라우저·메신저 등). */
  installApps?: AppRef[];
  securityPatch?: string;
  developerOptions: boolean;
  adbEnabled: boolean;
  screenLock: boolean;
  scannedAt: number;
  /** 실기기에서 측정에 실패했을 때의 사유. 이때 항목은 비어 있고 점수를 매기지 않는다. */
  error?: string;
}

export interface DeviceFinding {
  id: string;
  title: string;
  detail: string;
  level: RiskLevel;
  deduct: number;
  action?: 'accessibility' | 'overlay' | 'settings' | 'app' | 'install';
  packageName?: string;
  actionLabel?: string;
}

/** 원격제어·화면공유 앱 목록(공개 패키지명). 설치 여부만 확인한다. */
export const REMOTE_APPS: { packageName: string; label: string }[] = [
  { packageName: 'com.teamviewer.teamviewer.market.mobile', label: 'TeamViewer' },
  { packageName: 'com.teamviewer.quicksupport.market', label: 'TeamViewer QuickSupport' },
  { packageName: 'com.anydesk.anydeskandroid', label: 'AnyDesk' },
  { packageName: 'com.carriez.flutter_hbb', label: 'RustDesk' },
  { packageName: 'com.google.chromeremotedesktop', label: 'Chrome 원격 데스크톱' },
  { packageName: 'com.sand.airdroid', label: 'AirDroid' },
  { packageName: 'com.microsoft.rdc.androidx', label: 'Microsoft 원격 데스크톱' },
  { packageName: 'com.splashtop.remote.pad.v2', label: 'Splashtop' },
  { packageName: 'tv.parsec.client', label: 'Parsec' },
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
  'com.samsung.android.accessibility.universalswitch',
  'com.google.android.apps.accessibility.voiceaccess',
  'com.google.android.apps.accessibility.auditor',
]);

/** 접근성 권한을 쓰는 게 정상인 유명 앱(비밀번호 관리자 자동완성 등). 공식 스토어 설치일 때만 감점을 줄인다. */
const KNOWN_ACCESSIBILITY = new Set([
  'com.x8bit.bitwarden',
  'com.agilebits.onepassword',
  'com.lastpass.lpandroid',
  'com.samsung.android.bixby.agent',
  'com.samsung.android.app.routines',
  'com.google.android.apps.googleassistant',
]);

interface NativeScan {
  manufacturer?: string;
  model?: string;
  androidVersion?: string;
  sdkInt?: number;
  accessibility?: {
    id: string;
    packageName: string;
    label: string;
    systemApp?: boolean;
    installer?: string | null;
    fromStore?: boolean;
    overlay?: boolean;
  }[];
  remoteApps?: { packageName: string; label: string; installed: boolean; versionName?: string; overlay?: boolean }[];
  overlayApps?: AppRef[];
  installApps?: AppRef[];
  securityPatch?: string;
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
  openInstallSourceSettings?: () => void;
  openSecuritySettings?: () => void;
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

/** 안드로이드에서 측정이 실패했을 때 — 가짜 예시값 대신 빈 결과 + 사유를 돌려준다. */
function failedReport(reason: string): DeviceReport {
  return {
    platform: 'android',
    real: false,
    manufacturer: 'Android',
    model: '기기',
    androidVersion: 'Android',
    sdkInt: 0,
    accessibility: [],
    remoteApps: REMOTE_APPS.map((a) => ({ ...a, installed: false })),
    overlayGranted: false,
    installUnknown: false,
    developerOptions: false,
    adbEnabled: false,
    screenLock: true,
    scannedAt: Date.now(),
    error: reason,
  };
}

/** 기기 점검 실행. 실기기에서는 네이티브 값, 웹·iOS 에서는 예시값. */
export async function scanDevice(): Promise<DeviceReport> {
  const mod = loadNative();
  if (!mod?.scan) {
    // 안드로이드인데 모듈이 없으면(Expo Go 등) 실제 폰에 가짜 위험을 보여 주지 않는다.
    return Platform.OS === 'android' ? failedReport('기기 점검 모듈을 불러오지 못했습니다') : demoReport();
  }
  try {
    const raw = await mod.scan();
    const list = (raw.accessibility ?? []).map((a) => ({
      id: a.id,
      packageName: a.packageName,
      label: a.label || a.packageName,
      system: SYSTEM_ACCESSIBILITY.has(a.packageName) || !!a.systemApp,
      installer: a.installer ?? null,
      fromStore: a.fromStore,
      overlay: a.overlay,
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
      overlayApps: raw.overlayApps ?? [],
      installApps: raw.installApps ?? [],
      securityPatch: raw.securityPatch || undefined,
      developerOptions: !!raw.developerOptions,
      adbEnabled: !!raw.adbEnabled,
      screenLock: raw.screenLock !== false,
      scannedAt: Date.now(),
    };
  } catch (e) {
    return failedReport(e instanceof Error ? e.message : '기기 값을 읽지 못했습니다');
  }
}

const ACTION_LABEL: Record<string, string> = {
  accessibility: '접근성 설정 열기',
  overlay: '화면 덮기 설정 열기',
  settings: '개발자 설정 열기',
  app: '앱 정보 열기',
  install: '설치 허용 앱 설정 열기',
};

/** 점검 결과를 점수·항목별 조치로 바꾼다. */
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
    // 공식 스토어 밖에서 설치된 앱이 접근성을 쓰는 것 = 국내 보이스피싱 악성앱의 전형적 패턴.
    const sideloaded = a.fromStore === false;
    const known = KNOWN_ACCESSIBILITY.has(a.packageName) && a.fromStore === true;
    const withOverlay = !!a.overlay;
    let deduct = 30;
    if (sideloaded) deduct = 45;
    else if (known) deduct = 10;
    if (withOverlay && !known) deduct += 10;
    const extra = [
      sideloaded ? '공식 스토어가 아닌 경로(문자 링크·파일)로 설치된 앱입니다 — 악성 앱의 전형적인 특징입니다.' : null,
      a.fromStore === true ? '공식 스토어에서 설치된 앱입니다.' : null,
      withOverlay ? '다른 앱 위에 화면을 덮어 그리는 권한까지 함께 켜져 있습니다.' : null,
    ].filter(Boolean);
    findings.push({
      id: `acc-${a.packageName}`,
      title: `${sideloaded ? '출처 미상 앱이 ' : ''}접근성 권한 사용 중 · ${a.label}`,
      detail: [
        '접근성 권한은 화면 내용을 읽고 버튼을 대신 누를 수 있습니다. 은행·지갑 앱을 조작하는 데 악용될 수 있어, 직접 설치한 앱이 맞는지 확인하세요.',
        ...extra,
      ].join(' '),
      level: known && !withOverlay ? 'warn' : 'danger',
      deduct,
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
        '원격제어 앱은 상대방이 이 폰 화면을 보거나 조작할 수 있게 합니다. 쓰지 않는다면 삭제하고, 쓰더라도 9자리 세션 코드를 아무에게도 알려 주지 마세요.',
      level: 'warn',
      deduct: 12,
      action: 'app',
      packageName: a.packageName,
      actionLabel: ACTION_LABEL.app,
    });
  }

  const overlayNames = (r.overlayApps ?? []).map((a) => a.label);
  if (r.overlayGranted) {
    findings.push({
      id: 'overlay',
      title: `화면 덮기(다른 앱 위에 표시) 허용${overlayNames.length ? ` · ${overlayNames.slice(0, 2).join(', ')}${overlayNames.length > 2 ? ` 외 ${overlayNames.length - 2}` : ''}` : ''}`,
      detail: '다른 앱 위에 가짜 로그인 창을 띄워 비밀번호를 가로챌 수 있는 권한입니다. 쓰지 않는 앱은 꺼 두세요.',
      level: 'warn',
      deduct: 12,
      action: 'overlay',
      actionLabel: ACTION_LABEL.overlay,
    });
  }

  const installNames = (r.installApps ?? []).map((a) => a.label);
  if (r.installUnknown) {
    findings.push({
      id: 'unknown',
      title: `출처 미상 앱 설치 허용${installNames.length ? ` · ${installNames.slice(0, 2).join(', ')}${installNames.length > 2 ? ` 외 ${installNames.length - 2}` : ''}` : ''}`,
      detail: '이 앱에서 받은 APK가 그대로 설치될 수 있습니다. 문자·메신저 링크로 악성 앱이 깔리는 가장 흔한 경로이니, 설치가 끝나면 허용을 꺼 두세요.',
      level: 'warn',
      deduct: 10,
      action: 'install',
      actionLabel: ACTION_LABEL.install,
    });
  }

  // 보안 패치가 1년 넘게 밀렸으면 알려 준다(측정값이 있을 때만).
  if (r.securityPatch) {
    const t = Date.parse(r.securityPatch);
    if (Number.isFinite(t)) {
      const months = Math.floor((Date.now() - t) / (30 * 86400000));
      if (months >= 12) {
        findings.push({
          id: 'patch',
          title: `보안 패치 ${months}개월 지남 (${r.securityPatch})`,
          detail: '알려진 취약점이 막히지 않은 상태입니다. 설정 → 소프트웨어 업데이트에서 최신 패치를 설치하세요.',
          level: 'warn',
          deduct: 8,
        });
      }
    }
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
  // 측정 실패는 '안전 100점'이 아니라 점수 없음에 가깝게 — 주의 구간 상한을 둔다.
  if (r.error) score = Math.min(score, 60);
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
export function openDeviceSetting(kind: 'accessibility' | 'overlay' | 'settings' | 'app' | 'install', pkg?: string) {
  const mod = loadNative();
  if (!mod) return false;
  try {
    if (kind === 'accessibility') mod.openAccessibilitySettings?.();
    else if (kind === 'overlay') mod.openOverlaySettings?.();
    else if (kind === 'install') (mod.openInstallSourceSettings ?? mod.openSecuritySettings)?.();
    else if (kind === 'settings') mod.openDeveloperSettings?.();
    else if (kind === 'app' && pkg) mod.openAppDetails?.(pkg);
    return true;
  } catch {
    return false;
  }
}
