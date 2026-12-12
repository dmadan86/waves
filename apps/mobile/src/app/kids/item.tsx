/**
 * One of a child's fees or costs (`?child=&item=`), or a new one (`?child=` alone).
 * A new item asks only for its name; once saved, its terms, reminder and save-up plan are edited
 * here and every change is written at once.
 */

import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';

import {
  DEFAULT_REMIND_DAYS,
  MAX_ITEMS,
  MAX_SET_ASIDE,
  MAX_TERMS,
  type ChildItem,
  type ChildItemPreset,
  type ChildTerm,
  type PersonalChild,
} from '@waves/core';
import {
  Button,
  Callout,
  ChipRow,
  IconButton,
  iconSize,
  ProgressBar,
  Screen,
  Text,
  useTheme,
} from '@waves/ui';

import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { PersonalGuard } from '@/components/PersonalGuard';
import {
  GenerateSheet,
  PaySheet,
  PlanSheet,
  SetAsideSheet,
  TermSheet,
} from '@/components/kids/KidsSheets';
import { CategoryGrid, ItemNameField, QuickNameChips } from '@/components/kids/ItemFormParts';
import {
  ListCard,
  ListItem,
  ListPill,
  PlainHeader,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { RecordMissing, RenameSheet, useWealthMoney } from '@/components/wealth/parts';
import { useKids, useKidWrites } from '@/data/kids';
import { todayIso } from '@/data/personal';
import { useSpaceCurrency, useSpaceName } from '@/data/personalWealth';
import { isFormer } from '@/e2ee/space';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { showDate } from '@/lib/expenseDay';
import { kidCurrency, planStatus } from '@/lib/kidsPlan';
import {
  applyQuickName,
  EMPTY_ITEM_FORM,
  matchPreset,
  pickCategory,
  typeName,
  type ItemForm,
} from '@/lib/kidsItemForm';
import { capError, capText, itemName } from '@/lib/kidsText';
import { router } from '@/lib/navigation';
import { spaceParams } from '@/lib/rentalScope';
import { useToast } from '@/lib/toast';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';

const REMIND_CHOICES = [3, 7, 15, 30] as const;

function ItemBody() {
  const { t } = useStrings();
  const {
    child: childId,
    item: itemId,
    space,
  } = useLocalSearchParams<{
    child: string;
    item?: string;
    space?: string;
  }>();
  const child = useKids(space).find((c) => c.id === childId);
  if (!child) return <RecordMissing title={t.kids.kids} />;
  if (!itemId) return <NewItem child={child} space={space} />;
  const item = child.items.find((i) => i.id === itemId);
  if (!item) return <RecordMissing title={t.kids.itemsTitle} />;
  return <ItemView child={child} item={item} space={space} />;
}

function NewItem({ child, space }: { child: PersonalChild; space?: string }) {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const k = t.kids;
  const writes = useKidWrites(space);
  const [form, setForm] = useState<ItemForm>(EMPTY_ITEM_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = child.items.length >= MAX_ITEMS;
  const presetWord = (p: ChildItemPreset): string => k.presets[p];
  // The chip shown chosen is the one whose word the name is; their own words make it theirs.
  const preset = matchPreset(form.name, presetWord);
  const save = async (): Promise<void> => {
    if (busy || full || !form.name.trim()) return;
    setBusy(true);
    setError(null);
    const id = randomUUID();
    try {
      await writes.addItem(child, {
        id,
        name: form.name.trim(),
        preset,
        ...(form.category ? { category: form.category } : {}),
        terms: [],
        remindDaysBefore: DEFAULT_REMIND_DAYS,
        plan: null,
      });
      router.replace({
        pathname: '/kids/item',
        params: { child: child.id, item: id, ...spaceParams(space) },
      });
    } catch (e) {
      setError(capError(k, e) ?? friendlyError(e, t.couldNotSave, 'kids.item.create'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen edges={[]}>
      <PlainHeader title={k.newItem} subtitle={child.name} collapse={collapse} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.lg,
            gap: theme.spacing.md,
          }}
        >
          <LargeTitle collapse={collapse} title={k.newItem} subtitle={child.name} />
          <Text variant="heading" accessibilityRole="header">
            {k.itemName}
          </Text>
          <ItemNameField
            value={form.name}
            onChange={(x) => setForm((f) => typeName(f, x))}
            placeholder={k.itemNamePlaceholder}
            label={k.itemName}
            disabled={busy}
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: theme.spacing.sm,
              marginTop: theme.spacing.md,
            }}
          >
            <Text variant="heading" accessibilityRole="header">
              {k.quickNames}
            </Text>
            <Text variant="caption" tone="muted" style={{ flexShrink: 1 }}>
              {k.quickNamesHint}
            </Text>
          </View>
          <QuickNameChips
            selected={preset}
            label={presetWord}
            disabled={busy}
            onPick={(p) => setForm((f) => applyQuickName(f, p, presetWord(p)))}
          />
          <Text
            variant="heading"
            accessibilityRole="header"
            style={{ marginTop: theme.spacing.md }}
          >
            {k.categoryTitle}
          </Text>
          <CategoryGrid
            value={form.category}
            label={(c) => k.categories[c]}
            disabled={busy}
            onPick={(c) => setForm((f) => pickCategory(f, c))}
          />
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance + theme.spacing.md,
            gap: theme.spacing.sm,
          }}
        >
          {full ? <Callout tone="warning">{capText(k, 'items')}</Callout> : null}
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button
            fullWidth
            label={k.saveItem}
            disabled={busy || full || !form.name.trim()}
            onPress={() => void save()}
          />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

type Sheet =
  | { k: 'term'; term: ChildTerm | null }
  | { k: 'generate' }
  | { k: 'pay'; term: ChildTerm }
  | { k: 'plan' }
  | { k: 'setAside' }
  | { k: 'rename' }
  | null;

function ItemView({
  child,
  item,
  space,
}: {
  child: PersonalChild;
  item: ChildItem;
  space?: string;
}) {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const k = t.kids;
  const { confirm } = useDialog();
  const toast = useToast();
  const fmt = useWealthMoney();
  const writes = useKidWrites(space);
  const dc = useSpaceCurrency(space);
  const spaceName = useSpaceName(space);
  const readOnly = isFormer(space ?? '');
  const cur = kidCurrency(child.currency, dc);
  const name = itemName(k, item);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [menu, setMenu] = useState(false);
  const [saving, setSaving] = useState(false);
  const menuAnchor = useOverflowAnchor();
  const [today] = useState(todayIso);

  /**
   * Change the item. `change` gets the newest copy (data/kids), never the one this render shows,
   * so two quick changes both land. Sheets await it and show their own error, inline taps toast it.
   */
  const commit = (change: (latest: ChildItem) => ChildItem): Promise<void> =>
    writes.updateItem(child, item.id, change);
  const quick = async (work: () => Promise<unknown>, context: string): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try {
      await work();
    } catch (caught) {
      toast.show(capError(k, caught) ?? friendlyError(caught, t.couldNotSave, context), 'negative');
    } finally {
      setSaving(false);
    }
  };
  const withTerms = (it: ChildItem, terms: readonly ChildTerm[]): ChildItem => ({
    ...it,
    terms: [...terms].sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0)),
  });
  const termsFull = item.terms.length >= MAX_TERMS;
  const setAsideFull = (item.plan?.setAside.length ?? 0) >= MAX_SET_ASIDE;
  const plan = item.plan;
  const status = plan ? planStatus(plan, today) : null;
  const remindOptions = [...new Set([...REMIND_CHOICES, item.remindDaysBefore])]
    .sort((a, b) => a - b)
    .map((n) => ({ value: String(n), label: fill(k.remindDaysValue, { n }) }));

  const menuItems: OverflowMenuItem[] = readOnly
    ? []
    : [
        {
          icon: 'create-outline',
          label: t.personal.editDetails,
          onPress: () => setSheet({ k: 'rename' }),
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
                  body: k.deleteItemBody,
                  confirmLabel: t.common.delete,
                  tone: 'danger',
                }))
              )
                return;
              try {
                await writes.deleteItem(child, item.id);
              } catch (caught) {
                toast.show(
                  friendlyError(caught, t.comments.couldNotDelete, 'kids.item.delete'),
                  'negative',
                );
                return;
              }
              router.back();
            })(),
        },
      ];

  const unpay = async (term: ChildTerm): Promise<void> => {
    const ok = await confirm({
      title: k.markUnpaid,
      body: k.markUnpaidBody,
      confirmLabel: k.markUnpaid,
    });
    if (ok) await quick(() => writes.unpayTerm(child, item.id, term.id), 'kids.term.unpay');
  };

  const headerSubtitle = [child.name, spaceName].filter(Boolean).join(' · ');

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={name}
        subtitle={headerSubtitle}
        collapse={collapse}
        trailing={
          menuItems.length > 0 ? (
            <IconButton
              label={t.personalHome.toolMore}
              buttonRef={menuAnchor.ref}
              onPress={() => menuAnchor.open(() => setMenu(true))}
            >
              <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.text} />
            </IconButton>
          ) : undefined
        }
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
        <LargeTitle collapse={collapse} title={name} subtitle={headerSubtitle} />
        <SectionHeader title={k.termsTitle} />
        {item.terms.length === 0 ? (
          <StandardCard>
            <Text variant="caption" tone="muted">
              {k.noTerms}
            </Text>
          </StandardCard>
        ) : (
          <ListCard>
            {item.terms.map((term, i) => {
              const label = term.name ?? showDate(term.dueDate, locale);
              const amount = term.amount ? fmt(term.amount, cur) : k.noAmount;
              return (
                <ListItem
                  key={term.id}
                  divider={i > 0}
                  title={label}
                  subtitle={`${showDate(term.dueDate, locale)} · ${amount}`}
                  accessibilityLabel={`${label}, ${amount}`}
                  onPress={readOnly ? undefined : () => setSheet({ k: 'term', term })}
                  trailing={
                    readOnly ? undefined : term.paidOn ? (
                      <ListPill
                        label={fill(k.paidOn, { date: showDate(term.paidOn, locale) })}
                        accessibilityLabel={`${label}: ${k.markUnpaid}`}
                        disabled={saving}
                        onPress={() => void unpay(term)}
                      />
                    ) : (
                      <ListPill
                        filled
                        label={k.markPaid}
                        accessibilityLabel={`${label}: ${k.markPaid}`}
                        disabled={saving}
                        onPress={() => setSheet({ k: 'pay', term })}
                      />
                    )
                  }
                />
              );
            })}
          </ListCard>
        )}
        {readOnly ? null : (
          <View style={{ gap: theme.spacing.sm }}>
            {termsFull ? (
              <Text variant="caption" tone="muted">
                {capText(k, 'terms')}
              </Text>
            ) : null}
            <Button
              variant="secondary"
              label={k.addTerm}
              disabled={saving || termsFull}
              onPress={() => setSheet({ k: 'term', term: null })}
            />
            <Button
              variant="secondary"
              label={k.generateOpen}
              disabled={saving || termsFull}
              onPress={() => setSheet({ k: 'generate' })}
            />
          </View>
        )}

        <SectionHeader title={k.remindDays} />
        <ChipRow
          wrap
          variant="brand"
          options={remindOptions}
          value={String(item.remindDaysBefore)}
          onChange={(n) => {
            if (saving || readOnly) return;
            void quick(
              () => commit((it) => ({ ...it, remindDaysBefore: Number(n) })),
              'kids.item.remind',
            );
          }}
        />

        <SectionHeader title={k.saveUpTitle} />
        {plan && status ? (
          <StandardCard style={{ gap: theme.spacing.sm }}>
            <ProgressBar progress={status.progress} />
            <Text variant="body" style={{ fontWeight: '700' }}>
              {fill(k.savedOf, { saved: fmt(status.saved, cur), target: fmt(plan.target, cur) })}
            </Text>
            <Text variant="caption" tone={status.done ? 'positive' : 'muted'}>
              {status.done
                ? k.planDone
                : [
                    fill(k.perPeriod[plan.cadence], { amount: fmt(status.perPeriod, cur) }),
                    status.started
                      ? fill(k.neededBy, { date: showDate(plan.dueDate, locale) })
                      : fill(k.startsOn, { date: showDate(plan.startFrom, locale) }),
                  ].join(' · ')}
            </Text>
            {readOnly ? null : (
              <View style={{ gap: theme.spacing.sm }}>
                {status.done ? null : setAsideFull ? (
                  <Text variant="caption" tone="muted">
                    {capText(k, 'setAside')}
                  </Text>
                ) : (
                  <Button
                    label={k.logSetAside}
                    disabled={saving}
                    onPress={() => setSheet({ k: 'setAside' })}
                  />
                )}
                <Button
                  variant="secondary"
                  label={k.planTitle}
                  disabled={saving}
                  onPress={() => setSheet({ k: 'plan' })}
                />
              </View>
            )}
          </StandardCard>
        ) : readOnly ? null : (
          <StandardCard style={{ gap: theme.spacing.sm }}>
            <Text variant="caption" tone="muted">
              {k.noPlans}
            </Text>
            <Button
              variant="secondary"
              label={k.addPlan}
              disabled={saving}
              onPress={() => setSheet({ k: 'plan' })}
            />
          </StandardCard>
        )}
        {plan && plan.setAside.length > 0 ? (
          <ListCard>
            {[...plan.setAside]
              .sort((a, b) => (a.date < b.date ? 1 : -1))
              .slice(0, 12)
              .map((e, i) => (
                <ListItem
                  key={e.id}
                  divider={i > 0}
                  title={k.setAsideTitle}
                  subtitle={showDate(e.date, locale)}
                  amount={fmt(e.amount, cur)}
                />
              ))}
          </ListCard>
        ) : null}
      </ScrollView>

      {sheet?.k === 'term' ? (
        <TermSheet
          initial={sheet.term}
          currency={cur}
          onClose={() => setSheet(null)}
          onSave={async (term) => {
            await commit((it) =>
              withTerms(
                it,
                sheet.term
                  ? // Paid or not is the newest copy's to say, not the sheet's.
                    it.terms.map((x) =>
                      x.id === term.id ? { ...term, paidOn: x.paidOn, txnId: x.txnId } : x,
                    )
                  : [...it.terms, term],
              ),
            );
            setSheet(null);
          }}
          onDelete={
            sheet.term && !sheet.term.paidOn
              ? async () => {
                  const gone = sheet.term?.id;
                  await commit((it) =>
                    withTerms(
                      it,
                      it.terms.filter((x) => x.id !== gone),
                    ),
                  );
                  setSheet(null);
                }
              : undefined
          }
        />
      ) : null}
      {sheet?.k === 'generate' ? (
        <GenerateSheet
          currency={cur}
          room={MAX_TERMS - item.terms.length}
          onClose={() => setSheet(null)}
          onSave={async (terms) => {
            await commit((it) => withTerms(it, [...it.terms, ...terms]));
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.k === 'pay' ? (
        <PaySheet
          title={[name, sheet.term.name].filter(Boolean).join(' · ')}
          currency={cur}
          initialAmount={sheet.term.amount}
          onClose={() => setSheet(null)}
          onSave={async (amount, date) => {
            await writes.payTerm(child, item.id, sheet.term.id, { amount, date, itemName: name });
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.k === 'plan' ? (
        <PlanSheet
          item={item}
          itemLabel={name}
          currency={cur}
          onClose={() => setSheet(null)}
          onSave={async (next) => {
            // Money logged meanwhile stays: the sheet's copy of it may be older than the item's.
            await commit((it) => ({
              ...it,
              plan: { ...next, setAside: it.plan?.setAside ?? next.setAside },
            }));
            setSheet(null);
          }}
          onRemove={
            plan
              ? async () => {
                  if (
                    !(await confirm({
                      title: k.removePlan,
                      body: k.removePlanBody,
                      confirmLabel: k.removePlan,
                      tone: 'danger',
                    }))
                  )
                    return;
                  await commit((it) => ({ ...it, plan: null }));
                  setSheet(null);
                }
              : undefined
          }
        />
      ) : null}
      {sheet?.k === 'setAside' && plan && status ? (
        <SetAsideSheet
          currency={cur}
          suggested={status.perPeriod}
          onClose={() => setSheet(null)}
          onSave={async (amount, date) => {
            const entry = { id: randomUUID(), date, amount };
            await commit((it) =>
              it.plan
                ? { ...it, plan: { ...it.plan, setAside: [...it.plan.setAside, entry] } }
                : it,
            );
            setSheet(null);
          }}
        />
      ) : null}
      <RenameSheet
        visible={sheet?.k === 'rename'}
        title={t.personal.editDetails}
        placeholder={k.itemNamePlaceholder}
        initial={name}
        onClose={() => setSheet(null)}
        onSave={(next) => {
          setSheet(null);
          void quick(() => commit((it) => ({ ...it, name: next })), 'kids.item.rename');
        }}
      />
      <OverflowMenu
        visible={menu}
        onClose={() => setMenu(false)}
        items={menuItems}
        anchor={menuAnchor.anchor}
      />
    </Screen>
  );
}

export default function KidItemScreen() {
  return (
    <PersonalGuard>
      <ItemBody />
    </PersonalGuard>
  );
}
