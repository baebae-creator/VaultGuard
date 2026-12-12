import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T, levelOf, type RiskLevel } from '../theme';
import { Btn, Card, Empty, MiniPill, Notice, Pill, ScoreBar, ScoreRing, SectionTitle } from '../components/UI';
import { CheckItem, ScanButton, TextField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { analyzeText, type LinkCheck, type TextCheck } from '../lib/phishing';
import { TWOFA_ITEMS, analyzeEmail, twofaScore, type EmailCheck } from '../lib/emailcheck';
import { checkLeaks, leakSourceLabel, leaksConfigured, type LeakResult } from '../lib/leaks';
import { relTime } from '../lib/format';
import { useStore } from '../store';
import type { Route } from '../nav';

type Mode = 'link' | 'email';

const SAMPLE_SMS = '[국민은행] 본인확인 필요. 아래 링크에서 인증해 주세요 → http://kb-secure-login.xyz/verify';

export function ProtectScreen({ go, mode: initial }: { go: (r: Route) => void; mode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initial ?? 'link');
  const { pro, openPro } = useStore();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View>
            <Text style={[T.micro]}>보호 점검</Text>
            <Text style={[T.display, { marginTop: 6 }]}>스미싱 · 계정</Text>
          </View>
          <Pill label={pro ? 'Pro' : '무료'} tone={pro ? 'green' : 'outline'} icon={pro ? 'crown' : 'lock'} />
        </View>
        <View style={{ marginTop: 16 }}>
          <View style={styles.segmentTrack}>
            {(
              [
                { key: 'link', label: '링크·문자 검사' },
                { key: 'email', label: '이메일·2FA' },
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
                  <Text style={{ fontSize: 12.5, fontWeight: on ? '700' : '600', color: on ? C.text : C.textFaint }}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {mode === 'link' ? <LinkPanel go={go} /> : <EmailPanel go={go} />}
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// 링크·문자
// ---------------------------------------------------------------------------
function LinkPanel({ go }: { go: (r: Route) => void }) {
  const { consume, logHistory, scansLeft } = useStore();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TextCheck | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (input?: string) => {
    const value = (typeof input === 'string' ? input : text).trim();
    if (!value) {
      setErr('문자 내용이나 링크를 붙여넣으세요.');
      return;
    }
    if (consume('link') === 'limit') return;
    setBusy(true);
    setErr(null);
    const r = await analyzeText(value);
    setResult(r);
    setBusy(false);
    logHistory({
      kind: 'link',
      title: r.links.length ? `링크 검사 · ${r.links[0].domain}` : '링크 검사',
      score: r.score,
      level: r.level,
      note: r.links.length ? `${r.links.length}개 링크` : '링크 없음',
    });
  };

  return (
    <View>
      <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
        <Text style={[T.micro]}>문자·메시지 붙여넣기</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={text}
            onChangeText={(v) => {
              setText(v);
              setErr(null);
            }}
            placeholder="예) [은행] 본인확인 필요 http://…"
            multiline
            minHeight={108}
          />
        </View>
        <ScanButton
          label={busy ? '분석 중…' : '링크 위험 검사'}
          sub={`도메인 등록일(RDAP) · 단축URL · 사칭 패턴 · 스미싱 단어 · 오늘 ${scansLeft('link')}회 남음`}
          onPress={() => run()}
          busy={busy}
          icon="link"
          disabled={!text.trim()}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 }}>
          <Pressable
            onPress={() => setText(SAMPLE_SMS)}
            focusable={false}
            accessibilityLabel="스미싱 예시 넣기"
          >
            <Text style={{ fontSize: 11, color: C.textFaint }}>스미싱 예시로 해보기</Text>
          </Pressable>
          <Text style={{ fontSize: 10, color: C.textFaint }}>링크를 열지 않고 문자열만 분석</Text>
        </View>
        {err ? <Text style={{ fontSize: 11.5, color: C.redBright, marginTop: 8 }}>{err}</Text> : null}
      </Card>

      {result ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 10 }}>
          <Card tone={result.level} pad={16}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <ScoreRing score={result.score} size={96} stroke={8} label={LEVEL[result.level].ko} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>
                  {result.links.length ? `링크 ${result.links.length}개 검사` : '스미싱 단어 검사'}
                </Text>
                <Text style={{ fontSize: 11.5, lineHeight: 17, color: C.textSub, marginTop: 5 }}>{result.summary}</Text>
              </View>
            </View>
            {result.textKeywords.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 12 }}>
                {result.textKeywords.map((k) => (
                  <Pill key={k} label={k} tone="amber" size="xs" />
                ))}
              </View>
            ) : null}
            <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 8 }}>{relTime(result.checkedAt)} 검사</Text>
          </Card>

          {result.links.map((l, i) => (
            <LinkCard key={`${l.url}-${i}`} link={l} />
          ))}

          <Card pad={15}>
            <Text style={[T.h3, { marginBottom: 8 }]}>이렇게 하세요</Text>
            <Guide text="문자에 있는 링크를 누르지 말고, 기관·택배사 공식 앱이나 대표번호로 직접 확인하세요." />
            <Guide text="이미 눌렀다면 비밀번호를 바꾸고, 해당 계정의 2단계 인증을 켜세요." />
            <Guide text="앱 설치를 요구하면 절대 설치하지 마세요. 출처를 알 수 없는 앱 설치 허용은 꺼 두세요." />
            <Btn
              label="기기 점검으로 이동"
              small
              variant="outline"
              icon="phone"
              onPress={() => go({ name: 'device' })}
              style={{ marginTop: 10, alignSelf: 'flex-start' }}
            />
          </Card>
        </View>
      ) : (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty icon="link" title="문자·링크를 붙여넣어 검사하세요" body="도메인을 만든 지 얼마나 됐는지, 단축·사칭·스미싱 단어가 있는지 실제 데이터로 확인합니다." />
          <Card pad={15} style={{ marginTop: 4 }}>
            <Text style={[T.micro, { marginBottom: 9 }]}>요즘 이런 문자가 위험해요</Text>
            <Guide text="택배·환급·과태료를 말하며 링크를 누르게 하는 문자" />
            <Guide text="'본인확인'이라며 인증번호나 앱 설치를 요구하는 문자" />
            <Guide text="은행·검찰을 사칭하는데 발신 번호가 평소와 다른 문자" />
          </Card>
        </View>
      )}
      <View style={{ height: 18 }} />
    </View>
  );
}

function LinkCard({ link }: { link: LinkCheck }) {
  const [open, setOpen] = useState(false);
  return (
    <Card tone={link.level === 'safe' ? undefined : link.level} pad={14}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            backgroundColor: LEVEL[link.level].bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={link.level === 'safe' ? 'globe' : 'alert'} size={17} color={LEVEL[link.level].fg} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }} numberOfLines={1}>
            {link.domain}
          </Text>
          {link.host !== link.domain ? (
            <Text style={{ fontSize: 10.5, color: C.textFaint }} numberOfLines={1}>
              {link.host}
            </Text>
          ) : (
            <Text style={{ fontSize: 10.5, color: C.textFaint }} numberOfLines={1}>
              {link.https ? 'HTTPS' : 'HTTP'} · {link.domainInfo?.ageDays != null ? `${link.domainInfo.ageDays}일` : '등록 정보 없음'}
            </Text>
          )}
        </View>
        <Pill label={LEVEL[link.level].ko} tone={link.level === 'danger' ? 'red' : link.level === 'warn' ? 'amber' : 'green'} />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 10 }}>
        {link.shortener ? <Pill label="단축URL" tone="red" size="xs" /> : null}
        {link.punycode ? <Pill label="푸니코드" tone="red" size="xs" /> : null}
        {link.ipLiteral ? <Pill label="IP 주소" tone="red" size="xs" /> : null}
        {link.suspiciousTld ? <Pill label="의심 TLD" tone="amber" size="xs" /> : null}
        {link.brand ? <Pill label={`${link.brand} 사칭`} tone="red" size="xs" /> : null}
        {!link.https ? <Pill label="HTTPS 없음" tone="amber" size="xs" /> : null}
        {link.domainInfo?.ageDays != null ? (
          <Pill
            label={link.domainInfo.ageDays < 1 ? '오늘 등록' : `${link.domainInfo.ageDays}일 된 도메인`}
            tone={link.domainInfo.ageDays < 90 ? 'red' : 'neutral'}
            size="xs"
          />
        ) : null}
      </View>

      <Pressable onPress={() => setOpen((v) => !v)} focusable={false} accessibilityLabel="검사 근거 보기" style={{ marginTop: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={{ fontSize: 11, color: C.greenBright, fontWeight: '600' }}>검사 근거 {open ? '접기' : '보기'}</Text>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={12} color={C.greenBright} />
        </View>
      </Pressable>

      {open ? (
        <View style={{ marginTop: 10, backgroundColor: C.bgDeep, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: C.border }}>
          {link.evidence.map((e) => (
            <View key={e.k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}>
              <Text style={{ fontSize: 11, color: C.textSub }}>{e.k}</Text>
              <Text
                style={{ fontSize: 11, fontWeight: '600', color: e.bad ? C.amberBright : C.text, flexShrink: 1, textAlign: 'right' }}
                numberOfLines={1}
              >
                {e.v}
              </Text>
            </View>
          ))}
          {link.domainInfo?.registeredAt ? (
            <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 6 }}>
              등록일 {link.domainInfo.registeredAt.slice(0, 10)}
            </Text>
          ) : null}
        </View>
      ) : null}

      <View style={{ marginTop: 10, gap: 5 }}>
        {link.reasons.slice(0, open ? 99 : 2).map((r, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 7 }}>
            <Icon name="alert" size={11} color={LEVEL[link.level].fg} />
            <Text style={{ flex: 1, fontSize: 11, lineHeight: 16, color: C.textSub }}>{r}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function Guide({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 7, marginBottom: 6 }}>
      <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: C.greenBright, marginTop: 7 }} />
      <Text style={{ flex: 1, fontSize: 11.5, lineHeight: 17, color: C.textSub }}>{text}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 이메일·2FA
// ---------------------------------------------------------------------------
function EmailPanel({ go }: { go: (r: Route) => void }) {
  const { email, setEmail, twofa, toggleTwofa, consume, logHistory, scansLeft, pro, openPro } = useStore();
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<EmailCheck | null>(null);
  const [leak, setLeak] = useState<LeakResult | null>(null);
  const [leakBusy, setLeakBusy] = useState(false);

  const tScore = twofaScore(twofa);
  const tKnown = Object.keys(twofa).some((k) => twofa[k]);

  const combined = useMemo(() => {
    if (!check) return null;
    const leakScore =
      leak?.status === 'breached' ? Math.max(10, 100 - leak.count * 8) : leak?.status === 'clean' ? 100 : null;
    if (!tKnown) {
      return Math.round(leakScore == null ? check.score : check.score * 0.75 + leakScore * 0.25);
    }
    const total =
      leakScore == null ? check.score * 0.62 + tScore * 0.38 : check.score * 0.55 + tScore * 0.3 + leakScore * 0.15;
    return Math.round(Math.max(0, Math.min(100, total)));
  }, [check, tScore, tKnown, leak]);

  const run = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setCheck(null);
      return;
    }
    if (consume('email') === 'limit') return;
    setBusy(true);
    setLeak(null);
    const c = await analyzeEmail(email);
    setCheck(c);
    const historical = tKnown ? Math.round(c.score * 0.62 + tScore * 0.38) : c.score;
    logHistory({
      kind: 'email',
      title: `이메일 점검 · ${c.domain}`,
      score: historical,
      level: levelOf(historical),
      note: `${c.provider ?? '도메인'} · 2FA ${tKnown ? tScore : '미확인'}`,
    });
    setBusy(false);
    if (c.valid && leaksConfigured()) {
      setLeakBusy(true);
      const l = await checkLeaks(c.email);
      setLeak(l);
      setLeakBusy(false);
    } else if (c.valid) {
      setLeak({ status: 'unconfigured' });
    }
  };

  const level = combined != null ? levelOf(combined) : 'warn';

  return (
    <View>
      <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
        <Text style={[T.micro]}>이메일 주소</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={email}
            onChangeText={setEmail}
            placeholder="name@example.com"
            icon="mail"
            keyboardType="email-address"
            onSubmit={run}
          />
        </View>
        <ScanButton
          label={busy ? '점검 중…' : '이메일·계정 점검'}
          sub={`MX·SPF·DMARC·도메인 나이 + 2FA · 오늘 ${scansLeft('email')}회 남음`}
          onPress={run}
          busy={busy}
          icon="mail"
          disabled={!email.trim()}
        />
        <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 8 }}>
          비밀번호를 입력받지 않습니다. 주소 형식과 공개 DNS 레코드만 확인합니다.
        </Text>
      </Card>

      {check && !check.valid ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Notice icon="alert" tone="red" body="이메일 형식이 올바르지 않습니다. name@example.com 형태로 입력하세요." />
        </View>
      ) : null}

      {check?.valid ? (
        <>
          <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={16}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <ScoreRing score={combined ?? check.score} size={104} stroke={9} label={LEVEL[level].ko} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }} numberOfLines={1}>
                  {check.email}
                </Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint }}>{check.provider ?? '자체 도메인 메일'}</Text>
                <View style={{ gap: 8, marginTop: 6 }}>
                  <ScoreBar
                    label="도메인 보안"
                    score={check.score}
                    hint={`MX ${check.mx ? '확인' : '없음'} · SPF ${check.spf ? '확인' : '없음'} · ${
                      !check.dmarc.present ? 'DMARC 없음' : check.dmarc.policy === 'none' ? 'DMARC 모니터링' : `DMARC ${check.dmarc.policy}`
                    }`}
                  />
                  <ScoreBar
                    label="2FA 습관"
                    score={tScore}
                    empty={!tKnown}
                    hint={tKnown ? `${TWOFA_ITEMS.filter((i) => twofa[i.key]).length}/${TWOFA_ITEMS.length}개 확인` : '아래 체크리스트로 확인'}
                  />
                </View>
              </View>
            </View>
          </Card>

          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label="도메인 보안" />
          </View>
          <View style={{ paddingHorizontal: S.screenX }}>
            <Card pad={14}>
              {check.evidence.map((e) => (
                <View key={e.k} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, gap: 10 }}>
                  <Text style={{ fontSize: 11.5, color: C.textSub }}>{e.k}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}>
                    <Icon
                      name={e.state === 'good' ? 'check' : e.state === 'bad' ? 'close' : 'info'}
                      size={11}
                      color={e.state === 'good' ? C.greenBright : e.state === 'bad' ? C.redBright : C.textFaint}
                      strokeWidth={2.4}
                    />
                    <Text style={{ fontSize: 11, color: C.text, flexShrink: 1 }} numberOfLines={1}>
                      {e.v}
                    </Text>
                  </View>
                </View>
              ))}
              {check.reasons.length ? (
                <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border, gap: 5 }}>
                  {check.reasons.map((r, i) => (
                    <Text key={i} style={{ fontSize: 11, lineHeight: 16, color: C.textSub }}>
                      · {r}
                    </Text>
                  ))}
                </View>
              ) : null}
            </Card>
          </View>

          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label="유출 이력" />
          </View>
          <View style={{ paddingHorizontal: S.screenX }}>
            <Card pad={15}>
              {leakBusy ? (
                <Text style={{ fontSize: 12, color: C.textSub }}>유출 데이터베이스 조회 중…</Text>
              ) : leak?.status === 'breached' ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="alert" size={16} color={C.redBright} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: C.redBright }}>
                      알려진 유출 {leak.count}건에 포함되어 있습니다
                    </Text>
                  </View>
                  <View style={{ marginTop: 10, gap: 7 }}>
                    {leak.breaches.slice(0, 5).map((b) => (
                      <View key={b.name}>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: C.text }}>{b.title}</Text>
                        <Text style={{ fontSize: 10.5, color: C.textFaint }}>
                          {b.date?.slice(0, 10)} · {b.dataClasses.slice(0, 4).join(', ')}
                        </Text>
                      </View>
                    ))}
                  </View>
                  <Text style={{ fontSize: 11, color: C.textSub, marginTop: 10, lineHeight: 16 }}>
                    이메일과 같은 비밀번호를 쓰는 사이트가 있다면 즉시 바꾸고 2단계 인증을 켜세요.
                  </Text>
                  <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 6 }}>조회: {leakSourceLabel(leak.source)}</Text>
                </>
              ) : leak?.status === 'clean' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="check" size={16} color={C.greenBright} />
                  <Text style={{ fontSize: 12.5, color: C.textSub, flex: 1 }}>
                    알려진 유출 데이터베이스에서 찾지 못했습니다. ({leakSourceLabel(leak.source)})
                  </Text>
                </View>
              ) : leak?.status === 'error' ? (
                <Text style={{ fontSize: 11.5, color: C.amberBright }}>{leak.message}</Text>
              ) : (
                <>
                  <Text style={{ fontSize: 12, color: C.textSub, lineHeight: 18 }}>
                    점검을 누르면 공개 유출 데이터베이스에서 이 이메일을 조회합니다.
                  </Text>
                  <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 6, lineHeight: 15 }}>
                    서버가 연결돼 있으면 HIBP, 아니면 무료 공개 DB(XposedOrNot)로 조회합니다. 조회할 때 이메일
                    주소가 해당 서비스로 전송되며, 앱은 이를 저장하지 않습니다.
                  </Text>
                </>
              )}
            </Card>
          </View>

          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label="2FA 체크리스트" />
          </View>
          <View style={{ paddingHorizontal: S.screenX }}>
            <Card pad={15}>
              <Text style={{ fontSize: 11.5, color: C.textSub, marginBottom: 4, lineHeight: 17 }}>
                앱이 계정에 로그인할 수는 없으니, 지금 상태를 직접 확인해 주세요. 체크할수록 점수가 올라갑니다.
              </Text>
              {TWOFA_ITEMS.map((it, i) => (
                <View key={it.key}>
                  {i ? <View style={{ height: 1, backgroundColor: C.border }} /> : null}
                  <CheckItem
                    checked={!!twofa[it.key]}
                    onPress={() => toggleTwofa(it.key)}
                    title={it.label}
                    hint={it.hint}
                    weight={it.weight}
                  />
                </View>
              ))}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border }}>
                <Text style={{ fontSize: 11.5, color: C.textSub }}>2FA 점수</Text>
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: '700',
                    color: !tKnown ? C.textFaint : levelOf(tScore) === 'safe' ? C.greenBright : levelOf(tScore) === 'warn' ? C.amberBright : C.redBright,
                  }}
                >
                  {tKnown ? `${tScore} / 100` : '미확인'}
                </Text>
              </View>
            </Card>
          </View>

          <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
            <Text style={[T.h3, { marginBottom: 8 }]}>점검 후 바로 할 일</Text>
            <Guide text="같은 비밀번호를 쓰는 사이트가 있다면 가장 중요한 곳부터 바꾸세요(이메일 → 금융 → 거래소)." />
            <Guide text="거래소·은행은 OTP 또는 패스키를 켜고, 문자 인증만 쓰는 곳은 가능하면 OTP로 바꾸세요." />
            <Guide text="복구 코드는 사진첩이 아니라 종이·암호화 메모에 보관하세요." />
            <Btn label="2FA 항목 다시 보기" small variant="outline" icon="key" onPress={() => go({ name: 'protect', mode: 'email' })} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
          </Card>
        </>
      ) : (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty icon="mail" title="이메일을 입력해 점검하세요" body="도메인의 MX·SPF·DMARC 레코드와 도메인 나이, 2FA 습관을 함께 채점합니다." />
        </View>
      )}

      {!pro ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Card pad={14} onPress={() => openPro('quota')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="crown" size={17} color={C.amberBright} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.text }}>이메일 점검 무제한 · 유출 조회</Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>무료는 하루 1회 · Pro 월 2,900원</Text>
              </View>
              <Icon name="chevronRight" size={15} color={C.textFaint} />
            </View>
          </Card>
        </View>
      ) : null}
      <View style={{ height: 18 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: S.screenX, paddingTop: 14 },
  segmentTrack: { flexDirection: 'row', backgroundColor: C.surfaceAlt, borderRadius: 12, padding: 3, gap: 2 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9, outlineWidth: 0 } as object,
});
