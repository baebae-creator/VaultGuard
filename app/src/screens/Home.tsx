import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { C, LEVEL, S, T, levelLabel, levelOf } from '../theme';
import { Btn, Card, IconButton, LevelPill, Notice, Pill, ScoreBar, ScoreRing, SectionTitle } from '../components/UI';
import { Dot, MonoLine, Row, ScanButton } from '../components/Controls';
import { Icon, type IconName } from '../components/Icon';
import { BrandLockup } from '../components/Brand';
import { ReadOnlyBadge } from '../components/ReadOnlyBadge';
import { analyzeDevice, dangerCombos, deviceScanReal, openDeviceSetting, scanDevice } from '../lib/device';
import { approvalScoreOf, shortAddr, type WalletReport } from '../lib/goplus';
import { networkOf } from '../lib/networks';
import { isAddressReport, scanNetwork } from '../lib/multichain';
import { quantumHeadline } from '../lib/quantum';
import { DangerBanner, SosModal } from '../components/Emergency';
import { relTime } from '../lib/format';
import { useT } from '../lib/i18n';
import { useStore } from '../store';
import type { Route } from '../nav';
import type { RiskLevel } from '../theme';
import type { Key } from '../lib/i18n';

const STEPS: Key[] = ['home.step.accessibility', 'home.step.approvals', 'home.step.reputation', 'home.step.score'];

interface RiskItem {
  id: string;
  level: RiskLevel;
  title: string;
  detail: string;
  icon: IconName;
  onPress: () => void;
}

export function HomeScreen({ go }: { go: (r: Route) => void }) {
  const {
    device,
    lastWallet,
    lastQuantum,
    selected,
    wallets,
    history,
    pro,
    lang,
    openPro,
    setDevice,
    setLastWallet,
    logHistory,
    watch,
    consume,
    refund,
    scansLeft,
  } = useStore();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [sos, setSos] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 430);
    return () => clearInterval(timer);
  }, [busy]);

  const dev = useMemo(() => (device ? analyzeDevice(device, lang) : null), [device, lang]);
  const combo = useMemo(() => (device ? dangerCombos(device, lang) : null), [device, lang]);

  const approvalScore = useMemo(() => {
    if (!lastWallet) return null;
    return approvalScoreOf(lastWallet.findings, []);
  }, [lastWallet]);

  const phishScore = useMemo(() => {
    if (!lastWallet) return null;
    const flags = lastWallet.phishingFlags.length;
    return flags ? Math.max(15, 100 - flags * 25) : 100;
  }, [lastWallet]);

  const overall = useMemo(() => {
    if (!dev) return 0;
    if (approvalScore == null || phishScore == null) return dev.score;
    return Math.round(dev.score * 0.45 + approvalScore * 0.35 + phishScore * 0.2);
  }, [dev, approvalScore, phishScore]);

  const level = levelOf(overall);
  const riskItems = useMemo<RiskItem[]>(() => {
    const items: RiskItem[] = [];
    for (const f of dev?.findings ?? []) {
      items.push({
        id: f.id,
        level: f.level,
        title: f.title,
        detail: f.detail,
        icon: f.action === 'overlay' ? 'eye' : f.action === 'settings' || f.action === 'install' ? 'settings' : f.action === 'app' ? 'phone' : 'shieldAlert',
        onPress: () => go({ name: 'device' }),
      });
    }
    for (const f of lastWallet?.findings ?? []) {
      if (f.level === 'safe') continue;
      items.push({
        id: f.id,
        level: f.level,
        title: t('home.approvalItem', { token: f.tokenSymbol, spender: f.spenderName }),
        detail: f.reasons[0] ?? t('home.approvalDetail'),
        icon: 'wallet',
        onPress: () => go({ name: 'wallet' }),
      });
    }
    const order: Record<RiskLevel, number> = { danger: 0, warn: 1, safe: 2 };
    return items.sort((a, b) => order[a.level] - order[b.level]).slice(0, 4);
  }, [dev, lastWallet, go, t]);

  const runScan = async () => {
    if (busy) return;
    setBusy(true);
    setStep(0);
    setNotice(null);
    const started = Date.now();
    const target = selected ?? wallets[0] ?? null;
    const canWallet = !!target && (pro || scansLeft('wallet') > 0);
    if (target && canWallet) consume('wallet');
    const [d, w] = await Promise.all([
      scanDevice(lang),
      target && canWallet ? scanNetwork(target.chainId, target.address, lang) : Promise.resolve<null>(null),
    ]);
    if (target && !canWallet) {
      setNotice(t('home.noticeQuota'));
    }
    // 지갑 조회가 실패하면 직전 결과를 덮어쓰지 않고, 무료 횟수도 돌려준다.
    const walletOk = !!w && !w.error;
    if (w && !walletOk) {
      refund('wallet');
      setNotice(t('home.noticeWalletFailed', { error: w.error ?? '' }));
    }
    setDevice(d);
    const walletReport = w && !isAddressReport(w) && !w.error ? w : null;
    if (walletReport) setLastWallet(walletReport);
    const da = analyzeDevice(d, lang);
    const aScore = walletReport ? approvalScoreOf(walletReport.findings, []) : null;
    const pScore = walletReport ? (walletReport.phishingFlags.length ? Math.max(15, 100 - walletReport.phishingFlags.length * 25) : 100) : null;
    const total = aScore != null && pScore != null ? Math.round(da.score * 0.45 + aScore * 0.35 + pScore * 0.2) : da.score;
    logHistory({
      kind: 'device',
      title: t('home.historyTitle'),
      score: total,
      level: levelOf(total),
      note: walletReport
        ? t('home.historyNoteWallet', { device: da.score, wallet: walletReport.score })
        : t('home.historyNote', { device: da.score }),
    });
    const wait = Math.max(0, 1500 - (Date.now() - started));
    setTimeout(() => {
      setStep(STEPS.length);
      setBusy(false);
    }, wait);
  };

  const lastScan = Math.max(device?.scannedAt ?? 0, lastWallet?.scannedAt ?? 0) || null;
  const actionCount = riskItems.length;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 10 }} showsVerticalScrollIndicator={false}>
      {combo?.active ? (
        <View style={{ paddingTop: 4 }}>
          <DangerBanner
            combo={combo}
            onFix={() => {
              if (combo.keys.includes('accessibility')) openDeviceSetting('accessibility');
              else if (combo.keys.includes('unknown')) openDeviceSetting('settings');
              else go({ name: 'device' });
            }}
          />
        </View>
      ) : null}
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <BrandLockup size={26} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <IconButton
              name="bell"
              onPress={() => (pro ? go({ name: 'wallet', mode: 'watch' }) : openPro('alerts'))}
              accessibilityLabel={t('watch.kinds')}
            />
            <IconButton name="settings" onPress={() => go({ name: 'settings' })} accessibilityLabel={t('settings.title')} />
          </View>
        </View>

        <View style={{ marginTop: 14 }}>
          <ReadOnlyBadge />
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
          <Pill
            label={watch.enabled && pro ? t('home.monitorOn') : t('home.monitorOff')}
            tone={watch.enabled && pro ? 'green' : 'neutral'}
            icon={watch.enabled && pro ? 'activity' : 'clock'}
          />
          <Pill label={deviceScanReal() ? t('home.realDevice') : t('home.webPreview')} tone="outline" icon="scan" />
        </View>

        <Text style={[T.display, { marginTop: 14 }]}>{t('home.headline')}</Text>
        <Text style={[T.meta, { marginTop: 8, lineHeight: 18 }]}>{t('home.sub')}</Text>

        <Pressable onPress={() => setSos(true)} focusable={false} accessibilityLabel={t('home.sos')} style={styles.sosBtn}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: '#FEE2E2', letterSpacing: -0.2 }} numberOfLines={1}>
            {t('home.sos')}
          </Text>
          <Icon name="chevronRight" size={14} color="#FCA5A5" strokeWidth={2.4} />
        </Pressable>
      </View>

      {/* 종합 점수 */}
      <Card pad={0} style={{ marginHorizontal: S.screenX, marginTop: 18, overflow: 'hidden' }}>
        <View style={styles.heroGlow} pointerEvents="none" />
        <View style={{ padding: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[T.micro, { color: C.textSub }]}>{t('home.scoreKicker')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Icon name="clock" size={11} color={C.textFaint} />
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>
                {lastScan ? relTime(lastScan, lang) : t('fmt.neverScanned')}
              </Text>
            </View>
          </View>

          <View style={{ alignItems: 'center', marginTop: 8 }}>
            <ScoreRing score={overall} size={158} stroke={11} placeholder={!dev} />
            {dev ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Dot color={LEVEL[level].fg} />
                <Text style={{ fontSize: 12, color: C.textSub }}>
                  {actionCount > 0 ? t('home.actionsNeeded', { n: actionCount }) : t('home.noRisk')}
                </Text>
              </View>
            ) : (
              <Text style={{ fontSize: 12, color: C.textFaint, marginTop: 4 }}>{t('home.oneTap')}</Text>
            )}
          </View>

          <View style={{ flexDirection: 'row', gap: 16, marginTop: 18 }}>
            <ScoreBar
              label={t('home.barDevice')}
              score={dev?.score ?? 0}
              empty={!dev}
              hint={
                dev
                  ? t('home.barDeviceHint', { acc: device?.accessibility.length ?? 0, remote: dev.stats.installedRemote })
                  : t('home.notScanned')
              }
            />
            <ScoreBar
              label={t('home.barApprovals')}
              score={approvalScore ?? 0}
              empty={approvalScore == null}
              hint={approvalScore != null ? t('home.barApprovalsHint', { n: lastWallet?.total ?? 0 }) : t('home.noWallet')}
            />
            <ScoreBar
              label={t('home.barPhishing')}
              score={phishScore ?? 0}
              empty={phishScore == null}
              hint={
                phishScore != null
                  ? phishScore === 100
                    ? t('home.barPhishingHint')
                    : t('home.barPhishingFlag')
                  : t('home.noWallet')
              }
            />
          </View>

          <ScanButton
            label={busy ? t('link.scanBusy') : dev ? t('home.scanAgain') : t('home.scan')}
            sub={busy ? undefined : t('home.scanSub')}
            onPress={runScan}
            busy={busy}
            icon="scan"
          />

          {busy ? (
            <View style={{ marginTop: 14, gap: 8 }}>
              {STEPS.map((s, i) => {
                const done = step > i;
                const now = step === i;
                return (
                  <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: 8,
                        backgroundColor: done ? C.greenBg : now ? C.amberBg : C.surfaceAlt,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {done ? (
                        <Icon name="check" size={10} color={C.greenBright} strokeWidth={3} />
                      ) : (
                        <Dot color={now ? C.amberBright : C.textFaint} size={4} />
                      )}
                    </View>
                    <Text style={{ fontSize: 11.5, color: done ? C.textSub : now ? C.text : C.textFaint }}>{t(s)}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {notice && !busy ? (
            <View style={{ marginTop: 12 }}>
              <Notice icon="info" tone="amber" body={notice} />
            </View>
          ) : null}
        </View>
      </Card>

      {/* 조치 항목 */}
      {riskItems.length ? (
        <>
          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label={t('home.fixTitle')} right={t('home.fixAll')} onRight={() => go({ name: 'device' })} />
          </View>
          <View style={{ paddingHorizontal: S.screenX, gap: 8 }}>
            {riskItems.map((it) => (
              <Card key={it.id} tone={it.level} pad={13} onPress={it.onPress}>
                <Row
                  icon={it.icon}
                  title={it.title}
                  sub={it.detail}
                  tone={LEVEL[it.level].fg}
                  right={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <LevelPill level={it.level} size="xs" />
                      <Icon name="chevronRight" size={15} color={C.textFaint} />
                    </View>
                  }
                />
              </Card>
            ))}
          </View>
        </>
      ) : null}

      {/* 지갑 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle
          label={t('home.myWallet')}
          right={selected ? t('home.manageApprovals') : t('home.addWallet')}
          onRight={() => go({ name: 'wallet' })}
        />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        {selected ? (
          <Card onPress={() => go({ name: 'wallet' })} pad={15}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <View style={styles.walletMark}>
                <Icon name="wallet" size={18} color={C.greenBright} strokeWidth={1.9} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }} numberOfLines={1}>
                    {wallets.find((w) => w.address === selected.address)?.label ?? t('home.walletFallback')}
                  </Text>
                  <Pill label={networkOf(selected.chainId).ticker} tone="outline" size="xs" />
                </View>
                <MonoLine text={shortAddr(selected.address, 6)} size={11} />
              </View>
              {lastWallet && lastWallet.address.toLowerCase() === selected.address.toLowerCase() ? (
                <View style={{ alignItems: 'flex-end', gap: 3 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: LEVEL[lastWallet.level].fg, fontVariant: ['tabular-nums'] }}>
                    {t('home.scorePts', { n: lastWallet.score })}
                  </Text>
                  <Text style={{ fontSize: 10, color: C.textFaint }}>{t('home.approvalsShort', { n: lastWallet.total })}</Text>
                </View>
              ) : (
                <Btn label={t('home.scanSmall')} small variant="outline" onPress={() => go({ name: 'wallet' })} />
              )}
            </View>
            {lastWallet && lastWallet.findings.length ? (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
                {lastWallet.dangerCount ? <Pill label={t('home.countHighRisk', { n: lastWallet.dangerCount })} tone="red" size="xs" /> : null}
                {lastWallet.warnCount ? <Pill label={t('home.countWarn', { n: lastWallet.warnCount })} tone="amber" size="xs" /> : null}
                <Pill label={t('home.countSafe', { n: lastWallet.safeCount })} tone="green" size="xs" />
              </View>
            ) : null}
          </Card>
        ) : (
          <Card pad={15} onPress={() => go({ name: 'wallet' })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={styles.walletMark}>
                <Icon name="plus" size={18} color={C.textSub} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }}>{t('home.addWalletTitle')}</Text>
                <Text style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>{t('home.addWalletBody')}</Text>
              </View>
              <Icon name="chevronRight" size={16} color={C.textFaint} />
            </View>
          </Card>
        )}
      </View>

      {/* 양자 내성 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('home.quantumTitle')} right={t('q.open')} onRight={() => go({ name: 'wallet', mode: 'quantum' })} />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={15} onPress={() => go({ name: 'wallet', mode: 'quantum' })}>
          <Row
            icon="shield"
            title={t('home.quantumTitle')}
            sub={
              lastQuantum && lastQuantum.verdict
                ? `${networkOf(lastQuantum.netId).ticker} · ${quantumHeadline(lastQuantum, lang)}`
                : t('home.quantumBody')
            }
            tone={lastQuantum?.verdict ? LEVEL[lastQuantum.verdict.level].fg : C.textSub}
            right={
              lastQuantum?.verdict?.score != null ? (
                <View style={{ alignItems: 'flex-end', gap: 3 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: LEVEL[lastQuantum.verdict.level].fg, fontVariant: ['tabular-nums'] }}>
                    {lastQuantum.verdict.score}
                  </Text>
                  <LevelPill level={lastQuantum.verdict.level} size="xs" />
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('home.quantumNone')}</Text>
                  <Icon name="chevronRight" size={15} color={C.textFaint} />
                </View>
              )
            }
          />
        </Card>
      </View>

      {/* 빠른 점검 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('home.quickTitle')} />
      </View>
      <View style={{ paddingHorizontal: S.screenX, flexDirection: 'row', gap: 8 }}>
        <QuickCard icon="link" label={t('home.quickLink')} meta={t('home.quickLinkMeta')} onPress={() => go({ name: 'protect', mode: 'link' })} />
        <QuickCard icon="copy" label={t('home.quickAddress')} meta={t('home.quickAddressMeta')} onPress={() => go({ name: 'wallet', mode: 'compare' })} />
        <QuickCard icon="mail" label={t('home.quickEmail')} meta={t('home.quickEmailMeta')} onPress={() => go({ name: 'protect', mode: 'email' })} />
      </View>

      {/* 기록 */}
      {history.length ? (
        <>
          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label={t('home.recentTitle')} right={t('home.recentAll')} onRight={() => go({ name: 'settings' })} />
          </View>
          <View style={{ paddingHorizontal: S.screenX }}>
            <Card pad={4}>
              {history.slice(0, 3).map((h, i) => (
                <View key={h.id}>
                  {i ? <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 12 }} /> : null}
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
                    right={
                      <Text style={{ fontSize: 13, fontWeight: '700', color: LEVEL[h.level].fg, fontVariant: ['tabular-nums'] }}>
                        {h.score}
                      </Text>
                    }
                  />
                </View>
              ))}
            </Card>
          </View>
        </>
      ) : null}

      <View style={{ paddingHorizontal: S.screenX, marginTop: 18, gap: 8 }}>
        <Notice icon="lock" title={t('home.neverAskTitle')} body={t('home.neverAskBody')} />
        {!wallets.length ? <Notice icon="info" tone="amber" body={t('home.addPrompt')} /> : null}
      </View>

      <Text style={styles.disclaimer}>{t('home.disclaimer')}</Text>

      <SosModal visible={sos} onClose={() => setSos(false)} device={device} />
    </ScrollView>
  );
}

function QuickCard({ icon, label, meta, onPress }: { icon: IconName; label: string; meta: string; onPress: () => void }) {
  return (
    <Card pad={12} onPress={onPress} style={{ flex: 1 }}>
      <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: C.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={15} color={C.greenBright} strokeWidth={1.9} />
      </View>
      <Text style={{ fontSize: 12, fontWeight: '700', color: C.text, marginTop: 10 }} numberOfLines={1}>
        {label}
      </Text>
      <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 2 }} numberOfLines={1}>
        {meta}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: S.screenX, paddingTop: 14 },
  heroGlow: {
    position: 'absolute',
    top: -140,
    left: -60,
    right: -60,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(16,185,129,0.05)',
  },
  walletMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 14,
    backgroundColor: 'rgba(127,29,29,0.5)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.45)',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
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
