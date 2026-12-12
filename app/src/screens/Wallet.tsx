import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T } from '../theme';
import { Btn, Card, Empty, LevelPill, MiniPill, Notice, Pill, ScoreRing, SectionTitle } from '../components/UI';
import { MonoLine, Row, ScanButton, TextField, Toggle } from '../components/Controls';
import { NetworkSelect } from '../components/NetworkSelect';
import { Icon } from '../components/Icon';
import {
  chainOf,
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
  capabilityLabel,
  detectNetwork,
  explorerUrl,
  isValidAddress,
  networkOf,
  resolveAutoSwitch,
  shortAddr,
  type NetId,
} from '../lib/networks';
import { isAddressReport, relTime, scanNetwork, type AddressReport, type ScanReport } from '../lib/multichain';
import { compareAddresses, checksumStateFor, type ChecksumState } from '../lib/checksum';
import { permissionGranted, pushBackendConfigured } from '../lib/push';
import { useStore } from '../store';
import type { Route } from '../nav';
import type { RiskLevel } from '../theme';

type Mode = 'approve' | 'compare' | 'watch';

const SAMPLE_TOKEN = '0xdAC17F958D2ee523a2206206994597C13D831ec7';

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

const CHECKSUM_KO: Record<ChecksumState, string> = {
  valid: '체크섬 일치(EIP-55)',
  invalid: '체크섬 불일치 — 오타 의심',
  'no-case': '체크섬 표기 없음',
  native: '내장 체크섬 정상',
  'bad-format': '형식 오류',
};

const CHECKSUM_TAG: Record<ChecksumState, { t: string; c: string }> = {
  valid: { t: '체크섬 OK', c: C.greenBright },
  invalid: { t: '체크섬 오류', c: C.redBright },
  'no-case': { t: '소문자', c: C.textFaint },
  native: { t: '체크섬 OK', c: C.greenBright },
  'bad-format': { t: '형식 오류', c: C.redBright },
};

const placeholderFor = (netId: NetId, contract = false) => {
  const n = networkOf(netId);
  if (contract) return '0x… 토큰·컨트랙트 주소';
  switch (n.family) {
    case 'evm':
    case 'vet':
      return '0x… 지갑 주소';
    case 'btc':
      return 'bc1… / 1… / 3… 비트코인 주소';
    case 'solana':
      return 'Base58 솔라나 지갑 주소';
    case 'xrp':
      return 'r… 리플 주소';
    case 'xlm':
      return 'G… 스텔라 주소';
    case 'tron':
      return 'T… 트론 주소';
    case 'doge':
      return 'D… 도지코인 주소';
    case 'ltc':
      return 'L… / ltc1… 라이트코인 주소';
    case 'bch':
      return 'bitcoincash:q… / 1…';
    case 'ton':
      return 'EQ… / UQ… 톤 주소';
    case 'hbar':
      return '0.0.123456';
    case 'ada':
      return 'addr1… 카르다노 주소';
    case 'dot':
      return '1… 폴카도트 주소';
    case 'near':
      return 'name.near';
    case 'apt':
    case 'sui':
      return '0x… (64자리)';
    case 'algo':
      return '58자리 알고랜드 주소';
    case 'icp':
      return 'aaaaa-bbbbb-ccccc-…';
    case 'fil':
      return 'f1… / f3… 파일코인 주소';
    case 'xmr':
      return '4… / 8… 모네로 주소';
    default:
      return '지갑 주소';
  }
};

export function WalletScreen({ go, mode: initial }: { go: (r: Route) => void; mode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initial ?? 'approve');
  const store = useStore();
  const { pro, scansLeft } = store;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <Text style={[T.micro]}>지갑 보안</Text>
            <Text style={[T.display, { marginTop: 6 }]}>승인과 송금 주소</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Pill
              label={
                mode === 'watch'
                  ? pro
                    ? 'Pro · 감시'
                    : 'Pro 전용'
                  : mode === 'compare'
                    ? '무료 · 무제한'
                    : pro
                      ? 'Pro · 무제한'
                      : `무료 ${scansLeft('wallet')}회 남음`
              }
              tone={pro ? 'green' : 'outline'}
            />
            <Pill label="읽기 전용" tone="neutral" icon="lock" size="xs" />
          </View>
        </View>
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 16 }}>
        <View style={styles.segmentTrack}>
          {(
            [
              { key: 'approve', label: '지갑 스캔' },
              { key: 'compare', label: '주소 대조' },
              { key: 'watch', label: '실시간 감시' },
            ] as { key: Mode; label: string }[]
          ).map((t) => {
            const on = mode === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => setMode(t.key)}
                focusable={false}
                accessibilityLabel={`탭: ${t.label}`}
                style={[styles.segmentItem, on && { backgroundColor: C.surfaceHi }]}
              >
                <Text style={{ fontSize: 12, fontWeight: on ? '700' : '600', color: on ? C.text : C.textFaint }} numberOfLines={1}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {mode === 'approve' ? <ScanPanel go={go} /> : null}
      {mode === 'compare' ? <ComparePanel /> : null}
      {mode === 'watch' ? <WatchPanel go={go} /> : null}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// 1) 지갑 스캔 (Approve 또는 주소·출금 점검)
// ---------------------------------------------------------------------------
function ScanPanel({ go }: { go: (r: Route) => void }) {
  const { wallets, selected, lastWallet, pro, scansLeft, consume, refund, setLastWallet, logHistory, addWallet, openPro } = useStore();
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
      setAutoNote(`주소에서 자동 감지: ${networkOf(auto).ko}(${networkOf(auto).ticker})`);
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
          ? `이 주소는 ${networkOf(d.id).ko}(${networkOf(d.id).ticker}) 형식입니다. 위에서 코인을 바꿔 주세요.`
          : `${net.ko}(${net.ticker}) 주소 형식과 맞지 않습니다.`,
      );
      return;
    }
    if (consume('wallet') === 'limit') return;
    setBusy(true);
    setErr(null);
    setSavedNotice(null);

    if (target === 'contract' && net.goPlus) {
      const c = await scanContract(net.goPlus as ChainId, address.trim());
      setContract(c);
      setBusy(false);
      if (c.error && !c.findings.length) {
        refund('wallet');
        return;
      }
      logHistory({
        kind: 'contract',
        title: `컨트랙트 검사 · ${c.symbol || c.name}`,
        score: c.score,
        level: c.level,
        note: `${net.ticker} · 항목 ${c.findings.length}`,
      });
      return;
    }

    const r = await scanNetwork(netId, address.trim());
    setReport(r);
    setBusy(false);
    setVisible(30);
    if (r.error) {
      setErr(`${r.error} — 무료 횟수는 차감하지 않았습니다.`);
      refund('wallet');
      return;
    }
    if (!isAddressReport(r)) {
      setLastWallet(r);
      logHistory({
        kind: 'wallet',
        title: `지갑 승인 ${r.total}건`,
        score: r.score,
        level: r.level,
        note: `${net.ticker} · ${shortAddr(address, 4)}`,
      });
    } else if (r.live) {
      logHistory({
        kind: 'address',
        title: `${net.ko} 주소 점검`,
        score: r.score,
        level: r.level,
        note: `${net.ticker} · ${r.findings.length}개 항목`,
      });
    }
    const saved = wallets.some((w) => w.address.toLowerCase() === address.trim().toLowerCase() && w.chainId === netId);
    if (!saved) setSavedNotice('이 지갑을 저장하면 홈 진단과 감시에 함께 쓰입니다.');
  };

  const filtered = useMemo(() => {
    if (!report || isAddressReport(report)) return [];
    if (filter === 'all') return report.findings;
    return report.findings.filter((f) => f.level === filter);
  }, [report, filter]);

  const save = () => {
    const res = addWallet({ address: address.trim(), chainId: netId, label: `${net.ticker} 지갑` });
    if (res === 'added') setSavedNotice('저장했습니다. 홈 진단과 감시 목록에 반영됩니다.');
    else if (res === 'duplicate') setSavedNotice('이미 저장된 지갑입니다.');
    else setSavedNotice(null);
  };

  const walletReport = report && !isAddressReport(report) ? report : null;
  const addressReport = report && isAddressReport(report) ? report : null;

  return (
    <View>
      <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9 }}>
          <Text style={[T.micro]}>코인 · 네트워크</Text>
          <Text style={{ fontSize: 10.5, color: C.textFaint }}>{net.live ? '공개 API 실시간 조회' : '형식 검사 · 연결 준비 중'}</Text>
        </View>

        <NetworkSelect value={netId} onChange={changeNet} autoNote={autoNote} />

        {net.goPlus ? (
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
            <MiniPill label="지갑 주소" active={target === 'wallet'} onPress={() => { setTarget('wallet'); setErr(null); }} />
            <MiniPill label="토큰·컨트랙트" active={target === 'contract'} onPress={() => { setTarget('contract'); setErr(null); }} />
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
                <Pressable onPress={() => { setAddress(''); setAutoNote(null); }} hitSlop={8} focusable={false} accessibilityLabel="지우기">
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
              ? '조회 중…'
              : target === 'contract'
                ? '토큰 위험 검사'
                : net.approve
                  ? 'Approve 승인 스캔'
                  : '주소·출금 안전 점검'
          }
          sub={
            pro
              ? net.approve
                ? `${net.ticker} 승인·위임 권한을 실제 조회합니다`
                : `${net.ticker} 잔액·최근 입출금을 실제 조회합니다`
              : `오늘 ${scansLeft('wallet')}회 남음 · 지갑은 무료 1개`
          }
          onPress={run}
          busy={busy}
          disabled={!valid}
          icon="search"
        />

        {!valid && address.trim() ? (
          <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 8 }}>
            {net.ko} 주소 형식으로 인식되지 않았습니다. 형식이 맞으면 스캔 버튼이 켜집니다.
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
              accessibilityLabel="예시 주소 넣기"
            >
              <Text style={{ fontSize: 11, color: C.textFaint }}>예시 {net.ticker} 주소 넣기</Text>
            </Pressable>
          ) : (
            <Text style={{ fontSize: 10.5, color: C.textFaint }}>예시 주소 준비 중</Text>
          )}
          {report && !isAddressReport(report) && !wallets.some((w) => w.address.toLowerCase() === report.address.toLowerCase() && w.chainId === netId) ? (
            <Btn label="이 지갑 저장" small variant="outline" onPress={save} />
          ) : null}
        </View>

        {err ? <Text style={{ fontSize: 11.5, color: C.redBright, marginTop: 8 }}>{err}</Text> : null}
        {savedNotice ? <Text style={{ fontSize: 11.5, color: C.greenBright, marginTop: 8 }}>{savedNotice}</Text> : null}
      </Card>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
        {net.approve ? (
          <Notice
            icon="lock"
            body="개인키·시드구문은 절대 요구하지 않습니다. 주소만 입력하면 공개 온체인 데이터로 승인·위임을 조회합니다."
          />
        ) : (
          <Notice
            icon="shield"
            body={`${net.ko}는 구조상 무제한 Approve(승인) 권한 탈취가 발생하지 않습니다. 대신 주소 잔액과 최근 출입금으로 이상 출금 여부를 확인합니다.`}
          />
        )}
      </View>

      {walletReport && !walletReport.error ? <ApprovalResult report={walletReport} netId={netId} run={run} filter={filter} setFilter={setFilter} filtered={filtered} expanded={expanded} setExpanded={setExpanded} visible={visible} setVisible={setVisible} /> : null}
      {addressReport && !addressReport.error ? <AddressResult report={addressReport} /> : null}

      {target === 'contract' && contract ? (
        <ContractResult contract={contract} run={run} />
      ) : null}

      {!report && !contract && target === 'wallet' ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty
            icon="scan"
            title={`${net.ko} 주소를 점검하세요`}
            body={
              net.approve
                ? '주소를 입력하고 스캔하면 토큰별 승인·무제한 승인·악성 컨트랙트를 한눈에 보여 드립니다. 개인키는 필요 없습니다.'
                : '주소를 입력하면 잔액과 최근 입출금을 실제 온체인 데이터로 확인합니다. 개인키는 필요 없습니다.'
            }
          />
        </View>
      ) : null}

      {target === 'contract' && !contract ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty
            icon="shield"
            title="토큰·컨트랙트 주소를 검사하세요"
            body="허니팟, 매수·매도 세금, 무한 발행, 숨은 소유자, 승인 남용 패턴을 실제 온체인 데이터로 확인합니다."
          />
        </View>
      ) : null}

      {!pro ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 8 }}>
          <Card pad={14} onPress={() => openPro('wallet')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <Icon name="crown" size={18} color={C.amberBright} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.text }}>다중 지갑 · 무제한 스캔</Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>Pro 월 2,900원 · 연 24,000원</Text>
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
  const net = networkOf(report.netId ?? netId);
  const revoke = (spender: string) => {
    if (net.goPlus) return Linking.openURL(revokeUrl(net.goPlus, report.address));
    if (net.id === 'trx') return Linking.openURL(`https://tronscan.org/#/wallet/approvals`);
    return Linking.openURL('https://revoke.cash');
  };
  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label="스캔 결과" right="새로고침" onRight={run} />
      </View>
      <Card style={{ marginHorizontal: S.screenX }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ScoreRing score={report.score} size={92} stroke={8} label={LEVEL[report.level].ko} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pill label={`${net.ko} · ${net.ticker}`} tone="outline" size="xs" />
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{relTime(report.scannedAt)}</Text>
            </View>
            <MonoLine text={shortAddr(report.address, 7)} color={C.text} size={12.5} />
            <View style={{ flexDirection: 'row', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
              <Pill label={`전체 ${report.total}`} tone="neutral" size="xs" />
              {report.dangerCount ? <Pill label={`위험 ${report.dangerCount}`} tone="red" size="xs" /> : null}
              {report.warnCount ? <Pill label={`주의 ${report.warnCount}`} tone="amber" size="xs" /> : null}
              <Pill label={`안전 ${report.safeCount}`} tone="green" size="xs" />
            </View>
          </View>
        </View>

        {report.note ? (
          <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 10 }}>{report.note}</Text>
        ) : null}

        {report.phishingFlags.length ? (
          <View style={{ marginTop: 12, backgroundColor: C.redBg, borderRadius: 10, padding: 10 }}>
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.redBright, marginBottom: 3 }}>이 주소는 평판 위험 신호가 있습니다</Text>
            <Text style={{ fontSize: 11, lineHeight: 16, color: C.textSub }}>{report.phishingFlags.join(' · ')}</Text>
          </View>
        ) : null}
      </Card>

      <View style={{ paddingHorizontal: S.screenX, flexDirection: 'row', gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
        <MiniPill label={`전체 ${report.total}`} active={filter === 'all'} onPress={() => { setFilter('all'); setVisible(30); }} />
        <MiniPill label={`위험 ${report.dangerCount}`} active={filter === 'danger'} onPress={() => setFilter('danger')} tone={C.redBright} />
        <MiniPill label={`주의 ${report.warnCount}`} active={filter === 'warn'} onPress={() => setFilter('warn')} tone={C.amberBright} />
        <MiniPill label={`안전 ${report.safeCount}`} active={filter === 'safe'} onPress={() => setFilter('safe')} tone={C.greenBright} />
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 10, gap: 8 }}>
        {filtered.length === 0 ? (
          report.total === 0 ? (
            <Empty
              icon="shieldCheck"
              title={`${net.ticker} 위임·승인 항목이 없습니다`}
              body="이 지갑에는 현재 위임된 토큰 승인이 없습니다. 새 승인은 실시간 감시(Pro)에서 알려 드립니다."
            />
          ) : (
            <Empty title="해당 항목이 없습니다" body="다른 등급을 선택해 보세요." icon="check" />
          )
        ) : (
          filtered.slice(0, visible).map((f) => {
            const open = expanded === f.id;
            return (
              <Card key={f.id} pad={0} tone={f.level === 'safe' ? undefined : f.level} style={{ overflow: 'hidden' }}>
                <Pressable onPress={() => setExpanded(open ? null : f.id)} focusable={false} accessibilityLabel={`${f.tokenSymbol} 승인 상세`}>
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
                        {f.malicious ? <Pill label="악성" tone="red" size="xs" /> : null}
                        {!f.verified && !f.trusted ? <Pill label="미검증" tone="amber" size="xs" /> : null}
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
                          승인 시각 {new Date(f.approvedAt * 1000).toISOString().slice(0, 10)}
                        </Text>
                      ) : null}
                      <MonoLine text={`승인 대상 ${shortAddr(f.spender, 8)}`} size={10.5} />
                      <MonoLine text={`토큰 ${shortAddr(f.tokenAddress, 8)}`} size={10.5} />
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                      <Btn label={net.id === 'sol' ? '승인 해제 방법' : '승인 회수'} small variant="danger" icon="external" onPress={() => revoke(f.spender)} style={{ flex: 1 }} />
                      {net.goPlus ? (
                        <Btn
                          label="컨트랙트"
                          small
                          variant="outline"
                          onPress={() => Linking.openURL(explorerAddress(net.goPlus!, f.spender))}
                        />
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 7 }}>
                      회수는 앱이 서명하지 않습니다. {net.id === 'sol' ? '팬텀·솔플레어에서 지갑을 직접 열어 해제하세요.' : '지갑을 직접 연결해 진행하세요.'}
                    </Text>
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
        {filtered.length > visible ? (
          <Btn
            label={`${Math.min(30, filtered.length - visible)}건 더 보기 (남은 ${filtered.length - visible}건)`}
            small
            variant="outline"
            onPress={() => setVisible(visible + 30)}
            style={{ alignSelf: 'center', marginTop: 4 }}
          />
        ) : null}
      </View>

      <Text style={styles.footNote}>
        {net.id === 'sol'
          ? 'Solana 공개 RPC getTokenAccountsByOwner 실시간 조회 · 위임(delegate)이 설정된 토큰 계정을 표시합니다. 보유 상위 3개 토큰은 GoPlus Solana 위험도 함께 확인합니다.'
          : net.id === 'trx'
            ? 'TronScan 승인 목록·TronGrid 계정 실시간 조회 · TRC-20 승인을 표시합니다. 지갑에서 직접 Revoke 하세요.'
            : 'GoPlus token_approval_security 실시간 조회 · 승인 금액이 Unlimited 또는 2^128 이상이면 무제한으로 표시합니다. 표시되지 않는 승인은 Revoke.cash에서 한 번 더 확인하세요.'}
      </Text>
    </>
  );
}

function AddressResult({ report }: { report: AddressReport }) {
  const net = networkOf(report.netId);
  const link = explorerUrl(report.netId, report.address);
  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={report.live ? '주소 안전 점검 결과' : '주소 형식 확인'} />
      </View>
      <Card style={{ marginHorizontal: S.screenX }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {report.live ? (
            <ScoreRing score={report.score} size={92} stroke={8} label={LEVEL[report.level].ko} />
          ) : (
            <View style={{ width: 92, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.greenBg, borderWidth: 1, borderColor: C.greenLine, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="check" size={26} color={C.greenBright} strokeWidth={3} />
              </View>
              <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 7 }}>형식 정상</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 5 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pill label={`${net.ko} · ${net.ticker}`} tone="outline" size="xs" />
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>{relTime(report.scannedAt)}</Text>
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
            {report.txCount != null ? <Stat label="거래 수" value={`${report.txCount}`} /> : null}
            {report.receivedText ? <Stat label="전체 수령" value={report.receivedText} /> : null}
            {report.sentText ? <Stat label="전체 출금" value={report.sentText} /> : null}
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
            <Text style={[T.micro, { color: C.textSub }]}>최근 입출금</Text>
            <View style={{ marginTop: 6 }}>
              {report.recent.map((t, i) => (
                <View key={`${t.hash ?? i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: C.border }}>
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 8,
                      backgroundColor: t.dir === 'in' ? C.greenBg : C.redBg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name={t.dir === 'in' ? 'arrowUpRight' : 'send'} size={12} color={t.dir === 'in' ? C.greenBright : C.redBright} strokeWidth={2.2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: C.text }} numberOfLines={1}>
                      {t.dir === 'in' ? '입금' : '출금'} · {t.amount}
                    </Text>
                    <Text style={{ fontSize: 10, color: C.textFaint }} numberOfLines={1}>
                      {t.counter} · {t.when}
                    </Text>
                  </View>
                  {t.hash ? (
                    <Pressable onPress={() => Linking.openURL(`https://mempool.space/tx/${t.hash}`)} hitSlop={8} focusable={false} accessibilityLabel="거래 보기">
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
          <Btn label="익스플로러에서 주소 보기" small variant="outline" icon="external" onPress={() => Linking.openURL(link)} />
        </View>
      ) : null}

      <Text style={styles.footNote}>{report.live ? '공개 온체인 API 실시간 조회 결과입니다. 잔액·최근 거래는 조회 시점 기준입니다.' : '온체인 실시간 조회는 연결 준비 중입니다. 주소 형식과 송금 주소 대조는 지금도 사용할 수 있습니다.'}</Text>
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
  return (
    <>
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label="컨트랙트 검사 결과" right="새로고침" onRight={run} />
      </View>
      <Card style={{ marginHorizontal: S.screenX }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ScoreRing score={contract.score} size={92} stroke={8} label={LEVEL[contract.level].ko} />
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }} numberOfLines={1}>
              {contract.isToken ? `${contract.symbol || '토큰'}` : contract.name}
            </Text>
            <Text style={{ fontSize: 11, color: C.textFaint }} numberOfLines={1}>
              {contract.isToken ? contract.name : '승인 대상 컨트랙트'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
              <Pill label={chainOf(contract.chainId).ko} tone="outline" size="xs" />
              <Pill label={contract.isToken ? '토큰' : '컨트랙트'} tone="neutral" size="xs" />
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
            <Row icon="shieldCheck" title="위험 신호가 발견되지 않았습니다" sub="허니팟·과도한 세금·숨은 소유자·승인 남용 패턴이 없습니다." tone={C.greenBright} />
          </Card>
        )}
      </View>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 10, flexDirection: 'row', gap: 8 }}>
        <Btn
          label="익스플로러에서 보기"
          small
          variant="outline"
          icon="external"
          onPress={() => Linking.openURL(explorerAddress(contract.chainId, contract.address))}
        />
      </View>
      <Text style={styles.footNote}>
        GoPlus token_security·approval_security·address_security 실시간 조회 결과입니다. 소스 미공개·프록시 컨트랙트는 실제 동작이 다를 수 있으니 소액으로 먼저 확인하세요.
      </Text>
    </>
  );
}

// ---------------------------------------------------------------------------
// 2) 송금 주소 대조 — 30개 코인 공통
// ---------------------------------------------------------------------------
function ComparePanel() {
  const { logHistory } = useStore();
  const [original, setOriginal] = useState('');
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<ReturnType<typeof compareAddresses> | null>(null);
  const [risk, setRisk] = useState<{ flags: string[]; checked: boolean; loading: boolean }>({ flags: [], checked: false, loading: false });

  const run = async () => {
    const r = compareAddresses(original, pasted);
    setResult(r);
    logHistory({
      kind: 'address',
      title: r.equal ? '송금 주소 대조 — 일치' : '송금 주소 대조 — 불일치',
      score: r.level === 'safe' ? 100 : r.level === 'warn' ? 65 : 20,
      level: r.level,
      note: `유사도 ${r.similarity}%`,
    });
    if (r.validFormat && r.otherNetwork && networkOf(r.otherNetwork).family === 'evm') {
      setRisk({ flags: [], checked: false, loading: true });
      const data = await fetchAddressRisk('1', pasted.trim());
      setRisk({ flags: phishingFlags(data), checked: true, loading: false });
    } else {
      setRisk({ flags: [], checked: false, loading: false });
    }
  };

  const tone = result ? LEVEL[result.level] : null;

  return (
    <View>
      <View style={{ paddingHorizontal: S.screenX, marginTop: 14 }}>
        <Notice
          icon="copy"
          title="클립보드 하이재킹 확인"
          body="받은 주소와 붙여넣은 주소를 비교합니다. 악성 앱이 클립보드의 주소를 비슷한 주소로 바꾸는 수법을 잡아냅니다. 비트코인·리플·스텔라 등 30개 코인 주소를 자동 인식합니다."
        />
      </View>

      <Card style={{ marginHorizontal: S.screenX, marginTop: 12 }} pad={15}>
        <Text style={[T.micro]}>원본 주소 (받은 주소)</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={original}
            onChangeText={(v) => {
              setOriginal(v);
              setResult(null);
            }}
            placeholder="받은 주소를 붙여넣으세요"
            icon="wallet"
            mono
          />
          {original.trim() ? <ChecksumLine value={original} /> : null}
        </View>

        <View style={{ alignItems: 'center', marginVertical: 6 }}>
          <Icon name="chevronDown" size={16} color={C.textFaint} />
        </View>

        <Text style={[T.micro]}>붙여넣은 주소 (보내려는 주소)</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={pasted}
            onChangeText={(v) => {
              setPasted(v);
              setResult(null);
            }}
            placeholder="보내려는 주소를 붙여넣으세요"
            icon="send"
            mono
          />
          {pasted.trim() ? <ChecksumLine value={pasted} /> : null}
        </View>

        <Btn label="주소 대조하기" variant="green" icon="check" onPress={run} disabled={!original.trim() || !pasted.trim()} style={{ marginTop: 14 }} />
        <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 9, textAlign: 'center' }}>무료 · 횟수 제한 없음 · 서명 없이 문자열만 비교합니다</Text>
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
                  {result.equal ? '두 주소가 동일합니다' : `유사도 ${result.similarity}%`}
                </Text>
              </View>
              <LevelPill level={result.level} />
            </View>

            {result.network ? (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                <Pill label={`원본 ${networkOf(result.network).ticker}`} tone="outline" size="xs" />
                {result.otherNetwork ? <Pill label={`붙여넣음 ${networkOf(result.otherNetwork).ticker}`} tone="outline" size="xs" /> : null}
              </View>
            ) : null}

            {!result.validFormat ? null : (
              <View style={{ marginTop: 14, gap: 8 }}>
                <Text style={{ fontSize: 10, letterSpacing: 0.8, fontWeight: '700', color: C.textFaint }}>원본</Text>
                <AddressDiff text={original} compare={pasted} />
                <Text style={{ fontSize: 10, letterSpacing: 0.8, fontWeight: '700', color: C.textFaint, marginTop: 2 }}>붙여넣음</Text>
                <AddressDiff text={pasted} compare={original} />
              </View>
            )}

            <View style={{ marginTop: 14, gap: 7 }}>
              <CheckLine state={checkState(result.originalChecksum)} label={`원본 · ${CHECKSUM_KO[result.originalChecksum]}`} />
              <CheckLine state={checkState(result.pastedChecksum)} label={`붙여넣음 · ${CHECKSUM_KO[result.pastedChecksum]}`} />
              <CheckLine state={result.equal ? 'ok' : 'bad'} label={result.equal ? '주소 일치' : '주소 불일치 — 보내지 마세요'} />
              {result.samePrefix || result.sameSuffix ? (
                <CheckLine
                  state={result.samePrefix && result.sameSuffix ? 'bad' : 'warn'}
                  label={`앞자리 ${result.samePrefix ? '같음' : '다름'} · 뒷자리 ${result.sameSuffix ? '같음' : '다름'}`}
                />
              ) : null}
            </View>
          </Card>

          <Card pad={15}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[T.micro]}>악성 주소 평판</Text>
              {risk.loading ? <Text style={{ fontSize: 10.5, color: C.textFaint }}>조회 중…</Text> : null}
            </View>
            {risk.loading ? null : risk.flags.length ? (
              <View style={{ marginTop: 8 }}>
                <Pill label={`위험 신호 ${risk.flags.length}`} tone="red" />
                <Text style={{ fontSize: 11.5, color: C.textSub, marginTop: 6, lineHeight: 17 }}>{risk.flags.join(' · ')}</Text>
              </View>
            ) : (
              <Text style={{ fontSize: 11.5, color: C.textSub, marginTop: 7, lineHeight: 17 }}>
                {risk.checked
                  ? '공개 평판 데이터에서 악성·피싱 이력이 발견되지 않았습니다.'
                  : 'EVM(0x…) 주소를 대조하면 붙여넣은 주소의 GoPlus 평판도 함께 조회합니다. 비EVM 주소는 형식·일치 여부로 판단합니다.'}
              </Text>
            )}
          </Card>

          <Card pad={15}>
            <Text style={[T.h3, { marginBottom: 8 }]}>왜 중요한가요</Text>
            {result.reasons.map((r, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
                <Icon name="info" size={13} color={tone?.fg ?? C.textSub} />
                <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSub }}>{r}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 4 }}>
              실제 송금은 지갑 앱에서 하세요. 이 화면은 주소 문자열만 비교하며 어떤 트랜잭션도 만들지 않습니다.
            </Text>
          </Card>
        </View>
      ) : (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 10 }}>
          <Empty icon="copy" title="두 주소를 붙여넣어 대조하세요" body="앞 6자리·뒤 4자리가 같은 유사 주소를 잡아냅니다. 비트코인·솔라나·리플 등 모든 지원 코인에서 동작합니다." />
        </View>
      )}
      <View style={{ height: 20 }} />
    </View>
  );
}

const checkState = (s: ChecksumState): 'ok' | 'warn' | 'bad' => (s === 'valid' || s === 'native' ? 'ok' : s === 'no-case' ? 'warn' : 'bad');

function ChecksumLine({ value }: { value: string }) {
  const d = detectNetwork(value);
  const s = d ? checkTagState(d.id, value) : 'bad-format';
  const tag = CHECKSUM_TAG[s];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 }}>
      <Icon name={s === 'valid' || s === 'native' ? 'check' : s === 'no-case' ? 'info' : 'alert'} size={10} color={tag.c} strokeWidth={2.4} />
      <Text style={{ fontSize: 10, color: tag.c }}>
        {d ? `${networkOf(d.id).ticker} · ` : ''}
        {CHECKSUM_KO[s]}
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
  const { pro, wallets, watch, alerts, setWatchEnabled, setInterval, setAlerts, openPro, pushLabel, enablePush } = useStore();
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
          <Text style={[T.h1, { marginTop: 12 }]}>지갑을 24시간 감시합니다</Text>
          <Text style={[T.bodySm, { marginTop: 8, lineHeight: 20 }]}>
            서버가 주기적으로 승인 목록을 다시 조회해, 새 승인·무제한 승인·악성 컨트랙트 승인이 생기면 폰으로 알려 드립니다.
          </Text>
          <View style={{ marginTop: 14, gap: 9 }}>
            <WatchPerk icon="activity" text="새 승인·무제한 승인 감지" />
            <WatchPerk icon="shieldAlert" text="악성 주소·피싱 승인 즉시 알림" />
            <WatchPerk icon="phone" text="접근성 권한 변화 알림" />
            <WatchPerk icon="wallet" text="지갑 개수 제한 없음" />
          </View>
          <Btn label="Pro 시작 · 월 2,900원" variant="green" icon="crown" onPress={() => openPro('watch')} style={{ marginTop: 16 }} />
          <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 8, textAlign: 'center' }}>연 24,000원(월 2,000원꼴)도 있습니다</Text>
        </Card>
        <View style={{ marginTop: 12 }}>
          <Notice icon="lock" body="감시는 공개 주소 조회만 합니다. 알림 서버에는 지갑 주소·체인·푸시 토큰만 저장되고, 개인키·서명 권한은 받지 않습니다." />
        </View>
      </View>
    );
  }

  return (
    <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 12 }}>
      <Card pad={16}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text style={[T.h3]}>감시 켜기</Text>
            <Text style={{ fontSize: 11, color: C.textFaint, marginTop: 3 }}>
              {watch.enabled ? `서버가 ${watch.intervalMin}분마다 승인을 다시 확인합니다` : '꺼져 있으면 알림을 보내지 않습니다'}
            </Text>
          </View>
          <Toggle
            value={watch.enabled}
            onChange={(v) => {
              setWatchEnabled(v);
              if (v) void enablePush();
            }}
            label="실시간 감시"
          />
        </View>

        <View style={{ height: 1, backgroundColor: C.border, marginVertical: 14 }} />

        <Text style={[T.micro]}>확인 주기</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
          {[15, 60, 180].map((m) => (
            <MiniPill key={m} label={m < 60 ? `${m}분` : `${m / 60}시간`} active={watch.intervalMin === m} onPress={() => setInterval(m)} />
          ))}
        </View>

        <View style={{ height: 1, backgroundColor: C.border, marginVertical: 14 }} />

        <Text style={[T.micro]}>알림 종류</Text>
        <View style={{ marginTop: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Toggle value={alerts.approval} onChange={(v) => setAlerts('approval', v)} label="승인 알림" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>지갑 승인 변화</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>새 승인 · 무제한 승인 · 악성 승인</Text>
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: C.border, marginVertical: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Toggle value={alerts.accessibility} onChange={(v) => setAlerts('accessibility', v)} label="기기 알림" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>접근성·원격제어 변화</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>기기 점검에서 새 위험이 보일 때</Text>
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: C.border, marginVertical: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Toggle value={alerts.phishing} onChange={(v) => setAlerts('phishing', v)} label="피싱 알림" />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: C.text }}>피싱·악성 주소 경고</Text>
              <Text style={{ fontSize: 10.5, color: C.textFaint }}>감시 지갑이 악성 주소와 상호작용할 때</Text>
            </View>
          </View>
        </View>
      </Card>

      <Card pad={16}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[T.micro]}>감시 지갑 {wallets.length}개</Text>
          <Btn label="지갑 추가" small variant="outline" icon="plus" onPress={() => go({ name: 'wallet', mode: 'approve' })} />
        </View>
        <View style={{ marginTop: 8 }}>
          {wallets.length === 0 ? (
            <Text style={{ fontSize: 11.5, color: C.textFaint, paddingVertical: 12 }}>감시할 지갑이 없습니다. 지갑 스캔에서 주소를 저장하세요.</Text>
          ) : (
            wallets.map((w, i) => (
              <View key={`${w.chainId}-${w.address}`}>
                {i ? <View style={{ height: 1, backgroundColor: C.border }} /> : null}
                <Row
                  icon="wallet"
                  title={`${w.label} · ${networkOf(w.chainId).ticker}`}
                  sub={shortAddr(w.address, 8)}
                  right={<Pill label={watch.enabled ? '감시 중' : '대기'} tone={watch.enabled ? 'green' : 'neutral'} size="xs" />}
                />
              </View>
            ))
          )}
        </View>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>
          서버 푸시 감시는 지금 EVM 체인(Ethereum·BNB·Polygon·Base·Arbitrum·Optimism·Avalanche) 승인을 지원합니다. 솔라나·트론·비트코인 등은 앱에서 수동 점검하세요.
        </Text>
      </Card>

      <Card pad={16}>
        <Text style={[T.micro]}>푸시 상태</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: pushLabel.includes('등록') ? C.greenBright : perm ? C.amberBright : C.textFaint,
            }}
          />
          <Text style={{ flex: 1, fontSize: 12, color: C.textSub }}>{pushLabel}</Text>
        </View>
        <Text style={{ fontSize: 10.5, lineHeight: 16, color: C.textFaint, marginTop: 8 }}>
          {pushBackendConfigured()
            ? 'Supabase 워커(watch-check)가 등록된 지갑의 승인을 다시 조회하고 Expo Push로 보냅니다.'
            : '알림 서버(Supabase)가 아직 연결되지 않았습니다. 감시 목록은 기기에 저장되고, 서버를 연결하면 푸시가 켜집니다.'}
        </Text>
        {!perm ? (
          <Btn label="알림 권한 허용" small variant="outline" icon="bell" onPress={() => enablePush()} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        ) : null}
      </Card>

      <Notice icon="lock" body="서버에는 지갑 공개 주소·체인·푸시 토큰만 저장됩니다. 개인키·시드구문·서명 권한은 어디에도 보내지 않으며, 알림은 읽기 전용 조회 결과입니다." />
    </View>
  );
}

function WatchPerk({ icon, text }: { icon: Parameters<typeof Icon>[0]['name']; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
      <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: C.greenBg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={13} color={C.greenBright} />
      </View>
      <Text style={{ fontSize: 12, color: C.textSub }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: S.screenX, paddingTop: 14 },
  segmentTrack: { flexDirection: 'row', backgroundColor: C.surfaceAlt, borderRadius: 12, padding: 3, gap: 2 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9, outlineWidth: 0 } as object,
  footNote: { fontSize: 10, lineHeight: 15, color: C.textFaint, paddingHorizontal: S.screenX, paddingTop: 14 },
});
