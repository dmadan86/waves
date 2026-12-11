/** One holding: what has gone in, the entries, and the actions. */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { investedSoFar, isInvestmentCategory, linkedPersonalTxnIds } from '@waves/core';
import { Button, IconButton, iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { OverflowMenu } from '@/components/OverflowMenu';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { ListRow, PlainHeader, SectionHeader, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { AmountSheet, RecordMissing, RenameSheet, useWealthMoney } from '@/components/wealth/parts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import {
  usePersonalWealth,
  useSpaceName,
  useWealthWrites,
  useSpaceCurrency,
} from '@/data/personalWealth';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { useToast } from '@/lib/toast';
import { router } from '@/lib/navigation';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

type Sheet = 'in' | 'out' | 'value' | null;

function DetailBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const { confirm } = useDialog();
  const toast = useToast();
  const w = t.wealth;
  const fmt = useWealthMoney();
  const { id, space } = useLocalSearchParams<{ id: string; space?: string }>();
  const dc = useSpaceCurrency(space);
  const ledger = usePersonalLedger(space);
  const { investments } = usePersonalWealth(space);
  const spaceName = useSpaceName(space);
  const writes = useWealthWrites(space);
  const del = { mutateAsync: writes.deleteRecord };
  const [sheet, setSheet] = useState<Sheet>(null);
  const [menu, setMenu] = useState(false);
  const menuAnchor = useOverflowAnchor();
  const [renaming, setRenaming] = useState(false);
  const [today] = useState(() => todayIso());

  const inv = investments.find((i) => i.id === id);
  if (!inv) return <RecordMissing title={w.investments} />;
  const cur = inv.currency || dc;
  const rules = ledger.recurrings.filter((r) => r.investmentId === inv.id);
  const rule = rules[0];
  const entries = ledger.txns.filter(
    (x) => x.investmentId === inv.id && isInvestmentCategory(x.category),
  );
  const so = investedSoFar({ ...inv, currency: cur }, ledger.txns);
  const day = (iso: string): string =>
    dateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(`${iso}T12:00:00`));
  const closed = inv.status === 'closed';
  // A write that fails says so; nothing here may look saved when it was not.
  const attempt = (work: Promise<unknown>): void =>
    void work.catch((caught) =>
      toast.show(friendlyError(caught, t.couldNotSave, 'investments.write'), 'negative'),
    );
  const saveInv = (patch: Partial<typeof inv>): void =>
    attempt(writes.saveInvestment({ ...inv, currency: cur, ...patch }));

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={inv.name}
        subtitle={[w.types[inv.type], spaceName].filter(Boolean).join(' · ')}
        trailing={
          <IconButton
            label={t.personalHome.toolMore}
            buttonRef={menuAnchor.ref}
            onPress={() => menuAnchor.open(() => setMenu(true))}
          >
            <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.text} />
          </IconButton>
        }
        collapse={collapse}
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.lg,
        }}
      >
        <LargeTitle
          collapse={collapse}
          title={inv.name}
          subtitle={[w.types[inv.type], spaceName].filter(Boolean).join(' · ')}
        />
        <StandardCard style={{ gap: theme.spacing.sm }}>
          <Text variant="body">
            {inv.currentValue !== null && inv.valueAsOf
              ? fill(w.valueLine, {
                  invested: fmt(so, cur),
                  value: fmt(inv.currentValue, cur),
                  date: day(inv.valueAsOf),
                })
              : `${w.investedSoFar} ${fmt(so, cur)}`}
          </Text>
          {inv.currentValue !== null ? (
            <Text variant="micro" tone="muted">
              {w.currentValue}. {w.valueNote}
            </Text>
          ) : null}
        </StandardCard>

        {!closed ? (
          <View style={{ gap: theme.spacing.sm }}>
            <Row style={{ gap: theme.spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button label={w.addMoney} onPress={() => setSheet('in')} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label={w.tookOut} variant="secondary" onPress={() => setSheet('out')} />
              </View>
            </Row>
            <Button label={w.updateValue} variant="ghost" onPress={() => setSheet('value')} />
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.sm }}>
          <SectionHeader title={w.entries} />
          <StandardCard>
            {entries.length === 0 ? (
              <Text variant="caption" tone="muted">
                {w.noEntries}
              </Text>
            ) : (
              entries.map((e, i) => (
                <ListRow
                  key={e.id}
                  title={e.kind === 'income' ? w.withdrawal : w.invested}
                  subtitle={day(e.date)}
                  amount={`${e.kind === 'income' ? '−' : ''}${fmt(e.amount, cur)}`}
                  divider={i < entries.length - 1}
                  onPress={() =>
                    router.push({ pathname: '/personal/entry', params: { id: e.id, space } })
                  }
                />
              ))
            )}
          </StandardCard>
        </View>
      </ScrollView>

      <AmountSheet
        visible={sheet === 'in' || sheet === 'out'}
        title={sheet === 'out' ? w.tookOutTitle : w.addMoneyTitle}
        currency={cur}
        withDate
        saveLabel={w.save}
        onClose={() => setSheet(null)}
        onSave={(amount, date) => {
          attempt(writes.addEntry(inv, amount, sheet === 'out' ? 'out' : 'in', date, inv.name));
          setSheet(null);
        }}
      />
      <AmountSheet
        visible={sheet === 'value'}
        title={w.updateValueTitle}
        currency={cur}
        initial={inv.currentValue ?? 0n}
        saveLabel={w.save}
        onClose={() => setSheet(null)}
        onSave={(amount) => {
          saveInv({ currentValue: amount, valueAsOf: today });
          setSheet(null);
        }}
      />
      <RenameSheet
        visible={renaming}
        title={t.personal.editDetails}
        placeholder={w.invNamePlaceholder}
        initial={inv.name}
        onClose={() => setRenaming(false)}
        onSave={(name) => {
          saveInv({ name });
          setRenaming(false);
        }}
      />
      <OverflowMenu
        visible={menu}
        onClose={() => setMenu(false)}
        anchor={menuAnchor.anchor}
        items={[
          {
            icon: 'create-outline' as const,
            label: t.personal.editDetails,
            onPress: () => setRenaming(true),
          },
          ...(rule
            ? [
                {
                  icon: rule.active ? ('pause-outline' as const) : ('play-outline' as const),
                  label: rule.active ? w.pause : w.resume,
                  onPress: () => attempt(writes.setRuleActive(rule, !rule.active)),
                },
              ]
            : []),
          {
            icon: closed ? ('refresh-outline' as const) : ('checkmark-done-outline' as const),
            label: closed ? w.resume : w.close,
            onPress: () => {
              saveInv({ status: closed ? 'active' : 'closed' });
              if (rule && !closed && rule.active) attempt(writes.setRuleActive(rule, false));
            },
          },
          {
            icon: 'trash-outline' as const,
            label: t.common.delete,
            tone: 'danger' as const,
            onPress: () => {
              void (async () => {
                const ok = await confirm({
                  title: t.common.delete,
                  body: t.personal.deleteInvestment,
                  confirmLabel: t.common.delete,
                  tone: 'danger',
                });
                if (!ok) return;
                // Entries and the schedule first, the holding last: a failure midway
                // leaves it on screen to delete again.
                try {
                  for (const txnId of linkedPersonalTxnIds(ledger.txns, { investmentId: inv.id }))
                    await del.mutateAsync(txnId);
                  for (const r of rules) await del.mutateAsync(r.id);
                  await del.mutateAsync(inv.id);
                } catch (caught) {
                  toast.show(
                    friendlyError(caught, t.comments.couldNotDelete, 'investments.delete'),
                    'negative',
                  );
                  return;
                }
                router.back();
              })();
            },
          },
        ]}
      />
    </Screen>
  );
}

export default function InvestmentDetailScreen() {
  return (
    <PersonalGuard>
      <DetailBody />
    </PersonalGuard>
  );
}
