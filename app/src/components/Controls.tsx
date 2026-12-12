import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { C, S, T } from '../theme';
import { useLang, useT } from '../lib/i18n';
import { CHAINS, type ChainId } from '../lib/goplus';
import { Icon, type IconName } from './Icon';

export function Toggle({
  value,
  onChange,
  disabled,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      focusable={false}
      hitSlop={8}
      style={{
        width: 44,
        height: 26,
        borderRadius: 13,
        padding: 3,
        backgroundColor: value ? C.green : C.surfaceHi,
        opacity: disabled ? 0.45 : 1,
        justifyContent: 'center',
        alignItems: value ? 'flex-end' : 'flex-start',
      }}
    >
      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: value ? '#04140D' : C.textSub }} />
    </Pressable>
  );
}

export function CheckItem({
  checked,
  onPress,
  title,
  hint,
  weight,
  disabled,
}: {
  checked: boolean;
  onPress?: () => void;
  title: string;
  hint?: string;
  weight?: number;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      focusable={false}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={title}
      style={{
        flexDirection: 'row',
        gap: 11,
        paddingVertical: 11,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View
        style={{
          width: 21,
          height: 21,
          borderRadius: 6,
          marginTop: 1,
          borderWidth: 1.5,
          borderColor: checked ? C.green : C.borderStrong,
          backgroundColor: checked ? C.green : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Icon name="check" size={13} color="#04140D" strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13.5, lineHeight: 19, fontWeight: '600', color: checked ? C.text : C.textSub }}>{title}</Text>
        {hint ? <Text style={{ fontSize: 11, lineHeight: 15, color: C.textFaint, marginTop: 2 }}>{hint}</Text> : null}
      </View>
      {weight ? (
        <Text style={{ fontSize: 10, color: C.textFaint, fontVariant: ['tabular-nums'], marginTop: 2 }}>+{weight}</Text>
      ) : null}
    </Pressable>
  );
}

export function ChainChips({
  value,
  onChange,
  compact,
}: {
  value: ChainId;
  onChange: (id: ChainId) => void;
  compact?: boolean;
}) {
  const t = useT();
  const lang = useLang();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {CHAINS.map((c) => {
        const on = c.id === value;
        return (
          <Pressable
            key={c.id}
            onPress={() => onChange(c.id)}
            focusable={false}
            accessibilityLabel={t('net.chainA11y', { name: lang === 'ko' ? c.ko : c.en })}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: S.pill,
              paddingHorizontal: compact ? 10 : 12,
              paddingVertical: compact ? 5 : 7,
              backgroundColor: on ? 'rgba(255,255,255,0.09)' : 'transparent',
              borderWidth: 1,
              borderColor: on ? C.borderStrong : C.border,
            }}
          >
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: on ? C.greenBright : C.textFaint }} />
            <Text style={{ fontSize: compact ? 11 : 12, fontWeight: on ? '700' : '600', color: on ? C.text : C.textSub }}>
              {lang === 'ko' ? c.ko : c.en}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TextField({
  value,
  onChangeText,
  placeholder,
  icon,
  right,
  multiline,
  minHeight,
  autoCapitalize = 'none',
  keyboardType,
  onSubmit,
  maxLength,
  style,
  mono,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  icon?: IconName;
  right?: React.ReactNode;
  multiline?: boolean;
  minHeight?: number;
  autoCapitalize?: 'none' | 'sentences' | 'characters';
  keyboardType?: 'default' | 'email-address' | 'url';
  onSubmit?: () => void;
  maxLength?: number;
  style?: StyleProp<ViewStyle>;
  mono?: boolean;
}) {
  const [focus, setFocus] = useState(false);
  return (
    <View
      style={[
        styles.field,
        { borderColor: focus ? C.greenLine : C.border, minHeight: minHeight ?? (multiline ? 104 : 48) },
        multiline && { alignItems: 'flex-start', paddingTop: 12 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={16} color={focus ? C.greenBright : C.textFaint} strokeWidth={1.9} /> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.textFaint}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onSubmitEditing={onSubmit}
        returnKeyType={onSubmit ? 'search' : 'default'}
        multiline={multiline}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        maxLength={maxLength}
        style={[
          styles.input,
          mono && { fontFamily: 'monospace', fontSize: 11.5, letterSpacing: 0 },
          multiline && { minHeight: (minHeight ?? 104) - 24, textAlignVertical: 'top' as const },
          Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
        ]}
      />
      {right}
    </View>
  );
}

/** 큰 원탭 스캔 버튼. 화면에서 가장 눈에 띄어야 하는 동작에 쓴다. */
export function ScanButton({
  label,
  onPress,
  busy,
  sub,
  disabled,
  icon = 'scan',
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  sub?: string;
  disabled?: boolean;
  icon?: IconName;
}) {
  const t = useT();
  // 비활성일 때도 글씨가 또렷하게 읽히도록 투명도 대신 색을 직접 바꿔 쓴다.
  const inactive = disabled && !busy;
  const bg = busy ? C.surfaceHi : inactive ? C.surfaceAlt : C.green;
  const fg = busy || inactive ? C.textSub : '#04140D';
  const subFg = busy ? C.textFaint : inactive ? C.textFaint : 'rgba(4,20,13,0.72)';
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      focusable={false}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => ({
        backgroundColor: bg,
        borderWidth: inactive ? 1 : 0,
        borderColor: C.borderStrong,
        borderRadius: 14,
        paddingVertical: 14,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        opacity: pressed && !inactive ? 0.85 : 1,
      })}
    >
      <Icon name={icon} size={17} color={fg} strokeWidth={2.4} />
      {/* 글씨가 버튼 폭보다 길면 좌우로 삐져나가 잘렸다 — 폭을 줄이고 말줄임으로 넘긴다. */}
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 14.5, fontWeight: '800', color: fg, letterSpacing: -0.2, textAlign: 'center' }}>
          {busy ? t('common.checking') : label}
        </Text>
        {sub ? (
          <Text numberOfLines={2} style={{ fontSize: 10, color: subFg, marginTop: 1, textAlign: 'center' }}>
            {sub}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function Row({
  icon,
  title,
  sub,
  right,
  onPress,
  tone,
  style,
}: {
  icon?: IconName;
  title: string;
  sub?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  tone?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const body = (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 }, style]}>
      {icon ? (
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            backgroundColor: tone ? `${tone}1F` : C.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={16} color={tone ?? C.textSub} strokeWidth={1.9} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: C.text }} numberOfLines={2}>{title}</Text>
        {sub ? <Text style={{ fontSize: 11, lineHeight: 15, color: C.textFaint, marginTop: 2 }} numberOfLines={2}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} focusable={false} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
      {body}
    </Pressable>
  );
}

export function Dot({ color, size = 6 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/** 주소를 앞뒤만 남기고 줄여 보여 주는 한 줄. */
export function MonoLine({ text, color, size = 11.5 }: { text: string; color?: string; size?: number }) {
  return (
    <Text style={{ fontFamily: 'monospace', fontSize: size, color: color ?? C.textSub }} numberOfLines={1}>
      {text}
    </Text>
  );
}

export const labelStyle = {
  fontSize: 10.5,
  letterSpacing: 0.9,
  fontWeight: '700' as const,
  color: C.textFaint,
};

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.radiusSm,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  input: {
    flex: 1,
    padding: 0,
    margin: 0,
    color: C.text,
    fontSize: 13.5,
    lineHeight: 19,
  },
});
