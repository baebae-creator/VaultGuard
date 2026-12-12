import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { C, S, T } from '../theme';
import { Btn } from '../components/UI';
import { BrandLockup } from '../components/Brand';
import { LanguageToggle } from '../components/LanguageToggle';
import { ReadOnlyBadge } from '../components/ReadOnlyBadge';
import { Icon, type IconName } from '../components/Icon';
import { useSafeInsets } from '../lib/insets';
import { useT } from '../lib/i18n';
import { useStore } from '../store';
import type { Key } from '../lib/i18n';

const SLIDES: { title: Key; body: Key; icon: IconName }[] = [
  { title: 'ob.1title', body: 'ob.1body', icon: 'wallet' },
  { title: 'ob.2title', body: 'ob.2body', icon: 'lock' },
  { title: 'ob.3title', body: 'ob.3body', icon: 'shield' },
];

/**
 * 첫 실행 온보딩 — 미국 출시 기준 영어 화면이 먼저 보이고,
 * 맨 위 `English / 한국어` 토글로 바로 한국어 검수 화면으로 바꿀 수 있다.
 * 본 화면의 상·하단 여백은 SafeArea 인셋으로 잡아 360x800·412x915 어디서도 잘리지 않는다.
 */
export function Onboarding() {
  const t = useT();
  const { lang, setLang, finishOnboarding } = useStore();
  const insets = useSafeInsets();
  const { height, width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const last = page === SLIDES.length - 1;
  const slide = SLIDES[page];

  const top = Math.max(insets.top, 12);
  const bottom = Math.max(insets.bottom, 14);
  const narrow = width < 380;
  const tight = height < 720;

  const dots = useMemo(
    () =>
      SLIDES.map((_, i) => (
        <View
          key={i}
          style={{
            width: i === page ? 18 : 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: i === page ? C.greenBright : C.surfaceHi,
          }}
        />
      )),
    [page],
  );

  return (
    <View style={[styles.page, { paddingTop: top + 8, paddingBottom: bottom + 8 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <BrandLockup size={22} />
        <Pressable onPress={finishOnboarding} hitSlop={10} focusable={false} accessibilityLabel={t('ob.skip')}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: C.textSub }}>{t('ob.skip')}</Text>
        </Pressable>
      </View>

      <View style={{ marginTop: 14 }}>
        <LanguageToggle value={lang} onChange={setLang} compact />
      </View>

      <View style={{ flex: 1, justifyContent: 'center', paddingVertical: tight ? 10 : 22 }}>
        <View style={styles.art}>
          <Icon name={slide.icon} size={narrow ? 40 : 48} color={C.greenBright} strokeWidth={1.7} />
        </View>
        <Text style={[T.display, { marginTop: tight ? 14 : 22, fontSize: narrow ? 24 : 27, lineHeight: narrow ? 32 : 35 }]}>
          {t(slide.title)}
        </Text>
        <Text style={[T.body, { marginTop: 10, color: C.textSub, lineHeight: 22 }]}>{t(slide.body)}</Text>
        <View style={{ marginTop: 18 }}>
          <ReadOnlyBadge compact />
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>{dots}</View>
        <Text style={{ fontSize: 10.5, color: C.textFaint }}>
          {page + 1} / {SLIDES.length}
        </Text>
      </View>

      <Btn
        label={last ? t('ob.start') : t('ob.next')}
        variant="green"
        icon={last ? 'shieldCheck' : 'chevronRight'}
        onPress={() => (last ? finishOnboarding() : setPage((p) => Math.min(p + 1, SLIDES.length - 1)))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg, paddingHorizontal: S.screenX + 2 },
  art: {
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: C.greenBg,
    borderWidth: 1,
    borderColor: C.greenLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
