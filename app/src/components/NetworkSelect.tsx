import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeInsets } from '../lib/insets';
import { C, S } from '../theme';
import {
  APPROVE_NETS,
  ADDRESS_NETS,
  QUICK_NETS,
  capabilityLabel,
  netName,
  networkOf,
  networkNote,
  type NetId,
  type Network,
} from '../lib/networks';
import { useLang, useT } from '../lib/i18n';
import { Icon } from './Icon';

/** 코인 배지 — 색 원 안에 심볼 앞 글자. 로고 저작권 없이 코인을 구분한다. */
export function CoinBadge({ net, size = 36 }: { net: Network; size?: number }) {
  const label = net.ticker.length <= 4 ? net.ticker : net.ticker.slice(0, 2);
  const fs = net.ticker.length >= 4 ? size * 0.23 : size * 0.31;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: net.color,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.18)',
      }}
    >
      <Text style={{ fontSize: fs, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 }}>{label}</Text>
    </View>
  );
}

/** 한 줄 컴팩트 셀렉터 + 빠른 전환 pill + 검색 바텀시트. */
export function NetworkSelect({
  value,
  onChange,
  autoNote,
}: {
  value: NetId;
  onChange: (id: NetId) => void;
  /** 주소에서 자동 감지했을 때 보여 줄 한 줄 */
  autoNote?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const t = useT();
  const lang = useLang();
  const net = networkOf(value);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    const match = (n: Network) =>
      !query ||
      n.ko.includes(query) ||
      n.en.toLowerCase().includes(query) ||
      n.ticker.toLowerCase().includes(query) ||
      n.id.includes(query);
    return { approve: APPROVE_NETS.filter(match), address: ADDRESS_NETS.filter(match) };
  }, [q]);

  const pick = (id: NetId) => {
    onChange(id);
    setOpen(false);
    setQ('');
  };

  return (
    <View>
      <Pressable
        onPress={() => setOpen(true)}
        focusable={false}
        accessibilityLabel={t('net.selectA11y')}
        style={({ pressed }) => [styles.bar, { opacity: pressed ? 0.85 : 1 }]}
      >
        <CoinBadge net={net} size={34} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: C.text }} numberOfLines={1}>
              {netName(net, lang)}
            </Text>
            <Text style={{ fontSize: 10.5, fontWeight: '700', color: C.textFaint }}>{net.ticker}</Text>
          </View>
          <Text style={{ fontSize: 10, color: C.textFaint, marginTop: 2 }} numberOfLines={1}>
            {networkNote(net, lang)}
          </Text>
        </View>
        <View style={styles.capBadge}>
          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: net.approve ? C.greenBright : C.textSub }} />
          <Text style={{ fontSize: 9.5, fontWeight: '700', color: net.approve ? C.greenBright : C.textSub }}>
            {net.approve ? 'Approve' : t('net.addressCheck')}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
          <Text style={{ fontSize: 10.5, color: C.textFaint }}>{t('net.change')}</Text>
          <Icon name="chevronRight" size={13} color={C.textFaint} strokeWidth={2.2} />
        </View>
      </Pressable>

      <View style={{ flexDirection: 'row', gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
        {QUICK_NETS.map((id) => {
          const n = networkOf(id);
          const on = id === value;
          return (
            <Pressable
              key={id}
              onPress={() => onChange(id)}
              focusable={false}
              accessibilityLabel={t('net.quickA11y', { name: netName(n, lang) })}
              style={[styles.quick, on && { borderColor: C.borderStrong, backgroundColor: 'rgba(255,255,255,0.07)' }]}
            >
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: n.color === '#23292F' ? C.textSub : n.color }} />
              <Text style={{ fontSize: 10.5, fontWeight: on ? '800' : '600', color: on ? C.text : C.textSub }}>{n.ticker}</Text>
            </Pressable>
          );
        })}
        <Pressable onPress={() => setOpen(true)} focusable={false} accessibilityLabel={t('net.allCoins')} style={styles.quick}>
          <Text style={{ fontSize: 10.5, fontWeight: '600', color: C.textFaint }}>+{APPROVE_NETS.length + ADDRESS_NETS.length - QUICK_NETS.length}</Text>
        </Pressable>
      </View>

      {autoNote ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 7 }}>
          <Icon name="check" size={10} color={C.greenBright} strokeWidth={3} />
          <Text style={{ fontSize: 10, color: C.greenBright }}>{autoNote}</Text>
        </View>
      ) : null}

      <Modal transparent visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setOpen(false)} accessibilityLabel={t('net.closeSheet')} focusable={false} />
          <SheetBody
            q={q}
            setQ={setQ}
            value={value}
            pick={pick}
            close={() => setOpen(false)}
            groups={filtered}
          />
        </View>
      </Modal>
    </View>
  );
}

function SheetBody({
  q,
  setQ,
  value,
  pick,
  close,
  groups,
}: {
  q: string;
  setQ: (v: string) => void;
  value: NetId;
  pick: (id: NetId) => void;
  close: () => void;
  groups: { approve: Network[]; address: Network[] };
}) {
  const insets = useSafeInsets();
  const { height: winH } = useWindowDimensions();
  const t = useT();
  const total = groups.approve.length + groups.address.length;
  return (
    <View
      style={[
        styles.sheet,
        {
          marginTop: insets.top + 8,
          height: Math.min(winH * 0.82, winH - insets.top - 16),
          paddingBottom: 10 + Math.max(insets.bottom, 10),
        },
      ]}
    >
      <View style={styles.grabber} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: S.screenX }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: C.text }}>{t('net.selectTitle')}</Text>
        <Pressable onPress={close} hitSlop={10} focusable={false} accessibilityLabel={t('common.close')}>
          <Icon name="close" size={18} color={C.textSub} />
        </Pressable>
      </View>

      <View style={styles.search}>
        <Icon name="search" size={15} color={C.textFaint} strokeWidth={2} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('net.searchPh')}
          placeholderTextColor={C.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={8} focusable={false} accessibilityLabel={t('net.clearSearch')}>
            <Icon name="close" size={13} color={C.textFaint} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 6 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {total === 0 ? (
          <Text style={{ padding: 24, textAlign: 'center', fontSize: 12, color: C.textFaint }}>{t('net.noResults')}</Text>
        ) : null}
        {groups.approve.length ? <Section label={t('net.sectionApprove')} hint={t('net.sectionApproveHint')} /> : null}
        {groups.approve.map((n) => (
          <Row key={n.id} net={n} on={n.id === value} onPress={() => pick(n.id)} />
        ))}
        {groups.address.length ? <Section label={t('net.sectionAddress')} hint={t('net.sectionAddressHint')} /> : null}
        {groups.address.map((n) => (
          <Row key={n.id} net={n} on={n.id === value} onPress={() => pick(n.id)} />
        ))}
      </ScrollView>

      <Text style={{ paddingHorizontal: S.screenX, paddingTop: 8, fontSize: 10, lineHeight: 15, color: C.textFaint }}>
        {t('net.sheetNote')}
      </Text>
    </View>
  );
}

function Section({ label, hint }: { label: string; hint: string }) {
  return (
    <View style={styles.section}>
      <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.9, color: C.textSub }}>{label}</Text>
      <Text style={{ fontSize: 9.5, color: C.textFaint, marginTop: 1 }}>{hint}</Text>
    </View>
  );
}

function Row({ net, on, onPress }: { net: Network; on: boolean; onPress: () => void }) {
  const t = useT();
  const lang = useLang();
  return (
    <Pressable
      onPress={onPress}
      focusable={false}
      accessibilityLabel={t('net.selectCoin', { name: netName(net, lang) })}
      style={({ pressed }) => [styles.row, on && { backgroundColor: 'rgba(16,185,129,0.08)' }, { opacity: pressed ? 0.75 : 1 }]}
    >
      <CoinBadge net={net} size={30} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: C.text }} numberOfLines={1}>
            {netName(net, lang)}
          </Text>
          <Text style={{ fontSize: 10, fontWeight: '700', color: C.textFaint }}>{net.ticker}</Text>
        </View>
        <Text style={{ fontSize: 9.5, color: C.textFaint, marginTop: 1 }} numberOfLines={1}>
          {capabilityLabel(net, lang)}
          {net.token ? ' · ERC-20' : ''}
        </Text>
      </View>
      {on ? <Icon name="check" size={15} color={C.greenBright} strokeWidth={3} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.radiusSm,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  capBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  backdrop: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: C.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: C.border,
    maxHeight: '100%',
    paddingTop: 8,
  },
  grabber: { width: 38, height: 4, borderRadius: 2, backgroundColor: C.surfaceHi, alignSelf: 'center', marginBottom: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: S.screenX,
    marginTop: 12,
    marginBottom: 4,
    backgroundColor: C.surfaceAlt,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: S.radiusSm,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, padding: 0, margin: 0, color: C.text, fontSize: 13 },
  section: { paddingHorizontal: S.screenX, paddingTop: 14, paddingBottom: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: S.screenX,
    paddingVertical: 9,
  },
});
