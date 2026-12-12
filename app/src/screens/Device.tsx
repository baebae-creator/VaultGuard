import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T } from '../theme';
import { Btn, Card, Notice, Pill, ScoreRing, SectionTitle } from '../components/UI';
import { Dot, Row, ScanButton } from '../components/Controls';
import { Icon, type IconName } from '../components/Icon';
import { analyzeDevice, dangerCombos, deviceScanReal, openDeviceSetting, REMOTE_APPS, REMOTE_SECTION_NOTE, scanDevice } from '../lib/device';
import { DangerBanner } from '../components/Emergency';
import { relTime } from '../lib/format';
import { useStore } from '../store';
import type { Route } from '../nav';

export function DeviceScreen({ go }: { go: (r: Route) => void }) {
  const { device, setDevice, logHistory } = useStore();
  const [busy, setBusy] = useState(false);
  const [showAllApps, setShowAllApps] = useState(false);

  // 설정 화면으로 보낸 뒤 앱으로 돌아오면 자동으로 다시 읽는다(기록은 남기지 않음).
  const awaitingReturn = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && awaitingReturn.current) {
        awaitingReturn.current = false;
        void scanDevice().then(setDevice);
      }
    });
    return () => sub.remove();
  }, [setDevice]);

  const openSetting = (kind: Parameters<typeof openDeviceSetting>[0], pkg?: string) => {
    if (openDeviceSetting(kind, pkg)) awaitingReturn.current = true;
  };

  const run = async () => {
    setBusy(true);
    const d = await scanDevice();
    setDevice(d);
    if (d.error) {
      setTimeout(() => setBusy(false), 300);
      return;
    }
    const a = analyzeDevice(d);
    logHistory({
      kind: 'device',
      title: '기기 보안 점검',
      score: a.score,
      level: a.level,
      note: `${d.model} · 항목 ${a.findings.length}`,
    });
    setTimeout(() => setBusy(false), 650);
  };

  useEffect(() => {
    if (!device) void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const analysis = useMemo(() => (device ? analyzeDevice(device) : null), [device]);
  const combo = useMemo(() => (device ? dangerCombos(device) : null), [device]);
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
          <View>
            <Text style={[T.micro]}>기기 점검</Text>
            <Text style={[T.display, { marginTop: 6 }]}>원격제어 · 접근성</Text>
          </View>
          <Pill
            label={real ? '실기기 실측' : device?.error ? '측정 실패' : '웹 미리보기'}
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
                {device ? `${device.manufacturer} ${device.model}` : '기기 확인 중'}
              </Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>
                {device ? `${device.androidVersion}${device.sdkInt ? ` · SDK ${device.sdkInt}` : ''}` : '—'}
                {device ? ` · ${relTime(device.scannedAt)}` : ''}
              </Text>
            </View>
          </View>
          <Btn label="다시" small variant="outline" icon="refresh" onPress={run} disabled={busy} />
        </View>

        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <ScoreRing
            score={analysis?.score ?? 0}
            size={140}
            stroke={10}
            placeholder={!analysis}
            label={analysis ? `${LEVEL[analysis.level].ko} · 기기 점수` : undefined}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Stat value={device?.accessibility.length ?? 0} label="접근성 서비스" warn={(analysis?.stats.thirdPartyAccessibility ?? 0) > 0} />
          <Stat value={analysis?.stats.installedRemote ?? 0} label="원격제어 앱" warn={(analysis?.stats.installedRemote ?? 0) > 0} />
          <Stat value={analysis?.findings.filter((f) => f.level === 'danger').length ?? 0} label="고위험 항목" warn={!!analysis?.findings.some((f) => f.level === 'danger')} />
        </View>
      </Card>

      {device?.error ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Notice
            icon="alert"
            tone="amber"
            title="기기 값을 읽지 못했습니다"
            body={`${device.error}. '다시'를 눌러 재시도하세요. 계속 실패하면 최신 APK로 다시 설치해 주세요.`}
          />
        </View>
      ) : !real ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Notice
            icon="info"
            tone="amber"
            title="웹 미리보기용 예시입니다"
            body="Galaxy S23+의 예시 값을 보여 주고 있습니다. Android 실기기에 설치하면 설치된 원격제어 앱·켜진 접근성 서비스·시스템 설정을 실제로 읽어 표시합니다."
          />
        </View>
      ) : null}

      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={analysis?.findings.length ? `발견된 항목 ${analysis.findings.length}` : '발견된 위험 없음'} />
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
                <Pill label={f.level === 'danger' ? '위험' : f.level === 'warn' ? '주의' : '안전'} tone={f.level === 'danger' ? 'red' : f.level === 'warn' ? 'amber' : 'green'} size="xs" />
              </View>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 7 }}>{f.detail}</Text>
              {f.action ? (
                <Btn
                  label={real ? (f.actionLabel ?? '설정 열기') : '기기에서 열 수 있음'}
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
            <Row icon="shieldCheck" title="조치할 항목이 없습니다" sub="접근성 서비스·원격제어 앱·시스템 노출이 모두 기본값입니다." tone={C.greenBright} />
          </Card>
        )}
      </View>

      {/* 접근성 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={`접근성 서비스 ${device?.accessibility.length ?? 0}개 켜짐`} right="설정 열기" onRight={() => real && openSetting('accessibility')} />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          {(device?.accessibility ?? []).map((a, i) => (
            <View key={a.id}>
              {i ? <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 12 }} /> : null}
              <Row
                icon={a.system ? 'check' : 'alert'}
                title={a.label}
                sub={`${a.packageName}${a.system ? '' : a.fromStore === true ? ' · 스토어 설치' : a.fromStore === false ? ' · 직접 설치(출처 미상)' : ''}${a.overlay ? ' · 화면 덮기 허용' : ''}`}
                tone={a.system ? C.textSub : C.redBright}
                right={
                  <Pill
                    label={a.system ? '시스템' : a.fromStore === false ? '출처 미상' : '확인 필요'}
                    tone={a.system ? 'neutral' : 'red'}
                    size="xs"
                  />
                }
              />
            </View>
          ))}
          {!device?.accessibility.length ? (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>켜져 있는 접근성 서비스가 없습니다.</Text>
            </View>
          ) : null}
        </Card>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>
          접근성 권한은 화면 읽기·대신 누르기를 할 수 있습니다. 직접 켠 적 없는 앱이 보이면 즉시 끄고 삭제하세요.
        </Text>
      </View>

      {/* 원격제어 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle
          label={`원격제어·화면공유 앱 ${REMOTE_APPS.length}종 확인`}
          right={showAllApps ? '설치된 것만' : '전체 목록'}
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
                  title={a.label}
                  sub={a.installed ? `설치됨${a.versionName ? ` · v${a.versionName}` : ''}` : '설치되지 않음'}
                  tone={a.installed ? C.amberBright : C.textFaint}
                  right={
                    a.installed && real ? (
                      <Btn
                        label="앱 정보"
                        small
                        variant="outline"
                        onPress={() => openSetting('app', a.packageName)}
                      />
                    ) : (
                      <Pill label={a.installed ? '설치됨' : '없음'} tone={a.installed ? 'amber' : 'neutral'} size="xs" />
                    )
                  }
                />
              </View>
            ))}
          {!device?.remoteApps.some((a) => a.installed) && !showAllApps ? (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>설치된 원격제어 앱이 없습니다.</Text>
            </View>
          ) : null}
        </Card>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>
          {REMOTE_SECTION_NOTE}
        </Text>
      </View>

      {/* 시스템 노출 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label="시스템 노출" />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          <ExposureRow label="화면 덮기(다른 앱 위에 표시)" on={device?.overlayGranted} />
          <ExposureRow label="출처를 알 수 없는 앱 설치" on={device?.installUnknown} />
          <ExposureRow label="개발자 옵션" on={device?.developerOptions} />
          <ExposureRow label="USB 디버깅" on={device?.adbEnabled} />
          <ExposureRow label="화면 잠금 설정" on={device?.screenLock} good />
        </Card>
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 8 }}>
        <Notice
          icon="lock"
          title="이 앱은 고위험 권한을 요구하지 않습니다"
          body="VaultGuard 자체는 접근성 서비스(BIND_ACCESSIBILITY_SERVICE)나 화면 덮기(SYSTEM_ALERT_WINDOW) 권한을 선언하지 않습니다. 이미 켜진 권한을 읽어 알려 주고, 끄는 일은 사용자가 설정에서 직접 합니다."
        />
      </View>

      <Text style={styles.disclaimer}>
        기기 점검은 기기 안에서만 실행되며 결과가 서버로 전송되지 않습니다. 웹 미리보기·iOS에서는 예시 값을
        보여 줍니다.
      </Text>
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
      <Text style={{ fontSize: 9.5, color: C.textFaint, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function ExposureRow({ label, on, good }: { label: string; on?: boolean; good?: boolean }) {
  const bad = good ? !on : !!on;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 11, paddingHorizontal: 12 }}>
      <Dot color={bad ? C.amberBright : C.greenBright} />
      <Text style={{ flex: 1, fontSize: 12.5, color: C.textSub }}>{label}</Text>
      <Pill
        label={on ? (good ? '설정됨' : '허용') : good ? '꺼짐' : '해제됨'}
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
