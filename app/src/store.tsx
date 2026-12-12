import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { WalletReport } from './lib/goplus';
import type { DeviceReport } from './lib/device';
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
export const FREE_SCANS: Record<ScanKind, number> = { wallet: 2, link: 3, email: 1 };

export const PLANS = {
  monthly: { id: 'vg.pro.monthly', price: 2900, label: '월 2,900원' },
  yearly: { id: 'vg.pro.yearly', price: 24000, label: '연 24,000원' },
} as const;

export const YEARLY_PER_MONTH = Math.round(PLANS.yearly.price / 12);
export const YEARLY_SAVE_PCT = Math.round((1 - PLANS.yearly.price / (PLANS.monthly.price * 12)) * 100);

export type ScanKind = 'wallet' | 'link' | 'email';
export type ProReason = 'wallet' | 'quota' | 'watch' | 'alerts' | 'general';

export interface SavedWallet {
  address: string;
  /** networks.ts 의 NetId ('eth'·'btc'·'sol' …). 예전 저장값('1','56'…)은 불러올 때 변환한다. */
  chainId: string;
  label: string;
  addedAt: number;
}

export interface HistoryItem {
  id: string;
  kind: 'device' | 'wallet' | 'contract' | 'link' | 'address' | 'email';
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
}

interface Persisted {
  pro: boolean;
  wallets: SavedWallet[];
  selected: { address: string; chainId: string } | null;
  device: DeviceReport | null;
  lastWallet: WalletReport | null;
  history: HistoryItem[];
  quota: Quota;
  email: string;
  twofa: Record<string, boolean>;
  alerts: { accessibility: boolean; approval: boolean; phishing: boolean };
  watch: { enabled: boolean; intervalMin: number };
}

const DEFAULT: Persisted = {
  pro: false,
  wallets: [],
  selected: null,
  device: null,
  lastWallet: null,
  history: [],
  quota: { date: '', wallet: 0, link: 0, email: 0 },
  email: '',
  twofa: {},
  alerts: { accessibility: true, approval: true, phishing: true },
  watch: { enabled: false, intervalMin: 60 },
};

const KEY = 'vaultguard.v1';
const today = () => new Date().toISOString().slice(0, 10);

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
  ready: boolean;
  pushState: PushState | null;
  pushLabel: string;
  proModal: ProReason | null;
  walletLimit: number;
  scansLeft: (k: ScanKind) => number;
  setPro: (v: boolean) => void;
  addWallet: (w: Omit<SavedWallet, 'addedAt'>) => 'added' | 'limit' | 'duplicate';
  removeWallet: (address: string, chainId: string) => void;
  selectWallet: (address: string, chainId: string) => void;
  setDevice: (d: DeviceReport | null) => void;
  setLastWallet: (r: WalletReport | null) => void;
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
          setState({ ...DEFAULT, ...p, wallets, selected, alerts: { ...DEFAULT.alerts, ...(p.alerts ?? {}) }, watch: { ...DEFAULT.watch, ...(p.watch ?? {}) } });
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

  const stateRef = useRef(state);
  stateRef.current = state;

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
      if (!state.pro && state.wallets.length >= FREE_WALLETS) {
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
    [state.wallets, state.pro],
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
      const used = state.quota.date === d ? state.quota[k] : 0;
      if (!state.pro && used >= FREE_SCANS[k]) {
        setProModal('quota');
        return 'limit';
      }
      setState((s) => {
        const day = today();
        const q = s.quota.date === day ? s.quota : { date: day, wallet: 0, link: 0, email: 0 };
        return { ...s, quota: { ...q, [k]: q[k] + 1 } };
      });
      return 'ok';
    },
    [state.pro, state.quota],
  );

  const refund = useCallback((k: ScanKind) => {
    setState((s) => {
      if (s.quota.date !== today() || s.quota[k] <= 0) return s;
      return { ...s, quota: { ...s.quota, [k]: s.quota[k] - 1 } };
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
    setState({ ...DEFAULT });
    void removeWatch();
  }, []);

  const value = useMemo<Store>(() => {
    const d = today();
    const quota = state.quota.date === d ? state.quota : { date: d, wallet: 0, link: 0, email: 0 };
    return {
      ...state,
      ready,
      proModal,
      pushState,
      pushLabel: pushStateLabel(pushState),
      walletLimit: FREE_WALLETS,
      scansLeft: (k: ScanKind) => (state.pro ? Infinity : Math.max(0, FREE_SCANS[k] - quota[k])),
      setPro,
      addWallet,
      removeWallet,
      selectWallet,
      setDevice,
      setLastWallet,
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
    ready,
    proModal,
    pushState,
    setPro,
    addWallet,
    removeWallet,
    selectWallet,
    setDevice,
    setLastWallet,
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

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

export type { WatchSettings };
