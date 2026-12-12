import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StatusBar as RNStatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as NavigationBar from 'expo-navigation-bar';
import { ProModal } from './src/components/ProModal';
import { Icon, type IconName } from './src/components/Icon';
import { C } from './src/theme';
import { StoreProvider } from './src/store';
import { configurePush } from './src/lib/push';
import { isTab, type Route, type Tab } from './src/nav';
import { HomeScreen } from './src/screens/Home';
import { WalletScreen } from './src/screens/Wallet';
import { DeviceScreen } from './src/screens/Device';
import { ProtectScreen } from './src/screens/Protect';
import { SettingsScreen } from './src/screens/Settings';

const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'home', label: '홈', icon: 'home' },
  { key: 'wallet', label: '지갑', icon: 'wallet' },
  { key: 'device', label: '기기', icon: 'phone' },
  { key: 'protect', label: '보호', icon: 'shield' },
];

// 웹에서 입력·버튼에 브라우저 기본 포커스 테두리가 생기지 않게 한다(앱은 터치 우선).
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('vg-style')) {
  const el = document.createElement('style');
  el.id = 'vg-style';
  el.textContent = '#vg-pro-sheet :focus { outline: none !important; } input,textarea { outline: none !important; }';
  document.head.appendChild(el);
}

/** 인셋이 0으로 보고되는 예외(웹·측정 전 첫 프레임·일부 안드로이드 커스텀 ROM)에서도 상태바에 붙지 않게 두는 최소 여백. */
const MIN_TOP = 12;

/**
 * 안드로이드 상단 여백.
 * edge-to-edge(Android 15+)에서 react-native-safe-area-context 가 0을 보고하는 경우가 있어
 * StatusBar.currentHeight 도 함께 본다 — 실기기에서 헤더가 상태바에 반쯤 잘리던 문제의 보강.
 */
const androidTop = () => {
  const h = RNStatusBar.currentHeight;
  return typeof h === 'number' && Number.isFinite(h) ? h : 24;
};

function Shell() {
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [stack, setStack] = useState<Route[]>([]);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const padTop = Platform.OS === 'web' ? 0 : Math.max(insets.top, Platform.OS === 'android' ? androidTop() : 0, MIN_TOP);
  const padBottom = Platform.OS === 'web' ? 12 : Math.max(insets.bottom, 10);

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

  const tab = (t: Tab) => () => {
    setStack([]);
    setRoute({ name: t });
  };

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
        <View style={{ flex: 1 }}>{content}</View>
        {isTab(route) ? (
          <View style={[styles.tabbar, { paddingBottom: padBottom }]}>
            {TABS.map((t) => {
              const on = currentTab === t.key;
              return (
                <Pressable
                  key={t.key}
                  onPress={tab(t.key)}
                  style={styles.tab}
                  hitSlop={4}
                  focusable={false}
                  accessibilityLabel={`탭: ${t.label}`}
                >
                  <Icon name={t.icon} size={22} color={on ? C.greenBright : C.textFaint} strokeWidth={on ? 2.1 : 1.8} />
                  <Text
                    style={{
                      fontSize: 10,
                      marginTop: 4,
                      letterSpacing: 0.1,
                      fontWeight: on ? '700' : '500',
                      color: on ? C.text : C.textFaint,
                    }}
                  >
                    {t.label}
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
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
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
