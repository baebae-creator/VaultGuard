import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { C, FONT, LEVEL, S, T, levelLabel, levelOf, type RiskLevel } from '../theme';
import { useLang, useT } from '../lib/i18n';
import { Icon, type IconName } from './Icon';

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: S.rule, backgroundColor: C.border }, style]} />;
}

export function SectionTitle({
  label,
  right,
  onRight,
  style,
}: {
  label: string;
  right?: string;
  onRight?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionTitle, style]}>
      <Text style={[T.micro, { color: C.textSub }]}>{label}</Text>
      {right ? (
        <Pressable onPress={onRight} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Text style={[T.tag, { color: C.greenBright }]}>{right}</Text>
          <Icon name="chevronRight" size={13} color={C.greenBright} strokeWidth={2.2} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Card({
  children,
  style,
  onPress,
  pad = 16,
  tone,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  pad?: number;
  tone?: RiskLevel;
}) {
  const body = (
    <View
      style={[
        styles.card,
        tone ? { borderColor: LEVEL[tone].line, backgroundColor: tone === 'danger' ? 'rgba(60,18,22,0.55)' : tone === 'warn' ? 'rgba(58,42,12,0.45)' : C.surface } : null,
        { padding: pad },
        style,
      ]}
    >
      {children}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ opacity: pressed ? 0.86 : 1 }]} focusable={false}>
      {body}
    </Pressable>
  );
}

type Tone = 'green' | 'red' | 'amber' | 'blue' | 'purple' | 'cyan' | 'neutral' | 'outline' | 'dark';

const TONES: Record<Tone, { bg: string; fg: string; border?: string }> = {
  green: { bg: C.greenBg, fg: C.greenBright },
  red: { bg: C.redBg, fg: C.redBright },
  amber: { bg: C.amberBg, fg: C.amberBright },
  blue: { bg: C.blueBg, fg: '#93C5FD' },
  purple: { bg: C.purpleBg, fg: '#C4B5FD' },
  cyan: { bg: C.cyanBg, fg: '#67E8F9' },
  neutral: { bg: C.surfaceAlt, fg: C.textSub },
  outline: { bg: 'transparent', fg: C.textSub, border: C.borderStrong },
  dark: { bg: 'rgba(0,0,0,0.28)', fg: C.textSub },
};

export function Pill({
  label,
  tone = 'neutral',
  size = 'sm',
  icon,
  style,
}: {
  label: string;
  tone?: Tone;
  size?: 'xs' | 'sm' | 'md';
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const t = TONES[tone];
  const md = size === 'md';
  const xs = size === 'xs';
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          backgroundColor: t.bg,
          borderWidth: t.border ? 1 : 0,
          borderColor: t.border,
          borderRadius: S.pill,
          paddingHorizontal: md ? 11 : xs ? 6 : 8,
          paddingVertical: md ? 5 : xs ? 2 : 3,
          alignSelf: 'flex-start',
        },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={xs ? 9 : 11} color={t.fg} strokeWidth={2.2} /> : null}
      <Text
        style={{
          fontSize: md ? 12 : xs ? 9.5 : 11,
          lineHeight: md ? 16 : xs ? 13 : 14,
          fontWeight: '700',
          color: t.fg,
          letterSpacing: -0.1,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

export function LevelPill({ level, size = 'sm' }: { level: RiskLevel; size?: 'xs' | 'sm' | 'md' }) {
  const tone: Tone = level === 'danger' ? 'red' : level === 'warn' ? 'amber' : 'green';
  const lang = useLang();
  return <Pill label={levelLabel(lang, level)} tone={tone} size={size} />;
}

export function Btn({
  label,
  onPress,
  variant = 'solid',
  small,
  disabled,
  style,
  icon,
  iconRight,
  full,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'solid' | 'outline' | 'quiet' | 'amber' | 'green' | 'danger';
  small?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
  iconRight?: IconName;
  full?: boolean;
}) {
  const map = {
    solid: { bg: C.text, fg: C.bg, border: C.text },
    outline: { bg: 'transparent', fg: C.text, border: C.borderStrong },
    quiet: { bg: 'transparent', fg: C.textSub, border: 'transparent' },
    amber: { bg: C.amber, fg: '#1A1206', border: C.amber },
    green: { bg: C.green, fg: '#04140D', border: C.green },
    danger: { bg: C.redBg, fg: C.redBright, border: 'rgba(239,68,68,0.4)' },
  } as const;
  const v = map[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      focusable={false}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        full && { flex: 1 },
        { backgroundColor: v.bg, borderColor: v.border, opacity: disabled ? 0.4 : pressed ? 0.78 : 1 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={small ? 13 : 16} color={v.fg} strokeWidth={2.2} /> : null}
      <Text style={{ fontSize: small ? 12 : 14, fontWeight: '700', color: v.fg, letterSpacing: -0.1 }}>{label}</Text>
      {iconRight ? <Icon name={iconRight} size={small ? 13 : 15} color={v.fg} strokeWidth={2.2} /> : null}
    </Pressable>
  );
}

export function IconButton({
  name,
  onPress,
  size = 38,
  color = C.text,
  active,
  accessibilityLabel,
}: {
  name: IconName;
  onPress?: () => void;
  size?: number;
  color?: string;
  active?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      focusable={false}
      hitSlop={6}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: S.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? C.surfaceHi : 'rgba(255,255,255,0.045)',
        borderWidth: 1,
        borderColor: active ? C.borderStrong : 'transparent',
        opacity: pressed ? 0.7 : 1,
        outlineWidth: 0,
      })}
    >
      <Icon name={name} size={size * 0.46} color={color} strokeWidth={2} />
    </Pressable>
  );
}

/** 세그먼트 탭 — 트랙 위에 밝은 알약. */
export function SegmentedPills<T extends string>({
  tabs,
  value,
  onChange,
  scroll,
}: {
  tabs: { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  scroll?: boolean;
}) {
  const tr = useT();
  return (
    <View style={[styles.segment, scroll && { alignSelf: 'stretch' }]}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <Pressable
            key={t.key}
            onPress={() => onChange(t.key)}
            accessibilityLabel={tr('tabs.a11y', { label: t.label })}
            focusable={false}
            style={[styles.segmentItem, scroll && { flex: 1, alignItems: 'center' }, on && { backgroundColor: C.text }]}
          >
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: on ? '700' : '600',
                color: on ? C.bg : C.textSub,
                letterSpacing: -0.2,
              }}
              numberOfLines={1}
            >
              {t.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MiniPill({
  label,
  active,
  onPress,
  tone,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  tone?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      focusable={false}
      style={{
        borderRadius: S.pill,
        paddingHorizontal: 11,
        paddingVertical: 6,
        backgroundColor: active ? (tone ? `${tone}22` : C.surfaceHi) : 'transparent',
        borderWidth: 1,
        borderColor: active ? (tone ?? C.borderStrong) : C.border,
      }}
    >
      <Text style={{ fontSize: 11.5, fontWeight: '700', color: active ? (tone ?? C.text) : C.textFaint }}>{label}</Text>
    </Pressable>
  );
}

/** 0~100 점수 링. 점수가 낮을수록 붉고, 가운데에 점수·등급을 쓴다. */
export function ScoreRing({
  score,
  size = 132,
  stroke = 10,
  label,
  caption,
  color,
  placeholder,
}: {
  score: number;
  size?: number;
  stroke?: number;
  label?: string;
  caption?: string;
  color?: string;
  placeholder?: boolean;
}) {
  const t = useT();
  const lang = useLang();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = placeholder ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const level = levelOf(score);
  const fg = color ?? LEVEL[level].fg;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <G>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} fill="none" />
          {pct > 0 ? (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={fg}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${c * pct} ${c}`}
              fill="none"
            />
          ) : null}
        </G>
      </Svg>
      {placeholder ? (
        <Text style={{ fontSize: size * 0.26, lineHeight: size * 0.34, fontWeight: '700', color: C.textFaint }}>—</Text>
      ) : (
        <Text
          style={{
            fontFamily: FONT.tech,
            fontSize: size * 0.31,
            lineHeight: size * 0.37,
            color: C.text,
            letterSpacing: -0.5,
            includeFontPadding: false,
          }}
        >
          {Math.round(score)}
        </Text>
      )}
      <Text style={{ fontSize: size * 0.085, fontWeight: '700', color: placeholder ? C.textFaint : fg, letterSpacing: 0.4, marginTop: 1 }}>
        {placeholder ? t('home.notScanned') : label ?? levelLabel(lang, level)}
      </Text>
      {caption ? (
        <Text style={{ fontSize: size * 0.075, color: C.textFaint, marginTop: 2 }} numberOfLines={1}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

/** 가로 비율 막대(기기·지갑·피싱 점수 비교). */
export function ScoreBar({
  label,
  score,
  hint,
  color,
  empty,
}: {
  label: string;
  score: number;
  hint?: string;
  color?: string;
  empty?: boolean;
}) {
  const level = levelOf(score);
  const fg = empty ? C.textFaint : color ?? LEVEL[level].fg;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 11.5, fontWeight: '600', color: empty ? C.textFaint : C.textSub }}>{label}</Text>
        <Text style={{ fontFamily: FONT.techSemi, fontSize: 13, letterSpacing: 0.2, color: fg }}>
          {empty ? '—' : Math.round(score)}
        </Text>
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.07)', marginTop: 6, overflow: 'hidden' }}>
        <View
          style={{
            width: empty ? '0%' : `${Math.max(4, Math.min(100, score))}%`,
            height: 4,
            borderRadius: 2,
            backgroundColor: empty ? 'transparent' : fg,
          }}
        />
      </View>
      {hint ? <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 5 }} numberOfLines={1}>{hint}</Text> : null}
    </View>
  );
}

/** 회색 안내 상자. 보안 원칙·데이터 출처를 짧게 밝힌다. */
export function Notice({
  icon = 'lock',
  title,
  body,
  tone = 'neutral',
  style,
}: {
  icon?: IconName;
  title?: string;
  body: string;
  tone?: 'neutral' | 'green' | 'red' | 'amber';
  style?: StyleProp<ViewStyle>;
}) {
  const col = tone === 'green' ? C.greenBright : tone === 'red' ? C.redBright : tone === 'amber' ? C.amberBright : C.textSub;
  return (
    <View style={[styles.notice, style]}>
      <Icon name={icon} size={14} color={col} strokeWidth={1.9} />
      <View style={{ flex: 1 }}>
        {title ? <Text style={{ fontSize: 11.5, fontWeight: '700', color: col, marginBottom: 2 }}>{title}</Text> : null}
        <Text style={{ fontSize: 11, lineHeight: 16, color: C.textSub }}>{body}</Text>
      </View>
    </View>
  );
}

export function Empty({ title, body, icon = 'shield' }: { title: string; body?: string; icon?: IconName }) {
  return (
    <View style={{ paddingVertical: 34, alignItems: 'center', gap: 8 }}>
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          backgroundColor: C.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={22} color={C.textFaint} />
      </View>
      <Text style={[T.h3, { color: C.textSub }]}>{title}</Text>
      {body ? <Text style={[T.meta, { textAlign: 'center', paddingHorizontal: 30 }]}>{body}</Text> : null}
    </View>
  );
}

/** 라벨-값 한 줄. 상세 정보 카드에 쓴다. */
export function KeyValue({ k, v, color, mono }: { k: string; v: string; color?: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 7 }}>
      <Text style={{ fontSize: 12, color: C.textSub }}>{k}</Text>
      <Text
        style={[
          { fontSize: 12, fontWeight: '600', color: color ?? C.text, flexShrink: 1, textAlign: 'right' },
          mono ? { fontFamily: 'monospace', fontSize: 11.5 } : null,
        ]}
        numberOfLines={1}
      >
        {v}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 24,
    paddingBottom: 10,
  },
  card: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.radius,
  },
  btn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderRadius: S.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    outlineWidth: 0,
  } as object,
  btnSmall: { minHeight: 32, paddingHorizontal: 12 },
  segment: {
    flexDirection: 'row',
    backgroundColor: C.surfaceAlt,
    borderRadius: S.pill,
    padding: 3,
    alignSelf: 'flex-start',
  },
  segmentItem: {
    borderRadius: S.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
    outlineWidth: 0,
  } as object,
  notice: {
    flexDirection: 'row',
    gap: 9,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.radiusSm,
    padding: 12,
  },
});
