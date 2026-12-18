import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeInsets } from '../lib/insets';
import { C, S, T } from '../theme';
import { offers, purchasePro, type PlanId } from '../lib/pro';
import { useT } from '../lib/i18n';
import { yearlySavePct, useStore } from '../store';
import { Btn, Pill } from './UI';
import { Icon } from './Icon';
import type { Key } from '../lib/i18n';

const HEAD: Record<string, { kicker: Key; title: Key; body: Key }> = {
  wallet: { kicker: 'pro.kicker.wallet', title: 'pro.title.wallet', body: 'pro.body.wallet' },
  quota: { kicker: 'pro.kicker.quota', title: 'pro.title.quota', body: 'pro.body.quota' },
  watch: { kicker: 'pro.kicker.watch', title: 'pro.title.watch', body: 'pro.body.watch' },
  alerts: { kicker: 'pro.kicker.alerts', title: 'pro.title.alerts', body: 'pro.body.alerts' },
  pqc: { kicker: 'pro.kicker.pqc', title: 'pro.title.pqc', body: 'pro.body.pqc' },
  general: { kicker: 'pro.kicker.general', title: 'pro.title.general', body: 'pro.body.general' },
};

export function ProModal() {
  const { proModal, closePro, setPro, startTrial, trialAvailable, trialDays, lang, plan: savedPlan, setPlan: savePlan } = useStore();
  const t = useT();
  const insets = useSafeInsets();
  const { height: winH } = useWindowDimensions();
  const sheetMax = Math.max(260, winH - insets.top - 8);
  const [plan, setPlan] = useState<PlanId>(savedPlan ?? 'yearly');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = proModal != null;
  const head = HEAD[proModal ?? 'general'] ?? HEAD.general;
  const list = useMemo(() => offers(lang), [lang]);
  const selected = list.find((o) => o.plan === plan) ?? list[1];

  const buy = async () => {
    if (trialAvailable) {
      startTrial();
      closePro();
      return;
    }
    setBusy(true);
    setErr(null);
    const r = await purchasePro(plan);
    setBusy(false);
    if (r === 'purchased') {
      savePlan(plan);
      setPro(true);
      closePro();
    } else if (r === 'failed') {
      setErr(t('pro.failed'));
    }
  };

  const cta = trialAvailable
    ? t('pro.ctaTrial')
    : plan === 'lifetime'
      ? t('pro.ctaLifetime', { price: selected.label })
      : t('pro.ctaSubscribe', { price: selected.label });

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
              <Pill label={t(head.kicker)} tone="green" />
              <Text style={[T.h1, { marginTop: 12 }]}>{t(head.title)}</Text>
              <Text style={[T.bodySm, { marginTop: 8, lineHeight: 20 }]}>{t(head.body)}</Text>
              {trialAvailable ? (
                <View style={{ marginTop: 12, backgroundColor: C.greenBg, borderWidth: 1, borderColor: C.greenLine, borderRadius: 12, padding: 12 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: C.greenBright }}>{t('pro.trialHeadline')}</Text>
                  <Text style={{ fontSize: 11, lineHeight: 16, color: C.textSub, marginTop: 3 }}>{t('pro.trialBody')}</Text>
                </View>
              ) : trialDays > 0 ? (
                <View style={{ marginTop: 12 }}>
                  <Pill label={t('pro.trialActive', { n: trialDays })} tone="green" icon="crown" />
                </View>
              ) : null}
            </View>

            <View style={{ paddingHorizontal: S.screenX, gap: 8 }}>
              {list.map((o) => {
                const on = o.plan === plan;
                const name = o.plan === 'monthly' ? t('pro.planMonthly') : o.plan === 'yearly' ? t('pro.planYearly') : t('pro.planLifetime');
                const a11y =
                  o.plan === 'monthly' ? t('pro.selectMonthly') : o.plan === 'yearly' ? t('pro.selectYearly') : t('pro.selectLifetime');
                return (
                  <Pressable
                    key={o.plan}
                    onPress={() => setPlan(o.plan)}
                    focusable={false}
                    accessibilityLabel={a11y}
                    style={[styles.plan, { borderColor: on ? C.green : C.border, backgroundColor: on ? C.greenBg : C.surfaceAlt }]}
                  >
                    <View style={[styles.radio, on && { borderColor: C.green }]}>{on ? <View style={styles.radioDot} /> : null}</View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>{name}</Text>
                        {o.plan === 'yearly' ? <Pill label={t('pro.savePct', { n: yearlySavePct(lang) })} tone="green" /> : null}
                      </View>
                      <Text style={[T.meta, { marginTop: 4, fontSize: 11.5 }]} numberOfLines={2}>
                        {o.perks.join(' · ')}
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
                accessibilityLabel={t('pro.testToggle')}
                focusable={false}
              >
                <Text style={{ fontSize: 11, color: C.textFaint, textAlign: 'center' }}>{t('pro.testToggle')}</Text>
              </Pressable>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingTop: 4, paddingHorizontal: S.screenX }}>
              <Icon name="lock" size={11} color={C.textFaint} />
              <Text style={{ fontSize: 10, color: C.textFaint }}>{t('pro.billing')}</Text>
            </View>
            <Text style={styles.fine}>{t('pro.fine')}</Text>
          </ScrollView>

          <View style={{ paddingHorizontal: S.screenX, paddingTop: 10, gap: 8 }}>
            <Btn label={busy ? t('pro.busy') : cta} variant="green" onPress={buy} disabled={busy} icon="crown" />
            <Btn label={t('common.close')} variant="quiet" onPress={closePro} />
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
  fine: { fontSize: 9.5, color: C.textFaint, textAlign: 'center', paddingTop: 8, paddingHorizontal: S.screenX },
});
