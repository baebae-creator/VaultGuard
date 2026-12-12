import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T, levelLabel } from '../theme';
import { Btn, Card, Notice, Pill, ScoreRing, SectionTitle } from '../components/UI';
import { Dot, Row, ScanButton } from '../components/Controls';
import { Icon, type IconName } from '../components/Icon';
import {
  analyzeDevice,
  dangerCombos,
  deviceScanReal,
  openDeviceSetting,
  remoteLabel,
  REMOTE_APPS,
  scanDevice,
} from '../lib/device';
import { DangerBanner } from '../components/Emergency';
import { relTime } from '../lib/format';
import { useT } from '../lib/i18n';
import { useStore } from '../store';
import type { Route } from '../nav';

export function DeviceScreen({ go }: { go: (r: Route) => void }) {
  const { device, setDevice, logHistory, lang } = useStore();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [showAllApps, setShowAllApps] = useState(false);

  // 설정 화면으로 보낸 뒤 앱으로 돌아오면 자동으로 다시 읽는다(기록은 남기지 않음).
  const awaitingReturn = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && awaitingReturn.current) {
        awaitingReturn.current = false;
        void scanDevice(lang).then(setDevice);
      }
    });
    return () => sub.remove();
  }, [setDevice, lang]);

  const openSetting = (kind: Parameters<typeof openDeviceSetting>[0], pkg?: string) => {
    if (openDeviceSetting(kind, pkg)) awaitingReturn.current = true;
  };

  const run = async () => {
    setBusy(true);
    const d = await scanDevice(lang);
    setDevice(d);
    if (d.error) {
      setTimeout(() => setBusy(false), 300);
      return;
    }
    const a = analyzeDevice(d, lang);
    logHistory({
      kind: 'device',
      title: t('device.historyTitle'),
      score: a.score,
      level: a.level,
      note: t('device.historyNote', { model: d.model, n: a.findings.length }),
    });
    setTimeout(() => setBusy(false), 650);
  };

  useEffect(() => {
    if (!device) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const analysis = useMemo(() => (device ? analyzeDevice(device, lang) : null), [device, lang]);
  const combo = useMemo(() => (device ? dangerCombos(device, lang) : null), [device, lang]);
  const real = device?.real ?? false;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
      {combo?.active ? (
        <View style={{ paddingTop: 4 }}>
          <DangerBanner
            combo={combo}
            onFix={() => {
              if (combo.keys.includes('accessibility')) openDeviceSetting('accessibility');
              else if (combo.keys.includes('unknown')) openDeviceSetting('settings');
            }}
          />
        </View>
      ) : null}
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={[T.micro]}>{t('device.kicker')}</Text>
            <Text style={[T.display, { marginTop: 6 }]}>{t('device.title')}</Text>
          </View>
          <Pill
            label={real ? t('device.real') : device?.error ? t('device.failed') : t('device.preview')}
            tone={real ? 'green' : device?.error ? 'red' : 'amber'}
            icon={real ? 'check' : device?.error ? 'alert' : 'eye'}
          />
        </View>
      </View>

      <Card style={{ marginHorizontal: S.screenX, marginTop: 16 }} pad={16}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={styles.deviceMark}>
              <Icon name="phone" size={18} color={C.greenBright} strokeWidth={1.8} />
            </View>
            <View>
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.text }}>
                {device ? `${device.manufacturer} ${device.model}` : t('device.checking')}
              </Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>
                {device ? `${device.androidVersion}${device.sdkInt ? ` · SDK ${device.sdkInt}` : ''}` : '—'}
                {device ? ` · ${relTime(device.scannedAt, lang)}` : ''}
              </Text>
            </View>
          </View>
          <Btn label={t('device.again')} small variant="outline" icon="refresh" onPress={run} disabled={busy} />
        </View>

        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <ScoreRing
            score={analysis?.score ?? 0}
            size={140}
            stroke={10}
            placeholder={!analysis}
            label={analysis ? t('device.scoreLabel', { level: levelLabel(lang, analysis.level) }) : undefined}
            caption={analysis ? t('device.scoreCaption') : undefined}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Stat
            value={device?.accessibility.length ?? 0}
            label={t('device.statAccessibility')}
            warn={(analysis?.stats.thirdPartyAccessibility ?? 0) > 0}
          />
          <Stat value={analysis?.stats.installedRemote ?? 0} label={t('device.statRemote')} warn={(analysis?.stats.installedRemote ?? 0) > 0} />
          <Stat
            value={analysis?.findings.filter((f) => f.level === 'danger').length ?? 0}
            label={t('device.statHighRisk')}
            warn={!!analysis?.findings.some((f) => f.level === 'danger')}
          />
        </View>
      </Card>

      {device?.error ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Notice
            icon="alert"
            tone="amber"
            title={t('device.errorTitle')}
            body={t('device.errorBody', { error: device.error })}
          />
        </View>
      ) : !real ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Notice icon="info" tone="amber" title={t('device.demoTitle')} body={t('device.demoBody')} />
        </View>
      ) : null}

      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={analysis?.findings.length ? t('device.findings', { n: analysis.findings.length }) : t('device.noFindings')} />
      </View>
      <View style={{ paddingHorizontal: S.screenX, gap: 8 }}>
        {analysis?.findings.length ? (
          analysis.findings.map((f) => (
            <Card key={f.id} tone={f.level} pad={14}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon
                  name={f.action === 'overlay' ? 'eye' : f.action === 'settings' || f.action === 'install' ? 'settings' : f.action === 'app' ? 'phone' : 'shieldAlert'}
                  size={15}
                  color={LEVEL[f.level].fg}
                />
                <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: C.text }} numberOfLines={2}>
                  {f.title}
                </Text>
                <Pill
                  label={levelLabel(lang, f.level)}
                  tone={f.level === 'danger' ? 'red' : f.level === 'warn' ? 'amber' : 'green'}
                  size="xs"
                />
              </View>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 7 }}>{f.detail}</Text>
              {f.action ? (
                <Btn
                  label={real ? (f.actionLabel ?? t('device.openSettings')) : t('device.actionOpen')}
                  small
                  variant="outline"
                  icon="external"
                  disabled={!real}
                  onPress={() => openSetting(f.action!, f.packageName)}
                  style={{ marginTop: 10, alignSelf: 'flex-start' }}
                />
              ) : null}
            </Card>
          ))
        ) : (
          <Card pad={16}>
            <Row icon="shieldCheck" title={t('device.noFindingsTitle')} sub={t('device.noFindingsBody')} tone={C.greenBright} />
          </Card>
        )}
      </View>

      {/* 접근성 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle
          label={t('device.accessibilityOn', { n: device?.accessibility.length ?? 0 })}
          right={t('device.openSettings')}
          onRight={() => real && openSetting('accessibility')}
        />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          {(device?.accessibility ?? []).map((a, i) => (
            <View key={a.id}>
              {i ? <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 12 }} /> : null}
              <Row
                icon={a.system ? 'check' : 'alert'}
                title={a.label}
                sub={`${a.packageName}${a.system ? '' : a.fromStore === true ? t('device.storeInstall') : a.fromStore === false ? t('device.sideloaded') : ''}${a.overlay ? t('device.overlayAllowed') : ''}`}
                tone={a.system ? C.textSub : C.redBright}
                right={
                  <Pill
                    label={a.system ? t('device.badgeSystem') : a.fromStore === false ? t('device.badgeUnknown') : t('device.badgeCheck')}
                    tone={a.system ? 'neutral' : 'red'}
                    size="xs"
                  />
                }
              />
            </View>
          ))}
          {!device?.accessibility.length ? (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>{t('device.noneAccessibility')}</Text>
            </View>
          ) : null}
        </Card>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>{t('device.accessibilityNote')}</Text>
      </View>

      {/* 원격제어 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle
          label={t('device.remoteTitle', { n: REMOTE_APPS.length })}
          right={showAllApps ? t('device.showInstalled') : t('device.showAll')}
          onRight={() => setShowAllApps((v) => !v)}
        />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          {(device?.remoteApps ?? [])
            .filter((a) => (showAllApps ? true : a.installed))
            .map((a, i) => (
              <View key={a.packageName}>
                {i ? <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 12 }} /> : null}
                <Row
                  icon={a.installed ? 'alert' : 'check'}
                  title={remoteLabel(a.packageName, a.label, lang)}
                  sub={
                    a.installed
                      ? t('device.installed', { ver: a.versionName ? ` · v${a.versionName}` : '' })
                      : t('device.notInstalled')
                  }
                  tone={a.installed ? C.amberBright : C.textFaint}
                  right={
                    a.installed && real ? (
                      <Btn label={t('device.appInfo')} small variant="outline" onPress={() => openSetting('app', a.packageName)} />
                    ) : (
                      <Pill
                        label={a.installed ? t('device.installedBadge') : t('device.noneBadge')}
                        tone={a.installed ? 'amber' : 'neutral'}
                        size="xs"
                      />
                    )
                  }
                />
              </View>
            ))}
          {!device?.remoteApps.some((a) => a.installed) && !showAllApps ? (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>{t('device.noneRemote')}</Text>
            </View>
          ) : null}
        </Card>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>{t('dev.remoteNote')}</Text>
      </View>

      {/* 시스템 노출 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('device.systemTitle')} />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          <ExposureRow label={t('device.expoOverlay')} on={device?.overlayGranted} />
          <ExposureRow label={t('device.expoInstall')} on={device?.installUnknown} />
          <ExposureRow label={t('device.expoDev')} on={device?.developerOptions} />
          <ExposureRow label={t('device.expoAdb')} on={device?.adbEnabled} />
          <ExposureRow label={t('device.expoLock')} on={device?.screenLock} good />
        </Card>
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 8 }}>
        <Notice icon="lock" title={t('device.noticeTitle')} body={t('device.noticeBody')} />
      </View>

      <Text style={styles.disclaimer}>{t('device.footer')}</Text>
    </ScrollView>
  );
}

function Stat({ value, label, warn }: { value: number; label: string; warn?: boolean }) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: C.surfaceAlt,
        borderRadius: 10,
        paddingVertical: 10,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: warn ? 'rgba(245,158,11,0.3)' : C.border,
      }}
    >
      <Text style={{ fontSize: 18, fontWeight: '700', color: warn && value > 0 ? C.amberBright : C.text, fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
      <Text style={{ fontSize: 9.5, color: C.textFaint, marginTop: 2, textAlign: 'center' }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function ExposureRow({ label, on, good }: { label: string; on?: boolean; good?: boolean }) {
  const t = useT();
  const bad = good ? !on : !!on;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 11, paddingHorizontal: 12 }}>
      <Dot color={bad ? C.amberBright : C.greenBright} />
      <Text style={{ flex: 1, fontSize: 12.5, color: C.textSub }}>{label}</Text>
      <Pill
        label={on ? (good ? t('device.set') : t('device.allowed')) : good ? t('device.off') : t('device.blocked')}
        tone={bad ? 'amber' : 'green'}
        size="xs"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: S.screenX, paddingTop: 14 },
  deviceMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disclaimer: {
    fontSize: 10.5,
    lineHeight: 16,
    color: C.textFaint,
    paddingHorizontal: S.screenX,
    paddingTop: 20,
    paddingBottom: 16,
  },
});
