/** One child: upcoming dues, fees and costs, saving up, the report, details and documents. */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { MAX_ITEMS, type ChildItem, type ChildTerm, type PersonalChild } from '@waves/core';
import { Button, IconButton, iconSize, ProgressBar, Screen, Text, useTheme } from '@waves/ui';

import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { PersonalGuard } from '@/components/PersonalGuard';
import { KidsReport } from '@/components/kids/KidsReport';
import { PaySheet } from '@/components/kids/KidsSheets';
import {
  ListCard,
  ListItem,
  PlainHeader,
  RowTile,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { RecordMissing, useWealthMoney } from '@/components/wealth/parts';
import { DocumentsCard } from '@/components/wealth/RentalExtras';
import { FieldsSheet } from '@/components/wealth/VehicleSheets';
import { useKids, useKidWrites } from '@/data/kids';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { useSpaceCurrency, useSpaceName } from '@/data/personalWealth';
import { isFormer } from '@/e2ee/space';
import { fill, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { showDate } from '@/lib/expenseDay';
import {
  childTxns,
  itemProgress,
  kidCurrency,
  planStatus,
  unpaidTerms,
  unpaidTotal,
} from '@/lib/kidsPlan';
import { capText, dueText, itemIcon, itemName, termTitle } from '@/lib/kidsText';
import { router } from '@/lib/navigation';
import { reportHandled } from '@/lib/observability';
import { deleteAllDocs } from '@/lib/propertyDocs';
import { spaceParams } from '@/lib/rentalScope';
import { useToast } from '@/lib/toast';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { regionOf } from '@/lib/wealthPlan';

type Sheet =
  | { k: 'pay'; item: ChildItem; term: ChildTerm }
  | { k: 'notes' }
  | { k: 'detail'; i: number | null }
  | null;

function DetailBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const k = t.kids;
  const { confirm } = useDialog();
  const toast = useToast();
  const fmt = useWealthMoney();
  const { profile } = useAuth();
  const region = regionOf(profile?.country_code);
  const { id, space } = useLocalSearchParams<{ id: string; space?: string }>();
  const dc = useSpaceCurrency(space);
  const spaceName = useSpaceName(space);
  const ledger = usePersonalLedger(space);
  const kids = useKids(space);
  const writes = useKidWrites(space);
  const readOnly = isFormer(space ?? '');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [menu, setMenu] = useState(false);
  const menuAnchor = useOverflowAnchor();
  const [collapseRef, collapse] = useCollapsingTitle();
  const [today] = useState(todayIso);
  const child = kids.find((c) => c.id === id);
  const txns = useMemo(() => childTxns(ledger.txns, id ?? ''), [ledger.txns, id]);
  if (!child) return <RecordMissing title={k.kids} />;
  const cur = kidCurrency(child.currency, dc);
  const none = k.notSet;
  const upcoming = unpaidTerms([child], today).slice(0, 6);
  const plans = child.items.filter((i) => i.plan);
  const recent = [...txns].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);
  const save = (patch: Partial<Omit<PersonalChild, 'id' | 'items'>>): Promise<void> =>
    writes
      .saveChild(child, patch)
      .then(() => undefined)
      .catch((caught) => {
        toast.show(friendlyError(caught, t.couldNotSave, 'kids.save'), 'negative');
      });
  const openItem = (itemId?: string): void =>
    router.push({
      pathname: '/kids/item',
      params: { child: child.id, ...(itemId ? { item: itemId } : {}), ...spaceParams(space) },
    });

  const items: OverflowMenuItem[] = readOnly
    ? []
    : [
        {
          icon: 'create-outline',
          label: t.personal.editDetails,
          onPress: () =>
            router.push({ pathname: '/kids/add', params: { id: child.id, ...spaceParams(space) } }),
        },
        {
          icon: 'trash-outline',
          label: t.common.delete,
          tone: 'danger',
          onPress: () =>
            void (async () => {
              if (
                !(await confirm({
                  title: t.common.delete,
                  body: k.deleteBody,
                  confirmLabel: t.common.delete,
                  tone: 'danger',
                }))
              )
                return;
              try {
                await writes.deleteChild(child.id);
              } catch (caught) {
                toast.show(
                  friendlyError(caught, t.comments.couldNotDelete, 'kids.delete'),
                  'negative',
                );
                return;
              }
              // The record is gone, so a failed paper clean-up is reported, not shown.
              await deleteAllDocs(child.id).catch((caught) =>
                reportHandled(caught, 'kids.delete.docs'),
              );
              router.back();
            })(),
        },
      ];

  const line = (
    key: string,
    label: string,
    value: string,
    onPress?: () => void,
    divider = true,
  ) => (
    <ListItem
      key={key}
      divider={divider}
      accessibilityLabel={`${label} ${value}`}
      onPress={readOnly ? undefined : onPress}
      title={label}
      subtitle={
        <Text variant="caption" tone="muted" numberOfLines={3}>
          {value}
        </Text>
      }
      chevron={!!onPress && !readOnly}
    />
  );

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={child.name}
        subtitle={[child.school, child.grade, spaceName].filter(Boolean).join(' · ')}
        trailing={
          items.length > 0 ? (
            <IconButton
              label={t.personalHome.toolMore}
              buttonRef={menuAnchor.ref}
              onPress={() => menuAnchor.open(() => setMenu(true))}
            >
              <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.text} />
            </IconButton>
          ) : undefined
        }
        collapse={collapse}
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <LargeTitle
          collapse={collapse}
          title={child.name}
          subtitle={[child.school, child.grade, spaceName].filter(Boolean).join(' · ')}
        />
        <SectionHeader title={k.upcomingTitle} />
        {upcoming.length === 0 ? (
          <StandardCard>
            <Text variant="caption" tone="muted">
              {k.nothingDue}
            </Text>
          </StandardCard>
        ) : (
          <ListCard>
            {upcoming.map((d, i) => (
              <ListItem
                key={d.key}
                divider={i > 0}
                title={termTitle(k, d)}
                subtitle={showDate(d.date, locale)}
                amount={d.term.amount ? fmt(d.term.amount, cur) : k.noAmount}
                caption={dueText(k, d)}
                captionColor={
                  d.inDays < 0
                    ? theme.color.negative
                    : d.inDays <= d.item.remindDaysBefore
                      ? theme.color.warning
                      : undefined
                }
                accessibilityLabel={`${termTitle(k, d)}, ${dueText(k, d)}`}
                accessibilityHint={readOnly ? undefined : k.markPaid}
                onPress={
                  readOnly ? undefined : () => setSheet({ k: 'pay', item: d.item, term: d.term })
                }
              />
            ))}
          </ListCard>
        )}

        <SectionHeader
          title={k.itemsTitle}
          trailing={
            readOnly || child.items.length === 0 || child.items.length >= MAX_ITEMS ? undefined : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={k.addItem}
                hitSlop={10}
                onPress={() => openItem()}
              >
                <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
              </Pressable>
            )
          }
        />
        {!readOnly && child.items.length >= MAX_ITEMS ? (
          <Text variant="caption" tone="muted">
            {capText(k, 'items')}
          </Text>
        ) : null}
        {child.items.length === 0 ? (
          <StandardCard style={{ gap: theme.spacing.md }}>
            <Text variant="caption" tone="muted">
              {k.noItems}
            </Text>
            {readOnly ? null : (
              <Button label={k.addItem} variant="secondary" onPress={() => openItem()} />
            )}
          </StandardCard>
        ) : (
          <ListCard>
            {child.items.map((item, i) => {
              const p = itemProgress(item);
              const left = unpaidTotal(item);
              return (
                <ListItem
                  key={item.id}
                  divider={i > 0}
                  leading={
                    <RowTile tint={theme.color.brandSoft}>
                      <Ionicons
                        name={itemIcon(item)}
                        size={iconSize.md}
                        color={theme.color.brand}
                      />
                    </RowTile>
                  }
                  title={itemName(k, item)}
                  subtitle={
                    p.total === 0
                      ? k.noTerms
                      : [
                          fill(k.termsPaid, { paid: p.paid, total: p.total }),
                          p.next
                            ? fill(k.nextDue, { date: showDate(p.next.dueDate, locale) })
                            : k.allPaid,
                        ].join(' · ')
                  }
                  amount={left > 0n ? fmt(left, cur) : undefined}
                  accessibilityLabel={itemName(k, item)}
                  chevron
                  onPress={() => openItem(item.id)}
                />
              );
            })}
          </ListCard>
        )}

        <SectionHeader title={k.saveUpTitle} />
        {plans.length === 0 ? (
          <StandardCard>
            <Text variant="caption" tone="muted">
              {k.noPlans}
            </Text>
          </StandardCard>
        ) : (
          <ListCard>
            {plans.map((item, i) => {
              const plan = item.plan;
              if (!plan) return null;
              const s = planStatus(plan, today);
              const saved = fill(k.savedOf, {
                saved: fmt(s.saved, cur),
                target: fmt(plan.target, cur),
              });
              const pace = s.done
                ? k.planDone
                : [
                    fill(k.perPeriod[plan.cadence], { amount: fmt(s.perPeriod, cur) }),
                    s.started
                      ? fill(k.neededBy, { date: showDate(plan.dueDate, locale) })
                      : fill(k.startsOn, { date: showDate(plan.startFrom, locale) }),
                  ].join(' · ');
              return (
                <ListItem
                  key={item.id}
                  divider={i > 0}
                  title={itemName(k, item)}
                  titleLines={2}
                  subtitle={
                    <View style={{ gap: theme.spacing.xs, paddingTop: theme.spacing.xs }}>
                      <ProgressBar progress={s.progress} />
                      <Text variant="caption" tone="muted">
                        {saved}
                      </Text>
                      <Text variant="caption" tone={s.done ? 'positive' : 'muted'}>
                        {pace}
                      </Text>
                    </View>
                  }
                  accessibilityLabel={`${itemName(k, item)}, ${saved}, ${pace}`}
                  chevron
                  onPress={() => openItem(item.id)}
                />
              );
            })}
          </ListCard>
        )}

        <SectionHeader title={k.reportTitle} />
        <KidsReport kids={[child]} txns={txns} currency={cur} today={today} />

        {recent.length > 0 ? (
          <>
            <SectionHeader title={k.recentPayments} />
            <ListCard>
              {recent.map((x, i) => (
                <ListItem
                  key={x.id}
                  divider={i > 0}
                  title={x.childFor || x.note || k.otherLabel}
                  subtitle={showDate(x.date, locale)}
                  amount={fmt(x.amount, x.currency)}
                />
              ))}
            </ListCard>
          </>
        ) : null}

        <SectionHeader title={k.detailsTitle} />
        <ListCard>
          {line(
            'birth',
            k.birthDate,
            child.birthDate
              ? showDate(child.birthDate, locale)
              : child.birthYear
                ? String(child.birthYear)
                : none,
            () =>
              router.push({
                pathname: '/kids/add',
                params: { id: child.id, ...spaceParams(space) },
              }),
            false,
          )}
          {child.customFields.map((f, i) =>
            line(`f:${i}`, f.key, f.value || none, () => setSheet({ k: 'detail', i })),
          )}
          {line('notes', k.notes, child.notes ?? none, () => setSheet({ k: 'notes' }))}
          {readOnly ? null : (
            <ListItem
              divider
              accessibilityLabel={k.addDetail}
              onPress={() => setSheet({ k: 'detail', i: null })}
              leading={
                <RowTile tint={theme.color.brandSoft}>
                  <Ionicons name="add" size={iconSize.md} color={theme.color.brand} />
                </RowTile>
              }
              title={k.addDetail}
            />
          )}
        </ListCard>

        <DocumentsCard
          propertyId={child.id}
          region={region}
          groupId={space}
          readOnly={readOnly}
          slotNames={{
            birth: k.docBirth,
            report_card: k.docReportCard,
            fee_receipt: k.docFeeReceipt,
            id_card: k.docId,
          }}
        />
      </ScrollView>

      {sheet?.k === 'pay' ? (
        <PaySheet
          title={termTitle(k, { item: sheet.item, term: sheet.term })}
          currency={cur}
          initialAmount={sheet.term.amount}
          onClose={() => setSheet(null)}
          onSave={async (amount, date) => {
            await writes.payTerm(child, sheet.item.id, sheet.term.id, {
              amount,
              date,
              itemName: itemName(k, sheet.item),
            });
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.k === 'notes' ? (
        <FieldsSheet
          title={k.notes}
          first={{ label: k.notes, value: child.notes ?? '' }}
          note
          onClose={() => setSheet(null)}
          onSave={(a) => {
            void save({ notes: a || null });
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.k === 'detail' ? (
        <FieldsSheet
          title={k.customDetails}
          first={{
            label: k.detailName,
            value: sheet.i === null ? '' : (child.customFields[sheet.i]?.key ?? ''),
          }}
          second={{
            label: k.detailValue,
            value: sheet.i === null ? '' : (child.customFields[sheet.i]?.value ?? ''),
          }}
          onClose={() => setSheet(null)}
          onSave={(key, value) => {
            const rest = child.customFields.filter((_, j) => j !== sheet.i);
            void save({
              customFields: !key
                ? rest
                : sheet.i === null
                  ? [...child.customFields, { key, value }]
                  : child.customFields.map((f, j) => (j === sheet.i ? { key, value } : f)),
            });
            setSheet(null);
          }}
        />
      ) : null}
      <OverflowMenu
        visible={menu}
        onClose={() => setMenu(false)}
        items={items}
        anchor={menuAnchor.anchor}
      />
    </Screen>
  );
}

export default function ChildDetailScreen() {
  return (
    <PersonalGuard>
      <DetailBody />
    </PersonalGuard>
  );
}
