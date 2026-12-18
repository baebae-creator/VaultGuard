import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { C, S, T, levelLabel } from '../theme';
import { Btn, Card, Empty, MiniPill, Notice, Pill, ScoreRing, SectionTitle } from '../components/UI';
import { MonoLine, TextField } from '../components/Controls';
import { NetworkSelect } from '../components/NetworkSelect';
import { Icon } from '../components/Icon';
import { analyzeDevice } from '../lib/device';
import { detectNetwork, isValidAddress, netName, networkOf, shortAddr, type NetId } from '../lib/networks';
import { scanQuantum, type QuantumReport } from '../lib/quantum';
import type { GuidanceId } from '../lib/quantum-core';
import { buildBackupText } from '../lib/backup';
import {
  createBackup as pqcCreateBackup,
  currentFingerprint,
  deleteBackup,
  exportText,
  listBackups,
  restore,
  type StoredBackup,
} from '../lib/pqc-store';
import { relTime } from '../lib/format';
import { useT, type Key } from '../lib/i18n';
import { useStore } from '../store';

/** 점검 예시 — 실제 공개 주소만 쓴다(송금 이력이 있는 주소 / 없는 주소). */
const SAMPLES: Partial<Record<NetId, string>> = {
  eth: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  bnb: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  pol: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  arb: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  base: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  op: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  avax: '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296',
  btc: 'bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97',
  sol: 'CuieVDEDtLo7FypA9SbLM9saXFdb1dsshEkyErMqkRQq',
  xrp: 'rN7n7otQDd6FczFgLdSqtcsAUxDkw6fzRH',
  trx: 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7',
  doge: 'DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L',
  ltc: 'LdP8Qox1VAhCzLJNqrr74YovaWYyNBUWvL',
  bch: '1BpEi6DfDAUFd7GtittLSdBeYJvcoaVggu',
};

const GUIDANCE_KEY: Record<GuidanceId, Key> = {
  'keep-hidden': 'q.g.keepHidden',
  'per-payment': 'q.g.perPayment',
  'move-funds': 'q.g.moveFunds',
  'fresh-address': 'q.g.freshAddress',
  'pq-wallet': 'q.g.pqWallet',
  'smart-wallet': 'q.g.smartWallet',
  'no-key': 'q.g.noKey',
  delegated: 'q.g.delegated',
};

const DEDUCTION_KEY: Record<string, Key> = {
  exposed: 'q.ded.exposed',
  structural: 'q.ded.structural',
  'reuse-incoming': 'q.ded.reuseIncoming',
  'value-at-risk': 'q.ded.valueAtRisk',
  'heavy-reuse': 'q.ded.heavyReuse',
  delegated: 'q.ded.delegated',
};

export function QuantumPanel() {
  const { selected, wallets, lastQuantum, setLastQuantum, logHistory, lang, pro, consume, refund } = useStore();
  const t = useT();
  const [netId, setNetId] = useState<NetId>((selected?.chainId as NetId) ?? 'eth');
  const [address, setAddress] = useState(selected?.address ?? '');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<QuantumReport | null>(lastQuantum);
  const [err, setErr] = useState<string | null>(null);

  const net = networkOf(netId);
  const valid = isValidAddress(netId, address);
  const sample = SAMPLES[netId];

  const changeAddress = (v: string) => {
    setAddress(v);
    setErr(null);
    const d = v.trim() ? detectNetwork(v) : null;
    if (d && d.id !== netId && SAMPLES[d.id]) setNetId(d.id);
  };

  const run = useCallback(async () => {
    if (!valid || busy) return;
    // 무료는 하루 1회(단일 주소)만 — 한도에 걸리면 Pro 안내가 뜨고 점검은 시작하지 않는다.
    if (consume('quantum') === 'limit') return;
    setBusy(true);
    setErr(null);
    const r = await scanQuantum(netId, address.trim(), lang);
    setBusy(false);
    if (r.error) {
      refund('quantum');
      setErr(r.error);
      return;
    }
    setReport(r);
    setLastQuantum(r);
    logHistory({
      kind: 'quantum',
      title: t('q.historyTitle'),
      score: r.verdict?.score ?? 0,
      level: r.verdict?.level ?? 'warn',
      note: `${net.ticker} · ${shortAddr(r.address, 4)}`,
    });
  }, [address, busy, consume, lang, logHistory, net.ticker, netId, refund, setLastQuantum, t, valid]);

  const verdict = report?.verdict ?? null;

  return (
    <View>
      <View style={{ paddingHorizontal: S.screenX, marginTop: 14 }}>
        <Notice icon="shield" title={t('q.title')} body={t('q.intro')} />
      </View>

      <FreeVsPro pro={pro} />

      <Card style={{ marginHorizontal: S.screenX, marginTop: 12 }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
          <Text style={[T.micro]}>{t('wallet.network')}</Text>
          <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('q.readOnly')}</Text>
        </View>
        <NetworkSelect
          value={netId}
          onChange={(id) => {
            setNetId(id);
            setReport(null);
            setErr(null);
          }}
        />

        <View style={{ marginTop: 12 }}>
          <TextField
            value={address}
            onChangeText={changeAddress}
            placeholder={t('q.addressPh')}
            icon={net.family === 'evm' ? 'wallet' : 'globe'}
            autoCapitalize="none"
            right={
              address ? (
                <Pressable onPress={() => setAddress('')} hitSlop={8} focusable={false} accessibilityLabel={t('q.clear')}>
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
                active={address.toLowerCase() === w.address.toLowerCase()}
                onPress={() => {
                  setAddress(w.address);
                  setNetId((w.chainId as NetId) ?? 'eth');
                  setReport(null);
                  setErr(null);
                }}
              />
            ))}
          </View>
        ) : null}

        <Btn
          label={busy ? t('q.scanning') : t('q.scan')}
          variant="green"
          icon="scan"
          onPress={run}
          disabled={!valid || busy}
          style={{ marginTop: 14 }}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          {sample ? (
            <Pressable onPress={() => changeAddress(sample)} focusable={false} accessibilityLabel={t('q.sample')}>
              <Text style={{ fontSize: 11, color: C.textFaint }}>{t('q.sample')}</Text>
            </Pressable>
          ) : (
            <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('q.chainSoonShort')}</Text>
          )}
          <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('q.free')}</Text>
        </View>
        {!valid && address.trim() ? (
          <Text style={{ fontSize: 11.5, color: C.amberBright, marginTop: 8 }}>{t('q.invalid', { net: netName(net, lang) })}</Text>
        ) : null}
        {err ? <Text style={{ fontSize: 11.5, color: C.redBright, marginTop: 8 }}>{err}</Text> : null}
      </Card>

      {report && verdict ? <QuantumResult report={report} /> : null}

      {!report ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty icon="shield" title={t('q.emptyTitle')} body={t('q.emptyBody')} />
        </View>
      ) : null}

      <Text style={styles.footNote}>{t('q.footNote')}</Text>

      <BackupSection report={report} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// 무료 / Pro 구분 — 점검은 무료(하루 1회), 백업·다중 지갑·감시는 Pro
// ---------------------------------------------------------------------------
function FreeVsPro({ pro }: { pro: boolean }) {
  const t = useT();
  return (
    <Card style={{ marginHorizontal: S.screenX, marginTop: 10 }} pad={14}>
      <Text style={[T.micro, { color: C.textSub }]}>{t('q.fpTitle')}</Text>
      <View style={{ marginTop: 10, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
          <Pill label={t('q.fpFreeTag')} tone={pro ? 'neutral' : 'green'} size="xs" icon="check" />
          <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSub }}>{t('q.fpFree')}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 9 }}>
          <Pill label={t('q.fpProTag')} tone={pro ? 'green' : 'amber'} size="xs" icon="crown" />
          <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSub }}>{t('q.fpPro')}</Text>
        </View>
      </View>
      <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 10 }}>{t('q.fpNote')}</Text>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// 결과 카드
// ---------------------------------------------------------------------------
function QuantumResult({ report }: { report: QuantumReport }) {
  const { lang } = useStore();
  const t = useT();
  const net = networkOf(report.netId);
  const v = report.verdict!;
  const level = v.level;

  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('q.resultTitle')} />
      </View>
      <Card style={{ marginHorizontal: S.screenX }} pad={15} tone={v.exposure === 'hidden' || v.exposure === 'none' ? undefined : level}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {v.score == null ? (
            <View style={{ width: 92, alignItems: 'center' }}>
              <Text style={[T.numLg, { color: C.textFaint }]}>—</Text>
            </View>
          ) : (
            <ScoreRing score={v.score} size={92} stroke={8} label={levelLabel(lang, level)} />
          )}
          <View style={{ flex: 1, gap: 5 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pill label={`${netName(net, lang)} · ${net.ticker}`} tone="outline" size="xs" />
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{relTime(report.scannedAt, lang)}</Text>
            </View>
            <Text style={{ fontSize: 14.5, fontWeight: '700', color: C.text }} numberOfLines={2}>
              {t(
                v.exposure === 'exposed'
                  ? 'q.headExposed'
                  : v.exposure === 'structural'
                    ? 'q.headStructural'
                    : v.exposure === 'hidden'
                      ? 'q.headHidden'
                      : v.exposure === 'none'
                        ? 'q.headNone'
                        : 'q.unknownShort',
              )}
            </Text>
            <MonoLine text={shortAddr(report.address, 7)} color={C.textSub} size={11.5} />
            {report.balanceText ? <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.text }}>{report.balanceText}</Text> : null}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 13 }}>
          <Stat label={t('q.factSigned')} value={report.signedText ?? t('q.unknownShort')} />
        </View>
        {report.incomingText ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Stat label={t('q.factIncomingLabel')} value={report.incomingText} />
          </View>
        ) : null}
      </Card>

      {v.deductions.length ? (
        <Card style={{ marginHorizontal: S.screenX, marginTop: 10 }} pad={14}>
          <Text style={[T.micro, { color: C.textSub }]}>{t('q.whyTitle')}</Text>
          <View style={{ marginTop: 8, gap: 7 }}>
            {v.deductions.map((d) => (
              <View key={d.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: C.redBright, minWidth: 30 }}>-{d.points}</Text>
                <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSub }}>{t(DEDUCTION_KEY[d.id] ?? 'q.whyTitle')}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('q.guideTitle')} />
      </View>
      <View style={{ paddingHorizontal: S.screenX, gap: 8 }}>
        {report.guidance.map((g) => (
          <Card key={g} pad={13}>
            <View style={{ flexDirection: 'row', gap: 9, alignItems: 'flex-start' }}>
              <View style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: C.greenBg, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
                <Icon name={g === 'move-funds' ? 'alert' : 'check'} size={12} color={g === 'move-funds' ? C.redBright : C.greenBright} strokeWidth={2.4} />
              </View>
              <Text style={{ flex: 1, fontSize: 12, lineHeight: 18, color: C.textSub }}>{t(GUIDANCE_KEY[g])}</Text>
            </View>
          </Card>
        ))}
      </View>
      <Text style={styles.footNote}>{t('q.disclaimer')}</Text>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.surfaceAlt, borderRadius: 10, padding: 10 }}>
      <Text style={{ fontSize: 9.5, color: C.textFaint }}>{label}</Text>
      <Text style={{ fontSize: 12, fontWeight: '700', color: C.text, marginTop: 3, lineHeight: 17 }}>{value}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// ML-KEM-768 암호화 백업
// ---------------------------------------------------------------------------
function BackupSection({ report }: { report: QuantumReport | null }) {
  const store = useStore();
  const { lang, device, lastWallet, history, pro, openPro } = store;
  const t = useT();
  const [fp, setFp] = useState<string | null>(null);
  const [backups, setBackups] = useState<StoredBackup[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'green' | 'amber' | 'red'; text: string } | null>(null);
  const [opened, setOpened] = useState<{ title: string; text: string } | null>(null);
  const [paste, setPaste] = useState('');

  const refresh = useCallback(async () => {
    const [f, list] = await Promise.all([currentFingerprint(), listBackups()]);
    setFp(f);
    setBackups(list);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const create = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const dev = device ? analyzeDevice(device, lang) : null;
      const text = buildBackupText({
        lang,
        device,
        deviceFindings: dev?.findings ?? [],
        deviceScore: dev?.score ?? null,
        wallet: lastWallet,
        quantum: report,
        history,
      });
      const res = await pqcCreateBackup(t('q.bk.label'), text);
      if (!res.ok) {
        setMsg({ tone: 'red', text: t(res.error === 'NO_CSPRNG' ? 'q.bk.noRandom' : 'q.bk.secureUnavailable') });
        return;
      }
      setMsg({ tone: 'green', text: t('q.bk.created', { kb: String(res.backup.kb), fp: res.backup.fingerprint }) });
      await refresh();
    } catch {
      setMsg({ tone: 'red', text: t('q.bk.failed') });
    } finally {
      setBusy(false);
    }
  };

  const reveal = async (b: StoredBackup) => {
    const res = await restore(b.envelope);
    if (!res.ok) {
      setMsg({ tone: 'red', text: t(res.error === 'SECURE_STORE_UNAVAILABLE' ? 'q.bk.secureUnavailable' : 'q.bk.decryptFailed') });
      return;
    }
    setMsg(null);
    setOpened({ title: b.label, text: res.text });
  };

  const share = async (b: StoredBackup) => {
    const text = exportText(b);
    if (Platform.OS === 'web') {
      setOpened({ title: t('q.bk.exportTitle'), text });
      return;
    }
    try {
      await Share.share({ message: text, title: b.label });
    } catch {
      setOpened({ title: t('q.bk.exportTitle'), text });
    }
  };

  const restorePasted = async () => {
    if (!paste.trim()) return;
    const res = await restore(paste.trim());
    if (!res.ok) {
      setMsg({
        tone: 'red',
        text: t(res.error === 'SECURE_STORE_UNAVAILABLE' ? 'q.bk.secureUnavailable' : res.error === 'BAD_FORMAT' ? 'q.bk.badFormat' : 'q.bk.decryptFailed'),
      });
      setOpened(null);
      return;
    }
    setMsg(null);
    setPaste('');
    setOpened({ title: res.label ?? t('q.bk.openTitle'), text: res.text });
  };

  const remove = async (b: StoredBackup) => {
    setBackups(await deleteBackup(b.id));
    setMsg({ tone: 'amber', text: t('q.bk.deleted') });
    if (opened?.title === b.label) setOpened(null);
  };

  const summary = useMemo(() => {
    if (!opened) return null;
    try {
      const doc = JSON.parse(opened.text) as {
        scores?: { device?: number | null; wallet?: number | null; quantum?: number | null };
        recoveryChecklist?: string[];
      };
      return {
        scores: t('q.bk.scores', {
          device: doc.scores?.device == null ? '—' : String(doc.scores.device),
          wallet: doc.scores?.wallet == null ? '—' : String(doc.scores.wallet),
          quantum: doc.scores?.quantum == null ? '—' : String(doc.scores.quantum),
        }),
        checklist: doc.recoveryChecklist ?? [],
      };
    } catch {
      return null;
    }
  }, [opened, t]);

  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={t('q.bk.title')} />
      </View>

      {/* 이 기기 전용 경고 — 백업을 만들기 전에도, 만든 뒤에도 상시 눈에 띄게 둔다. */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={14} tone="warn">
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <Icon name="alert" size={15} color={C.amberBright} strokeWidth={2.2} />
            <Text style={{ flex: 1, fontSize: 12.5, lineHeight: 18, fontWeight: '800', color: C.amberBright }}>
              {t('q.bk.warnTitle')}
            </Text>
          </View>
          <Text style={{ fontSize: 11.5, lineHeight: 18, color: C.textSub, marginTop: 7 }}>{t('q.bk.warnBody')}</Text>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 6,
              marginTop: 9,
              paddingTop: 9,
              borderTopWidth: 1,
              borderTopColor: C.border,
            }}
          >
            <Icon name="lock" size={11} color={C.textFaint} />
            <Text style={{ flex: 1, fontSize: 10.5, lineHeight: 16, color: C.textFaint }}>{t('q.bk.readOnly')}</Text>
          </View>
        </Card>
      </View>

      {pro ? (
        <>
          <Card style={{ marginHorizontal: S.screenX, marginTop: 10 }} pad={15}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <Pill label={t('q.bk.badge')} tone="green" size="xs" icon="lock" />
              {fp ? <Pill label={t('q.bk.keyChip', { fp })} tone="outline" size="xs" /> : null}
            </View>
            <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 10 }}>{t('q.bk.sub')}</Text>

            <Btn
              label={busy ? t('q.bk.creating') : t('q.bk.create')}
              variant="green"
              icon="lock"
              onPress={create}
              disabled={busy}
              style={{ marginTop: 13 }}
            />

            {msg ? (
              <Text style={{ fontSize: 11.5, lineHeight: 17, color: msg.tone === 'red' ? C.redBright : msg.tone === 'amber' ? C.amberBright : C.greenBright, marginTop: 9 }}>
                {msg.text}
              </Text>
            ) : null}
            {msg?.tone === 'green' ? (
              <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.amberBright, marginTop: 6 }}>{t('q.bk.createdWarn')}</Text>
            ) : null}

            <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 10 }}>{t('q.bk.keyNote')}</Text>
          </Card>

          <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
            <Card pad={14}>
              <Text style={[T.micro, { color: C.textSub }]}>{t('q.bk.list', { n: backups.length })}</Text>
              {backups.length === 0 ? (
                <Text style={{ fontSize: 11.5, color: C.textFaint, marginTop: 8, lineHeight: 17 }}>{t('q.bk.none')}</Text>
              ) : (
                <View style={{ marginTop: 6 }}>
                  {backups.map((b, i) => (
                    <View key={b.id} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Icon name="lock" size={13} color={C.greenBright} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: C.text }} numberOfLines={1}>
                            {b.label}
                          </Text>
                          <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 2 }} numberOfLines={1}>
                            {relTime(b.createdAt, lang)} · {t('q.bk.sizeKb', { kb: String(b.kb) })} · {b.fingerprint}
                          </Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                        <MiniPill label={t('q.bk.reveal')} onPress={() => reveal(b)} />
                        <MiniPill label={t('q.bk.share')} onPress={() => share(b)} />
                        <MiniPill label={t('q.bk.delete')} onPress={() => remove(b)} tone={C.redBright} />
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </Card>
          </View>

          {opened ? (
            <View style={{ paddingHorizontal: S.screenX, marginTop: 10 }}>
              <Card pad={14}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <Icon name="unlock" size={13} color={C.greenBright} />
                  <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '700', color: C.text }} numberOfLines={1}>
                    {opened.title}
                  </Text>
                  <Pressable onPress={() => setOpened(null)} hitSlop={8} focusable={false} accessibilityLabel={t('common.close')}>
                    <Icon name="close" size={14} color={C.textFaint} />
                  </Pressable>
                </View>
                {summary ? (
                  <View style={{ marginTop: 8, gap: 6 }}>
                    <Text style={{ fontSize: 11, color: C.textSub }}>{summary.scores}</Text>
                    {summary.checklist.map((c, i) => (
                      <View key={i} style={{ flexDirection: 'row', gap: 7 }}>
                        <Icon name="check" size={11} color={C.greenBright} strokeWidth={2.6} />
                        <Text style={{ flex: 1, fontSize: 11, lineHeight: 16, color: C.textSub }}>{c}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <View style={{ backgroundColor: C.bgDeep, borderRadius: 8, padding: 9, marginTop: 9, borderWidth: 1, borderColor: C.border }}>
                  <Text selectable style={{ fontFamily: 'monospace', fontSize: 9.5, lineHeight: 14, color: C.textFaint }} numberOfLines={12}>
                    {opened.text}
                  </Text>
                </View>
                <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 7 }}>{t('q.bk.exportNote')}</Text>
              </Card>
            </View>
          ) : null}

          <View style={{ paddingHorizontal: S.screenX, marginTop: 10 }}>
            <Card pad={14}>
              <Text style={[T.micro, { color: C.textSub }]}>{t('q.bk.import')}</Text>
              <View style={{ marginTop: 8 }}>
                <TextField value={paste} onChangeText={setPaste} placeholder={t('q.bk.importPh')} icon="key" autoCapitalize="none" mono />
              </View>
              <Btn label={t('q.bk.importBtn')} variant="outline" icon="unlock" onPress={restorePasted} disabled={!paste.trim()} style={{ marginTop: 10 }} />
            </Card>
          </View>
        </>
      ) : (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 10 }}>
          <Card pad={15}>
            <Pill label={t('q.bk.proTag')} tone="green" size="xs" icon="crown" />
            <Text style={[T.h3, { marginTop: 10 }]}>{t('q.bk.proTitle')}</Text>
            <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 7 }}>{t('q.bk.proBody')}</Text>
            <Btn
              label={t('q.bk.proCta')}
              variant="green"
              icon="crown"
              onPress={() => openPro('pqc')}
              style={{ marginTop: 12 }}
            />
          </Card>
        </View>
      )}
      <View style={{ height: 20 }} />
    </>
  );
}

const styles = StyleSheet.create({
  footNote: { fontSize: 10.5, lineHeight: 16, color: C.textFaint, paddingHorizontal: S.screenX, paddingTop: 12 },
});
