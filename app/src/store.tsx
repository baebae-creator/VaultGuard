import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { WalletReport } from './lib/goplus';
import type { DeviceReport } from './lib/device';
import type { QuantumReport } from './lib/quantum';
import { detectLang, LangProvider, type Lang } from './lib/i18n';
import {
  pushStateLabel,
  removeWatch,
  syncWatch,
  type PushState,
  type WatchSettings,
  type WatchWallet,
} from './lib/push';
import type { RiskLevel } from './theme';

export const FREE_WALLETS = 1;
/** 무료 하루 횟수. 양자 점검은 '단일 주소 1회'만 무료이고, 여러 주소·반복 점검은 Pro 다. */
export const FREE_SCANS: Record<ScanKind, number> = { wallet: 2, link: 3, email: 1, quantum: 1 };

/** 무료 체험 기간. 가격은 언어권별로 다르다(미국 달러 / 원화). */
export const TRIAL_DAYS = 7;
const DAY_MS = 86400000;

export type PlanId = 'monthly' | 'yearly' | 'lifetime';

export const PLANS: Record<PlanId, { id: string; usd: number; krw: number }> = {
  monthly: { id: 'vg.pro.monthly', usd: 4.99, krw: 2900 },
  yearly: { id: 'vg.pro.yearly', usd: 29.99, krw: 24000 },
  lifetime: { id: 'vg.pro.lifetime', usd: 59.99, krw: 49000 },
};

/** '$4.99' / '₩2,900' */
export const planPrice = (lang: Lang, plan: PlanId): string =>
  lang === 'ko' ? `₩${PLANS[plan].krw.toLocaleString('en-US')}` : `$${PLANS[plan].usd.toFixed(2)}`;

/** 연 구독을 월 단위로 환산한 값. */
export const planPerMonth = (lang: Lang, plan: PlanId): string =>
  lang === 'ko'
    ? `₩${Math.round(PLANS[plan].krw / 12).toLocaleString('en-US')}`
    : `$${(PLANS[plan].usd / 12).toFixed(2)}`;

/** 연 구독 할인율(월 구독 12개월 대비). 미국 50%, 한국 53%가 나온다. */
export const yearlySavePct = (lang: Lang): number =>
  Math.round((1 - PLANS.yearly[lang === 'ko' ? 'krw' : 'usd'] / (PLANS.monthly[lang === 'ko' ? 'krw' : 'usd'] * 12)) * 100);

export type ScanKind = 'wallet' | 'link' | 'email' | 'quantum';
export type ProReason = 'wallet' | 'quota' | 'watch' | 'alerts' | 'pqc' | 'general';

export interface SavedWallet {
  address: string;
  /** networks.ts 의 NetId ('eth'·'btc'·'sol' …). 예전 저장값('1','56'…)은 불러올 때 변환한다. */
  chainId: string;
  label: string;
  addedAt: number;
}

export interface HistoryItem {
  id: string;
  kind: 'device' | 'wallet' | 'contract' | 'link' | 'address' | 'email' | 'quantum';
  title: string;
  score: number;
  level: RiskLevel;
  at: number;
  note?: string;
}

interface Quota {
  date: string;
  wallet: number;
  link: number;
  email: number;
  /** 양자 내성 점검 횟수 — 무료는 하루 1회. */
  quantum: number;
}

const emptyQuota = (date = ''): Quota => ({ date, wallet: 0, link: 0, email: 0, quantum: 0 });
/** 예전 저장값에는 quantum 칸이 없다 — 읽을 때 0으로 채운다. */
const normalizeQuota = (q?: Partial<Quota> | null): Quota => ({ ...emptyQuota(q?.date ?? ''), ...(q ?? {}) });

interface Persisted {
  pro: boolean;
  /** 사용자가 고른 언어. null 이면 기기 언어를 따른다. */
  lang: Lang | null;
  /** 첫 실행 온보딩을 봤는가 */
  onboarded: boolean;
  /** 무료 체험을 시작한 시각(ms). null 이면 아직 시작하지 않았다. */
  trialStartedAt: number | null;
  /** 마지막으로 고른 요금제 */
  plan: PlanId | null;
  wallets: SavedWallet[];
  selected: { address: string; chainId: string } | null;
  device: DeviceReport | null;
  lastWallet: WalletReport | null;
  /** 마지막 양자 내성 점검 결과 — 홈 카드·백업에 그대로 쓴다. */
  lastQuantum: QuantumReport | null;
  history: HistoryItem[];
  quota: Quota;
  email: string;
  twofa: Record<string, boolean>;
  alerts: { accessibility: boolean; approval: boolean; phishing: boolean };
  watch: { enabled: boolean; intervalMin: number };
}

const DEFAULT: Persisted = {
  pro: false,
  lang: null,
  onboarded: false,
  trialStartedAt: null,
  plan: null,
  wallets: [],
  selected: null,
  device: null,
  lastWallet: null,
  lastQuantum: null,
  history: [],
  quota: emptyQuota(),
  email: '',
  twofa: {},
  alerts: { accessibility: true, approval: true, phishing: true },
  watch: { enabled: false, intervalMin: 60 },
};

const KEY = 'vaultguard.v1';
const today = () => new Date().toISOString().slice(0, 10);

/** 기기 언어를 한 번만 감지해 기본값으로 쓴다. */
const DEVICE_LANG: Lang = detectLang();

/** 남은 무료 체험 일수(올림). 체험 중이 아니면 0. */
export const trialDaysLeft = (startedAt: number | null): number => {
  if (!startedAt) return 0;
  const left = TRIAL_DAYS - (Date.now() - startedAt) / DAY_MS;
  return left > 0 ? Math.ceil(left) : 0;
};

/** v1 초기 빌드는 EVM 체인 숫자('1','56'…)를 저장했다. 네트워크 키로 옮긴다. */
const LEGACY_CHAINS: Record<string, string> = {
  '1': 'eth',
  '10': 'op',
  '56': 'bnb',
  '61': 'etc',
  '137': 'pol',
  '8453': 'base',
  '42161': 'arb',
  '43114': 'avax',
  solana: 'sol',
  bitcoin: 'btc',
  tron: 'trx',
};
const migrateChain = (id: string) => LEGACY_CHAINS[id] ?? id;

interface Store extends Persisted {
  /** 실제 언어(사용자가 고른 값이 없으면 기기 언어). */
  lang: Lang;
  ready: boolean;
  /** 결제했거나 무료 체험 중이면 true */
  pro: boolean;
  trialDays: number;
  trialAvailable: boolean;
  pushState: PushState | null;
  pushLabel: string;
  proModal: ProReason | null;
  walletLimit: number;
  scansLeft: (k: ScanKind) => number;
  setLang: (l: Lang) => void;
  finishOnboarding: () => void;
  startTrial: () => void;
  setPlan: (p: PlanId) => void;
  setPro: (v: boolean) => void;
  /** 결제 상태와 체험을 모두 되돌린다(테스트용). */
  resetPro: () => void;
  addWallet: (w: Omit<SavedWallet, 'addedAt'>) => 'added' | 'limit' | 'duplicate';
  removeWallet: (address: string, chainId: string) => void;
  selectWallet: (address: string, chainId: string) => void;
  setDevice: (d: DeviceReport | null) => void;
  setLastWallet: (r: WalletReport | null) => void;
  setLastQuantum: (r: QuantumReport | null) => void;
  logHistory: (h: Omit<HistoryItem, 'id' | 'at'> & { at?: number }) => void;
  clearHistory: () => void;
  /** 실제 스캔을 실행할 때만 무료 횟수를 1회 센다. */
  consume: (k: ScanKind) => 'ok' | 'limit';
  /** 네트워크 오류 등으로 결과를 못 받았을 때 센 횟수를 돌려준다. */
  refund: (k: ScanKind) => void;
  setEmail: (v: string) => void;
  toggleTwofa: (key: string) => void;
  setAlerts: (k: keyof Persisted['alerts'], v: boolean) => void;
  setWatchEnabled: (v: boolean) => void;
  setInterval: (min: number) => void;
  enablePush: () => Promise<void>;
  openPro: (reason?: ProReason) => void;
  closePro: () => void;
  resetAll: () => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Persisted>(DEFAULT);
  const [ready, setReady] = useState(false);
  const [proModal, setProModal] = useState<ProReason | null>(null);
  const [pushState, setPushState] = useState<PushState | null>(null);
  const hydrated = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        const s = await AsyncStorage.getItem(KEY);
        if (s) {
          const p = JSON.parse(s) as Partial<Persisted>;
          const wallets = (p.wallets ?? []).map((w) => ({ ...w, chainId: migrateChain(w.chainId) }));
          const selected = p.selected ? { ...p.selected, chainId: migrateChain(p.selected.chainId) } : null;
          setState({
            ...DEFAULT,
            ...p,
            wallets,
            selected,
            quota: normalizeQuota(p.quota),
            alerts: { ...DEFAULT.alerts, ...(p.alerts ?? {}) },
            watch: { ...DEFAULT.watch, ...(p.watch ?? {}) },
          });
        }
      } catch {
        // 저장소를 못 읽어도 기본값으로 동작한다.
      }
      hydrated.current = true;
      setReady(true);
    })();
  }, []);

  // 저장은 400ms 모아서 한 번에 — 입력 한 글자마다 전체 상태(승인 목록 포함)를 직렬화하지 않는다.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(state);
  latest.current = state;
  useEffect(() => {
    if (!hydrated.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      AsyncStorage.setItem(KEY, JSON.stringify(latest.current)).catch(() => {});
    }, 400);
  }, [state]);
  // 앱이 백그라운드로 가면 남은 저장을 즉시 내보낸다.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active' && saveTimer.current && hydrated.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
        AsyncStorage.setItem(KEY, JSON.stringify(latest.current)).catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  const setPro = useCallback((v: boolean) => setState((s) => ({ ...s, pro: v })), []);
  const setLang = useCallback((l: Lang) => setState((s) => ({ ...s, lang: l })), []);
  const finishOnboarding = useCallback(() => setState((s) => ({ ...s, onboarded: true })), []);
  const setPlan = useCallback((p: PlanId) => setState((s) => ({ ...s, plan: p })), []);
  const startTrial = useCallback(
    () => setState((s) => ({ ...s, trialStartedAt: s.trialStartedAt ?? Date.now() })),
    [],
  );
  const resetPro = useCallback(() => setState((s) => ({ ...s, pro: false, trialStartedAt: null, plan: null })), []);

  const stateRef = useRef(state);
  stateRef.current = state;
  const proActive = state.pro || trialDaysLeft(state.trialStartedAt) > 0;

  // 감시 목록·알림 설정이 바뀌면 서버 구독을 갱신한다(권한 팝업 없이).
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const t = setTimeout(async () => {
      const s = stateRef.current;
      const wallets: WatchWallet[] = s.wallets.map((w) => ({ address: w.address, chainId: w.chainId, label: w.label }));
      const st = await syncWatch(wallets, { alerts: s.alerts, intervalMin: s.watch.intervalMin }, s.pro, s.watch.enabled);
      if (alive) setPushState(st);
    }, 900);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [ready, state.wallets, state.watch.enabled, state.watch.intervalMin, state.alerts, state.pro]);

  const enablePush = useCallback(async () => {
    const s = stateRef.current;
    const wallets: WatchWallet[] = s.wallets.map((w) => ({ address: w.address, chainId: w.chainId, label: w.label }));
    const st = await syncWatch(
      wallets,
      { alerts: s.alerts, intervalMin: s.watch.intervalMin },
      s.pro,
      s.watch.enabled,
      true,
    );
    setPushState(st);
  }, []);

  const addWallet = useCallback(
    (w: Omit<SavedWallet, 'addedAt'>): 'added' | 'limit' | 'duplicate' => {
      const addr = w.address.trim();
      const exists = state.wallets.some(
        (x) => x.address.toLowerCase() === addr.toLowerCase() && x.chainId === w.chainId,
      );
      if (exists) {
        setState((s) => ({ ...s, selected: { address: addr, chainId: w.chainId } }));
        return 'duplicate';
      }
      if (!proActive && state.wallets.length >= FREE_WALLETS) {
        setProModal('wallet');
        return 'limit';
      }
      setState((s) => ({
        ...s,
        wallets: [...s.wallets, { ...w, address: addr, addedAt: Date.now() }],
        selected: { address: addr, chainId: w.chainId },
      }));
      return 'added';
    },
    [state.wallets, proActive],
  );

  const removeWallet = useCallback((address: string, chainId: string) => {
    setState((s) => {
      const wallets = s.wallets.filter(
        (w) => !(w.address.toLowerCase() === address.toLowerCase() && w.chainId === chainId),
      );
      const selected =
        s.selected && wallets.some((w) => w.address.toLowerCase() === s.selected!.address.toLowerCase() && w.chainId === s.selected!.chainId)
          ? s.selected
          : wallets[0]
            ? { address: wallets[0].address, chainId: wallets[0].chainId }
            : null;
      return { ...s, wallets, selected };
    });
  }, []);

  const selectWallet = useCallback(
    (address: string, chainId: string) => setState((s) => ({ ...s, selected: { address, chainId } })),
    [],
  );

  const setDevice = useCallback((d: DeviceReport | null) => setState((s) => ({ ...s, device: d })), []);
  const setLastWallet = useCallback((r: WalletReport | null) => setState((s) => ({ ...s, lastWallet: r })), []);
  const setLastQuantum = useCallback((r: QuantumReport | null) => setState((s) => ({ ...s, lastQuantum: r })), []);

  const logHistory = useCallback((h: Omit<HistoryItem, 'id' | 'at'> & { at?: number }) => {
    setState((s) => ({
      ...s,
      history: [
        { ...h, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: h.at ?? Date.now() },
        ...s.history,
      ].slice(0, 24),
    }));
  }, []);

  const clearHistory = useCallback(() => setState((s) => ({ ...s, history: [] })), []);

  const consume = useCallback(
    (k: ScanKind): 'ok' | 'limit' => {
      const d = today();
      const used = state.quota.date === d ? (state.quota[k] ?? 0) : 0;
      if (!proActive && used >= FREE_SCANS[k]) {
        setProModal('quota');
        return 'limit';
      }
      setState((s) => {
        const day = today();
        const q = s.quota.date === day ? s.quota : emptyQuota(day);
        return { ...s, quota: { ...q, [k]: (q[k] ?? 0) + 1 } };
      });
      return 'ok';
    },
    [proActive, state.quota],
  );

  const refund = useCallback((k: ScanKind) => {
    setState((s) => {
      if (s.quota.date !== today() || (s.quota[k] ?? 0) <= 0) return s;
      return { ...s, quota: { ...s.quota, [k]: (s.quota[k] ?? 0) - 1 } };
    });
  }, []);

  const setEmail = useCallback((v: string) => setState((s) => ({ ...s, email: v })), []);
  const toggleTwofa = useCallback(
    (key: string) => setState((s) => ({ ...s, twofa: { ...s.twofa, [key]: !s.twofa[key] } })),
    [],
  );
  const setAlerts = useCallback(
    (k: keyof Persisted['alerts'], v: boolean) => setState((s) => ({ ...s, alerts: { ...s.alerts, [k]: v } })),
    [],
  );
  const setWatchEnabled = useCallback(
    (v: boolean) => setState((s) => ({ ...s, watch: { ...s.watch, enabled: v } })),
    [],
  );
  const setInterval = useCallback(
    (min: number) => setState((s) => ({ ...s, watch: { ...s.watch, intervalMin: min } })),
    [],
  );

  const resetAll = useCallback(() => {
    setState({ ...DEFAULT, lang: stateRef.current.lang, onboarded: true });
    void removeWatch();
  }, []);

  const lang: Lang = state.lang ?? DEVICE_LANG;
  const trialDays = trialDaysLeft(state.trialStartedAt);

  const value = useMemo<Store>(() => {
    const d = today();
    const quota = state.quota.date === d ? state.quota : emptyQuota(d);
    return {
      ...state,
      lang,
      ready,
      pro: proActive,
      trialDays,
      trialAvailable: state.trialStartedAt == null && !state.pro,
      proModal,
      pushState,
      pushLabel: pushStateLabel(pushState, lang),
      walletLimit: FREE_WALLETS,
      scansLeft: (k: ScanKind) => (proActive ? Infinity : Math.max(0, FREE_SCANS[k] - (quota[k] ?? 0))),
      setLang,
      finishOnboarding,
      startTrial,
      setPlan,
      setPro,
      resetPro,
      addWallet,
      removeWallet,
      selectWallet,
      setDevice,
      setLastWallet,
      setLastQuantum,
      logHistory,
      clearHistory,
      consume,
      refund,
      setEmail,
      toggleTwofa,
      setAlerts,
      setWatchEnabled,
      setInterval,
      enablePush,
      openPro: (reason: ProReason = 'general') => setProModal(reason),
      closePro: () => setProModal(null),
      resetAll,
    };
  }, [
    state,
    lang,
    ready,
    proActive,
    trialDays,
    proModal,
    pushState,
    setLang,
    finishOnboarding,
    startTrial,
    setPlan,
    setPro,
    resetPro,
    addWallet,
    removeWallet,
    selectWallet,
    setDevice,
    setLastWallet,
    setLastQuantum,
    logHistory,
    clearHistory,
    consume,
    refund,
    setEmail,
    toggleTwofa,
    setAlerts,
    setWatchEnabled,
    setInterval,
    enablePush,
    resetAll,
  ]);

  // 언어는 스토어가 들고 있고, 화면은 LangProvider 로 같은 값을 읽는다.
  return (
    <Ctx.Provider value={value}>
      <LangProvider lang={lang}>{children}</LangProvider>
    </Ctx.Provider>
  );
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

export type { WatchSettings };
