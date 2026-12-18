import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T, levelLabel } from '../theme';
import { Btn, Card, Empty, LevelPill, MiniPill, Notice, Pill, ScoreRing, SectionTitle } from '../components/UI';
import { MonoLine, Row, ScanButton, TextField, Toggle } from '../components/Controls';
import { NetworkSelect } from '../components/NetworkSelect';
import { ReadOnlyBadge } from '../components/ReadOnlyBadge';
import { Icon } from '../components/Icon';
import {
  chainName,
  explorerAddress,
  fetchAddressRisk,
  phishingFlags,
  revokeUrl,
  scanContract,
  type ChainId,
  type ContractReport,
  type WalletReport,
} from '../lib/goplus';
import {
  detectNetwork,
  explorerUrl,
  isValidAddress,
  netName,
  networkOf,
  resolveAutoSwitch,
  shortAddr,
  type NetId,
} from '../lib/networks';
import { isAddressReport, relTime, scanNetwork, type AddressReport, type ScanReport } from '../lib/multichain';
import { compareAddresses, checksumStateFor, type ChecksumState } from '../lib/checksum';
import { permissionGranted, pushBackendConfigured } from '../lib/push';
import { useT } from '../lib/i18n';
import { QuantumPanel } from './Quantum';
import { planPerMonth, planPrice, useStore } from '../store';
import type { Route } from '../nav';
import type { RiskLevel } from '../theme';
import type { Key } from '../lib/i18n';

type Mode = 'approve' | 'compare' | 'watch' | 'quantum';

/** 코인별 예시 주소 — 실제 공개 주소만 넣는다(데모·검수용). */
const SAMPLES: Partial<Record<NetId, string>> = {
  eth: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  bnb: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  pol: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  arb: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  base: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  op: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  avax: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  etc: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  btc: 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97',
  sol: 'CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQq',
  xrp: 'rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH',
  xlm: 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7',
  trx: 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7',
  doge: 'DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L',
  ltc: 'LdP8Qox1VAhCzLJNqrr74YovaWYyNBUWvL',
  bch: '1BpEi6DfDAUFd7GtittLSdBeYJvcoaVggu',
  ton: 'EQCD39VS5jcptHL8vMjEXrzGaRcCVYto7HUn4bpAOg8xqB2N',
  hbar: '0.0.2',
  near: 'aurora',
  apt: '0x1',
  vet: '0x0000000000000000000000000000000000000000',
  ada: 'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x',
  dot: '15oF4uVJwmo4TdGW7VfQxNLavjCXviqxT9S1MgbjMNHr6Sp5',
  algo: '34K5IOKHJF6VXVBT45246FHVZMREI63YVR2GHUZL7PUBJEWY3J2GEHCPRY',
};

const CHECKSUM_KEY: Record<ChecksumState, Key> = {
  valid: 'chk.valid',
  invalid: 'chk.invalid',
  'no-case': 'chk.noCase',
  native: 'chk.native',
  'bad-format': 'chk.badFormat',
};

const CHECKSUM_TAG: Record<ChecksumState, { k: Key; c: string }> = {
  valid: { k: 'chk.tagOk', c: C.greenBright },
  invalid: { k: 'chk.tagBad', c: C.redBright },
  'no-case': { k: 'chk.tagLower', c: C.textFaint },
  native: { k: 'chk.tagOk', c: C.greenBright },
  'bad-format': { k: 'chk.tagFormat', c: C.redBright },
};

function usePlaceholder() {
  const t = useT();
  return (netId: NetId, contract = false) => {
    if (contract) return t('wallet.phContract');
    const n = networkOf(netId);
    switch (n.family) {
      case 'evm':
      case 'vet':
        return t('wallet.phEvm');
      case 'btc':
        return t('wallet.phBtc');
      case 'solana':
        return t('wallet.phSol');
      case 'xrp':
        return t('wallet.phXrp');
      case 'xlm':
        return t('wallet.phXlm');
      case 'tron':
        return t('wallet.phTrx');
      case 'doge':
        return t('wallet.phDoge');
      case 'ltc':
        return t('wallet.phLtc');
      case 'bch':
        return t('wallet.phBch');
      case 'ton':
        return t('wallet.phTon');
      case 'hbar':
        return t('wallet.phHbar');
      case 'ada':
        return t('wallet.phAda');
      case 'dot':
        return t('wallet.phDot');
      case 'near':
        return t('wallet.phNear');
      case 'apt':
      case 'sui':
        return t('wallet.phHex');
      case 'algo':
        return t('wallet.phAlgo');
      case 'icp':
        return t('wallet.phIcp');
      case 'fil':
        return t('wallet.phFil');
      case 'xmr':
        return t('wallet.phXmr');
      default:
        return t('wallet.phDefault');
    }
  };
}

export function WalletScreen({ go, mode: initial }: { go: (r: Route) => void; mode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initial ?? 'approve');
  const store = useStore();
  const { pro, scansLeft } = store;
  const t = useT();

  const pill =
    mode === 'watch'
      ? pro
        ? t('wallet.pillWatch')
        : t('wallet.pillWatchFree')
      : mode === 'quantum'
        ? pro
          ? t('q.pillPro')
          : t('q.pillFree', { n: scansLeft('quantum') })
        : mode === 'compare'
          ? t('wallet.pillCompare')
          : pro
            ? t('wallet.pillPro')
            : t('wallet.pillFree', { n: scansLeft('wallet') });

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={[T.micro]}>{t('wallet.kicker')}</Text>
            <Text style={[T.display, { marginTop: 6 }]}>{t('wallet.title')}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Pill label={pill} tone={pro ? 'green' : 'outline'} />
          </View>
        </View>
        <View style={{ marginTop: 12 }}>
          <ReadOnlyBadge compact />
        </View>
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 14 }}>
        <View style={styles.segmentTrack}>
          {(
            [
              { key: 'approve', label: t('wallet.tabScan') },
              { key: 'compare', label: t('wallet.tabCompare') },
              { key: 'watch', label: t('wallet.tabWatch') },
              { key: 'quantum', label: t('q.tabLabel') },
            ] as { key: Mode; label: string }[]
          ).map((tab) => {
            const on = mode === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setMode(tab.key)}
                focusable={false}
                accessibilityLabel={t('tabs.a11y', { label: tab.label })}
                style={[styles.segmentItem, on && { backgroundColor: C.surfaceHi }]}
              >
                <Text style={{ fontSize: 12, fontWeight: on ? '700' : '600', color: on ? C.text : C.textFaint }} numberOfLines={1}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {mode === 'approve' ? <ScanPanel go={go} /> : null}
      {mode === 'compare' ? <ComparePanel /> : null}
      {mode === 'watch' ? <WatchPanel go={go} /> : null}
      {mode === 'quantum' ? <QuantumPanel /> : null}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// 1) 지갑 스캔 (Approve 또는 주소·출금 점검)
// ---------------------------------------------------------------------------
function ScanPanel({ go }: { go: (r: Route) => void }) {
  const { wallets, selected, lastWallet, pro, lang, scansLeft, consume, refund, setLastWallet, logHistory, addWallet, openPro } = useStore();
  const t = useT();
  const placeholderFor = usePlaceholder();
  const [netId, setNetId] = useState<NetId>((selected?.chainId as NetId) ?? 'eth');
  const [address, setAddress] = useState(selected?.address ?? '');
  const [target, setTarget] = useState<'wallet' | 'contract'>('wallet');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | RiskLevel>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  // 승인이 수백 건인 지갑도 있어 한 번에 30건씩만 그린다.
  const [visible, setVisible] = useState(30);
  const [contract, setContract] = useState<ContractReport | null>(null);
  const [report, setReport] = useState<ScanReport | null>(
    lastWallet && lastWallet.address.toLowerCase() === (selected?.address ?? '').toLowerCase() ? lastWallet : null,
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [autoNote, setAutoNote] = useState<string | null>(null);

  const net = networkOf(netId);
  const valid = isValidAddress(netId, address);
  const sample = SAMPLES[netId];

  const changeAddress = (v: string) => {
    setAddress(v);
    setErr(null);
    const auto = resolveAutoSwitch(netId, v);
    if (auto) {
      setNetId(auto);
      setAutoNote(t('wallet.autoDetected', { net: netName(networkOf(auto), lang), ticker: networkOf(auto).ticker }));
    } else if (!v.trim()) {
      setAutoNote(null);
    }
  };

  const changeNet = (id: NetId) => {
    setNetId(id);
    setReport(null);
    setContract(null);
    setErr(null);
    setAutoNote(null);
    setTarget('wallet');
  };

  const run = async () => {
    if (!valid) {
      const d = detectNetwork(address);
      setErr(
        d && d.id !== netId
          ? t('wallet.netMismatchAuto', { net: netName(networkOf(d.id), lang), ticker: networkOf(d.id).ticker })
          : t('wallet.netMismatch', { net: netName(net, lang), ticker: net.ticker }),
      );
      return;
    }
    if (consume('wallet') === 'limit') return;
    setBusy(true);
    setErr(null);
    setSavedNotice(null);

    if (target === 'contract' && net.goPlus) {
      const c = await scanContract(net.goPlus as ChainId, address.trim(), lang);
      setContract(c);
      setBusy(false);
      if (c.error && !c.findings.length) {
        refund('wallet');
        return;
      }
      logHistory({
        kind: 'contract',
        title: t('wallet.contractHistory', { name: c.symbol || c.name }),
        score: c.score,
        level: c.level,
        note: t('wallet.historyItems', { ticker: net.ticker, n: c.findings.length }),
      });
      return;
    }

    const r = await scanNetwork(netId, address.trim(), lang);
    setReport(r);
    setBusy(false);
    setVisible(30);
    if (r.error) {
      setErr(t('wallet.freeNotUsed', { error: r.error }));
      refund('wallet');
      return;
    }
    if (!isAddressReport(r)) {
      setLastWallet(r);
      logHistory({
        kind: 'wallet',
        title: t('wallet.historyApprovals', { n: r.total }),
        score: r.score,
        level: r.level,
        note: `${net.ticker} · ${shortAddr(address, 4)}`,
      });
    } else if (r.live) {
      logHistory({
        kind: 'address',
        title: t('wallet.historyAddress', { net: netName(net, lang) }),
        score: r.score,
        level: r.level,
        note: t('wallet.historyFindings', { ticker: net.ticker, n: r.findings.length }),
      });
    }
    const saved = wallets.some((w) => w.address.toLowerCase() === address.trim().toLowerCase() && w.chainId === netId);
    if (!saved) setSavedNotice(t('wallet.savedPrompt'));
  };

  const filtered = useMemo(() => {
    if (!report || isAddressReport(report)) return [];
    if (filter === 'all') return report.findings;
    return report.findings.filter((f) => f.level === filter);
  }, [report, filter]);

  const save = () => {
    const res = addWallet({ address: address.trim(), chainId: netId, label: `${net.ticker} ${lang === 'ko' ? '지갑' : 'wallet'}` });
    if (res === 'added') setSavedNotice(t('wallet.savedOk'));
    else if (res === 'duplicate') setSavedNotice(t('wallet.savedDuplicate'));
    else setSavedNotice(null);
  };

  const walletReport = report && !isAddressReport(report) ? report : null;
  const addressReport = report && isAddressReport(report) ? report : null;

  return (
    <View>
      <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
          <Text style={[T.micro]}>{t('wallet.network')}</Text>
          <Text style={{ fontSize: 10.5, color: C.textFaint }}>{net.live ? t('wallet.liveApi') : t('wallet.formatOnly')}</Text>
        </View>

        <NetworkSelect value={netId} onChange={changeNet} autoNote={autoNote} />

        {net.goPlus ? (
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
            <MiniPill
              label={t('wallet.targetWallet')}
              active={target === 'wallet'}
              onPress={() => {
                setTarget('wallet');
                setErr(null);
              }}
            />
            <MiniPill
              label={t('wallet.targetContract')}
              active={target === 'contract'}
              onPress={() => {
                setTarget('contract');
                setErr(null);
              }}
            />
          </View>
        ) : null}

        <View style={{ marginTop: 12 }}>
          <TextField
            value={address}
            onChangeText={changeAddress}
            placeholder={placeholderFor(netId, target === 'contract')}
            icon={net.family === 'evm' || net.id === 'vet' ? 'wallet' : 'globe'}
            autoCapitalize="none"
            right={
              address ? (
                <Pressable
                  onPress={() => {
                    setAddress('');
                    setAutoNote(null);
                  }}
                  hitSlop={8}
                  focusable={false}
                  accessibilityLabel={t('wallet.clear')}
                >
                  <Icon name="close" size={15} color={C.textFaint} />
                </Pressable>
              ) : null
            }
            onSubmit={run}
          />
        </View>

        {wallets.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {wallets.map((w) => (
              <MiniPill
                key={`${w.chainId}-${w.address}`}
                label={`${w.label} · ${networkOf(w.chainId).ticker}`}
                active={selected?.address === w.address && selected.chainId === w.chainId}
                onPress={() => {
                  setAddress(w.address);
                  setNetId((w.chainId as NetId) ?? 'eth');
                  setReport(null);
                  setAutoNote(null);
                }}
              />
            ))}
          </View>
        ) : null}

        <ScanButton
          label={
            busy
              ? t('wallet.checking')
              : target === 'contract'
                ? t('wallet.btnContract')
                : net.approve
                  ? t('wallet.btnApprove')
                  : t('wallet.btnAddress')
          }
          sub={
            pro
              ? net.approve
                ? t('wallet.subProApprove', { ticker: net.ticker })
                : t('wallet.subProAddress', { ticker: net.ticker })
              : t('wallet.subFree', { n: scansLeft('wallet') })
          }
          onPress={run}
          busy={busy}
          disabled={!valid}
          icon="search"
        />

        {!valid && address.trim() ? (
          <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 8 }}>
            {t('wallet.notRecognized', { net: netName(net, lang) })}
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          {sample ? (
            <Pressable
              onPress={() => {
                setAddress(sample);
                setErr(null);
                setAutoNote(null);
              }}
              focusable={false}
              accessibilityLabel={t('wallet.sample', { ticker: net.ticker })}
            >
              <Text style={{ fontSize: 11, color: C.textFaint }}>{t('wallet.sample', { ticker: net.ticker })}</Text>
            </Pressable>
          ) : (
            <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('wallet.sampleSoon')}</Text>
          )}
          {report && !isAddressReport(report) && !wallets.some((w) => w.address.toLowerCase() === report.address.toLowerCase() && w.chainId === netId) ? (
            <Btn label={t('wallet.saveWallet')} small variant="outline" onPress={save} />
          ) : null}
        </View>

        {err ? <Text style={{ fontSize: 11.5, color: C.redBright, marginTop: 8 }}>{err}</Text> : null}
        {savedNotice ? <Text style={{ fontSize: 11.5, color: C.greenBright, marginTop: 8 }}>{savedNotice}</Text> : null}
      </Card>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
        {net.approve ? (
          <Notice icon="lock" body={t('wallet.noticeApprove')} />
        ) : (
          <Notice icon="shield" body={t('wallet.noticeAddress', { net: netName(net, lang) })} />
        )}
      </View>

      {walletReport && !walletReport.error ? (
        <ApprovalResult
          report={walletReport}
          netId={netId}
          run={run}
          filter={filter}
          setFilter={setFilter}
          filtered={filtered}
          expanded={expanded}
          setExpanded={setExpanded}
          visible={visible}
          setVisible={setVisible}
        />
      ) : null}
      {addressReport && !addressReport.error ? <AddressResult report={addressReport} /> : null}

      {target === 'contract' && contract ? <ContractResult contract={contract} run={run} /> : null}

      {!report && !contract && target === 'wallet' ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty
            icon="scan"
            title={t('wallet.emptyApproveTitle', { net: netName(net, lang) })}
            body={net.approve ? t('wallet.emptyApproveBody') : t('wallet.emptyAddressBody')}
          />
        </View>
      ) : null}

      {target === 'contract' && !contract ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty icon="shield" title={t('wallet.emptyContractTitle')} body={t('wallet.emptyContractBody')} />
        </View>
      ) : null}

      {!pro ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 8 }}>
          <Card pad={14} onPress={() => openPro('wallet')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <Icon name="crown" size={18} color={C.amberBright} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.text }}>{t('wallet.upgradeTitle')}</Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>
                  {t('wallet.upgradeSub', { price: planPrice(lang, 'monthly') })}
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={C.textFaint} />
            </View>
          </Card>
        </View>
      ) : null}
      <View style={{ height: 18 }} />
    </View>
  );
}

function ApprovalResult({
  report,
  netId,
  run,
  filter,
  setFilter,
  filtered,
  expanded,
  setExpanded,
  visible,
  setVisible,
}: {
  report: WalletReport;
  netId: NetId;
  run: () => void;
  filter: 'all' | RiskLevel;
  setFilter: (v: 'all' | RiskLevel) => void;
  filtered: WalletReport['findings'];
  expanded: string | null;
  setExpanded: (v: string | null) => void;
  visible: number;
  setVisible: (v: number) => void;
}) {
  const { lang } = useStore();
  const t = useT();
  const net = networkOf(report.netId ?? netId);
  const revoke = (spender: string) => {
    if (net.goPlus) return Linking.openURL(revokeUrl(net.goPlus, report.address));
    if (net.id === 'trx') return Linking.openURL(`https://tronscan.org/#/wallet/approvals`);
    return Linking.openURL('https://revoke.cash');
  };
  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('wallet.resultTitle')} right={t('common.refresh')} onRight={run} />
      </View>
      <Card style={{ marginHorizontal: S.screenX }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ScoreRing score={report.score} size={92} stroke={8} label={levelLabel(lang, report.level)} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pill label={`${netName(net, lang)} · ${net.ticker}`} tone="outline" size="xs" />
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{relTime(report.scannedAt, lang)}</Text>
            </View>
            <MonoLine text={shortAddr(report.address, 7)} color={C.text} size={12.5} />
            <View style={{ flexDirection: 'row', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
              <Pill label={t('wallet.countAll', { n: report.total })} tone="neutral" size="xs" />
              {report.dangerCount ? <Pill label={t('wallet.countDanger', { n: report.dangerCount })} tone="red" size="xs" /> : null}
              {report.warnCount ? <Pill label={t('wallet.countWarn', { n: report.warnCount })} tone="amber" size="xs" /> : null}
              <Pill label={t('wallet.countSafe', { n: report.safeCount })} tone="green" size="xs" />
            </View>
          </View>
        </View>

        {report.note ? (
          <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 10 }}>{report.note}</Text>
        ) : null}

        {report.phishingFlags.length ? (
          <View style={{ marginTop: 12, backgroundColor: C.redBg, borderRadius: 10, padding: 10 }}>
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.redBright, marginBottom: 3 }}>{t('wallet.phishingTitle')}</Text>
            <Text style={{ fontSize: 11, lineHeight: 16, color: C.textSub }}>{report.phishingFlags.join(' · ')}</Text>
          </View>
        ) : null}
      </Card>

      <View style={{ paddingHorizontal: S.screenX, flexDirection: 'row', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
        <MiniPill
          label={t('wallet.countAll', { n: report.total })}
          active={filter === 'all'}
          onPress={() => {
            setFilter('all');
            setVisible(30);
          }}
        />
        <MiniPill label={t('wallet.countDanger', { n: report.dangerCount })} active={filter === 'danger'} onPress={() => setFilter('danger')} tone={C.redBright} />
        <MiniPill label={t('wallet.countWarn', { n: report.warnCount })} active={filter === 'warn'} onPress={() => setFilter('warn')} tone={C.amberBright} />
        <MiniPill label={t('wallet.countSafe', { n: report.safeCount })} active={filter === 'safe'} onPress={() => setFilter('safe')} tone={C.greenBright} />
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 10, gap: 8 }}>
        {filtered.length === 0 ? (
          report.total === 0 ? (
            <Empty
              icon="shieldCheck"
              title={t('wallet.emptyNoApprovals', { ticker: net.ticker })}
              body={t('wallet.emptyNoApprovalsBody')}
            />
          ) : (
            <Empty title={t('wallet.emptyFilter')} body={t('wallet.emptyFilterBody')} icon="check" />
          )
        ) : (
          filtered.slice(0, visible).map((f) => {
            const open = expanded === f.id;
            return (
              <Card key={f.id} pad={0} tone={f.level === 'safe' ? undefined : f.level} style={{ overflow: 'hidden' }}>
                <Pressable onPress={() => setExpanded(open ? null : f.id)} focusable={false} accessibilityLabel={f.tokenSymbol}>
                  <View style={{ padding: 13, flexDirection: 'row', gap: 11, alignItems: 'flex-start' }}>
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        backgroundColor: LEVEL[f.level].bg,
                        borderWidth: 1,
                        borderColor: LEVEL[f.level].line,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: LEVEL[f.level].fg }} numberOfLines={1}>
                        {(f.tokenSymbol || '?').slice(0, 4)}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }} numberOfLines={1}>
                          {f.tokenSymbol}
                        </Text>
                        <Text style={{ fontSize: 10.5, color: C.textFaint, flexShrink: 1 }} numberOfLines={1}>
                          {f.tokenName}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, color: C.textSub, marginTop: 3 }} numberOfLines={1}>
                        {f.spenderName}
                        {f.spenderTag ? ` · ${f.spenderTag}` : ''}
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 5, marginTop: 7, flexWrap: 'wrap' }}>
                        <LevelPill level={f.level} size="xs" />
                        {f.malicious ? <Pill label={t('wallet.badgeMalicious')} tone="red" size="xs" /> : null}
                        {!f.verified && !f.trusted ? <Pill label={t('wallet.badgeUnverified')} tone="amber" size="xs" /> : null}
                      </View>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '700', color: f.unlimited ? C.redBright : C.textSub }}>{f.amountText}</Text>
                      <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} color={C.textFaint} />
                    </View>
                  </View>
                </Pressable>

                {open ? (
                  <View style={{ borderTopWidth: 1, borderTopColor: C.border, padding: 13, backgroundColor: 'rgba(0,0,0,0.16)' }}>
                    {f.reasons.map((r, i) => (
                      <View key={i} style={{ flexDirection: 'row', gap: 7, marginBottom: 6 }}>
                        <Icon name="alert" size={12} color={LEVEL[f.level].fg} strokeWidth={2} />
                        <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSub }}>{r}</Text>
                      </View>
                    ))}
                    <View style={{ marginTop: 4 }}>
                      {f.approvedAt ? (
                        <Text style={{ fontSize: 10.5, color: C.textFaint, marginBottom: 5 }}>
                          {t('wallet.approvedAt', { date: new Date(f.approvedAt * 1000).toISOString().slice(0, 10) })}
                        </Text>
                      ) : null}
                      <MonoLine text={t('wallet.spenderLine', { addr: shortAddr(f.spender, 8) })} size={10.5} />
                      <MonoLine text={t('wallet.tokenLine', { addr: shortAddr(f.tokenAddress, 8) })} size={10.5} />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                      <Btn
                        label={net.id === 'sol' ? t('wallet.revokeHow') : t('wallet.revoke')}
                        small
                        variant="danger"
                        icon="external"
                        onPress={() => revoke(f.spender)}
                        style={{ flex: 1 }}
                      />
                      {net.goPlus ? (
                        <Btn
                          label={t('wallet.contractBtn')}
                          small
                          variant="outline"
                          onPress={() => Linking.openURL(explorerAddress(net.goPlus!, f.spender))}
                        />
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 7 }}>
                      {net.id === 'sol' ? t('wallet.revokeNoteSol') : t('wallet.revokeNote')}
                    </Text>
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
        {filtered.length > visible ? (
          <Btn
            label={t('wallet.more', { n: Math.min(30, filtered.length - visible), left: filtered.length - visible })}
            small
            variant="outline"
            onPress={() => setVisible(visible + 30)}
            style={{ alignSelf: 'center', marginTop: 4 }}
          />
        ) : null}
      </View>

      <Text style={styles.footNote}>
        {net.id === 'sol' ? t('wallet.footSol') : net.id === 'trx' ? t('wallet.footTrx') : t('wallet.footEvm')}
      </Text>
    </>
  );
}

function AddressResult({ report }: { report: AddressReport }) {
  const { lang } = useStore();
  const t = useT();
  const net = networkOf(report.netId);
  const link = explorerUrl(report.netId, report.address);
  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={report.live ? t('wallet.addrLive') : t('wallet.addrFormat')} />
      </View>
      <Card style={{ marginHorizontal: S.screenX }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {report.live ? (
            <ScoreRing score={report.score} size={92} stroke={8} label={levelLabel(lang, report.level)} />
          ) : (
            <View style={{ width: 92, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.greenBg, borderWidth: 1, borderColor: C.greenLine, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="check" size={26} color={C.greenBright} strokeWidth={3} />
              </View>
              <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 7 }}>{t('wallet.formatOk')}</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 5 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pill label={`${netName(net, lang)} · ${net.ticker}`} tone="outline" size="xs" />
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{relTime(report.scannedAt, lang)}</Text>
            </View>
            <MonoLine text={shortAddr(report.address, 7)} color={C.text} size={12.5} />
            {report.balanceText ? (
              <Text style={{ fontSize: 17, fontWeight: '700', color: C.text, marginTop: 2 }}>{report.balanceText}</Text>
            ) : null}
            {report.balanceSub ? <Text style={{ fontSize: 10.5, lineHeight: 15, color: C.textFaint }}>{report.balanceSub}</Text> : null}
          </View>
        </View>

        {report.note ? <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textSub, marginTop: 10 }}>{report.note}</Text> : null}

        {report.live && (report.txCount != null || report.receivedText || report.sentText) ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            {report.txCount != null ? <Stat label={t('wallet.txCount')} value={`${report.txCount}`} /> : null}
            {report.receivedText ? <Stat label={t('wallet.received')} value={report.receivedText} /> : null}
            {report.sentText ? <Stat label={t('wallet.sent')} value={report.sentText} /> : null}
          </View>
        ) : null}
      </Card>

      {report.findings.length ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 10, gap: 8 }}>
          {report.findings.map((f) => (
            <Card key={f.id} tone={f.level === 'safe' ? undefined : f.level} pad={13}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name={f.level === 'safe' ? 'check' : f.level === 'danger' ? 'shieldAlert' : 'alert'} size={15} color={LEVEL[f.level].fg} />
                <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: C.text }}>{f.label}</Text>
                <LevelPill level={f.level} size="xs" />
              </View>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 6 }}>{f.detail}</Text>
            </Card>
          ))}
        </View>
      ) : null}

      {report.recent.length ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Card pad={14}>
            <Text style={[T.micro, { color: C.textSub }]}>{t('wallet.recentTx')}</Text>
            <View style={{ marginTop: 6 }}>
              {report.recent.map((tx, i) => (
                <View
                  key={`${tx.hash ?? i}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 8,
                      backgroundColor: tx.dir === 'in' ? C.greenBg : C.redBg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name={tx.dir === 'in' ? 'arrowUpRight' : 'send'} size={12} color={tx.dir === 'in' ? C.greenBright : C.redBright} strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: C.text }} numberOfLines={1}>
                      {tx.dir === 'in' ? t('wallet.in') : t('wallet.out')} · {tx.amount}
                    </Text>
                    <Text style={{ fontSize: 10, color: C.textFaint }} numberOfLines={1}>
                      {tx.counter} · {tx.when}
                    </Text>
                  </View>
                  {tx.hash ? (
                    <Pressable onPress={() => Linking.openURL(`https://mempool.space/tx/${tx.hash}`)} hitSlop={8} focusable={false} accessibilityLabel={t('wallet.viewTx')}>
                      <Icon name="external" size={12} color={C.textFaint} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          </Card>
        </View>
      ) : null}

      {link ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 10 }}>
          <Btn label={t('wallet.explorerAddress')} small variant="outline" icon="external" onPress={() => Linking.openURL(link)} />
        </View>
      ) : null}

      <Text style={styles.footNote}>{report.live ? t('wallet.addrFootLive') : t('wallet.addrFootFormat')}</Text>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.surfaceAlt, borderRadius: 10, padding: 9 }}>
      <Text style={{ fontSize: 9.5, color: C.textFaint }}>{label}</Text>
      <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.text, marginTop: 2 }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function ContractResult({ contract, run }: { contract: ContractReport; run: () => void }) {
  const { lang } = useStore();
  const t = useT();
  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('wallet.contractResult')} right={t('common.refresh')} onRight={run} />
      </View>
      <Card style={{ marginHorizontal: S.screenX }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ScoreRing score={contract.score} size={92} stroke={8} label={levelLabel(lang, contract.level)} />
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }} numberOfLines={1}>
              {contract.isToken ? contract.symbol || t('wallet.contractToken') : contract.name}
            </Text>
            <Text style={{ fontSize: 11, color: C.textFaint }} numberOfLines={1}>
              {contract.isToken ? contract.name : t('wallet.contractTarget')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
              <Pill label={chainName(contract.chainId, lang)} tone="outline" size="xs" />
              <Pill label={contract.isToken ? t('wallet.contractToken') : t('wallet.contractType')} tone="neutral" size="xs" />
            </View>
          </View>
        </View>
        {contract.error ? <Text style={{ fontSize: 11.5, color: C.amberBright, marginTop: 10 }}>{contract.error}</Text> : null}
      </Card>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 10, gap: 8 }}>
        {contract.findings.length ? (
          contract.findings.map((f, i) => (
            <Card key={`${f.label}-${i}`} tone={f.level === 'safe' ? undefined : f.level} pad={13}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Icon name={f.level === 'safe' ? 'check' : f.level === 'danger' ? 'shieldAlert' : 'alert'} size={15} color={LEVEL[f.level].fg} />
                <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: C.text }}>{f.label}</Text>
                <LevelPill level={f.level} size="xs" />
              </View>
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 6 }}>{f.detail}</Text>
            </Card>
          ))
        ) : (
          <Card pad={16}>
            <Row icon="shieldCheck" title={t('wallet.contractClean')} sub={t('wallet.contractCleanBody')} tone={C.greenBright} />
          </Card>
        )}
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 10, flexDirection: 'row', gap: 8 }}>
        <Btn
          label={t('wallet.explorerOpen')}
          small
          variant="outline"
          icon="external"
          onPress={() => Linking.openURL(explorerAddress(contract.chainId, contract.address))}
        />
      </View>
      <Text style={styles.footNote}>{t('wallet.contractFoot')}</Text>
    </>
  );
}

// ---------------------------------------------------------------------------
// 2) 송금 주소 대조 — 30개 코인 공통
// ---------------------------------------------------------------------------
function ComparePanel() {
  const { logHistory, lang } = useStore();
  const t = useT();
  const [original, setOriginal] = useState('');
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<ReturnType<typeof compareAddresses> | null>(null);
  const [risk, setRisk] = useState<{ flags: string[]; checked: boolean; loading: boolean }>({ flags: [], checked: false, loading: false });

  const run = async () => {
    const r = compareAddresses(original, pasted, lang);
    setResult(r);
    logHistory({
      kind: 'address',
      title: r.equal ? `${t('cmp.title')} · ${t('cmp.equal')}` : `${t('cmp.title')} · ${t('cmp.mismatch')}`,
      score: r.level === 'safe' ? 100 : r.level === 'warn' ? 65 : 20,
      level: r.level,
      note: t('cmp.similarity', { n: r.similarity }),
    });
    if (r.validFormat && r.otherNetwork && networkOf(r.otherNetwork).family === 'evm') {
      setRisk({ flags: [], checked: false, loading: true });
      const data = await fetchAddressRisk('1', pasted.trim());
      setRisk({ flags: phishingFlags(data, lang), checked: true, loading: false });
    } else {
      setRisk({ flags: [], checked: false, loading: false });
    }
  };

  const tone = result ? LEVEL[result.level] : null;

  return (
    <View>
      <View style={{ paddingHorizontal: S.screenX, marginTop: 14 }}>
        <Notice icon="copy" title={t('cmp.title')} body={t('cmp.body')} />
      </View>

      <Card style={{ marginHorizontal: S.screenX, marginTop: 12 }} pad={15}>
        <Text style={[T.micro]}>{t('cmp.original')}</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={original}
            onChangeText={(v) => {
              setOriginal(v);
              setResult(null);
            }}
            placeholder={t('cmp.originalPh')}
            icon="wallet"
            mono
          />
          {original.trim() ? <ChecksumLine value={original} /> : null}
        </View>

        <View style={{ alignItems: 'center', marginVertical: 6 }}>
          <Icon name="chevronDown" size={16} color={C.textFaint} />
        </View>

        <Text style={[T.micro]}>{t('cmp.pasted')}</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={pasted}
            onChangeText={(v) => {
              setPasted(v);
              setResult(null);
            }}
            placeholder={t('cmp.pastedPh')}
            icon="send"
            mono
          />
          {pasted.trim() ? <ChecksumLine value={pasted} /> : null}
        </View>

        <Btn label={t('cmp.run')} variant="green" icon="check" onPress={run} disabled={!original.trim() || !pasted.trim()} style={{ marginTop: 14 }} />
        <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 9, textAlign: 'center' }}>{t('cmp.freeNote')}</Text>
      </Card>

      {result ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 10 }}>
          <Card tone={result.level} pad={16}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: LEVEL[result.level].bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={result.level === 'safe' ? 'shieldCheck' : result.level === 'warn' ? 'alert' : 'shieldAlert'} size={21} color={LEVEL[result.level].fg} strokeWidth={1.9} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>{result.headline}</Text>
                <Text style={{ fontSize: 11, color: C.textFaint, marginTop: 3 }}>
                  {result.equal ? t('cmp.same') : t('cmp.similarity', { n: result.similarity })}
                </Text>
              </View>
              <LevelPill level={result.level} />
            </View>

            {result.network ? (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                <Pill label={t('cmp.origTag', { ticker: networkOf(result.network).ticker })} tone="outline" size="xs" />
                {result.otherNetwork ? <Pill label={t('cmp.pastedTag', { ticker: networkOf(result.otherNetwork).ticker })} tone="outline" size="xs" /> : null}
              </View>
            ) : null}

            {!result.validFormat ? null : (
              <View style={{ marginTop: 14, gap: 8 }}>
                <Text style={{ fontSize: 10, letterSpacing: 0.8, fontWeight: '700', color: C.textFaint }}>{t('cmp.labelOriginal')}</Text>
                <AddressDiff text={original} compare={pasted} />
                <Text style={{ fontSize: 10, letterSpacing: 0.8, fontWeight: '700', color: C.textFaint, marginTop: 2 }}>{t('cmp.labelPasted')}</Text>
                <AddressDiff text={pasted} compare={original} />
              </View>
            )}

            <View style={{ marginTop: 14, gap: 7 }}>
              <CheckLine state={checkState(result.originalChecksum)} label={t('chk.original', { label: t(CHECKSUM_KEY[result.originalChecksum]) })} />
              <CheckLine state={checkState(result.pastedChecksum)} label={t('chk.pasted', { label: t(CHECKSUM_KEY[result.pastedChecksum]) })} />
              <CheckLine state={result.equal ? 'ok' : 'bad'} label={result.equal ? t('cmp.equal') : t('cmp.mismatch')} />
              {result.samePrefix || result.sameSuffix ? (
                <CheckLine
                  state={result.samePrefix && result.sameSuffix ? 'bad' : 'warn'}
                  label={t('cmp.prefixSuffix', {
                    p: result.samePrefix ? t('cmp.sameWord') : t('cmp.diffWord'),
                    s: result.sameSuffix ? t('cmp.sameWord') : t('cmp.diffWord'),
                  })}
                />
              ) : null}
            </View>
          </Card>

          <Card pad={15}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[T.micro]}>{t('cmp.reputation')}</Text>
              {risk.loading ? <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('cmp.checking')}</Text> : null}
            </View>
            {risk.loading ? null : risk.flags.length ? (
              <View style={{ marginTop: 8 }}>
                <Pill label={t('cmp.flags', { n: risk.flags.length })} tone="red" />
                <Text style={{ fontSize: 11.5, color: C.textSub, marginTop: 6, lineHeight: 17 }}>{risk.flags.join(' · ')}</Text>
              </View>
            ) : (
              <Text style={{ fontSize: 11.5, color: C.textSub, marginTop: 7, lineHeight: 17 }}>
                {risk.checked ? t('cmp.clean') : t('cmp.noEvm')}
              </Text>
            )}
          </Card>

          <Card pad={15}>
            <Text style={[T.h3, { marginBottom: 8 }]}>{t('cmp.why')}</Text>
            {result.reasons.map((r, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
                <Icon name="info" size={13} color={tone?.fg ?? C.textSub} />
                <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSub }}>{r}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 4 }}>{t('cmp.whyFoot')}</Text>
          </Card>
        </View>
      ) : (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 10 }}>
          <Empty icon="copy" title={t('cmp.emptyTitle')} body={t('cmp.emptyBody')} />
        </View>
      )}
      <View style={{ height: 20 }} />
    </View>
  );
}

const checkState = (s: ChecksumState): 'ok' | 'warn' | 'bad' => (s === 'valid' || s === 'native' ? 'ok' : s === 'no-case' ? 'warn' : 'bad');

function ChecksumLine({ value }: { value: string }) {
  const t = useT();
  const { lang } = useStore();
  const d = detectNetwork(value);
  const s = d ? checkTagState(d.id, value) : 'bad-format';
  const tag = CHECKSUM_TAG[s];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 }}>
      <Icon name={s === 'valid' || s === 'native' ? 'check' : s === 'no-case' ? 'info' : 'alert'} size={10} color={tag.c} strokeWidth={2.4} />
      <Text style={{ fontSize: 10, color: tag.c }}>
        {d ? `${networkOf(d.id).ticker} · ` : ''}
        {t(tag.k)}
      </Text>
    </View>
  );
}

function checkTagState(netId: NetId, value: string): ChecksumState {
  return checksumStateFor(netId, value);
}

function AddressDiff({ text, compare }: { text: string; compare: string }) {
  const a = text.trim();
  const b = compare.trim();
  const chars = a.split('');
  const chunks: string[][] = [];
  for (let i = 0; i < chars.length; i += 10) chunks.push(chars.slice(i, i + 10));
  return (
    <View style={{ backgroundColor: C.bgDeep, borderRadius: 8, padding: 9, borderWidth: 1, borderColor: C.border }}>
      <Text style={{ fontFamily: 'monospace', fontSize: 11.5, lineHeight: 18, color: C.textSub }}>
        {chunks.map((chunk, ci) => (
          <Text key={ci}>
            {chunk.map((ch, i) => {
              const idx = ci * 10 + i;
              const differs = b[idx] != null && b[idx] !== ch;
              return (
                <Text key={i} style={differs ? { color: C.redBright, fontWeight: '700' } : undefined}>
                  {ch}
                </Text>
              );
            })}
            {ci < chunks.length - 1 ? ' ' : ''}
          </Text>
        ))}
      </Text>
    </View>
  );
}

function CheckLine({ state, label }: { state: 'ok' | 'warn' | 'bad'; label: string }) {
  const color = state === 'ok' ? C.greenBright : state === 'warn' ? C.amberBright : C.redBright;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      <Icon name={state === 'ok' ? 'check' : state === 'warn' ? 'alert' : 'close'} size={12} color={color} strokeWidth={2.6} />
      <Text style={{ fontSize: 11.5, color: C.textSub }}>{label}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 3) 실시간 감시
// ---------------------------------------------------------------------------
function WatchPanel({ go }: { go: (r: Route) => void }) {
  const { pro, wallets, watch, alerts, setWatchEnabled, setInterval, setAlerts, openPro, pushLabel, enablePush, lang } = useStore();
  const t = useT();
  const [perm, setPerm] = useState<boolean | null>(null);

  React.useEffect(() => {
    permissionGranted().then(setPerm);
  }, []);

  if (!pro) {
    return (
      <View style={{ paddingHorizontal: S.screenX, marginTop: 14 }}>
        <Card pad={18}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="crown" size={18} color={C.amberBright} />
            <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 1, color: C.amberBright }}>PRO</Text>
          </View>
          <Text style={[T.h1, { marginTop: 12 }]}>{t('watch.proTitle')}</Text>
          <Text style={[T.bodySm, { marginTop: 8, lineHeight: 20 }]}>{t('watch.proBody')}</Text>
          <View style={{ marginTop: 14, gap: 9 }}>
            <WatchPerk icon="activity" text={t('watch.perk1')} />
            <WatchPerk icon="shieldAlert" text={t('watch.perk2')} />
            <WatchPerk icon="phone" text={t('watch.perk3')} />
            <WatchPerk icon="wallet" text={t('watch.perk4')} />
          </View>
          <Btn
            label={t('watch.start', { price: `${planPrice(lang, 'monthly')}${lang === 'ko' ? '/월' : '/mo'}` })}
            variant="green"
            icon="crown"
            onPress={() => openPro('watch')}
            style={{ marginTop: 16 }}
          />
          <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 8, textAlign: 'center' }}>
            {t('watch.alt', {
              price: `${planPrice(lang, 'yearly')}${lang === 'ko' ? '/년' : '/yr'}`,
              per: planPerMonth(lang, 'yearly'),
            })}
          </Text>
        </Card>
        <View style={{ marginTop: 12 }}>
          <Notice icon="lock" body={t('watch.notice')} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 12 }}>
      <Card pad={16}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={[T.h3]}>{t('watch.onTitle')}</Text>
            <Text style={{ fontSize: 11, color: C.textFaint, marginTop: 3 }}>
              {watch.enabled ? t('watch.onBody', { n: watch.intervalMin }) : t('watch.offBody')}
            </Text>
          </View>
          <Toggle
            value={watch.enabled}
            onChange={(v) => {
              setWatchEnabled(v);
              if (v) void enablePush();
            }}
            label={t('settings.walletWatch')}
          />
        </View>

        <View style={{ height: 1, backgroundColor: C.border, marginVertical: 14 }} />

        <Text style={[T.micro]}>{t('watch.interval')}</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
          {[15, 60, 180].map((m) => (
            <MiniPill
              key={m}
              label={m < 60 ? t('watch.min', { n: m }) : t('watch.hr', { n: m / 60 })}
              active={watch.intervalMin === m}
              onPress={() => setInterval(m)}
            />
          ))}
        </View>

        <View style={{ height: 1, backgroundColor: C.border, marginVertical: 14 }} />

        <Text style={[T.micro]}>{t('watch.kinds')}</Text>
        <View style={{ marginTop: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Toggle value={alerts.approval} onChange={(v) => setAlerts('approval', v)} label={t('watch.approvalToggle')} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>{t('watch.approvalTitle')}</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('watch.approvalSub')}</Text>
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: C.border, marginVertical: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Toggle value={alerts.accessibility} onChange={(v) => setAlerts('accessibility', v)} label={t('watch.accessToggle')} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>{t('watch.accessTitle')}</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('watch.accessSub')}</Text>
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: C.border, marginVertical: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Toggle value={alerts.phishing} onChange={(v) => setAlerts('phishing', v)} label={t('watch.phishToggle')} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>{t('watch.phishTitle')}</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('watch.phishSub')}</Text>
            </View>
          </View>
        </View>
      </Card>

      <Card pad={16}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[T.micro]}>{t('watch.walletsTitle', { n: wallets.length })}</Text>
          <Btn label={t('home.addWallet')} small variant="outline" icon="plus" onPress={() => go({ name: 'wallet', mode: 'approve' })} />
        </View>
        <View style={{ marginTop: 8 }}>
          {wallets.length === 0 ? (
            <Text style={{ fontSize: 11.5, color: C.textFaint, paddingVertical: 12 }}>{t('watch.noWallets')}</Text>
          ) : (
            wallets.map((w, i) => (
              <View key={`${w.chainId}-${w.address}`}>
                {i ? <View style={{ height: 1, backgroundColor: C.border }} /> : null}
                <Row
                  icon="wallet"
                  title={`${w.label} · ${networkOf(w.chainId).ticker}`}
                  sub={shortAddr(w.address, 8)}
                  right={
                    <Pill
                      label={watch.enabled ? t('watch.watching') : t('watch.idle')}
                      tone={watch.enabled ? 'green' : 'neutral'}
                      size="xs"
                    />
                  }
                />
              </View>
            ))
          )}
        </View>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>{t('watch.scopeNote')}</Text>
      </Card>

      <Card pad={16}>
        <Text style={[T.micro]}>{t('watch.pushState')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: pushLabel === t('push.synced') ? C.greenBright : perm ? C.amberBright : C.textFaint,
            }}
          />
          <Text style={{ flex: 1, fontSize: 12, color: C.textSub }}>{pushLabel}</Text>
        </View>
        <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 8 }}>
          {pushBackendConfigured() ? t('watch.pushBackend') : t('watch.pushOffline')}
        </Text>
        {!perm ? (
          <Btn label={t('watch.allow')} small variant="outline" icon="bell" onPress={() => enablePush()} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        ) : null}
      </Card>

      <Notice icon="lock" body={t('watch.serverNote')} />
    </View>
  );
}

function WatchPerk({ icon, text }: { icon: Parameters<typeof Icon>[0]['name']; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
      <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: C.greenBg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={13} color={C.greenBright} />
      </View>
      <Text style={{ fontSize: 12, color: C.textSub, flex: 1 }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: S.screenX, paddingTop: 14 },
  segmentTrack: { flexDirection: 'row', backgroundColor: C.surfaceAlt, borderRadius: 12, padding: 3, gap: 2 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9, outlineWidth: 0 } as object,
  footNote: { fontSize: 10, lineHeight: 15, color: C.textFaint, paddingHorizontal: S.screenX, paddingTop: 14 },
});
