/**
 * One kid of a Family group (TDR A87): what the family spent "for" them this
 * month and in all, and the expenses tagged with them. Edit or remove from the
 * header, for the member who added them and the admins.
 *
 * A dependent is not a member, so there is no balance here, only spending.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { canManageDependent } from '@waves/core';
import { Card, EmptyState, iconSize, MoneyText, Row, Screen, Text, useTheme } from '@waves/ui';

import { DependentSheet } from '@/components/family/FamilySheets';
import { withScenicGroup } from '@/components/ScenicScope';
import { ListItem, PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import {
  useDependents,
  useDependentSpending,
  useExpenseDependentTags,
  useFamilyViewer,
  useRemoveDependent,
  useSaveDependent,
} from '@/data/familyDependents';
import { expenseTitle } from '@/data/expenseTitle';
import { useGroup } from '@/data/hooks';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { withRelationship } from '@/lib/familyPeople';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';

/** One currency's total per line; "Nothing spent yet" when empty. */
function Totals({
  label,
  totals,
  locale,
}: {
  label: string;
  totals: ReadonlyMap<string, bigint>;
  locale: string;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <View style={{ flex: 1, gap: theme.spacing.xs }}>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
      {totals.size === 0 ? (
        <Text variant="body" tone="muted">
          {t.familyPeople.nothingYet}
        </Text>
      ) : (
        [...totals].map(([currency, minor]) => (
          <MoneyText key={currency} amount={minor} currency={currency} locale={locale} />
        ))
      )}
    </View>
  );
}

function DependentScreen() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const p = t.familyPeople;
  const [collapseRef, collapse] = useCollapsingTitle();
  const clearance = useBottomClearance();
  const toast = useToast();
  const { confirm } = useDialog();
  const { id = '', dependentId = '' } = useLocalSearchParams<{
    id: string;
    dependentId: string;
  }>();
  const groupId = id;
  const { expenses } = useGroup(groupId);
  const dependents = useDependents(groupId);
  const tags = useExpenseDependentTags(groupId);
  const spending = useDependentSpending(groupId, dependentId);
  const viewer = useFamilyViewer(groupId);
  const save = useSaveDependent(groupId);
  const remove = useRemoveDependent(groupId);
  const [editing, setEditing] = useState(false);

  const kid = dependents.find((d) => d.id === dependentId) ?? null;
  const tagged = useMemo(
    () =>
      (expenses.data ?? [])
        .filter((e) => !e.deleted_at && e.currentVersion && tags.get(e.id) === dependentId)
        .sort((a, b) =>
          (b.currentVersion?.expense_date ?? '').localeCompare(
            a.currentVersion?.expense_date ?? '',
          ),
        ),
    [expenses.data, tags, dependentId],
  );

  if (!kid) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={p.dependentsTitle} />
        <EmptyState title={p.dependentGone} />
      </Screen>
    );
  }

  const canManage = canManageDependent({
    viewerMemberId: viewer.meId,
    viewerIsAdmin: viewer.isAdmin,
    createdBy: kid.createdBy,
  });

  const askRemove = async (): Promise<void> => {
    const ok = await confirm({
      title: fill(p.removeTitle, { name: kid.name }),
      body: p.removeBody,
      confirmLabel: p.remove,
      tone: 'danger',
    });
    if (!ok) return;
    remove.mutate(kid.id, {
      onSuccess: () => {
        setEditing(false);
        router.back();
      },
      onError: (caught) =>
        toast.show(friendlyError(caught, t.couldNotSave, 'family.kidRemove'), 'negative'),
    });
  };

  const header = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.md }}>
      <LargeTitle
        collapse={collapse}
        title={kid.name}
        subtitle={withRelationship(
          kid.birthYear !== null ? fill(p.bornIn, { year: String(kid.birthYear) }) : undefined,
          kid.relationship,
          p,
        )}
      />
      <Card style={{ gap: theme.spacing.md }}>
        <Row style={{ gap: theme.spacing.lg, alignItems: 'flex-start' }}>
          <Totals label={p.thisMonth} totals={spending.thisMonth} locale={locale} />
          <Totals label={p.allTime} totals={spending.allTime} locale={locale} />
        </Row>
      </Card>
      <Text variant="subheading" accessibilityRole="header">
        {fill(p.taggedTitle, { name: kid.name })}
      </Text>
      {tagged.length === 0 ? (
        <Text variant="caption" tone="muted">
          {p.noTagged}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={kid.name}
        subtitle={withRelationship(
          kid.birthYear !== null ? fill(p.bornIn, { year: String(kid.birthYear) }) : undefined,
          kid.relationship,
          p,
        )}
        trailing={
          canManage ? (
            <Ionicons
              name="create-outline"
              size={iconSize.lg}
              color={theme.color.brand}
              accessibilityRole="button"
              accessibilityLabel={fill(p.editDependentTitle, { name: kid.name })}
              onPress={() => setEditing(true)}
              suppressHighlighting
            />
          ) : undefined
        }
        collapse={collapse}
      />
      <FlashList
        ref={collapseRef}
        data={tagged}
        keyExtractor={(item) => item.id}
        extraData={`${locale}|${theme.scheme}`}
        drawDistance={1500}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.md,
          paddingBottom: clearance,
        }}
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => {
          const version = item.currentVersion!;
          return (
            <ListItem
              position={
                tagged.length === 1
                  ? 'only'
                  : index === 0
                    ? 'first'
                    : index === tagged.length - 1
                      ? 'last'
                      : 'middle'
              }
              title={expenseTitle(version.description, version.category, t, version.category_meta)}
              subtitle={version.expense_date}
              amount={
                <MoneyText
                  amount={BigInt(version.amount)}
                  currency={version.currency}
                  locale={locale}
                />
              }
              onPress={() => router.push(`/group/${groupId}/expense/${item.id}`)}
              chevron
            />
          );
        }}
      />

      <DependentSheet
        visible={editing}
        dependent={kid}
        saving={save.isPending}
        onSave={(value) =>
          save.mutate(
            { ...value, id: kid.id },
            {
              onSuccess: () => setEditing(false),
              onError: (caught) =>
                toast.show(friendlyError(caught, t.couldNotSave, 'family.kid'), 'negative'),
            },
          )
        }
        onRemove={canManage ? () => void askRemove() : undefined}
        onClose={() => setEditing(false)}
      />
    </Screen>
  );
}

export default withScenicGroup(DependentScreen);
