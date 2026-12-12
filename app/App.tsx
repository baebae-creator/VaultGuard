import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as NavigationBar from 'expo-navigation-bar';
import { ProModal } from './src/components/ProModal';
import { Icon, type IconName } from './src/components/Icon';
import { C } from './src/theme';
import { StoreProvider, useStore } from './src/store';
import { padBottomOf, padTopOf, useSafeInsets } from './src/lib/insets';
import { configurePush } from './src/lib/push';
import { useT, type Key } from './src/lib/i18n';
import { isTab, type Route, type Tab } from './src/nav';
import { HomeScreen } from './src/screens/Home';
import { WalletScreen } from './src/screens/Wallet';
import { DeviceScreen } from './src/screens/Device';
import { ProtectScreen } from './src/screens/Protect';
import { SettingsScreen } from './src/screens/Settings';
import { Onboarding } from './src/screens/Onboarding';

const TABS: { key: Tab; label: Key; icon: IconName }[] = [
  { key: 'home', label: 'tabs.home', icon: 'home' },
  { key: 'wallet', label: 'tabs.wallet', icon: 'wallet' },
  { key: 'device', label: 'tabs.device', icon: 'phone' },
  { key: 'protect', label: 'tabs.protect', icon: 'shield' },
];

// 웹에서 입력·버튼에 브라우저 기본 포커스 테두리가 생기지 않게 한다(앱은 터치 우선).
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('vg-style')) {
  const el = document.createElement('style');
  el.id = 'vg-style';
  el.textContent = '#vg-pro-sheet :focus { outline: none !important; } input,textarea { outline: none !important; }';
  document.head.appendChild(el);
}

function Shell() {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [stack, setStack] = useState<Route[]>([]);
  const { width } = useWindowDimensions();
  const { onboarded } = useStore();
  const t = useT();
  // 상단 = 상태바·컷아웃, 하단 = 내비게이션 바(3버튼·제스처). 기종·회전·키보드 변화에 다시 측정된다.
  const insets = useSafeInsets();
  const padTop = padTopOf(insets.top);
  const padBottom = padBottomOf(insets.bottom);

  const go = useCallback(
    (r: Route) => {
      setStack((s) => [...s, route]);
      setRoute(r);
    },
    [route],
  );

  const back = useCallback(() => {
    setStack((s) => {
      if (s.length === 0) return s;
      setRoute(s[s.length - 1]);
      return s.slice(0, -1);
    });
  }, []);

  const tab = (key: Tab) => () => {
    setStack([]);
    setRoute({ name: key });
  };

  // 첫 실행 온보딩 — 본 화면과 같은 SafeArea 안에서 그린다.
  if (!onboarded) {
    return (
      <View style={styles.page}>
        <View style={[styles.shell, width > 560 && styles.shellWide]}>
          <StatusBar style="light" />
          <Onboarding />
        </View>
      </View>
    );
  }

  const content = (() => {
    switch (route.name) {
      case 'home':
        return <HomeScreen go={go} />;
      case 'wallet':
        return <WalletScreen go={go} mode={(route as { mode?: 'approve' | 'compare' | 'watch' }).mode} />;
      case 'device':
        return <DeviceScreen go={go} />;
      case 'protect':
        return <ProtectScreen go={go} mode={(route as { mode?: 'link' | 'email' }).mode} />;
      case 'settings':
        return <SettingsScreen back={back} />;
    }
  })();

  const currentTab: Tab = isTab(route) ? route.name : 'home';

  return (
    <View style={styles.page}>
      <View style={[styles.shell, width > 560 && styles.shellWide, { paddingTop: padTop }]}>
        <StatusBar style="light" />
        {/* 탭 화면은 아래 탭바가 하단 여백을 맡고, 설정처럼 밀려 올라온 화면은 여기서 확보한다. */}
        <View style={{ flex: 1, paddingBottom: isTab(route) ? 0 : padBottom }}>{content}</View>
        {isTab(route) ? (
          <View style={[styles.tabbar, { paddingBottom: padBottom }]}>
            {TABS.map((item) => {
              const on = currentTab === item.key;
              const label = t(item.label);
              return (
                <Pressable
                  key={item.key}
                  onPress={tab(item.key)}
                  style={styles.tab}
                  hitSlop={4}
                  focusable={false}
                  accessibilityLabel={t('tabs.a11y', { label })}
                >
                  <Icon name={item.icon} size={22} color={on ? C.greenBright : C.textFaint} strokeWidth={on ? 2.1 : 1.8} />
                  <Text
                    style={{
                      fontSize: 10,
                      marginTop: 4,
                      letterSpacing: 0.1,
                      fontWeight: on ? '700' : '500',
                      color: on ? C.text : C.textFaint,
                    }}
                  >
                    {label}
                  </Text>
                  {on ? <View style={styles.tabDot} /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <ProModal />
      </View>
    </View>
  );
}

export default function App() {
  // SafeAreaProvider 는 폰트 로딩·스플래시와 무관하게 항상 최상단에 붙인다.
  // (폰트를 기다리며 null 을 반환하면 그동안 인셋을 재는 네이티브 뷰가 없어 0 으로 굳을 수 있다)
  return (
    <SafeAreaProvider>
      <Boot />
    </SafeAreaProvider>
  );
}

function Boot() {
  const [fontsLoaded, fontError] = useFonts({
    Oxanium_800ExtraBold: require('./assets/fonts/Oxanium-ExtraBold.ttf'),
    Oxanium_600SemiBold: require('./assets/fonts/Oxanium-SemiBold.ttf'),
  });

  useEffect(() => {
    configurePush();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'android') {
      try {
        NavigationBar.setStyle('light');
      } catch {
        // 구형 기기·미지원 조합은 조용히 넘어간다.
      }
    }
  }, []);

  // 폰트를 못 읽어도 화면은 뜨게 한다(그때는 시스템 서체로 대체된다).
  // 기다리는 동안에도 인셋 측정용 뷰는 살아 있어야 하므로 null 대신 같은 배경만 그린다.
  if (!fontsLoaded && !fontError) return <View style={styles.page} />;

  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: Platform.OS === 'web' ? C.bgDeep : C.bg,
    alignItems: 'center',
    overflow: 'hidden',
  },
  shell: { flex: 1, width: '100%', backgroundColor: C.bg },
  shellWide: {
    maxWidth: 520,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: C.border,
  },
  tabbar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: C.border,
    backgroundColor: C.navBg,
    paddingTop: 9,
  },
  tab: { flex: 1, alignItems: 'center', paddingBottom: 2, outlineWidth: 0 } as object,
  tabDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: C.greenBright, marginTop: 3 },
});
