import React, { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T } from '../theme';
import { Btn, Card, Empty, IconButton, LevelPill, MiniPill, Notice, Pill, ScoreRing, SectionTitle } from '../components/UI';
import { ChainChips, MonoLine, Row, ScanButton, TextField, Toggle } from '../components/Controls';
import { Icon } from '../components/Icon';
import {
  CHAINS,
  chainOf,
  explorerAddress,
  fetchAddressRisk,
  isEvmAddress,
  phishingFlags,
  revokeUrl,
  scanContract,
  scanWallet,
  shortAddr,
  type ChainId,
  type ContractReport,
  type WalletReport,
} from '../lib/goplus';
import { chunkAddress, compareAddresses, toChecksum, type ChecksumState } from '../lib/checksum';
import { relTime } from '../lib/format';
import { permissionGranted, pushBackendConfigured } from '../lib/push';
import { useStore } from '../store';
import type { Route } from '../nav';
import type { RiskLevel } from '../theme';

type Mode = 'approve' | 'compare' | 'watch';

const SAMPLE = '0x3DdfA8eC3052539b6C9549F12cEA2C295cfF5296';
const SAMPLE_TOKEN = '0xdAC17F958D2ee523a2206206994597C13D831ec7';

const CHECKSUM_KO: Record<ChecksumState, string> = {
  valid: '체크섬 일치(EIP-55)',
  invalid: '체크섬 불일치 — 오타 의심',
  'no-case': '체크섬 표기 없음',
  'bad-format': '형식 오류(0x+40자리 아님)',
};

const CHECKSUM_TAG: Record<ChecksumState, { t: string; c: string }> = {
  valid: { t: '체크섬 OK', c: C.greenBright },
  invalid: { t: '체크섬 오류', c: C.redBright },
  'no-case': { t: '소문자', c: C.textFaint },
  'bad-format': { t: '형식 오류', c: C.redBright },
};

export function WalletScreen({ go, mode: initial }: { go: (r: Route) => void; mode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initial ?? 'approve');
  const store = useStore();
  const { pro, scansLeft, openPro } = store;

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
              { key: 'approve', label: 'Approve 스캔' },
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

      {mode === 'approve' ? <ApprovePanel go={go} /> : null}
      {mode === 'compare' ? <ComparePanel /> : null}
      {mode === 'watch' ? <WatchPanel go={go} /> : null}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// 1) Approve 스캔
// ---------------------------------------------------------------------------
function ApprovePanel({ go }: { go: (r: Route) => void }) {
  const {
    wallets,
    selected,
    lastWallet,
    pro,
    scansLeft,
    consume,
    refund,
    setLastWallet,
    logHistory,
    addWallet,
    openPro,
    selectWallet,
  } = useStore();
  const [address, setAddress] = useState(selected?.address ?? '');
  const [chainId, setChainId] = useState<ChainId>(selected?.chainId ?? '1');
  const [target, setTarget] = useState<'wallet' | 'contract'>('wallet');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | RiskLevel>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  // 승인이 수백 건인 지갑도 있어 한 번에 30건씩만 그린다.
  const [visible, setVisible] = useState(30);
  const [contract, setContract] = useState<ContractReport | null>(null);
  const [report, setReport] = useState<WalletReport | null>(
    lastWallet && lastWallet.address.toLowerCase() === (selected?.address ?? '').toLowerCase() ? lastWallet : null,
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const valid = isEvmAddress(address);

  const run = async () => {
    if (!valid) {
      setErr('0x로 시작하는 40자리 EVM 주소를 입력하세요.');
      return;
    }
    if (consume('wallet') === 'limit') return;
    setBusy(true);
    setErr(null);
    setSavedNotice(null);

    if (target === 'contract') {
      const c = await scanContract(chainId, address.trim());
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
        note: `${chainOf(chainId).short} · 항목 ${c.findings.length}`,
      });
      return;
    }

    const r = await scanWallet(chainId, address.trim());
    setReport(r);
    setBusy(false);
    setVisible(30);
    if (r.error) {
      setErr(`${r.error} — 무료 횟수는 차감하지 않았습니다.`);
      refund('wallet');
      return;
    }
    setLastWallet(r);
    logHistory({
      kind: 'wallet',
      title: `지갑 승인 ${r.total}건`,
      score: r.score,
      level: r.level,
      note: `${chainOf(chainId).short} · ${shortAddr(address, 4)}`,
    });
    const saved = wallets.some((w) => w.address.toLowerCase() === address.trim().toLowerCase() && w.chainId === chainId);
    if (!saved) setSavedNotice('이 지갑을 저장하면 10초 진단과 감시에 함께 쓰입니다.');
  };

  const filtered = useMemo(() => {
    if (!report) return [];
    if (filter === 'all') return report.findings;
    return report.findings.filter((f) => f.level === filter);
  }, [report, filter]);

  const save = () => {
    const res = addWallet({ address: address.trim(), chainId, label: `지갑 ${wallets.length + 1}` });
    if (res === 'added') setSavedNotice('저장했습니다. 홈 진단과 감시 목록에 반영됩니다.');
    else if (res === 'duplicate') setSavedNotice('이미 저장된 지갑입니다.');
    else setSavedNotice(null);
  };

  return (
    <View>
      <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[T.micro]}>네트워크</Text>
          <Text style={{ fontSize: 10.5, color: C.textFaint }}>GoPlus 실시간 조회</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 9 }}>
          <MiniPill label="지갑 주소" active={target === 'wallet'} onPress={() => { setTarget('wallet'); setErr(null); }} />
          <MiniPill label="토큰·컨트랙트" active={target === 'contract'} onPress={() => { setTarget('contract'); setErr(null); }} />
        </View>
        <View style={{ marginTop: 12 }}>
          <ChainChips value={chainId} onChange={setChainId} compact />
        </View>

        <View style={{ marginTop: 14 }}>
          <TextField
            value={address}
            onChangeText={(v) => {
              setAddress(v);
              setErr(null);
            }}
            placeholder={target === 'wallet' ? '0x… 지갑 주소' : '0x… 토큰·컨트랙트 주소'}
            icon={target === 'wallet' ? 'wallet' : 'shield'}
            autoCapitalize="none"
            right={
              address ? (
                <Pressable onPress={() => setAddress('')} hitSlop={8} focusable={false} accessibilityLabel="지우기">
                  <Icon name="close" size={15} color={C.textFaint} />
                </Pressable>
              ) : null
            }
            onSubmit={run}
          />
        </View>

        {target === 'wallet' && wallets.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {wallets.map((w) => (
              <MiniPill
                key={`${w.chainId}-${w.address}`}
                label={`${w.label} · ${chainOf(w.chainId).short}`}
                active={selected?.address === w.address && selected.chainId === w.chainId}
                onPress={() => {
                  setAddress(w.address);
                  setChainId(w.chainId);
                  selectWallet(w.address, w.chainId);
                }}
              />
            ))}
          </View>
        ) : null}

        <ScanButton
          label={busy ? '조회 중…' : target === 'wallet' ? 'Approve 승인 스캔' : '토큰 위험 검사'}
          sub={
            pro
              ? target === 'wallet'
                ? '지갑의 모든 토큰 승인을 확인합니다'
                : '허니팟·세금·소유자 권한·승인 남용을 확인합니다'
              : `오늘 ${scansLeft('wallet')}회 남음 · 지갑은 무료 1개`
          }
          onPress={run}
          busy={busy}
          disabled={!valid}
          icon={target === 'wallet' ? 'search' : 'shield'}
        />

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <Pressable
            onPress={() => {
              setAddress(target === 'wallet' ? SAMPLE : SAMPLE_TOKEN);
              setChainId('1');
            }}
            focusable={false}
            accessibilityLabel="예시 주소 넣기"
          >
            <Text style={{ fontSize: 11, color: C.textFaint }}>
              {target === 'wallet' ? '예시 공개 지갑 주소 넣기' : '예시 토큰(USDT) 주소 넣기'}
            </Text>
          </Pressable>
          {target === 'wallet' && report && !wallets.some((w) => w.address.toLowerCase() === report.address.toLowerCase() && w.chainId === report.chainId) ? (
            <Btn label="이 지갑 저장" small variant="outline" onPress={save} />
          ) : null}
        </View>

        {err ? <Text style={{ fontSize: 11.5, color: C.redBright, marginTop: 8 }}>{err}</Text> : null}
        {savedNotice ? <Text style={{ fontSize: 11.5, color: C.greenBright, marginTop: 8 }}>{savedNotice}</Text> : null}
      </Card>

      <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
        <Notice
          icon="lock"
          body="개인키·시드구문은 절대 요구하지 않습니다. 주소만 입력하면 공개 온체인 데이터로 승인을 조회합니다."
        />
      </View>

      {target === 'wallet' && report && !report.error ? (
        <>
          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label="스캔 결과" right="새로고침" onRight={run} />
          </View>
          <Card style={{ marginHorizontal: S.screenX }} pad={15}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <ScoreRing score={report.score} size={92} stroke={8} label={LEVEL[report.level].ko} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Pill label={chainOf(report.chainId).ko} tone="outline" size="xs" />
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

            {report.phishingFlags.length ? (
              <View style={{ marginTop: 12, backgroundColor: C.redBg, borderRadius: 10, padding: 10 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.redBright, marginBottom: 3 }}>
                  이 주소는 평판 위험 신호가 있습니다
                </Text>
                <Text style={{ fontSize: 11, lineHeight: 16, color: C.textSub }}>
                  {report.phishingFlags.join(' · ')}
                </Text>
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
              <Empty title="해당 항목이 없습니다" body="다른 등급을 선택해 보세요." icon="check" />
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
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: f.unlimited ? C.redBright : C.textSub }}>
                            {f.amountText}
                          </Text>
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
                              승인 시각 {new Date(f.approvedAt * 1000).getFullYear()}.
                              {String(new Date(f.approvedAt * 1000).getMonth() + 1).padStart(2, '0')}.
                              {String(new Date(f.approvedAt * 1000).getDate()).padStart(2, '0')}
                            </Text>
                          ) : null}
                          <MonoLine text={`승인 대상 ${shortAddr(f.spender, 8)}`} size={10.5} />
                          <MonoLine text={`토큰 ${shortAddr(f.tokenAddress, 8)}`} size={10.5} />
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                          <Btn
                            label="Revoke.cash에서 회수"
                            small
                            variant="danger"
                            icon="external"
                            onPress={() => Linking.openURL(revokeUrl(report.chainId, report.address))}
                            style={{ flex: 1 }}
                          />
                          <Btn
                            label="컨트랙트"
                            small
                            variant="outline"
                            onPress={() => Linking.openURL(explorerAddress(report.chainId, f.spender))}
                          />
                        </View>
                        <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 7 }}>
                          회수는 앱이 서명하지 않습니다. Revoke.cash에서 지갑을 직접 연결해 진행하세요.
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
                onPress={() => setVisible((v) => v + 30)}
                style={{ alignSelf: 'center', marginTop: 4 }}
              />
            ) : null}
          </View>

          <Text style={styles.footNote}>
            GoPlus token_approval_security 실시간 조회 · 승인 금액이 Unlimited 또는 2^128 이상이면 무제한으로
            표시합니다. 표시되지 않는 승인은 Revoke.cash에서 한 번 더 확인하세요.
          </Text>
        </>
      ) : null}

      {target === 'contract' && contract ? (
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
            {contract.error ? (
              <Text style={{ fontSize: 11.5, color: C.amberBright, marginTop: 10 }}>{contract.error}</Text>
            ) : null}
            {contract.phishingFlags.length ? (
              <View style={{ marginTop: 12, backgroundColor: C.redBg, borderRadius: 10, padding: 10 }}>
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: C.redBright, marginBottom: 3 }}>주소 평판 위험</Text>
                <Text style={{ fontSize: 11, lineHeight: 16, color: C.textSub }}>{contract.phishingFlags.join(' · ')}</Text>
              </View>
            ) : null}
          </Card>

          <View style={{ paddingHorizontal: S.screenX, marginTop: 10, gap: 8 }}>
            {contract.findings.length ? (
              contract.findings.map((f, i) => (
                <Card key={`${f.label}-${i}`} tone={f.level === 'safe' ? undefined : f.level} pad={13}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon
                      name={f.level === 'safe' ? 'check' : f.level === 'danger' ? 'shieldAlert' : 'alert'}
                      size={15}
                      color={LEVEL[f.level].fg}
                    />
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
            GoPlus token_security·approval_security·address_security 실시간 조회 결과입니다. 소스 미공개·프록시
            컨트랙트는 실제 동작이 다를 수 있으니 소액으로 먼저 확인하세요.
          </Text>
        </>
      ) : null}

      {target === 'wallet' && !report ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty
            icon="scan"
            title="아직 스캔한 지갑이 없습니다"
            body="주소를 입력하고 스캔하면 토큰별 승인·무제한 승인·악성 컨트랙트를 한눈에 보여 드립니다. 개인키는 필요 없습니다."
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

// ---------------------------------------------------------------------------
// 2) 송금 주소 대조
// ---------------------------------------------------------------------------
function ComparePanel() {
  const { logHistory } = useStore();
  const [original, setOriginal] = useState('');
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<ReturnType<typeof compareAddresses> | null>(null);
  const [risk, setRisk] = useState<{ flags: string[]; checked: boolean; loading: boolean }>({
    flags: [],
    checked: false,
    loading: false,
  });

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
    if (r.validFormat && isEvmAddress(pasted)) {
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
          body="받은 주소와 붙여넣은 주소를 비교합니다. 악성 앱이 클립보드의 주소를 비슷한 주소로 바꾸는 수법을 잡아냅니다."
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
            placeholder="0x… 원본 지갑 주소"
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
            placeholder="0x… 붙여넣은 주소"
            icon="send"
            mono
          />
          {pasted.trim() ? <ChecksumLine value={pasted} /> : null}
        </View>

        <Btn
          label="주소 대조하기"
          variant="green"
          icon="check"
          onPress={run}
          disabled={!original.trim() || !pasted.trim()}
          style={{ marginTop: 14 }}
        />
        <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 9, textAlign: 'center' }}>
          무료 · 횟수 제한 없음 · 서명 없이 문자열만 비교합니다
        </Text>
      </Card>

      {result ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 10 }}>
          <Card tone={result.level} pad={16}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 21,
                  backgroundColor: LEVEL[result.level].bg,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon
                  name={result.level === 'safe' ? 'shieldCheck' : result.level === 'warn' ? 'alert' : 'shieldAlert'}
                  size={21}
                  color={LEVEL[result.level].fg}
                  strokeWidth={1.9}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>{result.headline}</Text>
                <Text style={{ fontSize: 11, color: C.textFaint, marginTop: 3 }}>
                  {result.equal ? '두 주소가 동일합니다' : `유사도 ${result.similarity}%`}
                </Text>
              </View>
              <LevelPill level={result.level} />
            </View>

            {!result.validFormat ? null : (
              <View style={{ marginTop: 14, gap: 8 }}>
                <Text style={{ fontSize: 10, letterSpacing: 0.8, fontWeight: '700', color: C.textFaint }}>원본</Text>
                <AddressDiff text={original} compare={pasted} />
                <Text style={{ fontSize: 10, letterSpacing: 0.8, fontWeight: '700', color: C.textFaint, marginTop: 2 }}>
                  붙여넣음
                </Text>
                <AddressDiff text={pasted} compare={original} />
              </View>
            )}

            <View style={{ marginTop: 14, gap: 7 }}>
              <CheckLine
                state={result.originalChecksum === 'valid' ? 'ok' : result.originalChecksum === 'no-case' ? 'warn' : 'bad'}
                label={`원본 · ${CHECKSUM_KO[result.originalChecksum]}`}
              />
              <CheckLine
                state={result.pastedChecksum === 'valid' ? 'ok' : result.pastedChecksum === 'no-case' ? 'warn' : 'bad'}
                label={`붙여넣음 · ${CHECKSUM_KO[result.pastedChecksum]}`}
              />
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
              <Text style={[T.micro]}>GoPlus 악성 주소 평판</Text>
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
                  : '주소를 대조하면 붙여넣은 주소의 평판도 함께 조회합니다.'}
              </Text>
            )}
            <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 8 }}>
              평판 조회는 이더리움 기준입니다. 다른 체인 주소는 형식·일치 여부로 먼저 판단하세요.
            </Text>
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
          <Empty icon="copy" title="두 주소를 붙여넣어 대조하세요" body="앞 6자리·뒤 4자리가 같은 유사 주소를 잡아냅니다." />
        </View>
      )}
      <View style={{ height: 20 }} />
    </View>
  );
}

function checksumOf(a: string): ChecksumState {
  const t = a.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(t)) return 'bad-format';
  const body = t.slice(2);
  const lower = /[a-f]/.test(body);
  const upper = /[A-F]/.test(body);
  if (!lower || !upper) return 'no-case';
  return toChecksum(t) === t ? 'valid' : 'invalid';
}

function ChecksumLine({ value }: { value: string }) {
  const s = checksumOf(value);
  const tag = CHECKSUM_TAG[s];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 }}>
      <Icon name={s === 'valid' ? 'check' : s === 'no-case' ? 'info' : 'alert'} size={10} color={tag.c} strokeWidth={2.4} />
      <Text style={{ fontSize: 10, color: tag.c }}>{CHECKSUM_KO[s]}</Text>
    </View>
  );
}

function AddressDiff({ text, compare }: { text: string; compare: string }) {
  const a = text.trim();
  const b = compare.trim().toLowerCase();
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
              const differs = b[idx] != null && b[idx] !== ch.toLowerCase();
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
  const {
    pro,
    wallets,
    watch,
    alerts,
    setWatchEnabled,
    setInterval,
    setAlerts,
    openPro,
    pushLabel,
    enablePush,
  } = useStore();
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
            서버가 주기적으로 승인 목록을 다시 조회해, 새 승인·무제한 승인·악성 컨트랙트 승인이 생기면 폰으로
            알려 드립니다.
          </Text>
          <View style={{ marginTop: 14, gap: 9 }}>
            <WatchPerk icon="activity" text="새 승인·무제한 승인 감지" />
            <WatchPerk icon="shieldAlert" text="악성 주소·피싱 승인 즉시 알림" />
            <WatchPerk icon="phone" text="접근성 권한 변화 알림" />
            <WatchPerk icon="wallet" text="지갑 개수 제한 없음" />
          </View>
          <Btn label="Pro 시작 · 월 2,900원" variant="green" icon="crown" onPress={() => openPro('watch')} style={{ marginTop: 16 }} />
          <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 8, textAlign: 'center' }}>
            연 24,000원(월 2,000원꼴)도 있습니다
          </Text>
        </Card>
        <View style={{ marginTop: 12 }}>
          <Notice
            icon="lock"
            body="감시는 공개 주소 조회만 합니다. 알림 서버에는 지갑 주소·체인·푸시 토큰만 저장되고, 개인키·서명 권한은 받지 않습니다."
          />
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
          <Toggle value={watch.enabled} onChange={(v) => {
            setWatchEnabled(v);
            if (v) void enablePush();
          }} label="실시간 감시" />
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
            <Text style={{ fontSize: 11.5, color: C.textFaint, paddingVertical: 12 }}>
              감시할 지갑이 없습니다. Approve 스캔에서 주소를 저장하세요.
            </Text>
          ) : (
            wallets.map((w, i) => (
              <View key={`${w.chainId}-${w.address}`}>
                {i ? <View style={{ height: 1, backgroundColor: C.border }} /> : null}
                <Row
                  icon="wallet"
                  title={`${w.label} · ${chainOf(w.chainId).short}`}
                  sub={shortAddr(w.address, 8)}
                  right={<Pill label={watch.enabled ? '감시 중' : '대기'} tone={watch.enabled ? 'green' : 'neutral'} size="xs" />}
                />
              </View>
            ))
          )}
        </View>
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

      <Notice
        icon="lock"
        body="서버에는 지갑 공개 주소·체인·푸시 토큰만 저장됩니다. 개인키·시드구문·서명 권한은 어디에도 보내지 않으며, 알림은 읽기 전용 조회 결과입니다."
      />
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
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: C.surfaceAlt,
    borderRadius: 12,
    padding: 3,
    gap: 2,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: 9,
    outlineWidth: 0,
  } as object,
  footNote: {
    fontSize: 10,
    lineHeight: 15,
    color: C.textFaint,
    paddingHorizontal: S.screenX,
    paddingTop: 14,
  },
});
