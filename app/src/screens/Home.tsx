import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T, levelOf } from '../theme';
import { Btn, Card, IconButton, LevelPill, Notice, Pill, ScoreBar, ScoreRing, SectionTitle } from '../components/UI';
import { Dot, MonoLine, Row, ScanButton } from '../components/Controls';
import { Icon, type IconName } from '../components/Icon';
import { BrandLockup } from '../components/Brand';
import { analyzeDevice, dangerCombos, deviceScanReal, openDeviceSetting, scanDevice } from '../lib/device';
import { approvalScoreOf, shortAddr, type WalletReport } from '../lib/goplus';
import { networkOf } from '../lib/networks';
import { isAddressReport, scanNetwork } from '../lib/multichain';
import { DangerBanner, SosModal } from '../components/Emergency';
import { relTime } from '../lib/format';
import { useStore } from '../store';
import type { Route } from '../nav';
import type { RiskLevel } from '../theme';

const STEPS = ['접근성·원격제어 앱 확인', '지갑 승인 목록 조회', '주소 평판(피싱) 조회', '점수 계산'];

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
    selected,
    wallets,
    history,
    pro,
    openPro,
    setDevice,
    setLastWallet,
    logHistory,
    watch,
    consume,
    refund,
    scansLeft,
  } = useStore();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [sos, setSos] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 430);
    return () => clearInterval(t);
  }, [busy]);

  const dev = useMemo(() => (device ? analyzeDevice(device) : null), [device]);
  const combo = useMemo(() => (device ? dangerCombos(device) : null), [device]);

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
        title: `${f.tokenSymbol} 승인 — ${f.spenderName}`,
        detail: f.reasons[0] ?? '승인 내용을 확인하세요.',
        icon: 'wallet',
        onPress: () => go({ name: 'wallet' }),
      });
    }
    const order: Record<RiskLevel, number> = { danger: 0, warn: 1, safe: 2 };
    return items.sort((a, b) => order[a.level] - order[b.level]).slice(0, 4);
  }, [dev, lastWallet, go]);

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
      scanDevice(),
      target && canWallet ? scanNetwork(target.chainId, target.address) : Promise.resolve<null>(null),
    ]);
    if (target && !canWallet) {
      setNotice('오늘 무료 지갑 스캔을 다 사용해 기기만 진단했습니다. Pro는 무제한입니다.');
    }
    // 지갑 조회가 실패하면 직전 결과를 덮어쓰지 않고, 무료 횟수도 돌려준다.
    const walletOk = !!w && !w.error;
    if (w && !walletOk) {
      refund('wallet');
      setNotice(`지갑 조회 실패(${w.error}) — 기기만 진단했고 무료 횟수는 차감하지 않았습니다.`);
    }
    setDevice(d);
    const walletReport = w && !isAddressReport(w) && !w.error ? w : null;
    if (walletReport) setLastWallet(walletReport);
    const da = analyzeDevice(d);
    const aScore = walletReport ? approvalScoreOf(walletReport.findings, []) : null;
    const pScore = walletReport ? (walletReport.phishingFlags.length ? Math.max(15, 100 - walletReport.phishingFlags.length * 25) : 100) : null;
    const total = aScore != null && pScore != null ? Math.round(da.score * 0.45 + aScore * 0.35 + pScore * 0.2) : da.score;
    logHistory({
      kind: 'device',
      title: '10초 통합 진단',
      score: total,
      level: levelOf(total),
      note: `기기 ${da.score}${walletReport ? ` · 지갑 ${walletReport.score}` : ''}`,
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
              accessibilityLabel="실시간 감시 알림"
            />
            <IconButton name="settings" onPress={() => go({ name: 'settings' })} accessibilityLabel="설정" />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, flexWrap: 'wrap' }}>
          <Pill
            label={watch.enabled && pro ? '실시간 감시 ON' : '실시간 감시 OFF'}
            tone={watch.enabled && pro ? 'green' : 'neutral'}
            icon={watch.enabled && pro ? 'activity' : 'clock'}
          />
          <Pill label="읽기 전용" tone="outline" icon="lock" />
          <Pill label={deviceScanReal() ? '실기기 점검' : '웹 미리보기'} tone="outline" icon="scan" />
        </View>

        <Text style={[T.display, { marginTop: 14 }]}>
          내 폰과 지갑,{'\n'}지금 안전한가요?
        </Text>
        <Text style={[T.meta, { marginTop: 8, lineHeight: 18 }]}>
          10초 진단 한 번으로 접근성 권한·원격제어 앱·지갑 승인·피싱 노출을 함께 확인합니다.
        </Text>

        <Pressable onPress={() => setSos(true)} focusable={false} accessibilityLabel="해킹·피싱 의심 시 긴급 대응" style={styles.sosBtn}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: '#FEE2E2', letterSpacing: -0.2 }}>🚨 해킹·피싱 의심 시 긴급 대응</Text>
          <Icon name="chevronRight" size={14} color="#FCA5A5" strokeWidth={2.4} />
        </Pressable>
      </View>

      {/* 종합 점수 */}
      <Card pad={0} style={{ marginHorizontal: S.screenX, marginTop: 18, overflow: 'hidden' }}>
        <View style={styles.heroGlow} pointerEvents="none" />
        <View style={{ padding: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[T.micro, { color: C.textSub }]}>종합 보안 점수</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Icon name="clock" size={11} color={C.textFaint} />
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{lastScan ? relTime(lastScan) : '아직 진단 전'}</Text>
            </View>
          </View>

          <View style={{ alignItems: 'center', marginTop: 8 }}>
            <ScoreRing score={overall} size={158} stroke={11} placeholder={!dev} />
            {dev ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Dot color={LEVEL[level].fg} />
                <Text style={{ fontSize: 12, color: C.textSub }}>
                  {actionCount > 0 ? `조치가 필요한 항목 ${actionCount}개` : '발견된 위험 항목이 없습니다'}
                </Text>
              </View>
            ) : (
              <Text style={{ fontSize: 12, color: C.textFaint, marginTop: 4 }}>버튼 한 번이면 끝납니다</Text>
            )}
          </View>

          <View style={{ flexDirection: 'row', gap: 16, marginTop: 18 }}>
            <ScoreBar
              label="기기"
              score={dev?.score ?? 0}
              empty={!dev}
              hint={dev ? `접근성 ${device?.accessibility.length ?? 0} · 원격 ${dev.stats.installedRemote}` : '진단 전'}
            />
            <ScoreBar
              label="지갑 승인"
              score={approvalScore ?? 0}
              empty={approvalScore == null}
              hint={approvalScore != null ? `승인 ${lastWallet?.total ?? 0}건` : '지갑 미등록'}
            />
            <ScoreBar
              label="피싱 노출"
              score={phishScore ?? 0}
              empty={phishScore == null}
              hint={phishScore != null ? (phishScore === 100 ? '이력 없음' : '주의 주소') : '지갑 미등록'}
            />
          </View>

          <ScanButton
            label={busy ? '진단 중…' : dev ? '다시 10초 진단' : '10초 보안 진단'}
            sub={busy ? undefined : '기기 + 지갑 승인 + 피싱 평판'}
            onPress={runScan}
            busy={busy}
            icon="scan"
          />

          {busy ? (
            <View style={{ marginTop: 14, gap: 8 }}>              {STEPS.map((s, i) => {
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
                    <Text style={{ fontSize: 11.5, color: done ? C.textSub : now ? C.text : C.textFaint }}>{s}</Text>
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
            <SectionTitle label="지금 조치할 것" right="전체 보기" onRight={() => go({ name: 'device' })} />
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
        <SectionTitle label="내 지갑" right={selected ? '승인 관리' : '지갑 추가'} onRight={() => go({ name: 'wallet' })} />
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
                  <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }}>
                    {wallets.find((w) => w.address === selected.address)?.label ?? '내 지갑'}
                  </Text>
                  <Pill label={networkOf(selected.chainId).ticker} tone="outline" size="xs" />
                </View>
                <MonoLine text={shortAddr(selected.address, 6)} size={11} />
              </View>
              {lastWallet && lastWallet.address.toLowerCase() === selected.address.toLowerCase() ? (
                <View style={{ alignItems: 'flex-end', gap: 3 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: LEVEL[lastWallet.level].fg, fontVariant: ['tabular-nums'] }}>
                    {lastWallet.score}점
                  </Text>
                  <Text style={{ fontSize: 10, color: C.textFaint }}>승인 {lastWallet.total}건</Text>
                </View>
              ) : (
                <Btn label="스캔" small variant="outline" onPress={() => go({ name: 'wallet' })} />
              )}
            </View>
            {lastWallet && lastWallet.findings.length ? (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
                {lastWallet.dangerCount ? <Pill label={`위험 ${lastWallet.dangerCount}`} tone="red" size="xs" /> : null}
                {lastWallet.warnCount ? <Pill label={`주의 ${lastWallet.warnCount}`} tone="amber" size="xs" /> : null}
                <Pill label={`안전 ${lastWallet.safeCount}`} tone="green" size="xs" />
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
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }}>지갑 주소를 등록하세요</Text>
                <Text style={{ fontSize: 11, color: C.textFaint, marginTop: 2 }}>
                  개인키·시드구문 없이 주소만으로 승인을 검사합니다
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={C.textFaint} />
            </View>
          </Card>
        )}
      </View>

      {/* 빠른 점검 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label="바로 검사하기" />
      </View>
      <View style={{ paddingHorizontal: S.screenX, flexDirection: 'row', gap: 8 }}>
        <QuickCard icon="link" label="스미싱 링크" meta="문자·URL" onPress={() => go({ name: 'protect', mode: 'link' })} />
        <QuickCard icon="copy" label="송금 주소" meta="바꿔치기" onPress={() => go({ name: 'wallet', mode: 'compare' })} />
        <QuickCard icon="mail" label="이메일·2FA" meta="유출 점검" onPress={() => go({ name: 'protect', mode: 'email' })} />
      </View>

      {/* 기록 */}
      {history.length ? (
        <>
          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label="최근 진단" right="전체" onRight={() => go({ name: 'settings' })} />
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
                    sub={`${relTime(h.at)}${h.note ? ` · ${h.note}` : ''}`}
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
        <Notice
          icon="lock"
          title="개인키·시드구문은 절대 요구하지 않습니다"
          body="이 앱은 공개 지갑 주소만 조회합니다. 권한 회수(Revoke)도 앱 안에서 서명하지 않고 공식 Revoke.cash로 안내합니다."
        />
        {!wallets.length ? (
          <Notice
            icon="info"
            tone="amber"
            body="지갑을 등록하면 10초 진단에 승인 위험과 피싱 평판이 함께 들어갑니다. 무료로 1개까지 저장할 수 있습니다."
          />
        ) : null}
      </View>

      <Text style={styles.disclaimer}>
        GoPlus Security·mempool.space·공개 RPC 등 공개 데이터를 실시간 조회한 정보입니다. 자산 손실을 보상하지 않으며, 최종 확인은 지갑·거래소 공식 앱에서 하세요.
      </Text>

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
