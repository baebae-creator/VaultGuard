import React, { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeInsets } from '../lib/insets';
import { C, S, T } from '../theme';
import { Icon } from './Icon';
import { Btn } from './UI';
import { openDeviceSetting, type DangerCombo, type DeviceReport } from '../lib/device';

/** 실제 탈취 조합이 감지됐을 때 화면 최상단에 띄우는 빨간 경보. */
export function DangerBanner({ combo, onFix }: { combo: DangerCombo; onFix: () => void }) {
  if (!combo.active) return null;
  return (
    <View style={styles.banner}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <Icon name="shieldAlert" size={16} color="#FCA5A5" strokeWidth={2.2} />
        <Text style={{ flex: 1, fontSize: 13, fontWeight: '800', color: '#FEE2E2', letterSpacing: -0.2 }}>
          실제 탈취 위험 조합이 감지되었습니다
        </Text>
      </View>
      <Text style={{ fontSize: 11.5, lineHeight: 17, color: '#FECACA', marginTop: 6 }}>
        {combo.reasons[0]}
      </Text>
      <Text style={{ fontSize: 11, color: '#FCA5A5', marginTop: 4 }}>지금 바로 해제하세요.</Text>
      <Pressable onPress={onFix} focusable={false} accessibilityLabel="위험 조합 해제하러 가기" style={styles.bannerBtn}>
        <Text style={{ fontSize: 12, fontWeight: '800', color: '#1A0505' }}>지금 해제하기</Text>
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

/** 골든타임 3분 — 해킹·보이스피싱 의심 시 바로 쓰는 대응 가이드. 무료. */
export function SosModal({
  visible,
  onClose,
  device,
}: {
  visible: boolean;
  onClose: () => void;
  device: DeviceReport | null;
}) {
  const insets = useSafeInsets();
  // 시트 내용이 화면보다 길면 marginTop 을 무시하고 위로 넘쳐 상태바를 덮었다.
  // '상단 여백 + 시트 높이 = 화면 높이'로 묶어 두면 어떤 기기에서도 위가 잘리지 않는다.
  const { height: winH } = useWindowDimensions();
  const sheetMax = Math.max(220, winH - insets.top - 8);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const toggle = (k: string) => setDone((d) => ({ ...d, [k]: !d[k] }));

  const steps: Step[] = [
    {
      key: 'net',
      title: '즉시 차단 — 네트워크를 끊으세요',
      body: '원격 조작과 추가 유출은 인터넷이 연결돼 있는 동안 계속됩니다. 비행기 모드를 켜거나 와이파이·모바일 데이터를 끄면 상대의 화면 보기·조작이 즉시 멈춥니다.',
      actions: [
        {
          label: '비행기 모드 설정 열기',
          icon: 'settings',
          onPress: () => Linking.openURL('android.settings.AIRPLANE_MODE_SETTINGS').catch(() => Linking.openURL('https://support.google.com/android/answer/9075847').catch(() => {})),
        },
        {
          label: '데이터·와이파이 설정',
          icon: 'settings',
          onPress: () => Linking.openURL('android.settings.WIRELESS_SETTINGS').catch(() => {}),
        },
      ],
      check: '비행기 모드를 켰다',
    },
    {
      key: 'perm',
      title: '권한 해제 — 조작 통로를 닫으세요',
      body: '접근성 권한은 화면 읽기·대신 누르기를, 원격제어 앱은 화면 공유·조작을 가능하게 합니다. 출처를 알 수 없는 앱 설치 허용도 함께 꺼야 새 악성 APK가 설치되지 않습니다.',
      actions: [
        { label: '접근성 설정 열기', icon: 'settings', onPress: () => openDeviceSetting('accessibility') },
        { label: '출처 미상 설치 끄기', icon: 'settings', onPress: () => openDeviceSetting('settings') },
      ],
      check: '접근성·원격제어· 출처 미상 설치를 껐다',
    },
    {
      key: 'money',
      title: '계좌·통신사 방어 — 돈의 출구를 막으세요',
      body: '이체·송금이 시작됐다면 112(경찰)와 1332(금융감독원)에 바로 전화하세요. 지급정지는 시간이 생명입니다. 소액결제·유심을 통한 2차 피해도 함께 차단하세요.',
      actions: [
        { label: '112 경찰', icon: 'phone', onPress: call('112') },
        { label: '1332 금융감독원', icon: 'phone', onPress: call('1332') },
        { label: '118 KISA 스미싱', icon: 'phone', onPress: call('118') },
        { label: 'SKT 114', icon: 'phone', onPress: call('114') },
        { label: 'KT 100', icon: 'phone', onPress: call('100') },
        { label: 'LGU+ 101', icon: 'phone', onPress: call('101') },
      ],
      check: '지급정지·소액결제·유심 보호를 신청했다',
    },
    {
      key: 'coin',
      title: '코인 지갑 대피 — 승인을 끊고 자산을 옮기세요',
      body: '무제한 승인이 걸려 있으면 Revoke.cash에서 회수하세요. 단, 시드구문·개인키가 노출됐다면 Revoke만으로는 부족합니다 — 즉시 새 지갑을 만들고 자산을 옮겨야 합니다.',
      actions: [
        { label: 'Revoke.cash 열기', icon: 'external', onPress: () => Linking.openURL('https://revoke.cash').catch(() => {}) },
        { label: '계좌정보통합관리(어카운트인포)', icon: 'external', onPress: () => Linking.openURL('https://www.payinfo.or.kr').catch(() => {}) },
      ],
      check: '승인을 회수하고, 필요하면 새 지갑으로 옮겼다',
    },
  ];

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} focusable={false} accessibilityLabel="닫기" />
        <View style={[styles.sheet, { marginTop: insets.top + 8, maxHeight: sheetMax, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={styles.grabber} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: S.screenX }}>
            <View style={styles.sosBadge}>
              <Text style={{ fontSize: 11, fontWeight: '900', color: '#1A0505', letterSpacing: 0.5 }}>SOS</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[T.h2]}>골든타임 3분 긴급 대응</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>해킹·보이스피싱 의심 시 순서대로 따라 하세요 · 무료</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} focusable={false} accessibilityLabel="긴급 대응 닫기 X">
              <Icon name="close" size={18} color={C.textSub} />
            </Pressable>
          </View>

          {device ? (
            <Text style={{ fontSize: 10.5, color: C.textFaint, paddingHorizontal: S.screenX, marginTop: 8 }}>
              이 기기: 접근성 {device.accessibility.filter((a) => !a.system).length}개 · 원격제어 앱 {device.remoteApps.filter((a) => a.installed).length}개 · 출처 미상 설치 {device.installUnknown ? '허용' : '차단'}
            </Text>
          ) : null}

          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: S.screenX, paddingTop: 12, paddingBottom: 10 }} showsVerticalScrollIndicator={false}>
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
                  <Pressable onPress={() => toggle(s.check!)} focusable={false} accessibilityRole="checkbox" accessibilityState={{ checked: !!done[s.check!] }} accessibilityLabel={s.check} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10 }}>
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
                    <Text style={{ fontSize: 11.5, color: done[s.check!] ? C.text : C.textSub }}>{s.check}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}

            <View style={{ marginTop: 8, backgroundColor: 'rgba(239,68,68,0.10)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)', borderRadius: 12, padding: 12 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.redBright }}>시드구문을 입력했다면</Text>
              <Text style={{ fontSize: 11, lineHeight: 17, color: C.textSub, marginTop: 4 }}>
                앱이 시드구문·개인키를 요구하는 순간이 탈취 지점입니다. 이미 입력했다면 Revoke로는 부족합니다 — 새 지갑을 만들고 자산을 옮긴 뒤, 기존 지갑은 더 이상 쓰지 마세요.
              </Text>
            </View>

            <Btn label="긴급 대응 닫기" variant="outline" onPress={onClose} style={{ marginTop: 14 }} />
            <Text style={{ fontSize: 9.5, lineHeight: 14, color: C.textFaint, marginTop: 10, textAlign: 'center' }}>
              이 화면은 안내만 합니다. 전화·설정 이동은 사용자가 직접 누를 때만 실행되며, 앱이 대신 신고하거나 송금을 취소하지 않습니다.
            </Text>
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
