import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeInsets } from '../lib/insets';
import { C, S, T } from '../theme';
import { OFFERS, purchasePro, type PlanId } from '../lib/pro';
import { PLANS, YEARLY_SAVE_PCT, useStore } from '../store';
import { Btn, Pill } from './UI';
import { Icon } from './Icon';

const HEADLINE: Record<string, { kicker: string; title: string; body: string }> = {
  wallet: {
    kicker: '무료 지갑 1개',
    title: '두 번째 지갑부터는 Pro입니다',
    body: '무료 버전은 지갑 한 개만 저장해 승인을 검사합니다. Pro는 여러 지갑을 번갈아 보며 실시간으로 감시합니다.',
  },
  quota: {
    kicker: '오늘 무료 횟수 사용 완료',
    title: '스캔 한도를 다 썼습니다',
    body: '무료 버전은 지갑 승인 하루 2회, 링크 3회, 이메일 1회입니다. Pro는 횟수 제한 없이 검사합니다.',
  },
  watch: {
    kicker: '실시간 감시',
    title: '지갑 감시·푸시는 Pro 기능입니다',
    body: '새 승인, 무제한 승인, 악성 컨트랙트 승인이 생기면 서버가 주기적으로 확인해 폰으로 알려 드립니다.',
  },
  alerts: {
    kicker: '위험 알림',
    title: '기기·지갑 위험 알림은 Pro입니다',
    body: '접근성 권한이 새로 켜지거나, 위험한 승인이 생기면 바로 알림을 받습니다.',
  },
  general: {
    kicker: 'VaultGuard Pro',
    title: '지갑과 폰을 한 번에 지키기',
    body: '무제한 승인 스캔, 다중 지갑, 실시간 감시 푸시, 링크·이메일 점검 무제한.',
  },
};

export function ProModal() {
  const { proModal, closePro, setPro } = useStore();
  const insets = useSafeInsets();
  const { height: winH } = useWindowDimensions();
  const sheetMax = Math.max(260, winH - insets.top - 8);
  const [plan, setPlan] = useState<PlanId>('yearly');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = proModal != null;
  const head = HEADLINE[proModal ?? 'general'] ?? HEADLINE.general;

  const buy = async () => {
    setBusy(true);
    setErr(null);
    const r = await purchasePro(plan);
    setBusy(false);
    if (r === 'purchased') {
      setPro(true);
      closePro();
    } else if (r === 'failed') {
      setErr('결제가 완료되지 않았습니다. 스토어 빌드에서는 실제 인앱결제로 연결됩니다.');
    }
  };

  return (
    <Modal transparent visible={open} animationType="fade" onRequestClose={closePro}>
      <View style={styles.backdrop}>
        <View
          style={[styles.sheet, { marginTop: insets.top + 8, maxHeight: sheetMax, paddingBottom: 12 + insets.bottom }]}
          nativeID="vg-pro-sheet"
        >
          <View style={styles.grabber} />
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
            <View style={styles.head}>
              <Pill label={head.kicker} tone="green" />
              <Text style={[T.h1, { marginTop: 12 }]}>{head.title}</Text>
              <Text style={[T.bodySm, { marginTop: 8, lineHeight: 20 }]}>{head.body}</Text>
            </View>

            <View style={{ paddingHorizontal: S.screenX, gap: 8 }}>
              {OFFERS.map((o) => {
                const on = o.plan === plan;
                return (
                  <Pressable
                    key={o.plan}
                    onPress={() => setPlan(o.plan)}
                    focusable={false}
                    accessibilityLabel={o.plan === 'monthly' ? '월 구독 선택' : '연 구독 선택'}
                    style={[
                      styles.plan,
                      { borderColor: on ? C.green : C.border, backgroundColor: on ? C.greenBg : C.surfaceAlt },
                    ]}
                  >
                    <View style={[styles.radio, on && { borderColor: C.green }]}>
                      {on ? <View style={styles.radioDot} /> : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>
                          {o.plan === 'monthly' ? '월 구독' : '연 구독'}
                        </Text>
                        {o.plan === 'yearly' ? <Pill label={`${YEARLY_SAVE_PCT}% 할인`} tone="green" /> : null}
                      </View>
                      <Text style={[T.meta, { marginTop: 4, fontSize: 11.5 }]} numberOfLines={1}>
                        {o.perks.slice(0, 2).join(' · ')}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: C.text, fontVariant: ['tabular-nums'] }}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {__DEV__ ? (
              <Pressable
                onPress={() => {
                  setPro(true);
                  closePro();
                }}
                style={{ padding: 12, alignItems: 'center' }}
                accessibilityLabel="테스트용 Pro 전환"
                focusable={false}
              >
                <Text style={{ fontSize: 11, color: C.textFaint }}>테스트용: 결제 없이 이 기기만 Pro로 전환</Text>
              </Pressable>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingTop: 4 }}>
              <Icon name="lock" size={11} color={C.textFaint} />
              <Text style={{ fontSize: 10, color: C.textFaint }}>스토어 계정에 청구 · 해지 전까지 자동 갱신</Text>
            </View>
            <Text style={styles.fine}>보안 정보 제공 서비스이며, 자산 손실을 보상하지 않습니다.</Text>
          </ScrollView>

          <View style={{ paddingHorizontal: S.screenX, paddingTop: 10, gap: 8 }}>
            <Btn
              label={busy ? '결제 중…' : `${PLANS[plan].label}으로 구독`}
              variant="green"
              onPress={buy}
              disabled={busy}
              icon="crown"
            />
            <Btn label="닫기" variant="quiet" onPress={closePro} />
          </View>
          {err ? <Text style={{ fontSize: 11.5, color: C.redBright, paddingHorizontal: S.screenX, paddingTop: 8 }}>{err}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: C.border,
    maxHeight: '100%',
  },
  grabber: { width: 38, height: 4, borderRadius: 2, backgroundColor: C.surfaceHi, alignSelf: 'center', marginTop: 10 },
  head: { paddingHorizontal: S.screenX, paddingTop: 14, paddingBottom: 18 },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: S.radiusSm,
    paddingHorizontal: 14,
    paddingVertical: 13,
    outlineWidth: 0,
  } as object,
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: C.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.green },
  fine: { fontSize: 9.5, color: C.textFaint, textAlign: 'center', paddingTop: 8 },
});
