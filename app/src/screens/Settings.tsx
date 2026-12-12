import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FONT, C, LEVEL, S, T } from '../theme';
import { Btn, Card, Divider, IconButton, Notice, Pill, SectionTitle } from '../components/UI';
import { Row, Toggle } from '../components/Controls';
import { Icon } from '../components/Icon';
import { PLANS, YEARLY_SAVE_PCT, useStore } from '../store';
import { chainOf, shortAddr } from '../lib/goplus';
import { relTime } from '../lib/format';
import { permissionGranted, pushBackendConfigured } from '../lib/push';
import { leaksConfigured } from '../lib/leaks';

export function SettingsScreen({ back }: { back: () => void }) {
  const {
    pro,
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
    setPro,
  } = useStore();
  const [perm, setPerm] = useState<boolean | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    permissionGranted().then(setPerm);
  }, []);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconButton name="arrowLeft" onPress={back} accessibilityLabel="뒤로" />
          <Text style={[T.h1]}>설정</Text>
        </View>
      </View>

      {/* Pro */}
      <View style={{ paddingHorizontal: S.screenX, marginTop: 16 }}>
        <Card pad={17} style={{ borderColor: pro ? C.greenLine : C.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Icon name="crown" size={17} color={C.amberBright} />
              <Text style={{ fontFamily: FONT.tech, fontSize: 12, letterSpacing: 1.4, color: C.amberBright }}>VAULTGUARD PRO</Text>
            </View>
            <Pill label={pro ? '사용 중' : '무료 플랜'} tone={pro ? 'green' : 'neutral'} />
          </View>
          <Text style={[T.h2, { marginTop: 10 }]}>
            {pro ? '모든 보호 기능이 켜져 있습니다' : '지갑을 실시간으로 감시하세요'}
          </Text>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 6 }}>
            {pro
              ? '지갑 무제한 · 승인 스캔 무제한 · 백그라운드 감시와 위험 푸시가 동작합니다.'
              : '무료는 지갑 1개, 승인 스캔 하루 2회, 링크 3회, 이메일 1회입니다.'}
          </Text>

          {!pro ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                <PriceCard title="월 구독" price={PLANS.monthly.label} sub="언제든 해지" />
                <PriceCard title="연 구독" price={PLANS.yearly.label} sub={`${YEARLY_SAVE_PCT}% 할인 · 월 2,000원꼴`} highlight />
              </View>
              <Btn label="Pro 기능 보기" variant="green" icon="crown" onPress={() => openPro('general')} style={{ marginTop: 12 }} />
            </>
          ) : __DEV__ ? (
            <Btn
              label="테스트용: 무료 플랜으로 되돌리기"
              small
              variant="quiet"
              onPress={() => setPro(false)}
              style={{ marginTop: 12, alignSelf: 'flex-start' }}
            />
          ) : null}
        </Card>
      </View>

      {/* 알림 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label="알림 · 실시간 감시" />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          <View style={{ paddingHorizontal: 14, paddingVertical: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: C.text }}>지갑 감시</Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>
                  {watch.enabled ? `${watch.intervalMin}분마다 확인` : '꺼짐'} · {pushLabel}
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
                label="지갑 감시"
              />
            </View>
          </View>
          <Divider style={{ marginHorizontal: 14 }} />
          <ToggleRow label="지갑 승인 변화" sub="새 승인 · 무제한 승인" value={alerts.approval} onChange={(v) => setAlerts('approval', v)} />
          <Divider style={{ marginHorizontal: 14 }} />
          <ToggleRow label="기기 위험 변화" sub="접근성 · 원격제어 앱" value={alerts.accessibility} onChange={(v) => setAlerts('accessibility', v)} />
          <Divider style={{ marginHorizontal: 14 }} />
          <ToggleRow label="피싱·악성 주소" sub="감시 지갑 위험 거래" value={alerts.phishing} onChange={(v) => setAlerts('phishing', v)} />
          {!perm ? (
            <>
              <Divider style={{ marginHorizontal: 14 }} />
              <View style={{ padding: 12 }}>
                <Btn label="알림 권한 허용" small variant="outline" icon="bell" onPress={() => enablePush()} />
              </View>
            </>
          ) : null}
        </Card>
        <Text style={{ fontSize: 10, lineHeight: 15, color: C.textFaint, marginTop: 8 }}>
          {pushBackendConfigured()
            ? 'Supabase 워커가 Expo Push로 알림을 보냅니다.'
            : '알림 서버(Supabase) 미연결 — 설정은 기기에 저장되고, 서버 연결 후 푸시가 켜집니다.'}
        </Text>
      </View>

      {/* 지갑 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label={`저장된 지갑 ${wallets.length}`} />
      </View>
      <View style={{ paddingHorizontal: S.screenX }}>
        <Card pad={4}>
          {wallets.length ? (
            wallets.map((w, i) => (
              <View key={`${w.chainId}-${w.address}`}>
                {i ? <Divider style={{ marginHorizontal: 14 }} /> : null}
                <Row
                  icon="wallet"
                  title={`${w.label} · ${chainOf(w.chainId).short}`}
                  sub={`${shortAddr(w.address, 8)} · ${relTime(w.addedAt)} 추가`}
                  right={
                    <Btn
                      label="삭제"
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
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>저장된 지갑이 없습니다. 지갑 탭에서 주소를 저장하세요.</Text>
            </View>
          )}
        </Card>
        {selected ? (
          <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 6 }}>
            홈 진단은 '{wallets.find((w) => w.address === selected.address)?.label ?? '내 지갑'}' 주소를 사용합니다.
          </Text>
        ) : null}
      </View>

      {/* 기록 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label="진단 기록" right={history.length ? '전체 삭제' : undefined} onRight={() => setConfirmClear(true)} />
      </View>
      {confirmClear ? (
        <View style={{ paddingHorizontal: S.screenX, marginBottom: 8 }}>
          <Card pad={12} tone="danger">
            <Text style={{ fontSize: 11.5, color: C.textSub, marginBottom: 8 }}>진단 기록을 모두 지울까요?</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="취소" small variant="outline" onPress={() => setConfirmClear(false)} style={{ flex: 1 }} />
              <Btn
                label="삭제"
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
                  sub={`${relTime(h.at)}${h.note ? ` · ${h.note}` : ''}`}
                  right={
                    <Text style={{ fontSize: 13, fontWeight: '700', color: LEVEL[h.level].fg, fontVariant: ['tabular-nums'] }}>{h.score}</Text>
                  }
                />
              </View>
            ))
          ) : (
            <View style={{ padding: 14 }}>
              <Text style={{ fontSize: 11.5, color: C.textFaint }}>아직 진단 기록이 없습니다.</Text>
            </View>
          )}
        </Card>
      </View>

      {/* 데이터 */}
      <View style={{ paddingHorizontal: S.screenX }}>
        <SectionTitle label="데이터 · 개인정보" />
      </View>
      <View style={{ paddingHorizontal: S.screenX, gap: 8 }}>
        <Card pad={15}>
          <DataRow label="지갑 승인·주소 평판" value="GoPlus Security 공개 API" />
          <DataRow label="도메인 등록일" value="RDAP (rdap.org)" />
          <DataRow label="메일 인증 레코드" value="Cloudflare DNS (DoH)" />
          <DataRow label="기기 점검" value="기기 안에서만 실행" />
          <DataRow label="유출 이력" value={leaksConfigured() ? '서버 경유 (HIBP)' : '서버 미연결'} />
          <DataRow label="서버에 저장" value="지갑 주소·체인·푸시 토큰만" />
          <DataRow label="클라이언트 비밀 키" value="없음" good />
          <DataRow label="버전" value="0.1.0 (MVP)" last />
        </Card>

        <Notice
          icon="lock"
          title="보안 원칙"
          body="① 개인키·시드구문은 절대 받지 않습니다(주소만 조회). ② 앱이 접근성·화면 덮기 권한을 요구하지 않습니다. ③ GoPlus·HIBP 같은 키는 서버에만 두고 앱 번들에 넣지 않습니다."
        />
      </View>

      {/* 초기화 */}
      <View style={{ paddingHorizontal: S.screenX, marginTop: 16 }}>
        {confirmReset ? (
          <Card pad={14} tone="danger">
            <Text style={{ fontSize: 12, color: C.textSub, marginBottom: 10 }}>
              저장된 지갑·기록·설정을 모두 지우고 감시 등록도 해제합니다.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="취소" small variant="outline" onPress={() => setConfirmReset(false)} style={{ flex: 1 }} />
              <Btn
                label="모두 지우기"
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
          <Btn label="기기 데이터 모두 지우기" variant="quiet" icon="trash" onPress={() => setConfirmReset(true)} />
        )}
      </View>

      <Text style={styles.footer}>
        VaultGuard 0.1.0 · 보안 정보 제공 서비스이며 자산 손실을 보상하지 않습니다. 개인키·시드구문 요구, 앱
        내부 서명, 고위험 권한 요구는 하지 않습니다.
      </Text>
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

function PriceCard({ title, price, sub, highlight }: { title: string; price: string; sub: string; highlight?: boolean }) {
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
        {highlight ? <Pill label="추천" tone="green" size="xs" /> : null}
      </View>
      <Text style={{ fontSize: 14, fontWeight: '800', color: highlight ? C.greenBright : C.text, marginTop: 6 }}>{price}</Text>
      <Text style={{ fontSize: 9.5, color: C.textFaint, marginTop: 3 }} numberOfLines={1}>{sub}</Text>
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
      <Text style={{ fontSize: 11.5, color: C.textSub }}>{label}</Text>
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
