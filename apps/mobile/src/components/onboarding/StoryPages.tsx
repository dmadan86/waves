/**
 * The first-run story: pages after "What brings you to Waves?", each one a looping
 * example of the real card it shows. Which pages, and in what order, comes from
 * `storyPagesFor`. Every loop stops under reduced motion with the frame complete.
 */

import { useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  format,
  minorUnitScale,
  money,
  VOICE_AGENT_FREE_MONTHLY,
  VOICE_AGENT_PRO_MONTHLY,
} from '@waves/core';
import { Button, Card, directionalIcon, iconSize, Text, useTheme } from '@waves/ui';

import { PersonAvatar } from '@/components/PersonAvatar';
import { fill, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useDefaultCurrency } from '@/lib/currency';
import { nameForField, sampleDinnerAmount } from '@/lib/firstRunFlow';
import { storyAmounts, type StoryPage } from '@/lib/onboardingStory';

import { Beat, useLoop, WaveBar, type Clock } from './storyMotion';

type Strings = ReturnType<typeof useStrings>['t']['firstRun']['story'];

function useAmount(): (n: number) => string {
  const currency = useDefaultCurrency();
  const { locale } = useStrings();
  return (n) => format(money(BigInt(n) * minorUnitScale(currency), currency), { locale });
}

function Circle({
  icon,
  tint,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint?: 'sky' | 'mint' | 'peach';
}) {
  const theme = useTheme();
  const c = tint ? theme.tint[tint] : { bg: theme.color.brandSoft, ink: theme.color.brand };
  return (
    <View
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.bg,
      }}
    >
      <Ionicons name={icon} size={iconSize.lg} color={c.ink} />
    </View>
  );
}

function Pill({ children, good }: { children: ReactNode; good?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        height: 26,
        paddingHorizontal: 10,
        borderRadius: theme.radius.pill,
        justifyContent: 'center',
        backgroundColor: good ? theme.tint.mint.bg : theme.color.surfaceMuted,
      }}
    >
      <Text variant="caption" style={{ color: good ? theme.tint.mint.ink : theme.color.textMuted }}>
        {children}
      </Text>
    </View>
  );
}

// ── page 1: say it ──
function AddVisual({ t, s }: { t: Clock; s: Strings }) {
  const theme = useTheme();
  const amt = useAmount();
  const a = storyAmounts(sampleDinnerAmount(useDefaultCurrency()));
  const heights = [8, 16, 22, 12, 18, 24, 10, 20, 14, 7];
  const mode = (icon: keyof typeof Ionicons.glyphMap, label: string, main?: boolean) => (
    <View style={{ alignItems: 'center', gap: 6, paddingTop: main ? 0 : 6 }}>
      <View
        style={{
          width: main ? 60 : 48,
          height: main ? 60 : 48,
          borderRadius: 30,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: main ? theme.color.brand : theme.color.surface,
          borderWidth: main ? 0 : 1,
          borderColor: theme.color.border,
        }}
      >
        <Ionicons
          name={icon}
          size={main ? iconSize.xxl : iconSize.lg}
          color={main ? theme.color.onBrand : theme.color.text}
        />
      </View>
      <Text variant="caption" tone={main ? 'brand' : 'muted'}>
        {label}
      </Text>
    </View>
  );
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 24 }}>
            {heights.map((h, i) => (
              <WaveBar key={i} t={t} phase={i / 10} height={h} />
            ))}
          </View>
          <Text variant="caption" tone="muted">
            {s.youSaid}
          </Text>
        </View>
        <Beat t={t} a={0.2} b={0.28} style={{ marginTop: 8 }}>
          <Text variant="subheading">{fill(s.said, { amount: amt(a.dinner) })}</Text>
        </Beat>
      </Card>
      <Beat t={t} a={0.2} b={0.58} rise>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}
        >
          <Ionicons name="sparkles" size={iconSize.sm} color={theme.color.brand} />
          <Text variant="caption" tone="brand">
            {s.wavesWrote}
          </Text>
        </View>
      </Beat>
      <Beat t={t} a={0.2} b={0.58} rise>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Circle icon="restaurant-outline" tint="peach" />
            <View style={{ flex: 1 }}>
              <Text variant="subheading">{s.dinner}</Text>
              <Text variant="caption" tone="muted">
                {s.todayPaid}
              </Text>
            </View>
            <Text variant="title">{amt(a.dinner)}</Text>
          </View>
          <View
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: theme.color.border,
              gap: 8,
            }}
          >
            <Text variant="caption" tone="muted">
              {fill(s.splitWays, { n: 3 })}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[s.you, 'Asha', 'Ravi'].map((n, i) => (
                <Beat
                  key={n}
                  t={t}
                  a={0.2}
                  b={0.64 + i * 0.03}
                  style={{
                    flex: 1,
                    padding: 8,
                    gap: 4,
                    borderRadius: theme.radius.lg,
                    backgroundColor: theme.color.surfaceMuted,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <PersonAvatar name={n} size={22} />
                    <Text variant="caption" style={{ fontWeight: '600' }} numberOfLines={1}>
                      {n}
                    </Text>
                  </View>
                  <Text variant="caption" tone="muted">
                    {amt(a.share)}
                  </Text>
                </Beat>
              ))}
            </View>
          </View>
        </Card>
      </Beat>
      <View
        style={{
          marginTop: 'auto',
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'center',
          gap: 30,
        }}
      >
        {mode('scan-outline', s.scan)}
        {mode('mic-outline', s.say, true)}
        {mode('keypad-outline', s.type)}
      </View>
    </View>
  );
}

// ── page 2: ask ──
function AskVisual({ t, s }: { t: Clock; s: Strings }) {
  const theme = useTheme();
  const amt = useAmount();
  const a = storyAmounts(sampleDinnerAmount(useDefaultCurrency()));
  const rows = [
    ['Asha', a.asha],
    ['Ravi', a.ravi],
    ['Tom', a.tom],
  ] as const;
  return (
    <View style={{ flex: 1 }}>
      <Beat
        t={t}
        a={0.16}
        b={0.26}
        style={{
          alignSelf: 'flex-end',
          height: 42,
          paddingHorizontal: 16,
          justifyContent: 'center',
          borderRadius: theme.radius.pill,
          backgroundColor: theme.color.brand,
        }}
      >
        <Text variant="subheading" style={{ color: theme.color.onBrand }}>
          {s.question}
        </Text>
      </Beat>
      <Beat t={t} a={0.2} b={0.55} rise style={{ marginTop: 10 }}>
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="sparkles" size={iconSize.base} color={theme.color.brand} />
            <Text variant="caption" style={{ fontWeight: '600' }}>
              Waves
            </Text>
            <View style={{ marginStart: 'auto' }}>
              <Pill good>{s.fromPhone}</Pill>
            </View>
          </View>
          <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Text variant="display">{amt(a.owed)}</Text>
            <Text variant="caption" tone="muted" style={{ flexShrink: 1 }}>
              {fill(s.owedBy, { n: 3 })}
            </Text>
          </View>
          <View
            style={{
              marginTop: 8,
              paddingTop: 6,
              borderTopWidth: 1,
              borderTopColor: theme.color.border,
            }}
          >
            {rows.map(([n, v], i) => (
              <Beat key={n} t={t} a={0.2} b={0.6 + i * 0.04}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 36 }}>
                  <PersonAvatar name={n} size={24} />
                  <Text variant="caption" style={{ width: 44, fontWeight: '600' }}>
                    {n}
                  </Text>
                  <View
                    style={{
                      flex: 1,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: theme.color.surfaceMuted,
                    }}
                  >
                    <View
                      style={{
                        width: `${Math.round((v / a.asha) * 100)}%`,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: theme.color.brand,
                      }}
                    />
                  </View>
                  <Text variant="caption" style={{ fontWeight: '600' }}>
                    {amt(v)}
                  </Text>
                </View>
              </Beat>
            ))}
          </View>
        </Card>
      </Beat>
      <Beat t={t} a={0.2} b={0.76} style={{ marginTop: 10, flexDirection: 'row', gap: 8 }}>
        <Pill>{s.chipSpend}</Pill>
        <Pill>{s.chipBiggest}</Pill>
      </Beat>
      <View
        style={{
          marginTop: 'auto',
          height: 48,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderRadius: theme.radius.pill,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
        }}
      >
        <Text variant="body" tone="muted">
          {s.askField}
        </Text>
        <Ionicons name="mic-outline" size={iconSize.lg} color={theme.color.brand} />
      </View>
    </View>
  );
}

// ── page 3 (trip, flat): fewest repayments ──
const NODES = { A: [157, 24], You: [34, 98], T: [280, 98], R: [157, 172] } as const;
const TANGLE: readonly (readonly [keyof typeof NODES, keyof typeof NODES])[] = [
  ['A', 'You'],
  ['A', 'T'],
  ['A', 'R'],
  ['You', 'T'],
  ['You', 'R'],
  ['T', 'R'],
];

function FewestVisual({ t, s }: { t: Clock; s: Strings }) {
  const theme = useTheme();
  const amt = useAmount();
  const a = storyAmounts(sampleDinnerAmount(useDefaultCurrency()));
  const lines = (pairs: typeof TANGLE, color: string, width: number) => (
    <Svg width={314} height={196} style={{ position: 'absolute', left: 0, top: 0 }}>
      {pairs.map(([x, y]) => (
        <Line
          key={x + y}
          x1={NODES[x][0]}
          y1={NODES[x][1]}
          x2={NODES[y][0]}
          y2={NODES[y][1]}
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
        />
      ))}
    </Svg>
  );
  const pays = [
    ['You', fill(s.youPay, { to: 'Asha' }), a.payA],
    ['Tom', fill(s.pays, { name: 'Tom', to: 'Asha' }), a.payB],
    ['Ravi', fill(s.pays, { name: 'Ravi', to: 'Asha' }), a.payC],
  ] as const;
  const resolved = { a: 0.28, b: 0.56 } as const;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="subheading">{s.trip}</Text>
        <View style={{ width: 104, height: 26 }}>
          <Beat t={t} {...resolved} mode="show" style={{ position: 'absolute', inset: 0 }}>
            <Pill>{s.debts}</Pill>
          </Beat>
          <Beat t={t} {...resolved} style={{ position: 'absolute', inset: 0 }}>
            <Pill good>{s.payments}</Pill>
          </Beat>
        </View>
      </View>
      <View style={{ height: 196, marginTop: 6, width: 314, alignSelf: 'center' }}>
        <Beat t={t} {...resolved} mode="show" style={{ position: 'absolute', inset: 0 }}>
          {lines(TANGLE, theme.color.textFaint, 1.6)}
        </Beat>
        <Beat t={t} {...resolved} style={{ position: 'absolute', inset: 0 }}>
          {lines(
            [
              ['You', 'A'],
              ['T', 'A'],
              ['R', 'A'],
            ],
            theme.color.brand,
            2.6,
          )}
        </Beat>
        {(Object.keys(NODES) as (keyof typeof NODES)[]).map((k) => (
          <View
            key={k}
            style={{ position: 'absolute', left: NODES[k][0] - 18, top: NODES[k][1] - 18 }}
          >
            <PersonAvatar
              name={k === 'A' ? 'Asha' : k === 'T' ? 'Tom' : k === 'R' ? 'Ravi' : s.you}
              size={36}
            />
          </View>
        ))}
      </View>
      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.color.border,
          paddingTop: 6,
          minHeight: 132,
        }}
      >
        <Beat
          t={t}
          {...resolved}
          mode="show"
          style={{ position: 'absolute', left: 0, right: 0, top: 46 }}
        >
          <Text variant="body" tone="muted" style={{ textAlign: 'center' }}>
            {s.everyoneOwes}
          </Text>
        </Beat>
        {pays.map(([n, label, v], i) => (
          <Beat key={n} t={t} a={0.28} b={0.56 + i * 0.04}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 40 }}>
              <PersonAvatar name={n === 'You' ? s.you : n} size={24} />
              <Text variant="body" style={{ flex: 1 }}>
                {label}
              </Text>
              <Text variant="subheading">{amt(v)}</Text>
            </View>
          </Beat>
        ))}
      </View>
    </Card>
  );
}

// ── page (trip, flat): one link ──
function LinkVisual({ t, s }: { t: Clock; s: Strings }) {
  const theme = useTheme();
  const amt = useAmount();
  const { profile } = useAuth();
  const a = storyAmounts(sampleDinnerAmount(useDefaultCurrency()));
  const me = nameForField(profile?.display_name).split(/\s+/)[0] || s.you;
  const link = 'wavs.co.in/r/7KQ2M';
  const friends = ['Asha', 'Ravi', 'Tom'];
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          alignSelf: 'flex-end',
          width: 268,
          padding: 12,
          gap: 8,
          borderRadius: theme.radius.xxl,
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Text variant="body">{s.chatMsg}</Text>
        <View
          style={{
            padding: 8,
            borderRadius: theme.radius.lg,
            backgroundColor: theme.color.surface,
          }}
        >
          <Text variant="caption" style={{ fontWeight: '600' }}>
            {s.friday}
          </Text>
          <Text variant="caption" tone="brand">
            {link}
          </Text>
        </View>
      </View>
      <Text variant="caption" tone="muted" style={{ alignSelf: 'flex-end', marginTop: 4 }}>
        {fill(s.sentTo, { n: 3 })}
      </Text>
      <Beat t={t} a={0.18} b={0.34} rise>
        <Text variant="caption" tone="brand" style={{ textAlign: 'center', marginVertical: 12 }}>
          {s.whatSees}
        </Text>
      </Beat>
      <Beat t={t} a={0.18} b={0.34} rise>
        <Card>
          <View
            style={{
              height: 28,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.surfaceMuted,
            }}
          >
            <Text variant="caption" tone="muted">
              {link}
            </Text>
          </View>
          <Text variant="subheading" style={{ marginTop: 12 }}>
            {s.friday}
          </Text>
          <Text variant="caption" tone="muted">
            {fill(s.paidFor, { name: me, amount: amt(a.linkTotal) })}
          </Text>
          <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text variant="caption" tone="muted">
                {s.yourShare}
              </Text>
              <Text variant="title">{amt(a.linkShare)}</Text>
            </View>
            <View
              style={{
                height: 40,
                paddingHorizontal: 18,
                borderRadius: 20,
                justifyContent: 'center',
                backgroundColor: theme.color.brand,
              }}
            >
              <Text variant="caption" style={{ color: theme.color.onBrand, fontWeight: '600' }}>
                {fill(s.payName, { name: me })}
              </Text>
            </View>
          </View>
          <View
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTopWidth: 1,
              borderTopColor: theme.color.border,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {friends.map((n, i) => (
              <Beat key={n} t={t} a={0.18} b={0.5 + i * 0.1}>
                <View>
                  <PersonAvatar name={n} size={32} />
                  <View
                    style={{
                      position: 'absolute',
                      end: -4,
                      bottom: -4,
                      width: 16,
                      height: 16,
                      borderRadius: 8,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.brand,
                    }}
                  >
                    <Ionicons name="checkmark" size={iconSize.xs} color={theme.color.onBrand} />
                  </View>
                </View>
              </Beat>
            ))}
            <Beat t={t} a={0.18} b={0.78} style={{ marginStart: 'auto' }}>
              <Pill good>{s.allPaid}</Pill>
            </Beat>
          </View>
        </Card>
      </Beat>
    </View>
  );
}

// ── page: privacy (only what is true today) ──
function PrivateVisual({ t, s }: { t: Clock; s: Strings }) {
  const theme = useTheme();
  const rows: [keyof typeof Ionicons.glyphMap, string][] = [
    ['finger-print-outline', s.rowLock],
    ['download-outline', s.rowExport],
    ['trash-outline', s.rowDelete],
  ];
  return (
    <View style={{ flex: 1, gap: 12 }}>
      <Card>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingBottom: 10,
            borderBottomWidth: 1,
            borderBottomColor: theme.color.border,
          }}
        >
          <Circle icon="shield-checkmark-outline" />
          <Text variant="subheading">{s.control}</Text>
        </View>
        {rows.map(([icon, label], i) => (
          <View
            key={label}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 44 }}
          >
            <Beat t={t} a={0.2} b={0.34 + i * 0.1}>
              <Ionicons name={icon} size={iconSize.lg} color={theme.color.brand} />
            </Beat>
            <Text variant="body" style={{ flex: 1 }}>
              {label}
            </Text>
          </View>
        ))}
      </Card>
      <View
        style={{
          padding: 14,
          gap: 10,
          borderRadius: theme.radius.xxl,
          backgroundColor: theme.color.surfaceMuted,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Circle icon="people-outline" />
          <View style={{ flex: 1 }}>
            <Text variant="subheading">{s.syncTitle}</Text>
            <Text variant="caption" tone="muted">
              {s.syncSub}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pill>{s.trip}</Pill>
          <Pill>{s.flat4b}</Pill>
        </View>
      </View>
      <View
        style={{
          height: 44,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          borderRadius: 22,
          backgroundColor: theme.color.surface,
          borderWidth: 1,
          borderColor: theme.color.border,
        }}
      >
        <Ionicons name="person-add-outline" size={iconSize.base} color={theme.color.textMuted} />
        <Text variant="caption" style={{ flex: 1 }}>
          {s.invitedOnly}
        </Text>
      </View>
    </View>
  );
}

// ── page 3 (family, work, own money): spaces ──
function SpacesVisual({
  t,
  s,
  businessFirst,
  showWork,
}: {
  t: Clock;
  s: Strings;
  businessFirst: boolean;
  showWork: boolean;
}) {
  const theme = useTheme();
  const amt = useAmount();
  const a = storyAmounts(sampleDinnerAmount(useDefaultCurrency()));
  const all = [
    { name: s.personal, sub: s.spentMonth, v: a.personal },
    { name: s.family, sub: s.feesDue, v: a.fees },
    { name: s.trip, sub: fill(s.youPay, { to: 'Asha' }), v: a.payA },
    { name: s.business, sub: s.claimsApprove, v: a.claims },
  ];
  const spaces = businessFirst
    ? [all[3]!, all[0]!, all[1]!, all[2]!]
    : showWork
      ? all
      : all.slice(0, 3);
  const turn = 1 / spaces.length;
  return (
    <View style={{ flex: 1, gap: 10 }}>
      <View
        style={{
          alignSelf: 'center',
          height: 44,
          paddingHorizontal: 18,
          justifyContent: 'center',
          borderRadius: 22,
          backgroundColor: theme.color.selectedFill,
        }}
      >
        <View style={{ width: 110, height: 20 }}>
          {spaces.map((sp, i) => (
            <Beat
              key={sp.name}
              t={t}
              a={i * turn - 0.04}
              b={(i + 1) * turn}
              mode="show"
              still={i === 0}
              style={{ position: 'absolute', inset: 0 }}
            >
              <Text
                variant="subheading"
                style={{ color: theme.color.onSelectedFill }}
                numberOfLines={1}
              >
                {sp.name}
              </Text>
            </Beat>
          ))}
        </View>
      </View>
      {spaces.map((sp, i) => (
        <View
          key={sp.name}
          style={{
            height: 64,
            paddingHorizontal: 14,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: theme.radius.xxl,
            backgroundColor: theme.color.surface,
            borderWidth: 1,
            borderColor: theme.color.border,
          }}
        >
          <PersonAvatar name={sp.name} size={40} />
          <View style={{ flex: 1 }}>
            <Text variant="subheading" numberOfLines={1}>
              {sp.name}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {sp.sub}
            </Text>
          </View>
          <Text variant="heading">{amt(sp.v)}</Text>
          <Beat
            t={t}
            a={i * turn - 0.04}
            b={(i + 1) * turn}
            mode="show"
            still={i === 0}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              borderRadius: theme.radius.xxl,
              borderWidth: 2,
              borderColor: theme.color.brand,
            }}
          >
            <View />
          </Beat>
        </View>
      ))}
    </View>
  );
}

function Visual({
  page,
  s,
  lead,
  showWork,
}: {
  page: StoryPage;
  s: Strings;
  lead: boolean;
  showWork: boolean;
}) {
  const t = useLoop(10_000);
  switch (page) {
    case 'add':
      return <AddVisual t={t} s={s} />;
    case 'ask':
      return <AskVisual t={t} s={s} />;
    case 'fewest':
      return <FewestVisual t={t} s={s} />;
    case 'link':
      return <LinkVisual t={t} s={s} />;
    case 'private':
      return <PrivateVisual t={t} s={s} />;
    case 'spaces':
      return <SpacesVisual t={t} s={s} businessFirst={lead} showWork={showWork} />;
  }
}

function copy(
  page: StoryPage,
  s: Strings,
  showWork: boolean,
): { eyebrow: string; title: string; body: string; plan?: string } {
  switch (page) {
    case 'add':
      return {
        eyebrow: s.addEyebrow,
        title: s.addTitle,
        body: s.addBody,
        plan: fill(s.voicePlan, { free: VOICE_AGENT_FREE_MONTHLY, pro: VOICE_AGENT_PRO_MONTHLY }),
      };
    case 'ask':
      return { eyebrow: s.askEyebrow, title: s.askTitle, body: s.askBody, plan: s.askPlan };
    case 'fewest':
      return { eyebrow: s.fewEyebrow, title: s.fewTitle, body: s.fewBody };
    case 'link':
      return { eyebrow: s.linkEyebrow, title: s.linkTitle, body: s.linkBody };
    case 'private':
      return { eyebrow: s.privEyebrow, title: s.privTitle, body: s.privBody };
    case 'spaces':
      return { eyebrow: s.spEyebrow, title: s.spTitle, body: showWork ? s.spBody : s.spBodyHome };
  }
}

export function StoryPages({
  pages,
  workLead,
  showWork,
  initialIndex = 0,
  onBack,
  onDone,
}: {
  pages: readonly StoryPage[];
  /** Work was picked first: the spaces page leads with the business. */
  workLead: boolean;
  /** Work was picked at all: only then does the spaces page show a business. */
  showWork: boolean;
  initialIndex?: number;
  onBack: () => void;
  onDone: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(Math.min(initialIndex, pages.length - 1));
  const page = pages[index]!;
  const s = t.firstRun.story;
  const c = copy(page, s, showWork);
  const last = index === pages.length - 1;
  const back = (): void => (index === 0 ? onBack() : setIndex(index - 1));

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.color.bg,
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 16,
        paddingHorizontal: 20,
      }}
    >
      <View style={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View
          style={{ flex: 1, flexDirection: 'row', gap: 6 }}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={fill(t.firstRun.pageOf, { n: index + 1, total: pages.length })}
        >
          {pages.map((p, i) => (
            <View
              key={p}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: i <= index ? theme.color.brand : theme.color.border,
              }}
            />
          ))}
        </View>
        <Pressable
          onPress={onDone}
          accessibilityRole="button"
          accessibilityLabel={t.firstRun.skip}
          hitSlop={8}
          style={{ height: 44, justifyContent: 'center' }}
        >
          <Text variant="subheading">{t.firstRun.skip}</Text>
        </Pressable>
      </View>
      <View
        key={page}
        style={{ flex: 1, marginTop: 8, overflow: 'hidden' }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          {
            add: s.addAlt,
            ask: s.askAlt,
            fewest: s.fewAlt,
            link: s.linkAlt,
            private: s.privAlt,
            spaces: showWork ? s.spAlt : s.spAltHome,
          }[page]
        }
      >
        <Visual page={page} s={s} lead={workLead} showWork={showWork} />
      </View>
      <View style={{ gap: 8, marginTop: 12 }}>
        <Text variant="caption" tone="brand">
          {c.eyebrow}
        </Text>
        <Text variant="display" accessibilityRole="header">
          {c.title}
        </Text>
        <Text variant="body" tone="muted">
          {c.body}
        </Text>
        {c.plan ? (
          <Text variant="caption" tone="muted">
            {c.plan}
          </Text>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 }}>
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel={t.common.back}
          style={{
            width: 52,
            height: 52,
            borderRadius: 26,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.surface,
            borderWidth: 1,
            borderColor: theme.color.border,
          }}
        >
          <Ionicons
            name={directionalIcon('chevron-back')}
            size={iconSize.lg}
            color={theme.color.text}
          />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Button
            label={t.firstRun.continue}
            variant="brand"
            size="lg"
            fullWidth
            onPress={() => (last ? onDone() : setIndex(index + 1))}
          />
        </View>
      </View>
    </View>
  );
}
