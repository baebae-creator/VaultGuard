import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { C, S } from '../theme';
import { useT } from '../lib/i18n';
import { Icon } from './Icon';

/**
 * 신뢰 배지 — '100% 읽기 전용 · 개인키 접근 없음'.
 * 미국 출시 기준 문구(READ-ONLY / ZERO PRIVATE KEY ACCESS)를 그대로 쓰고,
 * 홈·지갑 스캔 화면 맨 위에 붙여 이 앱이 서명도 키 보관도 하지 않는다는 점을 먼저 보여 준다.
 */
export function ReadOnlyBadge({ compact }: { compact?: boolean }) {
  const t = useT();
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={t('badge.readonly')}
      style={[styles.badge, compact && styles.compact]}
    >
      <Icon name="lock" size={compact ? 10 : 12} color={C.greenBright} strokeWidth={2.6} />
      <Text
        numberOfLines={1}
        style={{
          fontSize: compact ? 9.5 : 10.5,
          lineHeight: compact ? 13 : 15,
          fontWeight: '800',
          letterSpacing: compact ? 0.2 : 0.4,
          color: C.greenBright,
          flexShrink: 1,
        }}
      >
        {t('badge.readonly')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: C.greenBg,
    borderWidth: 1,
    borderColor: C.greenLine,
    borderRadius: S.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
    maxWidth: '100%',
  },
  compact: { paddingHorizontal: 9, paddingVertical: 4, gap: 5 },
});
