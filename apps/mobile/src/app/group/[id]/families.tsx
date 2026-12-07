/**
 * Families inside a group: who travels and settles together.
 *
 * One card per family with its people, then everyone on their own; a round +
 * at the top starts a new family. Every change is a tap and a small sheet or a choice
 * dialog on this screen — nothing jumps elsewhere. Only an admin may change
 * the families (the server refuses anyone else); everybody can read them.
 *
 * The whole map is one `group.update` write (`groups.units`), so each change
 * is optimistic on this phone and lands on everybody else's with the next
 * sync. The ledger is untouched: a family is a lens over per-person balances.
 */

import { OverflowMenu } from '@/components/OverflowMenu';
import { useRowAnchors } from '@/lib/useOverflowAnchor';
import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { Pressable, ScrollView, Share, TextInput, View } from 'react-native';

import {
  exportMemberName,
  familyStatement,
  formatFamilyStatement,
  headOf,
  type GroupUnits,
  fallbackCurrency,
} from '@waves/core';
import {
  Button,
  Callout,
  directionalIcon,
  EmptyState,
  IconButton,
  iconSize,
  Row,
  Screen,
  Sheet,
  Text,
  useTheme,
} from '@waves/ui';

import { withScenicGroup } from '@/components/ScenicScope';
import { EditTextSheet } from '@/components/EditTextSheet';
import { PersonAvatar } from '@/components/PersonAvatar';
import {
  LIST_TILE,
  ListCard,
  ListItem,
  RowTile,
  ScenicBody,
  ScenicHeader,
  SectionHeader,
} from '@/components/standard';
import { useBlockedUsers } from '@/data/blocked';
import { toLedgerSnapshots, toSettlementSnapshots, useGroup, useUpdateGroup } from '@/data/hooks';
import { displayName, isGhost, isViewer, type MemberRow } from '@/data/types';
import { fill, plural, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { useSync } from '@/sync/provider';
import { createFamily, familyOf, familyRows, placeMember, withFamily } from '@/lib/families';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

function FamiliesScreen() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const viewerId = useViewerId();
  const { blockedIds } = useBlockedUsers();
  const { choose, confirm } = useDialog();
  // The two sheets: a family's menu, and "add to a family" for one person on their own.
  const [menuFamily, setMenuFamily] = useState<string | null>(null);
  const anchors = useRowAnchors<string>();
  const [adding, setAdding] = useState<{ member: MemberRow; pick: string | null } | null>(null);

  const { group, members, expenses, settlements } = useGroup(groupId);
  const updateGroup = useUpdateGroup(groupId);
  const { rejected, flush, discard } = useSync();
  const units = group.data?.units ?? null;
  const people = members.data ?? [];
  const isAdmin = people.some((member) => isViewer(member, viewerId) && member.role === 'admin');
  const { families, onTheirOwn } = familyRows(units, people);

  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflicted, setConflicted] = useState(false);

  // Detect a UNITS_CONFLICT rejection for this group: another admin saved the
  // families while this admin's queued edit was waiting. Trigger a flush when
  // a new conflict appears so the mirror catches up to the latest map.
  const conflictId =
    rejected.find(
      (r) => r.groupId === groupId && r.kind === 'group.update' && r.code === 'UNITS_CONFLICT',
    )?.clientMutationId ?? null;
  const flushedConflictRef = useRef<string | null>(null);
  useEffect(() => {
    if (conflictId !== null && conflictId !== flushedConflictRef.current) {
      flushedConflictRef.current = conflictId;
      // Latch the notice: discarding removes the rejection, and the user still
      // needs to know their edit was undone. Cleared by their next save.
      setConflicted(true);
      // Discard the rejected mutation so the group is not permanently blocked,
      // then flush to pull the server's latest families into the mirror.
      void discard(conflictId).then(() => flush());
    }
  }, [conflictId, flush, discard]);

  // The callout shows either the conflict notice or a save-error fallback.
  const error = conflicted ? t.families.changedElsewhere : saveError;
  // The name sheet: a new family started with one person from the "on their
  // own" list (a family is never empty), or a rename.
  const [naming, setNaming] = useState<{ familyId: string } | { withMember: string } | null>(null);
  // The pick-people sheet behind "+" when nobody is on their own: a name and
  // a tick per person, each shown with the family they would leave.
  const [picking, setPicking] = useState<{ name: string; picked: ReadonlySet<string> } | null>(
    null,
  );

  const nameOf = (member: MemberRow): string =>
    displayName(member, viewerId, blockedIds, t.misc.someone);

  const shareStatement = async (unitId: string): Promise<void> => {
    if (!group.data || !units) return;
    try {
      const descriptions = new Map(
        expenses.rows.map((expense) => [expense.id, expense.currentVersion?.description ?? '']),
      );
      const statement = familyStatement(
        {
          name: group.data.name ?? '',
          currency: group.data.default_currency ?? fallbackCurrency(),
        },
        units,
        unitId,
        toLedgerSnapshots(expenses.rows, group.data).map((expense) => ({
          ...expense,
          description: descriptions.get(expense.id) ?? '',
        })),
        toSettlementSnapshots(settlements.data ?? []),
        (memberId) => {
          const member = people.find((person) => person.id === memberId);
          return member
            ? member.profile_id && blockedIds.has(member.profile_id) && !isViewer(member, viewerId)
              ? t.misc.someone
              : exportMemberName(member, t.misc.someone)
            : t.misc.someone;
        },
      );
      await Share.share({ message: formatFamilyStatement(statement) });
    } catch (caught) {
      setSaveError(friendlyError(caught, t.families.couldNotShare, 'families'));
    }
  };

  const save = (next: GroupUnits | null): void => {
    setSaveError(null);
    setConflicted(false);
    // Send the units map the screen is currently showing (mirror/optimistic
    // value) as `baseUnits`. The server compares this to the DB value by
    // content, not by seq, so an unrelated rename by another admin does not
    // block a families edit, and consecutive local edits chain correctly
    // because each base is the previous optimistic result.
    const baseUnits = units;
    updateGroup.mutate(
      { units: next, baseUnits },
      {
        onError: (caught) =>
          setSaveError(friendlyError(caught, t.families.couldNotSave, 'families')),
      },
    );
  };

  const saveName = (name: string): void => {
    const trimmed = name.trim();
    if (naming && trimmed) {
      if ('familyId' in naming) {
        const unit = units?.[naming.familyId];
        if (unit) save(withFamily(units, naming.familyId, { ...unit, name: trimmed }));
      } else {
        save(withFamily(units, randomUUID(), { name: trimmed, members: [naming.withMember] }));
      }
    }
    setNaming(null);
  };

  const deleteFamily = async (familyId: string): Promise<void> => {
    const ok = await confirm({
      title: t.families.deleteFamily,
      body: t.families.deleteBody,
      confirmLabel: t.common.delete,
      tone: 'danger',
    });
    if (ok) save(withFamily(units, familyId, null));
  };

  /** What to do with somebody who is in a family: make them its head, move them, take them out. */
  const memberMenu = async (member: MemberRow, familyId: string): Promise<void> => {
    const unit = units?.[familyId];
    if (!unit || !isAdmin) return;
    const others = families.filter((family) => family.id !== familyId);
    const picked = await choose({
      title: nameOf(member),
      options: [
        {
          id: 'child',
          label:
            unit.weights?.[member.id] === 0.5 ? t.families.countsAsAdult : t.families.countsAsChild,
        },
        ...(headOf(unit) === member.id ? [] : [{ id: 'head', label: t.families.makeHead }]),
        ...others.map((family) => ({
          id: `move:${family.id}`,
          label: fill(t.families.moveTo, { name: family.unit.name }),
        })),
        { id: 'remove', label: t.families.removeFromFamily },
      ],
    });
    if (picked === 'child') {
      const weights = { ...unit.weights };
      if (weights[member.id] === 0.5) delete weights[member.id];
      else weights[member.id] = 0.5;
      save(withFamily(units, familyId, { ...unit, weights }));
    } else if (picked === 'head') save(withFamily(units, familyId, { ...unit, head: member.id }));
    else if (picked === 'remove') save(placeMember(units, member.id, null));
    else if (picked?.startsWith('move:')) save(placeMember(units, member.id, picked.slice(5)));
  };

  const avatar = (member: MemberRow) => (
    <PersonAvatar
      member={member}
      name={displayName(member)}
      ghost={isGhost(member)}
      size={LIST_TILE}
    />
  );

  const familyTile = (size: number) => (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.color.brandSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name="people" size={size * 0.5} color={theme.color.brand} />
    </View>
  );

  const closeX = (onPress: () => void) => (
    <IconButton label={t.common.close} onPress={onPress}>
      <Ionicons name="close" size={iconSize.md} color={theme.color.text} />
    </IconButton>
  );

  const menu = families.find((family) => family.id === menuFamily) ?? null;
  const headName = (family: (typeof families)[number]): string => {
    const head = family.members.find((member) => member.id === headOf(family.unit));
    return head ? nameOf(head) : '';
  };

  return (
    <Screen edges={[]}>
      <StatusScrollView
        contentContainerStyle={{ paddingBottom: clearance }}
        showsVerticalScrollIndicator={false}
      >
        <ScenicHeader
          title={t.families.title}
          subtitle={t.families.subtitle}
          action={
            // A family is never empty: a new one starts with the first person
            // on their own, or — when everyone is already placed — with the
            // people the admin picks out of their families.
            isAdmin ? (
              <Pressable
                hitSlop={2}
                accessibilityRole="button"
                accessibilityLabel={t.families.newFamily}
                onPress={() =>
                  onTheirOwn[0]
                    ? setNaming({ withMember: onTheirOwn[0].id })
                    : setPicking({ name: '', picked: new Set() })
                }
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.buttonPrimary,
                }}
              >
                <Ionicons name="add" size={iconSize.lg} color={theme.color.onButtonPrimary} />
              </Pressable>
            ) : undefined
          }
        />
        <ScenicBody>
          {error ? <Callout tone="negative">{error}</Callout> : null}
          {!isAdmin ? (
            <Text variant="caption" tone="muted">
              {t.families.adminOnly}
            </Text>
          ) : null}

          {families.length === 0 ? (
            <EmptyState title={t.families.empty} body={t.families.emptyBody} />
          ) : null}
          {families.length > 0 ? (
            <SectionHeader
              title={t.families.title}
              trailing={
                <Text variant="caption" tone="muted">
                  {plural(locale, families.length, t.families.summary)}
                </Text>
              }
            />
          ) : null}
          {families.map((family) => (
            <ListCard key={family.id}>
              <ListItem
                leading={familyTile(LIST_TILE)}
                title={family.unit.name}
                subtitle={plural(locale, family.members.length, t.families.people)}
                trailing={
                  isAdmin ? (
                    <IconButton
                      label={`${t.group.more}: ${family.unit.name}`}
                      repeatable
                      buttonRef={anchors.ref(family.id)}
                      onPress={() => anchors.open(family.id, () => setMenuFamily(family.id))}
                    >
                      <Ionicons
                        name="ellipsis-horizontal"
                        size={iconSize.md}
                        color={theme.color.text}
                      />
                    </IconButton>
                  ) : undefined
                }
              />
              {family.members.map((member) => (
                <ListItem
                  key={member.id}
                  divider
                  leading={avatar(member)}
                  title={nameOf(member)}
                  subtitle={
                    [
                      headOf(family.unit) === member.id ? t.families.head : null,
                      family.unit.weights?.[member.id] === 0.5 ? t.families.countsAsChild : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
                  onPress={isAdmin ? () => void memberMenu(member, family.id) : undefined}
                />
              ))}
            </ListCard>
          ))}

          {onTheirOwn.length > 0 ? (
            <View style={{ gap: theme.spacing.md }}>
              <SectionHeader
                title={t.families.onTheirOwn}
                trailing={
                  <Text variant="caption" tone="muted">
                    {plural(locale, onTheirOwn.length, t.families.people)}
                  </Text>
                }
              />
              <ListCard>
                {onTheirOwn.map((member, index) => (
                  <ListItem
                    key={member.id}
                    leading={avatar(member)}
                    title={nameOf(member)}
                    divider={index > 0}
                    onPress={
                      isAdmin
                        ? () => setAdding({ member, pick: families[0]?.id ?? null })
                        : undefined
                    }
                  />
                ))}
              </ListCard>
            </View>
          ) : null}
        </ScenicBody>
      </StatusScrollView>

      <OverflowMenu
        visible={menu !== null}
        anchor={anchors.anchor}
        onClose={() => setMenuFamily(null)}
        items={
          menu
            ? [
                {
                  icon: 'share-outline',
                  label: t.families.shareStatement,
                  subtitle: t.families.shareStatementBody,
                  section: 'share',
                  onPress: () => {
                    if (
                      group.isLoading ||
                      members.isLoading ||
                      expenses.isLoading ||
                      settlements.isLoading
                    )
                      return;
                    void shareStatement(menu.id);
                  },
                },
                {
                  icon: 'pencil',
                  label: t.families.rename,
                  subtitle: t.families.renameBody,
                  section: 'edit',
                  onPress: () => setNaming({ familyId: menu.id }),
                },
                {
                  icon: 'trash-outline',
                  label: t.families.deleteFamily,
                  subtitle: t.families.deleteRowBody,
                  section: 'delete',
                  tone: 'danger',
                  onPress: () => void deleteFamily(menu.id),
                },
              ]
            : []
        }
      />

      <Sheet visible={adding !== null} onClose={() => setAdding(null)} closeLabel={t.common.close}>
        {adding ? (
          <View style={{ gap: theme.spacing.md }}>
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              {avatar(adding.member)}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="title" numberOfLines={1}>
                  {nameOf(adding.member)}
                </Text>
                <Text variant="caption" tone="muted">
                  {t.families.addToFamily}
                </Text>
              </View>
              {closeX(() => setAdding(null))}
            </Row>
            {families.map((family) => {
              const on = adding.pick === family.id;
              return (
                <Pressable
                  key={family.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => setAdding({ ...adding, pick: family.id })}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.md,
                    padding: theme.spacing.md,
                    borderRadius: theme.radius.lg,
                    borderWidth: 1.5,
                    borderColor: on ? theme.color.brand : 'transparent',
                    backgroundColor: on ? theme.color.brandSoft : theme.color.surfaceMuted,
                  }}
                >
                  {familyTile(44)}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontWeight: '700' }}>
                      {family.unit.name}
                    </Text>
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {fill(t.families.settlesWith, {
                        count: plural(locale, family.members.length, t.families.members),
                        name: headName(family),
                      })}
                    </Text>
                  </View>
                  <Ionicons
                    name={on ? 'checkmark-circle' : 'ellipse-outline'}
                    size={iconSize.xl}
                    color={on ? theme.color.brand : theme.color.border}
                  />
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const member = adding.member;
                setAdding(null);
                setNaming({ withMember: member.id });
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.md,
                padding: theme.spacing.md,
                borderRadius: theme.radius.lg,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: theme.color.brand,
              }}
            >
              <RowTile tint={theme.color.brandSoft}>
                <Ionicons name="add" size={iconSize.lg} color={theme.color.brand} />
              </RowTile>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontWeight: '700', color: theme.color.brand }}>
                  {t.families.newFamily}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {fill(t.families.newFamilyBody, { name: nameOf(adding.member) })}
                </Text>
              </View>
              <Ionicons
                name={directionalIcon('chevron-forward')}
                size={iconSize.sm}
                color={theme.color.brand}
              />
            </Pressable>
            <Button
              label={fill(t.families.addTo, {
                name: families.find((family) => family.id === adding.pick)?.unit.name ?? '',
              })}
              fullWidth
              disabled={adding.pick === null}
              onPress={() => {
                if (adding.pick) save(placeMember(units, adding.member.id, adding.pick));
                setAdding(null);
              }}
            />
            <Button
              label={t.common.cancel}
              variant="ghost"
              fullWidth
              onPress={() => setAdding(null)}
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet
        visible={picking !== null}
        onClose={() => setPicking(null)}
        closeLabel={t.common.close}
      >
        {picking ? (
          <View style={{ gap: theme.spacing.md }}>
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="title">{t.families.newFamily}</Text>
                <Text variant="caption" tone="muted">
                  {t.families.nameHint}
                </Text>
              </View>
              {closeX(() => setPicking(null))}
            </Row>
            <TextInput
              value={picking.name}
              onChangeText={(name) => setPicking({ ...picking, name })}
              autoCapitalize="words"
              autoCorrect={false}
              accessibilityLabel={t.families.newFamily}
              placeholder={t.families.namePlaceholder}
              placeholderTextColor={theme.color.textFaint}
              style={{
                borderWidth: 1,
                borderColor: theme.color.border,
                borderRadius: theme.radius.lg,
                paddingHorizontal: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
                fontSize: 16,
                color: theme.color.text,
                backgroundColor: theme.color.surface,
              }}
            />
            <Text variant="caption" tone="muted">
              {t.families.whoIsIn}
            </Text>
            <ListCard>
              {people.map((member, index) => {
                const on = picking.picked.has(member.id);
                return (
                  <ListItem
                    key={member.id}
                    leading={avatar(member)}
                    title={nameOf(member)}
                    subtitle={familyOf(units, member.id)?.name ?? t.families.onTheirOwn}
                    divider={index > 0}
                    onPress={() => {
                      const picked = new Set(picking.picked);
                      if (on) picked.delete(member.id);
                      else picked.add(member.id);
                      setPicking({ ...picking, picked });
                    }}
                    amount={
                      <Ionicons
                        name={on ? 'checkmark-circle' : 'ellipse-outline'}
                        size={iconSize.xl}
                        color={on ? theme.color.brand : theme.color.border}
                      />
                    }
                  />
                );
              })}
            </ListCard>
            <Button
              label={t.families.create}
              fullWidth
              disabled={picking.name.trim() === '' || picking.picked.size === 0}
              onPress={() => {
                save(
                  createFamily(units, randomUUID(), picking.name.trim(), [...picking.picked], {
                    creator: people.find((member) => isViewer(member, viewerId))?.id,
                    hasAccount: (id) =>
                      people.some((member) => member.id === id && !isGhost(member)),
                  }),
                );
                setPicking(null);
              }}
            />
            <Button
              label={t.common.cancel}
              variant="ghost"
              fullWidth
              onPress={() => setPicking(null)}
            />
          </View>
        ) : null}
      </Sheet>

      <EditTextSheet
        visible={naming !== null}
        title={naming && 'familyId' in naming ? t.families.rename : t.families.newFamily}
        hint={t.families.nameHint}
        value={naming && 'familyId' in naming ? (units?.[naming.familyId]?.name ?? '') : ''}
        placeholder={t.families.namePlaceholder}
        saving={updateGroup.isPending}
        onSave={saveName}
        onClose={() => setNaming(null)}
      />
    </Screen>
  );
}

export default withScenicGroup(FamiliesScreen);
