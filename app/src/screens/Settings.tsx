import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FONT, C, LEVEL, S, T } from '../theme';
import { Btn, Card, Divider, IconButton, Notice, Pill, SectionTitle } from '../components/UI';
import { Row, Toggle } from '../components/Controls';
import { Icon } from '../components/Icon';
import { LanguageToggle } from '../components/LanguageToggle';
import { planPerMonth, planPrice, yearlySavePct, useStore } from '../store';
import { useT } from '../lib/i18n';
import { chainName, shortAddr } from '../lib/goplus';
import { relTime } from '../lib/format';
import { permissionGranted, pushBackendConfigured } from '../lib/push';
import { leaksConfigured } from '../lib/leaks';

export function SettingsScreen({ back }: { back: () => void }) {
  const {
    pro,
    trialDays,
    plan,
    lang,
    setLang,
    wallets,
    selected,
    removeWallet,
    history,
    clearHistory,
    alerts,
    setAlerts,
    watch,
    setWatchEnabled,
    openPro,
    pushLabel,
    enablePush,
    resetAll,
    resetPro,
  } = useStore();
  const t = useT();
  const [perm, setPerm] = useState<boolean | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    permissionGranted().then(setPerm);
  }, []);

  const savePct = yearlySavePct(lang);
  const perMonth = planPerMonth(lang, 'yearly');

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconButton name="arrowLeft" onPress={back} accessibilityLabel={t('settings.back')} />
          <Text style={[T.h1]}>{t('settings.title')}</Text>
        </View>
      </View>

      {/* 언어 — 1탭 전환 */}
      <View style={{ paddingHorizontal: S.screenX, marginTop: 14 }}>
        <Text style={[T.micro, { marginBottom: 8 }]}>{t('settings.langTitle')}</Text>
        <LanguageToggle value={lang} onChange={setLang} />
        <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 7 }}>{t('settings.langNote')}</Text>
      </View>

      {/* Pro */}
      <View style={{ paddingHorizontal: S.screenX, marginTop: 16 }}>
        <Card pad={17} style={{ borderColor: pro ? C.greenLine : C.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Icon name="crown" size={17} color={C.amberBright} />
              <Text style={{ fontFamily: FONT.tech, fontSize: 12, letterSpacing: 1.4, color: C.amberBright }}>{t('settings.pro')}</Text>
            </View>
            <Pill label={pro ? t('settings.active') : t('settings.freePlan')} tone={pro ? 'green' : 'neutral'} />
          </View>
          <Text style={[T.h2, { marginTop: 10 }]}>{pro ? t('settings.proOn') : t('settings.proPitch')}</Text>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 6 }}>
            {pro ? t('settings.proBody') : t('settings.freeBody')}
          </Text>
          {pro && trialDays > 0 ? (
            <View style={{ marginTop: 10 }}>
              <Pill label={t('pro.trialActive', { n: trialDays })} tone="green" />
            </View>
          ) : null}

          {!pro ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                <PriceCard
                  title={t('settings.planMonthly')}
                  price={planPrice(lang, 'monthly')}
                  sub={t('settings.cancelAnytime')}
                />
                <PriceCard
                  title={t('settings.planYearly')}
                  price={planPrice(lang, 'yearly')}
                  sub={t('settings.savePct', { n: savePct, per: perMonth })}
                  savePct={savePct}
                  highlight
                />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                <Text style={{ fontSize: 10.5, color: C.textFaint }}>
                  {t('pro.planLifetime')} · {planPrice(lang, 'lifetime')}
                </Text>
                {plan ? <Text style={{ fontSize: 10.5, color: C.textFaint }}>{plan === 'lifetime' ? t('pro.planLifetime') : plan === 'yearly' ? t('pro.planYearly') : t('pro.planMonthly')}</Text> : null}
              </View>
              <Btn label={t('settings.seePro')} variant="green" icon="crown" onPress={() => openPro('general')} style={{ marginTop: 12 }} />
            </>
          ) : __DEV__ ? (
            <Btn
              label={t('settings.resetToFree')}
              small
              variant="quiet"
              onPress={() => {
                resetPro();
              }}
              style={{ marginTop: 12, alignSelf: 'flex-start' }}
            />
          ) : null}
        </Card>
      </View>

      {/* 알림 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('settings.alertsSection')} />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          <View style={{ paddingHorizontal: 14, paddingVertical: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: C.text }}>{t('settings.walletWatch')}</Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>
                  {watch.enabled ? t('settings.everyMin', { n: watch.intervalMin }) : t('settings.off')} · {pushLabel}
                </Text>
              </View>
              <Toggle
                value={watch.enabled && pro}
                onChange={(v) => {
                  if (!pro) {
                    openPro('watch');
                    return;
                  }
                  setWatchEnabled(v);
                  if (v) void enablePush();
                }}
                label={t('settings.walletWatch')}
              />
            </View>
          </View>
          <Divider style={{ marginHorizontal: 14 }} />
          <ToggleRow label={t('settings.approvalChanges')} sub={t('settings.approvalChangesSub')} value={alerts.approval} onChange={(v) => setAlerts('approval', v)} />
          <Divider style={{ marginHorizontal: 14 }} />
          <ToggleRow
            label={t('settings.deviceChanges')}
            sub={t('settings.deviceChangesSub')}
            value={alerts.accessibility}
            onChange={(v) => setAlerts('accessibility', v)}
          />
          <Divider style={{ marginHorizontal: 14 }} />
          <ToggleRow
            label={t('settings.phishingChanges')}
            sub={t('settings.phishingChangesSub')}
            value={alerts.phishing}
            onChange={(v) => setAlerts('phishing', v)}
          />
          {!perm ? (
            <>
              <Divider style={{ marginHorizontal: 14 }} />
              <View style={{ padding: 12 }}>
                <Btn label={t('settings.allowNotif')} small variant="outline" icon="bell" onPress={() => enablePush()} />
              </View>
            </>
          ) : null}
        </Card>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>
          {pushBackendConfigured() ? t('settings.serverWorker') : t('settings.serverOffline')}
        </Text>
      </View>

      {/* 지갑 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('settings.walletsSection', { n: wallets.length })} />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          {wallets.length ? (
            wallets.map((w, i) => (
              <View key={`${w.chainId}-${w.address}`}>
                {i ? <Divider style={{ marginHorizontal: 14 }} /> : null}
                <Row
                  icon="wallet"
                  title={`${w.label} · ${chainName(w.chainId, lang)}`}
                  sub={`${shortAddr(w.address, 8)} · ${t('fmt.added', { time: relTime(w.addedAt, lang) })}`}
                  right={
                    <Btn
                      label={t('common.delete')}
                      small
                      variant="quiet"
                      onPress={() => removeWallet(w.address, w.chainId)}
                      style={{ minHeight: 26, paddingHorizontal: 8 }}
                    />
                  }
                />
              </View>
            ))
          ) : (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>{t('settings.noWallets')}</Text>
            </View>
          )}
        </Card>
        {selected ? (
          <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 6 }}>
            {t('settings.homeUses', {
              label: wallets.find((w) => w.address === selected.address)?.label ?? t('home.walletFallback'),
            })}
          </Text>
        ) : null}
      </View>

      {/* 기록 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle
          label={t('settings.historySection')}
          right={history.length ? t('settings.clearAll') : undefined}
          onRight={() => setConfirmClear(true)}
        />
      </View>
      {confirmClear ? (
        <View style={{ paddingHorizontal: S.screenX, marginBottom: 8 }}>
          <Card pad={12} tone="danger">
            <Text style={{ fontSize: 11.5, color: C.textSub, marginBottom: 8 }}>{t('settings.clearAsk')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label={t('common.cancel')} small variant="outline" onPress={() => setConfirmClear(false)} style={{ flex: 1 }} />
              <Btn
                label={t('common.delete')}
                small
                variant="danger"
                onPress={() => {
                  clearHistory();
                  setConfirmClear(false);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        </View>
      ) : null}
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          {history.length ? (
            history.slice(0, 8).map((h, i) => (
              <View key={h.id}>
                {i ? <Divider style={{ marginHorizontal: 14 }} /> : null}
                <Row
                  icon={
                    h.kind === 'wallet'
                      ? 'wallet'
                      : h.kind === 'link'
                        ? 'link'
                        : h.kind === 'email'
                          ? 'mail'
                          : h.kind === 'address'
                            ? 'copy'
                            : 'shield'
                  }
                  title={h.title}
                  sub={`${relTime(h.at, lang)}${h.note ? ` · ${h.note}` : ''}`}
                  right={<Text style={{ fontSize: 13, fontWeight: '700', color: LEVEL[h.level].fg, fontVariant: ['tabular-nums'] }}>{h.score}</Text>}
                />
              </View>
            ))
          ) : (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>{t('settings.noHistory')}</Text>
            </View>
          )}
        </Card>
      </View>

      {/* 데이터 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('settings.dataSection')} />
      </View>
      <View style={{ paddingHorizontal: S.screenX, gap: 8 }}>
        <Card pad={15}>
          <DataRow label={t('settings.dataApprovals')} value="GoPlus Security" />
          <DataRow label={t('settings.dataDomain')} value="RDAP (rdap.org)" />
          <DataRow label={t('settings.dataMail')} value="Cloudflare DNS (DoH)" />
          <DataRow label={t('settings.dataDevice')} value={t('settings.dataDeviceValue')} />
          <DataRow
            label={t('settings.dataLeaks')}
            value={leaksConfigured() ? t('settings.dataLeaksOn') : t('settings.dataLeaksOff')}
          />
          <DataRow label={t('settings.dataStored')} value={t('settings.dataStoredValue')} />
          <DataRow label={t('settings.dataKeys')} value={t('settings.dataKeysValue')} good />
          <DataRow label={t('settings.dataVersion')} value={t('settings.version')} last />
        </Card>

        <Notice icon="lock" title={t('settings.principlesTitle')} body={t('settings.principlesBody')} />
      </View>

      {/* 초기화 */}
      <View style={{ paddingHorizontal: S.screenX, marginTop: 16 }}>
        {confirmReset ? (
          <Card pad={14} tone="danger">
            <Text style={{ fontSize: 12, color: C.textSub, marginBottom: 10 }}>{t('settings.eraseBody')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label={t('common.cancel')} small variant="outline" onPress={() => setConfirmReset(false)} style={{ flex: 1 }} />
              <Btn
                label={t('settings.eraseConfirm')}
                small
                variant="danger"
                onPress={() => {
                  resetAll();
                  setConfirmReset(false);
                }}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        ) : (
          <Btn label={t('settings.eraseAll')} variant="quiet" icon="trash" onPress={() => setConfirmReset(true)} />
        )}
      </View>

      <Text style={styles.footer}>{t('settings.footer')}</Text>
    </ScrollView>
  );
}

function ToggleRow({
  label,
  sub,
  value,
  onChange,
}: {
  label: string;
  sub: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>{label}</Text>
        <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>{sub}</Text>
      </View>
      <Toggle value={value} onChange={onChange} label={label} />
    </View>
  );
}

function PriceCard({
  title,
  price,
  sub,
  savePct,
  highlight,
}: {
  title: string;
  price: string;
  sub: string;
  savePct?: number;
  highlight?: boolean;
}) {
  const t = useT();
  return (
    <View
      style={{
        flex: 1,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: highlight ? C.greenLine : C.border,
        backgroundColor: highlight ? C.greenBg : C.surfaceAlt,
        padding: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Text style={{ fontSize: 12, fontWeight: '700', color: C.text }}>{title}</Text>
        {highlight && savePct != null ? <Pill label={t('pro.savePct', { n: savePct })} tone="green" size="xs" /> : null}
      </View>
      <Text style={{ fontSize: 14, fontWeight: '800', color: highlight ? C.greenBright : C.text, marginTop: 6 }}>{price}</Text>
      <Text style={{ fontSize: 9.5, color: C.textFaint, marginTop: 3 }} numberOfLines={1}>
        {sub}
      </Text>
    </View>
  );
}

function DataRow({ label, value, good, last }: { label: string; value: string; good?: boolean; last?: boolean }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 12,
        paddingVertical: 7,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: C.border,
      }}
    >
      <Text style={{ fontSize: 11.5, color: C.textSub, flexShrink: 1 }}>{label}</Text>
      <Text style={{ fontSize: 11.5, color: good ? C.greenBright : C.text, flexShrink: 1, textAlign: 'right' }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: S.screenX, paddingTop: 14 },
  footer: {
    fontSize: 10,
    lineHeight: 15,
    color: C.textFaint,
    paddingHorizontal: S.screenX,
    paddingTop: 20,
  },
});
