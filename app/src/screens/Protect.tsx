import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, LEVEL, S, T, levelLabel, levelOf, type RiskLevel } from '../theme';
import { Btn, Card, Empty, MiniPill, Notice, Pill, ScoreBar, ScoreRing, SectionTitle } from '../components/UI';
import { CheckItem, ScanButton, TextField } from '../components/Controls';
import { Icon } from '../components/Icon';
import { analyzeText, type LinkCheck, type TextCheck } from '../lib/phishing';
import { analyzeEmail, twofaItems, twofaScore, type EmailCheck } from '../lib/emailcheck';
import { checkLeaks, leakSourceLabel, leaksConfigured, type LeakResult } from '../lib/leaks';
import { relTime } from '../lib/format';
import { useT } from '../lib/i18n';
import { planPrice, useStore } from '../store';
import type { Route } from '../nav';

type Mode = 'link' | 'email';

const SAMPLE_SMS_KO = '[국민은행] 본인확인 필요. 아래 링크에서 인증해 주세요 → http://kb-secure-login.xyz/verify';
const SAMPLE_SMS_EN =
  '[Chase] Unusual sign-in detected. Verify your identity now → http://chase-secure-login.xyz/verify';

export function ProtectScreen({ go, mode: initial }: { go: (r: Route) => void; mode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initial ?? 'link');
  const { pro, lang } = useStore();
  const t = useT();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={[T.micro]}>{t('protect.kicker')}</Text>
            <Text style={[T.display, { marginTop: 6 }]}>{t('protect.title')}</Text>
          </View>
          <Pill label={pro ? t('common.pro') : t('common.free')} tone={pro ? 'green' : 'outline'} icon={pro ? 'crown' : 'lock'} />
        </View>
        <View style={{ marginTop: 16 }}>
          <View style={styles.segmentTrack}>
            {(
              [
                { key: 'link', label: t('protect.tabLink') },
                { key: 'email', label: t('protect.tabEmail') },
              ] as { key: Mode; label: string }[]
            ).map((tab) => {
              const on = mode === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setMode(tab.key)}
                  focusable={false}
                  accessibilityLabel={t('protect.tabA11y', { label: tab.label })}
                  style={[styles.segmentItem, on && { backgroundColor: C.surfaceHi }]}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: on ? '700' : '600', color: on ? C.text : C.textFaint }}>
                    {tab.label}
                  </Text>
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
  const { consume, logHistory, scansLeft, lang } = useStore();
  const t = useT();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TextCheck | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (input?: string) => {
    const value = (typeof input === 'string' ? input : text).trim();
    if (!value) {
      setErr(t('link.errEmpty'));
      return;
    }
    if (consume('link') === 'limit') return;
    setBusy(true);
    setErr(null);
    const r = await analyzeText(value, lang);
    setResult(r);
    setBusy(false);
    logHistory({
      kind: 'link',
      title: r.links.length ? t('link.historyTitle', { domain: r.links[0].domain }) : t('link.historyTitlePlain'),
      score: r.score,
      level: r.level,
      note: r.links.length ? t('link.historyNote', { n: r.links.length }) : t('link.historyNoteNone'),
    });
  };

  return (
    <View>
      <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
        <Text style={[T.micro]}>{t('link.eyebrow')}</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={text}
            onChangeText={(v) => {
              setText(v);
              setErr(null);
            }}
            placeholder={t('link.placeholder')}
            multiline
            minHeight={108}
          />
        </View>
        <ScanButton
          label={busy ? t('link.scanBusy') : t('link.scan')}
          sub={t('link.scanSub', { n: scansLeft('link') })}
          onPress={() => run()}
          busy={busy}
          icon="link"
          disabled={!text.trim()}
        />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 }}>
          <Pressable
            onPress={() => setText(lang === 'ko' ? SAMPLE_SMS_KO : SAMPLE_SMS_EN)}
            focusable={false}
            accessibilityLabel={t('link.sample')}
          >
            <Text style={{ fontSize: 11, color: C.textFaint }}>{t('link.sample')}</Text>
          </Pressable>
          <Text style={{ fontSize: 10, color: C.textFaint }}>{t('link.privacy')}</Text>
        </View>
        {err ? <Text style={{ fontSize: 11.5, color: C.redBright, marginTop: 8 }}>{err}</Text> : null}
      </Card>

      {result ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 14, gap: 10 }}>
          <Card tone={result.level} pad={16}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <ScoreRing score={result.score} size={96} stroke={8} label={levelLabel(lang, result.level)} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: C.text }}>
                  {result.links.length ? t('link.countLinks', { n: result.links.length }) : t('link.countWords')}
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
            <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 8 }}>
              {t('link.checkedAt', { time: relTime(result.checkedAt, lang) })}
            </Text>
          </Card>

          {result.links.map((l, i) => (
            <LinkCard key={`${l.url}-${i}`} link={l} />
          ))}

          <Card pad={15}>
            <Text style={[T.h3, { marginBottom: 8 }]}>{t('link.guideTitle')}</Text>
            <Guide text={t('link.guide1')} />
            <Guide text={t('link.guide2')} />
            <Guide text={t('link.guide3')} />
            <Btn
              label={t('link.guideDevice')}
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
          <Empty icon="link" title={t('link.emptyTitle')} body={t('link.emptyBody')} />
          <Card pad={15} style={{ marginTop: 4 }}>
            <Text style={[T.micro, { marginBottom: 9 }]}>{t('link.dangerTitle')}</Text>
            <Guide text={t('link.danger1')} />
            <Guide text={t('link.danger2')} />
            <Guide text={t('link.danger3')} />
          </Card>
        </View>
      )}
      <View style={{ height: 18 }} />
    </View>
  );
}

function LinkCard({ link }: { link: LinkCheck }) {
  const t = useT();
  const { lang } = useStore();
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
              {link.https ? 'HTTPS' : 'HTTP'} ·{' '}
              {link.domainInfo?.ageDays != null ? t('link.ageDays', { n: link.domainInfo.ageDays }) : t('link.noRegistration')}
            </Text>
          )}
        </View>
        <Pill
          label={levelLabel(lang, link.level)}
          tone={link.level === 'danger' ? 'red' : link.level === 'warn' ? 'amber' : 'green'}
        />
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 10 }}>
        {link.shortener ? <Pill label={t('link.badgeShort')} tone="red" size="xs" /> : null}
        {link.punycode ? <Pill label={t('link.badgePuny')} tone="red" size="xs" /> : null}
        {link.ipLiteral ? <Pill label={t('link.badgeIp')} tone="red" size="xs" /> : null}
        {link.suspiciousTld ? <Pill label={t('link.badgeTld')} tone="amber" size="xs" /> : null}
        {link.brand ? <Pill label={t('link.badgeBrand', { brand: link.brand })} tone="red" size="xs" /> : null}
        {!link.https ? <Pill label={t('link.badgeNoHttps')} tone="amber" size="xs" /> : null}
        {link.domainInfo?.ageDays != null ? (
          <Pill
            label={link.domainInfo.ageDays < 1 ? t('link.badgeToday') : t('link.badgeDays', { n: link.domainInfo.ageDays })}
            tone={link.domainInfo.ageDays < 90 ? 'red' : 'neutral'}
            size="xs"
          />
        ) : null}
      </View>

      <Pressable onPress={() => setOpen((v) => !v)} focusable={false} accessibilityLabel={t('link.evidence')} style={{ marginTop: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={{ fontSize: 11, color: C.greenBright, fontWeight: '600' }}>
            {t('link.evidence')} {open ? t('link.hide') : t('link.show')}
          </Text>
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
              {t('link.registered', { date: link.domainInfo.registeredAt.slice(0, 10) })}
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
  const { email, setEmail, twofa, toggleTwofa, consume, logHistory, scansLeft, pro, openPro, lang } = useStore();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<EmailCheck | null>(null);
  const [leak, setLeak] = useState<LeakResult | null>(null);
  const [leakBusy, setLeakBusy] = useState(false);

  const items = twofaItems(lang);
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
    const c = await analyzeEmail(email, lang);
    setCheck(c);
    const historical = tKnown ? Math.round(c.score * 0.62 + tScore * 0.38) : c.score;
    logHistory({
      kind: 'email',
      title: t('email.historyTitle', { domain: c.domain }),
      score: historical,
      level: levelOf(historical),
      note: t('email.historyNote', { provider: c.provider ?? c.domain, twofa: tKnown ? tScore : t('email.unknown') }),
    });
    setBusy(false);
    if (c.valid && leaksConfigured()) {
      setLeakBusy(true);
      const l = await checkLeaks(c.email, lang);
      setLeak(l);
      setLeakBusy(false);
    } else if (c.valid) {
      setLeak({ status: 'unconfigured' });
    }
  };

  const level: RiskLevel = combined != null ? levelOf(combined) : 'warn';
  const dmarcHint = check
    ? !check.dmarc.present
      ? t('email.dmarcNone')
      : check.dmarc.policy === 'none'
        ? t('email.dmarcMonitor')
        : `DMARC ${check.dmarc.policy}`
    : '';

  return (
    <View>
      <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
        <Text style={[T.micro]}>{t('email.eyebrow')}</Text>
        <View style={{ marginTop: 8 }}>
          <TextField
            value={email}
            onChangeText={setEmail}
            placeholder={t('email.placeholder')}
            icon="mail"
            keyboardType="email-address"
            onSubmit={run}
          />
        </View>
        <ScanButton
          label={busy ? t('email.scanBusy') : t('email.scan')}
          sub={t('email.scanSub', { n: scansLeft('email') })}
          onPress={run}
          busy={busy}
          icon="mail"
          disabled={!email.trim()}
        />
        <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 8 }}>{t('email.noPassword')}</Text>
      </Card>

      {check && !check.valid ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Notice icon="alert" tone="red" body={t('email.invalid')} />
        </View>
      ) : null}

      {check?.valid ? (
        <>
          <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={16}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <ScoreRing score={combined ?? check.score} size={104} stroke={9} label={levelLabel(lang, level)} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ fontSize: 13.5, fontWeight: '700', color: C.text }} numberOfLines={1}>
                  {check.email}
                </Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint }}>{check.provider ?? t('email.customDomain')}</Text>
                <View style={{ gap: 8, marginTop: 6 }}>
                  <ScoreBar
                    label={t('email.domainSec')}
                    score={check.score}
                    hint={`${t('email.mxWord')} ${check.mx ? t('email.found') : t('email.none')} · ${t('email.spfWord')} ${
                      check.spf ? t('email.found') : t('email.none')
                    } · ${dmarcHint}`}
                  />
                  <ScoreBar
                    label={t('email.twofaHabit')}
                    score={tScore}
                    empty={!tKnown}
                    hint={
                      tKnown
                        ? t('email.twofaChecked', { n: items.filter((i) => twofa[i.key]).length, total: items.length })
                        : t('email.twofaNote')
                    }
                  />
                </View>
              </View>
            </View>
          </Card>

          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label={t('email.domainTitle')} />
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
            <SectionTitle label={t('email.leakTitle')} />
          </View>
          <View style={{ paddingHorizontal: S.screenX }}>
            <Card pad={15}>
              {leakBusy ? (
                <Text style={{ fontSize: 12, color: C.textSub }}>{t('email.leakLoading')}</Text>
              ) : leak?.status === 'breached' ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Icon name="alert" size={16} color={C.redBright} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: C.redBright }}>
                      {t('email.leakBreached', { n: leak.count })}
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
                  <Text style={{ fontSize: 11, color: C.textSub, marginTop: 10, lineHeight: 16 }}>{t('email.leakAdvice')}</Text>
                  <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 6 }}>
                    {t('email.leakSource', { source: leakSourceLabel(leak.source, lang) })}
                  </Text>
                </>
              ) : leak?.status === 'clean' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="check" size={16} color={C.greenBright} />
                  <Text style={{ fontSize: 12.5, color: C.textSub, flex: 1 }}>
                    {t('email.leakClean', { source: leakSourceLabel(leak.source, lang) })}
                  </Text>
                </View>
              ) : leak?.status === 'error' ? (
                <Text style={{ fontSize: 11.5, color: C.amberBright }}>{leak.message}</Text>
              ) : (
                <>
                  <Text style={{ fontSize: 12, color: C.textSub, lineHeight: 18 }}>{t('email.leakIntro')}</Text>
                  <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 6, lineHeight: 15 }}>{t('email.leakPrivacy')}</Text>
                </>
              )}
            </Card>
          </View>

          <View style={{ paddingHorizontal: S.screenX }}>
            <SectionTitle label={t('email.twofaTitle')} />
          </View>
          <View style={{ paddingHorizontal: S.screenX }}>
            <Card pad={15}>
              <Text style={{ fontSize: 11.5, color: C.textSub, marginBottom: 4, lineHeight: 17 }}>{t('email.twofaIntro')}</Text>
              {items.map((it, i) => (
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
                <Text style={{ fontSize: 11.5, color: C.textSub }}>{t('email.twofaScore')}</Text>
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: '700',
                    color: !tKnown ? C.textFaint : levelOf(tScore) === 'safe' ? C.greenBright : levelOf(tScore) === 'warn' ? C.amberBright : C.redBright,
                  }}
                >
                  {tKnown ? `${tScore} / 100` : t('email.unknown')}
                </Text>
              </View>
            </Card>
          </View>

          <Card style={{ marginHorizontal: S.screenX, marginTop: 14 }} pad={15}>
            <Text style={[T.h3, { marginBottom: 8 }]}>{t('email.afterTitle')}</Text>
            <Guide text={t('email.after1')} />
            <Guide text={t('email.after2')} />
            <Guide text={t('email.after3')} />
            <Btn
              label={t('email.afterBtn')}
              small
              variant="outline"
              icon="key"
              onPress={() => go({ name: 'protect', mode: 'email' })}
              style={{ marginTop: 8, alignSelf: 'flex-start' }}
            />
          </Card>
        </>
      ) : (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 6 }}>
          <Empty icon="mail" title={t('email.emptyTitle')} body={t('email.emptyBody')} />
        </View>
      )}

      {!pro ? (
        <View style={{ paddingHorizontal: S.screenX, marginTop: 12 }}>
          <Card pad={14} onPress={() => openPro('quota')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="crown" size={17} color={C.amberBright} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.text }}>{t('email.upsellTitle')}</Text>
                <Text style={{ fontSize: 10.5, color: C.textFaint, marginTop: 2 }}>
                  {t('email.upsellSub', { price: planPrice(lang, 'monthly') })}
                </Text>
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
