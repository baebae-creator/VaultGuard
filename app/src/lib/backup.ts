/**
 * 암호화 백업에 넣을 '진단 리포트 + 복구 체크리스트'를 만든다.
 *
 * · 화면에 보이는 값만 담는다 — 지갑 주소, 점수, 발견 항목, 양자 판정, 최근 기록.
 * · 개인키·시드구문·전화번호 같은 것은 애초에 앱이 갖고 있지 않다.
 * · 문구는 백업을 만든 시점의 언어로 굳힌다(나중에 앱 언어를 바꿔도 읽을 수 있게).
 */
import { translate, type Lang } from './i18n';
import type { DeviceReport, DeviceFinding } from './device';
import type { WalletReport } from './goplus';
import type { HistoryItem } from '../store';
import type { QuantumReport } from './quantum';

export interface BackupInput {
  lang: Lang;
  device: DeviceReport | null;
  deviceFindings: DeviceFinding[];
  deviceScore: number | null;
  wallet: WalletReport | null;
  quantum: QuantumReport | null;
  history: HistoryItem[];
}

export interface BackupDoc {
  kind: 'vaultguard.backup';
  version: 1;
  createdAt: string;
  app: string;
  readOnly: true;
  language: Lang;
  scores: { device: number | null; wallet: number | null; quantum: number | null };
  device: null | {
    model: string;
    platform: string;
    scannedAt: string;
    score: number | null;
    findings: { id: string; level: string; title: string }[];
    accessibility: number;
    remoteApps: number;
  };
  wallet: null | {
    address: string;
    chainId: string;
    scannedAt: string;
    score: number;
    total: number;
    danger: number;
    warn: number;
    findings: { id: string; level: string; token: string; spender: string; reasons: string[] }[];
  };
  quantum: null | {
    address: string;
    netId: string;
    scannedAt: string;
    score: number | null;
    exposure: string;
    signed: boolean | null;
    outgoing: number | null;
    incoming: number | null;
    balanceAtRisk: boolean | null;
    guidance: string[];
  };
  history: { at: string; kind: string; title: string; score: number }[];
  recoveryChecklist: string[];
}

const iso = (ms?: number | null) => (ms ? new Date(ms).toISOString() : '');

/** 기기·지갑·양자 결과를 하나의 JSON 문서로 묶는다. */
export function buildBackupDoc(input: BackupInput): BackupDoc {
  const { lang } = input;
  const q = input.quantum;

  return {
    kind: 'vaultguard.backup',
    version: 1,
    createdAt: new Date().toISOString(),
    app: 'VaultGuard',
    readOnly: true,
    language: lang,
    scores: {
      device: input.deviceScore,
      wallet: input.wallet?.score ?? null,
      quantum: q?.verdict?.score ?? null,
    },
    device: input.device
      ? {
          model: [input.device.manufacturer, input.device.model].filter(Boolean).join(' '),
          platform: input.device.platform,
          scannedAt: iso(input.device.scannedAt),
          score: input.deviceScore,
          findings: input.deviceFindings.map((f) => ({ id: f.id, level: f.level, title: f.title })),
          accessibility: input.device.accessibility.length,
          remoteApps: input.device.remoteApps.filter((a) => a.installed).length,
        }
      : null,
    wallet: input.wallet
      ? {
          address: input.wallet.address,
          chainId: input.wallet.chainId,
          scannedAt: iso(input.wallet.scannedAt),
          score: input.wallet.score,
          total: input.wallet.total,
          danger: input.wallet.dangerCount,
          warn: input.wallet.warnCount,
          findings: input.wallet.findings.slice(0, 50).map((f) => ({
            id: f.id,
            level: f.level,
            token: f.tokenSymbol,
            spender: f.spenderName,
            reasons: f.reasons,
          })),
        }
      : null,
    quantum: q && q.verdict
      ? {
          address: q.address,
          netId: q.netId,
          scannedAt: iso(q.scannedAt),
          score: q.verdict.score,
          exposure: q.verdict.exposure,
          signed: q.facts?.signed ?? null,
          outgoing: q.facts?.outgoing ?? null,
          incoming: q.facts?.incoming ?? null,
          balanceAtRisk: q.facts?.balanceAtRisk ?? null,
          guidance: q.guidance,
        }
      : null,
    history: input.history.slice(0, 12).map((h) => ({ at: iso(h.at), kind: h.kind, title: h.title, score: h.score })),
    recoveryChecklist: [
      translate(lang, 'q.bk.check1'),
      translate(lang, 'q.bk.check2'),
      translate(lang, 'q.bk.check3'),
      translate(lang, 'q.bk.check4'),
      translate(lang, 'q.bk.check5'),
      translate(lang, 'q.bk.check6'),
    ],
  };
}

/** 저장·내보내기에 쓰는 문자열(사람도 읽을 수 있는 JSON). */
export function buildBackupText(input: BackupInput): string {
  return JSON.stringify(buildBackupDoc(input), null, 2);
}
