import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, S } from '../theme';
import { useT, type Lang } from '../lib/i18n';

/**
 * `English / 한국어` 1탭 토글 — 설정 맨 위와 첫 실행 온보딩이 함께 쓴다.
 * 미국 출시 기준 화면은 영어가 기본이고, S23+에서 바로 한국어로 검수할 수 있게 한 번에 바꾼다.
 */
export function LanguageToggle({
  value,
  onChange,
  compact,
}: {
  value: Lang;
  onChange: (l: Lang) => void;
  compact?: boolean;
}) {
  const t = useT();
  const options: { key: Lang; label: string }[] = [
    { key: 'en', label: t('common.english') },
    { key: 'ko', label: t('common.korean') },
  ];
  return (
    <View style={[styles.track, compact && styles.trackCompact]}>
      {options.map((o) => {
        const on = value === o.key;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            focusable={false}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={[styles.item, compact && styles.itemCompact, on && styles.itemOn]}
          >
            <Text style={{ fontSize: compact ? 12 : 13, fontWeight: on ? '800' : '600', color: on ? '#04140D' : C.textSub }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.pill,
    padding: 3,
    alignSelf: 'stretch',
  },
  trackCompact: { padding: 2 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: S.pill },
  itemCompact: { paddingVertical: 7 },
  itemOn: { backgroundColor: C.green },
});
