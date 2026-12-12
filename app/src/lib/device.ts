/**
 * 기기 점검 — 안드로이드 실기기에서는 네이티브 모듈로 실제 값을 읽고,
 * 웹 미리보기·iOS 에서는 예시 데이터로 화면만 보여 준다(항상 '예시' 라벨).
 *
 * 이 앱은 접근성 서비스나 화면 덮기 권한을 **요구하지 않는다.**
 * 이미 켜져 있는 권한을 읽어서 알려 주고, 끄는 일은 사용자가 설정에서 직접 한다.
 *
 * 진단 문구도 언어권에 맞춰 만든다(lib/i18n.tsx 의 dev.* 키).
 */
import { Platform } from 'react-native';
import { translate, type Lang } from './i18n';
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

/** 원격제어·화면공유 앱 목록(공개 패키지명, Play 스토어에서 확인한 ID). 설치 여부만 확인한다. */
export const REMOTE_APPS: { packageName: string; label: string; labelEn: string }[] = [
  { packageName: 'com.teamviewer.teamviewer.market.mobile', label: 'TeamViewer', labelEn: 'TeamViewer' },
  { packageName: 'com.teamviewer.quicksupport.market', label: 'TeamViewer QuickSupport', labelEn: 'TeamViewer QuickSupport' },
  { packageName: 'com.teamviewer.host.market', label: 'TeamViewer Host', labelEn: 'TeamViewer Host' },
  { packageName: 'com.anydesk.anydeskandroid', label: 'AnyDesk', labelEn: 'AnyDesk' },
  { packageName: 'com.anydesk.adcontrol.ad1', label: 'AnyDesk Add-On (ad1)', labelEn: 'AnyDesk Add-On (ad1)' },
  { packageName: 'com.carriez.flutter_hbb', label: 'RustDesk', labelEn: 'RustDesk' },
  { packageName: 'com.google.chromeremotedesktop', label: 'Chrome 원격 데스크톱', labelEn: 'Chrome Remote Desktop' },
  { packageName: 'com.microsoft.rdc.androidx', label: 'Microsoft 원격 데스크톱', labelEn: 'Microsoft Remote Desktop' },
  { packageName: 'com.splashtop.remote.pad.v2', label: 'Splashtop', labelEn: 'Splashtop' },
  { packageName: 'com.sand.airdroid', label: 'AirDroid', labelEn: 'AirDroid' },
  { packageName: 'com.sand.airmirror', label: 'AirMirror', labelEn: 'AirMirror' },
  { packageName: 'com.apowersoft.mirror', label: 'ApowerMirror', labelEn: 'ApowerMirror' },
  { packageName: 'com.zoho.assist.agent', label: 'Zoho Assist', labelEn: 'Zoho Assist' },
  { packageName: 'it.nanosystems.Supremo', label: 'Supremo', labelEn: 'Supremo' },
  { packageName: 'com.hoptodesk.app', label: 'HopToDesk', labelEn: 'HopToDesk' },
  { packageName: 'youqu.android.todesk', label: 'ToDesk', labelEn: 'ToDesk' },
  { packageName: 'com.oray.sunlogin', label: 'Sunlogin / AweSun', labelEn: 'Sunlogin / AweSun' },
  { packageName: 'com.goto.resolve.customer', label: 'LogMeIn Resolve (GoTo)', labelEn: 'LogMeIn Resolve (GoTo)' },
  { packageName: 'com.koushikdutta.vysor', label: 'Vysor', labelEn: 'Vysor' },
  { packageName: 'com.realvnc.viewer.android', label: 'RealVNC Viewer', labelEn: 'RealVNC Viewer' },
  { packageName: 'tv.parsec.client', label: 'Parsec', labelEn: 'Parsec' },
  { packageName: 'com.limelight', label: 'Moonlight (화면 스트리밍)', labelEn: 'Moonlight (screen streaming)' },
];

/** 네이티브가 돌려주는 표시 이름(한국어 폴백)을 언어권에 맞춰 바꾼다. */
const REMOTE_LABEL: Record<string, { ko: string; en: string }> = Object.fromEntries(
  REMOTE_APPS.map((a) => [a.packageName, { ko: a.label, en: a.labelEn }]),
);

export const remoteLabel = (pkg: string, fallback: string, lang: Lang): string =>
  REMOTE_LABEL[pkg]?.[lang] ?? fallback;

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
      { id: 'com.samsung.accessibility/.ui.switchaccess.SwitchAccessService', packageName: 'com.samsung.accessibility', label: 'Switch Access', system: true },
      { id: 'com.lazyclick.autotap/.AutoTapService', packageName: 'com.lazyclick.autotap', label: 'Auto Tap', system: false },
    ],
    remoteApps: REMOTE_APPS.map((a) => ({ packageName: a.packageName, label: a.label, installed: false })),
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
    model: 'Device',
    androidVersion: 'Android',
    sdkInt: 0,
    accessibility: [],
    remoteApps: REMOTE_APPS.map((a) => ({ packageName: a.packageName, label: a.label, installed: false })),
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
export async function scanDevice(lang: Lang = 'en'): Promise<DeviceReport> {
  const mod = loadNative();
  if (!mod?.scan) {
    // 안드로이드인데 모듈이 없으면(Expo Go 등) 실제 폰에 가짜 위험을 보여 주지 않는다.
    return Platform.OS === 'android'
      ? failedReport(
          lang === 'ko' ? '기기 점검 모듈을 불러오지 못했습니다' : 'Could not load the device check module',
        )
      : demoReport();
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
      : REMOTE_APPS.map((a) => ({ packageName: a.packageName, label: a.label, installed: false }));
    return {
      platform: 'android',
      real: true,
      manufacturer: raw.manufacturer || 'Android',
      model: raw.model || 'Device',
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
    const msg = e instanceof Error ? e.message : lang === 'ko' ? '기기 값을 읽지 못했습니다' : 'Could not read device values';
    return failedReport(msg);
  }
}

const actionLabel = (kind: NonNullable<DeviceFinding['action']>, lang: Lang) => translate(lang, `dev.action.${kind}` as 'dev.action.accessibility');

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

export function dangerCombos(r: DeviceReport, lang: Lang = 'en'): DangerCombo {
  const thirdParty = r.accessibility.filter((a) => !a.system).length;
  const remote = r.remoteApps.filter((a) => a.installed).length;
  const keys: DangerCombo['keys'] = [];
  const reasons: string[] = [];
  if (thirdParty > 0 && r.installUnknown) {
    keys.push('accessibility', 'unknown');
    reasons.push(translate(lang, 'dev.combo.c1'));
  }
  if (thirdParty > 0 && remote > 0) {
    if (!keys.includes('accessibility')) keys.push('accessibility');
    if (!keys.includes('remote')) keys.push('remote');
    reasons.push(translate(lang, 'dev.combo.c2'));
  }
  if (remote > 0 && r.installUnknown) {
    if (!keys.includes('remote')) keys.push('remote');
    if (!keys.includes('unknown')) keys.push('unknown');
    reasons.push(translate(lang, 'dev.combo.c3'));
  }
  return { active: reasons.length > 0, reasons, keys };
}

export function analyzeDevice(
  r: DeviceReport,
  lang: Lang = 'en',
): {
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
      sideloaded ? translate(lang, 'dev.acc.sideload') : null,
      a.fromStore === true ? translate(lang, 'dev.acc.store') : null,
      withOverlay ? translate(lang, 'dev.acc.overlay') : null,
    ].filter(Boolean);
    findings.push({
      id: `acc-${a.packageName}`,
      title: translate(lang, sideloaded ? 'dev.acc.titleSideload' : 'dev.acc.title', { label: a.label }),
      detail: [translate(lang, 'dev.acc.base'), ...extra].join(' '),
      level: known && !withOverlay ? 'warn' : 'danger',
      deduct,
      action: 'accessibility',
      packageName: a.packageName,
      actionLabel: actionLabel('accessibility', lang),
    });
  }

  for (const a of installedRemote) {
    findings.push({
      id: `remote-${a.packageName}`,
      title: translate(lang, 'dev.remote.title', { label: remoteLabel(a.packageName, a.label, lang) }),
      detail: translate(lang, 'dev.remote.detail'),
      level: 'warn',
      deduct: 12,
      action: 'app',
      packageName: a.packageName,
      actionLabel: actionLabel('app', lang),
    });
  }

  const overlayNames = (r.overlayApps ?? []).map((a) => a.label);
  if (r.overlayGranted) {
    const names = overlayNames.length
      ? translate(lang, 'dev.overlay.names', {
          names:
            overlayNames.slice(0, 2).join(', ') +
            (overlayNames.length > 2 ? translate(lang, 'dev.overlay.more', { n: overlayNames.length - 2 }) : ''),
        })
      : '';
    findings.push({
      id: 'overlay',
      title: translate(lang, 'dev.overlay.title') + names,
      detail: translate(lang, 'dev.overlay.detail'),
      level: 'warn',
      deduct: 12,
      action: 'overlay',
      actionLabel: actionLabel('overlay', lang),
    });
  }

  const installNames = (r.installApps ?? []).map((a) => a.label);
  if (r.installUnknown) {
    const names = installNames.length
      ? translate(lang, 'dev.overlay.names', {
          names:
            installNames.slice(0, 2).join(', ') +
            (installNames.length > 2 ? translate(lang, 'dev.overlay.more', { n: installNames.length - 2 }) : ''),
        })
      : '';
    findings.push({
      id: 'unknown',
      title: translate(lang, 'dev.install.title') + names,
      detail: translate(lang, 'dev.install.detail'),
      level: 'warn',
      deduct: 10,
      action: 'install',
      actionLabel: actionLabel('install', lang),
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
          title: translate(lang, 'dev.patch.title', { n: months, date: r.securityPatch }),
          detail: translate(lang, 'dev.patch.detail'),
          level: 'warn',
          deduct: 8,
        });
      }
    }
  }

  if (r.developerOptions) {
    findings.push({
      id: 'dev',
      title: translate(lang, 'dev.dev.title'),
      detail: translate(lang, 'dev.dev.detail'),
      level: r.adbEnabled ? 'danger' : 'warn',
      deduct: r.adbEnabled ? 20 : 8,
      action: 'settings',
      actionLabel: actionLabel('settings', lang),
    });
  }

  if (!r.screenLock) {
    findings.push({
      id: 'lock',
      title: translate(lang, 'dev.lock.title'),
      detail: translate(lang, 'dev.lock.detail'),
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
