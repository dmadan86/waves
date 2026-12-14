/**
 * The two full-screen panels the dock opens: Spaces ("Where to?", every space with its figure and
 * a dark Ask Waves button) and Everything (a search field and tiles grouped Money / People / Work
 * / Waves, each going to an existing screen). They sit over the app, under the dock. Their data
 * is read only while open, from the on-device ledger and the local mirror.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hasHouseholdHome, type CurrencyCode } from '@waves/core';
import { iconSize, Row, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { useWealthMoney } from '@/components/wealth/parts';
import { useAllGroupMembers, useCaptures, useGroups, usePeopleBalances } from '@/data/hooks';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { personalHomeIdentity } from '@/data/personalHomeIdentity';
import { isViewer } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { foldedCaptureCount } from '@/lib/captureBatch';
import { COMPANIES_ENABLED } from '@/lib/companiesEnabled';
import {
  buildEverything,
  matchesEverything,
  type DockPlace,
  type EverythingGroup,
  type EverythingTile,
} from '@/lib/calmNav';
import { setCalmPanel } from '@/lib/calmDockStore';
import { useDefaultCurrency } from '@/lib/currency';
import { router, switchTab } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { billRows } from '@/lib/personalUpcoming';
import { useProfileForDisplay } from '@/lib/profileCache';
import { useMonthVerdict } from '@/lib/useMonthVerdict';

import { CalmGlow, useCalmPageColor, CalmRoundButton, SerifText, useCalmAccent } from './CalmKit';

function Overlay({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const page = useCalmPageColor();
  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: page ?? theme.color.bg,
        paddingTop: insets.top + theme.spacing.lg,
      }}
    >
      <CalmGlow />
      {children}
    </View>
  );
}

type Kind = 'personal' | 'family' | 'groups' | 'loans' | 'business';
const KIND_TINT: Record<Kind, 'sky' | 'mint' | 'lilac' | 'peach' | 'pink'> = {
  personal: 'sky',
  family: 'mint',
  groups: 'lilac',
  loans: 'peach',
  business: 'pink',
};
const KIND_LIGHT: Record<Kind, readonly [string, string]> = {
  personal: ['#E1EBFD', '#1D4FA3'],
  family: ['#E3F3EA', '#1C6B47'],
  groups: ['#E6E8FF', '#3A3F9E'],
  loans: ['#F6ECD9', '#7A5A12'],
  business: ['#F1E6F7', '#6B2F86'],
};

interface SpaceRow {
  key: string;
  kind: Kind;
  title: string;
  sub: string;
  right?: string;
  rightSub?: string;
  current: boolean;
  onPress: () => void;
}

export function SpacesPanel({ place }: { place: DockPlace }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const k = t.calmScreens;
  const clearance = useTabBarClearance();
  const fmt = useWealthMoney();
  const viewerId = useViewerId();
  const groups = useGroups().data;
  const members = useAllGroupMembers();
  const owed = usePeopleBalances(viewerId).data;
  const ledger = usePersonalLedger();
  const profile = useProfileForDisplay();
  const deviceCurrency = useDefaultCurrency();
  const [today] = useState(todayIso);
  const currency = personalHomeIdentity(
    profile,
    ledger.txns,
    ledger.budgets,
    deviceCurrency,
    t.account.you,
  ).currency;
  const verdict = useMonthVerdict(today, currency);
  const go = (fn: () => void) => () => {
    setCalmPanel(null);
    fn();
  };

  const live = (groups ?? []).filter((g) => !g.archived_at && !g.deleted_at);
  const mine = (id: string) =>
    members.some((m) => m.group_id === id && m.left_at === null && isViewer(m, viewerId));
  const peopleIn = (id: string) =>
    members.filter((m) => m.group_id === id && m.left_at === null).length;
  const families = live.filter((g) => hasHouseholdHome(g) && mine(g.id));
  const companies = COMPANIES_ENABLED ? live.filter((g) => g.type === 'company' && mine(g.id)) : [];
  const shared = live.filter((g) => !hasHouseholdHome(g) && g.type !== 'company');
  const owedTotal = (owed ?? [])
    .filter((row) => row.currency === currency && BigInt(row.net) > 0n)
    .reduce((sum, row) => sum + BigInt(row.net), 0n);
  const openLoans = ledger.loans.filter((loan) => loan.status !== 'closed').length;

  const personalHere =
    place.kind === 'today' || place.kind === 'personal' || place.kind === 'other';
  const rows: SpaceRow[] = [
    {
      key: 'personal',
      kind: 'personal',
      title: t.spaces.personal,
      sub:
        verdict.safeToday !== null
          ? `${k.spacesJustYou} · ${fill(k.spacesLeftToday, { amount: fmt(verdict.safeToday, currency) })}`
          : k.spacesJustYou,
      right: k.dockToday,
      current: personalHere,
      onPress: go(() => switchTab('/me')),
    },
    ...families.map((g) => ({
      key: g.id,
      kind: 'family' as const,
      title: g.name?.trim() || t.allActions.tiles.groups,
      sub: plural(locale, peopleIn(g.id), k.spacesPeople),
      current: place.kind === 'group' && place.id === g.id,
      onPress: go(() => router.push(`/group/${g.id}` as never)),
    })),
    {
      key: 'groups',
      kind: 'groups',
      title: t.allActions.tiles.groups,
      sub:
        shared
          .slice(0, 3)
          .map((g) => g.name?.trim())
          .filter(Boolean)
          .join(', ') || k.spacesGroupsEmpty,
      right: owedTotal > 0n ? `+${fmt(owedTotal, currency as CurrencyCode)}` : undefined,
      current:
        place.kind === 'groups' ||
        (place.kind === 'group' && shared.some((g) => g.id === place.id)),
      onPress: go(() => router.push('/groups')),
    },
    {
      key: 'loans',
      kind: 'loans',
      title: t.allActions.tiles.loans,
      sub: plural(locale, openLoans, k.spacesLoansOpen),
      current: place.kind === 'loans',
      onPress: go(() => openPlanning('loans')),
    },
    ...companies.map((g) => ({
      key: g.id,
      kind: 'business' as const,
      title: g.name?.trim() || k.spacesBusiness,
      sub: k.spacesBusiness,
      current: place.kind === 'group' && place.id === g.id,
      onPress: go(() => router.push(`/group/${g.id}` as never)),
    })),
  ];
  const here = rows.find((r) => r.current) ?? rows[0]!;

  return (
    <Overlay>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance + theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <Text
          style={{
            fontSize: 12,
            fontWeight: '600',
            letterSpacing: 0.7,
            color: theme.color.textMuted,
          }}
        >
          {fill(k.spacesKicker, { space: here.title }).toLocaleUpperCase(locale)}
        </Text>
        <SerifText accessibilityRole="header" size={40}>
          {k.spacesTitle}
        </SerifText>
        <Text tone="muted" style={{ fontSize: 14, lineHeight: 20 }}>
          {k.spacesSub}
        </Text>
        {rows.map((row) => (
          <SpaceCard key={row.key} row={row} />
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={() => setCalmPanel('ask')}
          style={{
            height: 48,
            borderRadius: 24,
            backgroundColor: theme.color.selectedFill,
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: 8,
          }}
        >
          <Ionicons name="sparkles-outline" size={iconSize.md} color={theme.color.onSelectedFill} />
          <Text style={{ fontWeight: '600', fontSize: 15, color: theme.color.onSelectedFill }}>
            {fill(k.spacesAsk, { space: here.title })}
          </Text>
        </Pressable>
      </ScrollView>
    </Overlay>
  );
}

function SpaceCard({ row }: { row: SpaceRow }) {
  const theme = useTheme();
  const light = theme.scheme !== 'dark';
  const [bg, ink] = light
    ? KIND_LIGHT[row.kind]
    : [theme.tint[KIND_TINT[row.kind]].bg, theme.tint[KIND_TINT[row.kind]].ink];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: row.current }}
      accessibilityLabel={[row.title, row.sub, row.right].filter(Boolean).join(', ')}
      onPress={row.onPress}
      style={({ pressed }) => ({
        backgroundColor: theme.color.surface,
        borderRadius: 20,
        padding: 14,
        borderWidth: 2,
        borderColor: row.current ? theme.color.selectedFill : 'transparent',
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Row style={{ alignItems: 'center', gap: 12 }}>
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 14,
            backgroundColor: bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontWeight: '600', fontSize: 13, color: ink }}>{initials(row.title)}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 15 }}>
            {row.title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1} style={{ marginTop: 2 }}>
            {row.sub}
          </Text>
        </View>
        {row.right ? (
          <Text style={{ fontWeight: '600', fontSize: 13, textAlign: 'right' }}>{row.right}</Text>
        ) : null}
      </Row>
    </Pressable>
  );
}

const scanHref = (): never => `/capture?scan=${Date.now()}` as never;

/** One letter; two only for a multi-word name ("Arjun Traders" is AT). */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? '';
  return (words.length > 1 ? first + (words[1]?.[0] ?? '') : first).toLocaleUpperCase();
}

const COLS = 4;
const GAP = 10;

export function EverythingPanel() {
  const theme = useTheme();
  const accent = useCalmAccent();
  const { t, locale } = useStrings();
  const k = t.calmScreens;
  const clearance = useTabBarClearance();
  const { width } = useWindowDimensions();
  const viewerId = useViewerId();
  const groups = useGroups().data;
  const members = useAllGroupMembers();
  const captures = useCaptures();
  const ledger = usePersonalLedger();
  const profile = useProfileForDisplay();
  const deviceCurrency = useDefaultCurrency();
  const [today] = useState(todayIso);
  const [query, setQuery] = useState('');
  const currency = personalHomeIdentity(
    profile,
    ledger.txns,
    ledger.budgets,
    deviceCurrency,
    t.account.you,
  ).currency;

  const live = (groups ?? []).filter((g) => !g.archived_at && !g.deleted_at);
  const mine = (id: string) =>
    members.find((m) => m.group_id === id && m.left_at === null && isViewer(m, viewerId));
  const sections = buildEverything({
    family: live
      .filter((g) => hasHouseholdHome(g) && mine(g.id))
      .map((g) => ({ id: g.id, name: g.name ?? '' })),
    companies: COMPANIES_ENABLED
      ? live.flatMap((g) => {
          const me = g.type === 'company' ? mine(g.id) : undefined;
          return me ? [{ id: g.id, name: g.name ?? '', role: me.role }] : [];
        })
      : [],
  });
  const badges = {
    review: foldedCaptureCount(captures.data ?? []),
    bills: billRows(ledger.txns, ledger.recurrings, currency, today, 7).filter(
      (row) => row.kind === 'bill' && row.inDays >= 0,
    ).length,
    reminders: 0,
    claims: 0,
  };
  const title: Record<EverythingGroup, string> = {
    money: k.everyMoney,
    people: k.everyPeople,
    work: k.everyWork,
    waves: k.everyWaves,
  };
  const tileWidth = Math.floor((width - theme.spacing.xl * 2 - GAP * (COLS - 1)) / COLS);

  const run = (tile: EverythingTile): void => {
    const target = tile.target;
    if (target.kind === 'ask') return setCalmPanel('ask');
    setCalmPanel(null);
    if (target.kind === 'planning') return openPlanning(target.segment);
    if (target.kind === 'tab') return switchTab(target.href as never);
    if (target.kind === 'scan') return router.push(scanHref());
    if (target.kind === 'voice')
      return router.push({ pathname: '/voice', params: { scope: 'personal' } });
    router.push(target.href as never);
  };

  const shown = sections
    .map((s) => ({
      ...s,
      tiles: s.tiles.filter((x) => matchesEverything(k.every[x.key], query, locale)),
    }))
    .filter((s) => s.tiles.length > 0);

  return (
    <Overlay>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance + theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <SerifText accessibilityRole="header" size={40}>
            {k.everythingTitle}
          </SerifText>
          <CalmRoundButton label={k.dockClose} onPress={() => setCalmPanel(null)}>
            <Ionicons name="close" size={iconSize.md} color={theme.color.text} />
          </CalmRoundButton>
        </Row>
        <Row
          style={{
            height: 46,
            borderRadius: 23,
            paddingHorizontal: 16,
            alignItems: 'center',
            gap: 10,
            backgroundColor: theme.color.surface,
          }}
        >
          <Ionicons name="search-outline" size={iconSize.md} color={theme.color.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={k.everythingSearch}
            placeholderTextColor={theme.color.textMuted}
            accessibilityLabel={k.everythingSearch}
            style={{ flex: 1, fontSize: 14, color: theme.color.text, padding: 0 }}
          />
        </Row>
        {shown.length === 0 ? (
          <Text tone="muted" style={{ textAlign: 'center', paddingVertical: theme.spacing.lg }}>
            {k.everythingNone}
          </Text>
        ) : null}
        {shown.map((section) => (
          <View key={section.group} style={{ gap: 10 }}>
            <Text
              style={{
                fontSize: 12,
                fontWeight: '600',
                letterSpacing: 0.7,
                color: theme.color.textMuted,
              }}
            >
              {title[section.group].toLocaleUpperCase(locale)}
            </Text>
            <Row style={{ flexWrap: 'wrap', gap: GAP }}>
              {section.tiles.map((tile) => {
                const tint = theme.tint[tile.tint];
                const count = tile.badge ? badges[tile.badge] : 0;
                return (
                  <Pressable
                    key={tile.key}
                    accessibilityRole="button"
                    accessibilityLabel={
                      count > 0 ? `${k.every[tile.key]}, ${count}` : k.every[tile.key]
                    }
                    onPress={() => run(tile)}
                    style={({ pressed }) => ({
                      width: tileWidth,
                      height: 84,
                      justifyContent: 'flex-start',
                      borderRadius: 16,
                      paddingVertical: 10,
                      paddingHorizontal: 4,
                      alignItems: 'center',
                      gap: 6,
                      backgroundColor: theme.color.surface,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        backgroundColor: tile.key === 'ask' ? accent : tint.bg,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons
                        name={tile.icon as keyof typeof Ionicons.glyphMap}
                        size={iconSize.md}
                        color={tile.key === 'ask' ? theme.color.fixedWhite : tint.ink}
                      />
                    </View>
                    <Text
                      numberOfLines={2}
                      style={{
                        fontSize: 11,
                        fontWeight: '500',
                        textAlign: 'center',
                        lineHeight: 13,
                      }}
                    >
                      {k.every[tile.key]}
                    </Text>
                    {count > 0 ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: -4,
                          end: -4,
                          minWidth: 20,
                          height: 20,
                          borderRadius: 10,
                          paddingHorizontal: 5,
                          backgroundColor: '#E5484D',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>
                          {count}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </Row>
          </View>
        ))}
      </ScrollView>
    </Overlay>
  );
}
