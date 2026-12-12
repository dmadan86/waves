import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import {
  ACTION_TARGET,
  escalatedTo,
  escalationLevel,
  isTicketOpen,
  ticketNumber,
  TICKET_WINDOW_MS,
  type TicketAction,
  type TicketEvent,
} from '@waves/core';
import { Button, directionalIcon, Screen, Text, useTheme } from '@waves/ui';

import { companyInk } from '@/components/company/ink';
import {
  canReassign,
  dueTile,
  tileSpanText,
  viewerActions,
} from '@/components/company/tickets/detailLogic';
import { PriorityChip, StatusPill, useTicketText } from '@/components/company/tickets/parts';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import { PersonAvatar } from '@/components/PersonAvatar';
import {
  EmptyCard,
  ListRow,
  PlainHeader,
  SegmentedPills,
  StandardCard,
} from '@/components/standard';
import { useCompanyClients } from '@/data/companyClients';
import { useCompanySuspended } from '@/data/companyEntries';
import {
  ticketInput,
  ticketEscalation,
  useAddTicketComment,
  useCompanyTickets,
  useNow,
  useRemoveTicket,
  useSetTicket,
  useTicketStatus,
} from '@/data/companyTickets';
import { displayName } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { whatsappUrl } from '@/lib/companyClients';
import { useDialog } from '@/lib/dialog';
import { router, useGoBack } from '@/lib/navigation';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

interface Entry {
  readonly key: string;
  readonly at: string;
  readonly title: string;
  readonly sub?: string;
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly comment?: true;
}

export function TicketDetail({ groupId, ticketId }: { groupId: string; ticketId: string }) {
  const goBack = useGoBack(`/group/${groupId}`);
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.companyTickets;
  const clearance = useBottomClearance();
  const { confirm, choose } = useDialog();
  const view = useCompanyTickets(groupId);
  const clients = useCompanyClients(groupId);
  const suspended = useCompanySuspended(groupId);
  const text = useTicketText();
  const ink = companyInk(theme);
  const now = useNow();
  const setTicket = useSetTicket(groupId);
  const setStatus = useTicketStatus(groupId);
  const addComment = useAddTicketComment(groupId);
  const removeTicket = useRemoveTicket(groupId);
  const [menu, setMenu] = useState(false);
  // Destructured so the anchor rectangle is a plain value, not read off a ref object.
  const { ref: menuAnchorRef, anchor: menuAnchorRect, open: menuAnchorOpen } = useOverflowAnchor();
  const [comment, setComment] = useState('');
  const [resolving, setResolving] = useState(false);
  const [tab, setTab] = useState<'timeline' | 'comments' | 'details'>('timeline');
  const [note, setNote] = useState('');
  const tk = view.tickets.find((x) => x.id === ticketId);
  const canWrite = !!tk && view.canAdd && !suspended;
  const name = (id: string | null) => view.memberName(id) || s.someone;

  const reassign = async () => {
    if (!tk) return;
    const id = await choose({
      title: s.assignTo,
      options: view.people
        .filter((m) => m.id !== tk.assigneeMemberId)
        .map((m) => ({ id: m.id, label: m.id === view.myMemberId ? s.you : displayName(m) })),
    });
    if (id) setTicket.mutate({ ...ticketInput(tk), assigneeMemberId: id });
  };
  const act = (a: TicketAction) => {
    if (!tk) return;
    if (a === 'resolve') setResolving(true);
    else setStatus.mutate({ ticketId: tk.id, status: ACTION_TARGET[a] });
  };
  const resolve = () => {
    if (!tk || !note.trim()) return;
    setStatus.mutate({ ticketId: tk.id, status: 'resolved', note });
    setResolving(false);
    setNote('');
  };

  const items: OverflowMenuItem[] = tk
    ? [
        ...(canWrite
          ? [
              {
                icon: 'pencil-outline' as const,
                label: s.edit,
                route: `/group/${groupId}/company-ticket-add?ticketId=${tk.id}` as const,
              },
            ]
          : []),
        ...(canWrite && view.canRemove
          ? [
              {
                icon: 'trash-outline' as const,
                label: s.remove,
                tone: 'danger' as const,
                onPress: () => {
                  void confirm({
                    title: s.removeConfirm,
                    confirmLabel: s.remove,
                    tone: 'danger',
                  }).then((yes) => {
                    if (yes) removeTicket.mutate(tk.id, { onSuccess: goBack });
                  });
                },
              },
            ]
          : []),
      ]
    : [];

  const stamp = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? ''
      : `${dateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(d)} ${dateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(d)}`;
  };
  const describe = (e: TicketEvent): Entry => {
    const base = { key: e.id, at: e.createdAt };
    if (e.kind === 'comment')
      return {
        ...base,
        title: name(e.createdBy),
        sub: e.body ?? '',
        icon: 'chatbubble-outline',
        comment: true,
      };
    const by = fill(s.evBy, { name: name(e.createdBy) });
    if (e.kind === 'created')
      return {
        ...base,
        title: fill(s.evCreated, { name: name(e.memberId) }),
        sub: by,
        icon: 'sparkles-outline',
      };
    if (e.kind === 'assigned')
      return {
        ...base,
        title: fill(s.evAssigned, { name: name(e.memberId) }),
        sub: by,
        icon: 'swap-horizontal-outline',
      };
    const st = e.toStatus;
    return {
      ...base,
      title:
        st === 'in_progress'
          ? s.evStarted
          : st === 'resolved'
            ? s.stResolved
            : st === 'closed'
              ? s.stClosed
              : s.evReopened,
      sub: [e.body ? fill(s.solved, { note: e.body }) : null, by].filter(Boolean).join('\n'),
      icon: st === 'resolved' || st === 'closed' ? 'checkmark-circle-outline' : 'play-outline',
    };
  };
  // Escalations are not stored: they follow from the due time, so they are worked out here.
  const escalations: Entry[] = [];
  if (tk && isTicketOpen(tk)) {
    const level = escalationLevel(tk, now);
    const due = new Date(tk.dueAt).getTime();
    for (const l of [1, 2] as const)
      if (level >= l)
        escalations.push({
          key: `esc${l}`,
          at: new Date(due + (l - 1) * TICKET_WINDOW_MS[tk.priority]).toISOString(),
          title: fill(s.evEscalated, {
            name: name(escalatedTo(l, tk.assigneeMemberId, view.hierarchy)) || s.owner,
          }),
          icon: 'trending-up-outline',
        });
  }
  const timeline: Entry[] = tk
    ? [...view.events.filter((e) => e.ticketId === tk.id).map(describe), ...escalations].sort(
        (a, b) => b.at.localeCompare(a.at),
      )
    : [];
  const tile = tk ? dueTile(tk, now) : null;
  const esc = tk && isTicketOpen(tk) ? ticketEscalation(view, tk, now) : null;
  const comments = timeline.filter((e) => e.comment);
  const events = timeline.filter((e) => !e.comment);
  const round = {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: theme.color.surface,
  };
  const client = tk?.clientId ? clients.clients.find((c) => c.id === tk.clientId) : undefined;
  const actions = tk ? viewerActions(tk.status, canWrite) : [];
  const actionLook = {
    start: [s.actStart, 'play-outline'],
    resolve: [s.actResolve, 'checkmark-circle-outline'],
    reopen: [s.actReopen, 'refresh-outline'],
    close: [s.actClose, 'close-circle-outline'],
  } as const;
  const tileBox = (bg: string) => ({
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.sm,
    padding: theme.spacing.md,
    borderRadius: theme.radius.lg,
    backgroundColor: bg,
  });
  const dueDate = tk ? new Date(tk.dueAt) : null;
  const dateText = (iso: string | undefined) => {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? stamp(iso!) : '';
  };
  const detailRows: [string, string][] = tk
    ? (
        [
          [s.priority, text.priority(tk.priority)],
          [
            s.assignedTo,
            tk.assigneeMemberId === view.myMemberId ? s.you : name(tk.assigneeMemberId),
          ],
          [s.dueOn, dueDate && !Number.isNaN(dueDate.getTime()) ? stamp(tk.dueAt) : ''],
          [s.createdOn, dateText(tk.createdAt)],
        ] as [string, string][]
      ).filter(([, v]) => v)
    : [];
  const list = (rows: Entry[]) =>
    rows.length === 0 ? (
      <EmptyCard icon="chatbubble-outline" title={s.emptyList} />
    ) : (
      <StandardCard style={{ paddingVertical: theme.spacing.xs }}>
        {rows.map((e, index) => (
          <ListRow
            key={e.key}
            title={e.title}
            subtitle={e.sub}
            subtitleLines={4}
            leading={
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: theme.radius.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: ink.blueSoft,
                }}
              >
                <Ionicons name={e.icon} size={18} color={ink.blue} />
              </View>
            }
            trailing={
              <Text variant="caption" tone="muted">
                {stamp(e.at)}
              </Text>
            }
            divider={index < rows.length - 1}
          />
        ))}
      </StandardCard>
    );
  const gutter = theme.spacing.lg;
  return (
    <Screen edges={[]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <PlainHeader
          title={tk ? (tk.number > 0 ? ticketNumber(tk.number) : s.title) : s.title}
          trailing={
            items.length ? (
              <Pressable
                ref={menuAnchorRef}
                collapsable={false}
                accessibilityRole="button"
                accessibilityLabel={s.more}
                onPress={() => menuAnchorOpen(() => setMenu(true))}
                style={round}
              >
                <Ionicons name="ellipsis-vertical" size={20} color={theme.color.text} />
              </Pressable>
            ) : undefined
          }
        />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: gutter,
            gap: theme.spacing.md,
            paddingBottom: Math.max(theme.spacing.xl, clearance),
          }}
        >
          {tk ? (
            <>
              <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                <StatusPill status={tk.status} />
                <PriorityChip priority={tk.priority} />
              </View>
              {tk.clientName ? (
                <StandardCard
                  style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
                >
                  <PersonAvatar name={tk.clientName} size={48} />
                  <Pressable
                    accessibilityRole={client ? 'button' : 'text'}
                    disabled={!client}
                    onPress={() =>
                      router.push(`/group/${groupId}/company-client?clientId=${tk.clientId}`)
                    }
                    style={{ flex: 1, minWidth: 0 }}
                  >
                    <Text numberOfLines={1} style={{ fontWeight: '700' }}>
                      {tk.clientName}
                    </Text>
                    {tk.clientPhone ? (
                      <Text variant="caption" tone="muted">
                        {tk.clientPhone}
                      </Text>
                    ) : null}
                  </Pressable>
                  {tk.clientPhone ? (
                    <>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={s.call}
                        onPress={() => void Linking.openURL(`tel:${tk.clientPhone}`)}
                        style={round}
                      >
                        <Ionicons name="call-outline" size={20} color={ink.blue} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={s.whatsapp}
                        onPress={() => void Linking.openURL(whatsappUrl(tk.clientPhone!))}
                        style={round}
                      >
                        <Ionicons name="logo-whatsapp" size={20} color={ink.whatsapp} />
                      </Pressable>
                    </>
                  ) : null}
                </StandardCard>
              ) : null}
              <View style={{ gap: theme.spacing.xs }}>
                <Text style={{ fontWeight: '700', fontSize: 20 }}>{tk.title}</Text>
                {tk.details ? <Text tone="muted">{tk.details}</Text> : null}
                {tk.resolution ? (
                  <Text style={{ color: ink.green, fontWeight: '600' }}>
                    {fill(s.solved, { note: tk.resolution })}
                  </Text>
                ) : null}
              </View>
              {tile || esc?.level ? (
                <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                  {tile ? (
                    <View style={tileBox(tile.kind === 'overdue' ? ink.redSoft : ink.blueSoft)}>
                      <Ionicons
                        name="calendar-outline"
                        size={22}
                        color={tile.kind === 'overdue' ? ink.red : ink.blue}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text variant="caption" tone="muted">
                          {tile.kind === 'overdue' ? s.tileOverdue : s.tileDue}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontWeight: '700',
                            color: tile.kind === 'overdue' ? ink.textRed : ink.blue,
                          }}
                        >
                          {tileSpanText(tile.ms, locale, s.tileDays, text.span)}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                  {esc?.level ? (
                    <View style={tileBox(ink.violetSoft)}>
                      <Ionicons name="trending-up-outline" size={22} color={ink.violet} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text variant="caption" tone="muted">
                          {s.escalated}
                        </Text>
                        <Text numberOfLines={2} style={{ fontWeight: '700', color: ink.violet }}>
                          {esc.name || s.owner}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                <PersonAvatar name={name(tk.assigneeMemberId)} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="caption" tone="muted">
                    {s.assignedTo}
                  </Text>
                  <Text numberOfLines={1} style={{ fontWeight: '700' }}>
                    {tk.assigneeMemberId === view.myMemberId ? s.you : name(tk.assigneeMemberId)}
                  </Text>
                </View>
                {canReassign(canWrite, isTicketOpen(tk), view.people, tk.assigneeMemberId) ? (
                  <Button
                    label={s.reassign}
                    variant="secondary"
                    size="sm"
                    icon={<Ionicons name="swap-horizontal-outline" size={16} color={ink.blue} />}
                    onPress={() => void reassign()}
                  />
                ) : null}
              </View>
              {canWrite && resolving ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <Text variant="caption" style={{ fontWeight: '700' }}>
                    {s.resolveTitle}
                  </Text>
                  <TextInput
                    autoFocus
                    accessibilityLabel={s.resolvePh}
                    value={note}
                    onChangeText={setNote}
                    placeholder={s.resolvePh}
                    placeholderTextColor={theme.color.textMuted}
                    maxLength={500}
                    multiline
                    style={{
                      minHeight: 44,
                      color: theme.color.text,
                      fontSize: 15,
                      borderRadius: theme.radius.lg,
                      padding: theme.spacing.md,
                      backgroundColor: theme.color.surfaceMuted,
                    }}
                  />
                  <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        label={t.common.cancel}
                        variant="secondary"
                        fullWidth
                        onPress={() => {
                          setResolving(false);
                          setNote('');
                        }}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        label={s.actResolve}
                        variant="brand"
                        fullWidth
                        disabled={!note.trim()}
                        onPress={resolve}
                      />
                    </View>
                  </View>
                </View>
              ) : actions.length ? (
                <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                  {actions.map((a, i) => (
                    <View key={a} style={{ flex: 1 }}>
                      <Button
                        label={actionLook[a][0]}
                        variant={i === 0 ? 'brand' : 'secondary'}
                        fullWidth
                        icon={
                          <Ionicons
                            name={actionLook[a][1]}
                            size={18}
                            color={i === 0 ? theme.color.onBrand : ink.blue}
                          />
                        }
                        onPress={() => act(a)}
                      />
                    </View>
                  ))}
                </View>
              ) : null}
              <SegmentedPills
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'timeline', label: s.timeline },
                  { value: 'comments', label: fill(s.tabComments, { n: comments.length }) },
                  { value: 'details', label: s.tabDetails },
                ]}
                filled
              />
              {tab === 'timeline' ? list(events) : null}
              {tab === 'comments' ? list(comments) : null}
              {tab === 'details' ? (
                <StandardCard style={{ paddingVertical: theme.spacing.xs }}>
                  {detailRows.map(([k, v], index) => (
                    <ListRow
                      key={k}
                      title={k}
                      trailing={
                        <Text variant="caption" tone="muted">
                          {v}
                        </Text>
                      }
                      divider={index < detailRows.length - 1}
                    />
                  ))}
                </StandardCard>
              ) : null}
            </>
          ) : (
            <StandardCard>
              <Text tone="muted">{s.notFound}</Text>
            </StandardCard>
          )}
        </ScrollView>
        {tk && canWrite ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              marginHorizontal: gutter,
              marginBottom: clearance,
              paddingStart: theme.spacing.md,
              paddingEnd: theme.spacing.xs,
              borderRadius: theme.radius.lg,
              borderWidth: 1,
              borderColor: theme.color.border,
              backgroundColor: theme.color.surface,
            }}
          >
            <Ionicons name="chatbubble-outline" size={20} color={theme.color.textMuted} />
            <TextInput
              accessibilityLabel={s.commentPh}
              value={comment}
              onChangeText={setComment}
              placeholder={`${s.commentPh}…`}
              placeholderTextColor={theme.color.textMuted}
              maxLength={1000}
              style={{
                flex: 1,
                color: theme.color.text,
                fontSize: 15,
                minHeight: 48,
                textAlign: 'auto',
              }}
            />
            <Pressable
              hitSlop={2}
              accessibilityRole="button"
              accessibilityLabel={s.send}
              disabled={!comment.trim() || addComment.isPending}
              onPress={() => {
                const tabAtSend = tab;
                addComment.mutate(
                  { ticketId: tk.id, body: comment },
                  {
                    onSuccess: () => {
                      setComment('');
                      // Only follow the send if the user is still where they pressed it.
                      setTab((cur) => (cur === tabAtSend ? 'comments' : cur));
                    },
                  },
                );
              }}
              style={{
                width: 40,
                height: 40,
                borderRadius: theme.radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: ink.blueSoft,
                opacity: !comment.trim() || addComment.isPending ? 0.5 : 1,
              }}
            >
              <Ionicons name={directionalIcon('send-outline')} size={20} color={ink.blue} />
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <OverflowMenu
        visible={menu}
        onClose={() => setMenu(false)}
        items={items}
        anchor={menuAnchorRect}
      />
    </Screen>
  );
}
