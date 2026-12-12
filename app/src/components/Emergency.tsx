import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeInsets } from '../lib/insets';
import { C, S, T } from '../theme';
import { Icon } from './Icon';
import { Btn } from './UI';
import { useLang, useT } from '../lib/i18n';
import { openDeviceSetting, type DangerCombo, type DeviceReport } from '../lib/device';

/** 실제 탈취 조합이 감지됐을 때 화면 최상단에 띄우는 빨간 경보. */
export function DangerBanner({ combo, onFix }: { combo: DangerCombo; onFix: () => void }) {
  const t = useT();
  if (!combo.active) return null;
  return (
    <View style={styles.banner}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <Icon name="shieldAlert" size={16} color="#FCA5A5" strokeWidth={2.2} />
        <Text style={{ flex: 1, fontSize: 13, fontWeight: '800', color: '#FEE2E2', letterSpacing: -0.2 }}>
          {t('sos.bannerTitle')}
        </Text>
      </View>
      <Text style={{ fontSize: 11.5, lineHeight: 17, color: '#FECACA', marginTop: 6 }}>{combo.reasons[0]}</Text>
      <Text style={{ fontSize: 11, color: '#FCA5A5', marginTop: 4 }}>{t('sos.bannerSub')}</Text>
      <Pressable onPress={onFix} focusable={false} accessibilityLabel={t('sos.bannerBtn')} style={styles.bannerBtn}>
        <Text style={{ fontSize: 12, fontWeight: '800', color: '#1A0505' }}>{t('sos.bannerBtn')}</Text>
        <Icon name="chevronRight" size={13} color="#1A0505" strokeWidth={3} />
      </Pressable>
    </View>
  );
}

interface Step {
  key: string;
  title: string;
  body: string;
  actions: { label: string; icon: 'phone' | 'settings' | 'external' | 'shield'; onPress: () => void }[];
  check?: string;
}

const call = (tel: string) => () => {
  Linking.openURL(`tel:${tel}`).catch(() => {});
};
const open = (url: string) => () => {
  Linking.openURL(url).catch(() => {});
};

/**
 * 골든타임 3분 — 해킹·보이스피싱 의심 시 바로 쓰는 대응 가이드. 무료.
 * 연락처는 언어권에 맞춘다: 영어는 911·FBI IC3·FTC ReportFraud·통신사(611),
 * 한국어는 112·1332(금융감독원)·118(KISA)·통신사 3사.
 */
export function SosModal({ visible, onClose, device }: { visible: boolean; onClose: () => void; device: DeviceReport | null }) {
  const t = useT();
  const insets = useSafeInsets();
  // 시트 내용이 화면보다 길면 marginTop 을 무시하고 위로 넘쳐 상태바를 덮었다.
  // '상단 여백 + 시트 높이 = 화면 높이'로 묶어 두면 어떤 기기에서도 위가 잘리지 않는다.
  const { height: winH } = useWindowDimensions();
  const sheetMax = Math.max(220, winH - insets.top - 8);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const toggle = (k: string) => setDone((d) => ({ ...d, [k]: !d[k] }));

  const lang = useLang();

  const steps: Step[] = [
    {
      key: 'net',
      title: t('sos.step1'),
      body: t('sos.step1Body'),
      actions: [
        {
          label: t('sos.step1a'),
          icon: 'settings',
          onPress: () =>
            Linking.openURL('android.settings.AIRPLANE_MODE_SETTINGS').catch(() =>
              Linking.openURL('https://support.google.com/android/answer/9075847').catch(() => {}),
            ),
        },
        { label: t('sos.step1b'), icon: 'settings', onPress: () => Linking.openURL('android.settings.WIRELESS_SETTINGS').catch(() => {}) },
      ],
      check: t('sos.step1check'),
    },
    {
      key: 'perm',
      title: t('sos.step2'),
      body: t('sos.step2Body'),
      actions: [
        { label: t('sos.step2a'), icon: 'settings', onPress: () => openDeviceSetting('accessibility') },
        { label: t('sos.step2b'), icon: 'settings', onPress: () => openDeviceSetting('settings') },
      ],
      check: t('sos.step2check'),
    },
    {
      key: 'money',
      title: t('sos.step3'),
      body: lang === 'ko' ? t('sos.step3BodyKR') : t('sos.step3BodyUS'),
      actions:
        lang === 'ko'
          ? [
              { label: t('sos.a112'), icon: 'phone', onPress: call('112') },
              { label: t('sos.a1332'), icon: 'phone', onPress: call('1332') },
              { label: t('sos.a118'), icon: 'phone', onPress: call('118') },
              { label: t('sos.aSkt'), icon: 'phone', onPress: call('114') },
              { label: t('sos.aKt'), icon: 'phone', onPress: call('100') },
              { label: t('sos.aLgu'), icon: 'phone', onPress: call('101') },
            ]
          : [
              { label: t('sos.a911'), icon: 'phone', onPress: call('911') },
              { label: t('sos.aIc3'), icon: 'external', onPress: open('https://www.ic3.gov') },
              { label: t('sos.aFtc'), icon: 'external', onPress: open('https://reportfraud.ftc.gov') },
              { label: t('sos.aCarrier'), icon: 'phone', onPress: call('611') },
            ],
      check: lang === 'ko' ? t('sos.step3checkKR') : t('sos.step3checkUS'),
    },
    {
      key: 'coin',
      title: t('sos.step4'),
      body: t('sos.step4Body'),
      actions: [
        { label: t('sos.step4a'), icon: 'external', onPress: open('https://revoke.cash') },
        lang === 'ko'
          ? { label: t('sos.step4bKR'), icon: 'external', onPress: open('https://www.payinfo.or.kr') }
          : { label: t('sos.step4bUS'), icon: 'external', onPress: open('https://www.identitytheft.gov') },
      ],
      check: t('sos.step4check'),
    },
  ];

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} focusable={false} accessibilityLabel={t('common.close')} />
        <View style={[styles.sheet, { marginTop: insets.top + 8, maxHeight: sheetMax, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.grabber} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: S.screenX }}>
            <View style={styles.sosBadge}>
              <Text style={{ fontSize: 11, fontWeight: '900', color: '#1A0505', letterSpacing: 0.5 }}>SOS</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[T.h2]}>{t('sos.title')}</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>{t('sos.sub')}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} focusable={false} accessibilityLabel={t('sos.close')}>
              <Icon name="close" size={18} color={C.textSub} />
            </Pressable>
          </View>

          {device ? (
            <Text style={{ fontSize: 10.5, color: C.textFaint, paddingHorizontal: S.screenX, marginTop: 8 }}>
              {t('sos.deviceLine', {
                a: device.accessibility.filter((x) => !x.system).length,
                r: device.remoteApps.filter((x) => x.installed).length,
                state: device.installUnknown ? t('sos.allowed') : t('sos.blocked'),
              })}
            </Text>
          ) : null}

          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingHorizontal: S.screenX, paddingTop: 12, paddingBottom: 10 }}
            showsVerticalScrollIndicator={false}
          >
            {steps.map((s, i) => (
              <View key={s.key} style={styles.step}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                  <View style={styles.stepNum}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: C.greenBright }}>{i + 1}</Text>
                  </View>
                  <Text style={{ flex: 1, fontSize: 13.5, fontWeight: '800', color: C.text, letterSpacing: -0.2 }}>{s.title}</Text>
                </View>
                <Text style={{ fontSize: 11.5, lineHeight: 18, color: C.textSub, marginTop: 7 }}>{s.body}</Text>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                  {s.actions.map((a) => (
                    <Pressable key={a.label} onPress={a.onPress} focusable={false} accessibilityLabel={a.label} style={styles.actionBtn}>
                      <Icon name={a.icon} size={12} color={C.text} strokeWidth={2} />
                      <Text style={{ fontSize: 11, fontWeight: '700', color: C.text }}>{a.label}</Text>
                    </Pressable>
                  ))}
                </View>

                {s.check ? (
                  <Pressable
                    onPress={() => toggle(s.check!)}
                    focusable={false}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: !!done[s.check!] }}
                    accessibilityLabel={s.check}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10 }}
                  >
                    <View
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 5,
                        borderWidth: 1.5,
                        borderColor: done[s.check!] ? C.green : C.borderStrong,
                        backgroundColor: done[s.check!] ? C.green : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {done[s.check!] ? <Icon name="check" size={11} color="#04140D" strokeWidth={3} /> : null}
                    </View>
                    <Text style={{ flex: 1, fontSize: 11.5, color: done[s.check!] ? C.text : C.textSub }}>{s.check}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}

            <View style={{ marginTop: 8, backgroundColor: 'rgba(239,68,68,0.10)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)', borderRadius: 12, padding: 12 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.redBright }}>{t('sos.seedTitle')}</Text>
              <Text style={{ fontSize: 11, lineHeight: 17, color: C.textSub, marginTop: 4 }}>{t('sos.seedBody')}</Text>
            </View>

            <Btn label={t('sos.close')} variant="outline" onPress={onClose} style={{ marginTop: 14 }} />
            <Text style={{ fontSize: 9.5, lineHeight: 14, color: C.textFaint, marginTop: 10, textAlign: 'center' }}>{t('sos.foot')}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: S.screenX,
    marginTop: 12,
    backgroundColor: 'rgba(127,29,29,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.55)',
    borderRadius: 14,
    padding: 13,
  },
  bannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    backgroundColor: '#FCA5A5',
    borderRadius: 10,
    paddingVertical: 8,
    marginTop: 10,
  },
  backdrop: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    maxHeight: '100%',
    paddingTop: 8,
  },
  grabber: { width: 38, height: 4, borderRadius: 2, backgroundColor: C.surfaceHi, alignSelf: 'center', marginBottom: 12 },
  sosBadge: { backgroundColor: '#FCA5A5', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3 },
  step: { borderTopWidth: 1, borderTopColor: C.border, paddingTop: 13, marginTop: 13 },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: C.greenBg,
    borderWidth: 1,
    borderColor: C.greenLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.borderStrong,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
});
