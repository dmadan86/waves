import { useEffect, useRef, useState } from 'react';
import { withScenicGroup } from '@/components/ScenicScope';
import { RestoreEmployees } from '@/components/company/RestoreEmployees';
import { SuspendedGate } from '@/components/company/SuspendedBanner';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Image,
  useWindowDimensions,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';

import {
  Button,
  Divider,
  Callout,
  Card,
  directionalIcon,
  EmptyState,
  iconSize,
  Row,
  Screen,
  Text,
  useTheme,
  useScreenClearance,
} from '@waves/ui';

import { ensureGroupJoinToken, groupJoinLink, resetGroupJoinToken } from '@/data/api';
import { offerNewInviteLink } from '@/lib/inviteLink';
import { requestPhonePrompt } from '@/lib/phonePrompt';
import { useDialog } from '@/lib/dialog';
import { requestDemoGate } from '@/demo/gateStore';
import { isDemoGroupId } from '@/demo/ids';
import { friendlyError } from '@/lib/errors';
import { useGroup } from '@/data/hooks';
import { router } from '@/lib/navigation';
import { useSync } from '@/sync';
import { displayName, groupLabel, isGhost, isViewer } from '@/data/types';
import { useAuth } from '@/lib/auth';
import { fill, plural, useStrings } from '@/i18n';
import { PlainHeader, RowTile, StandardCard } from '@/components/standard';
import { InviteQr } from '@/components/invite/InviteQr';
import { inviteTypeWordKey, TYPE_ICON } from '@/components/invite/inviteCardModel';
import {
  SHARED_CARD_HEIGHT,
  SHARED_CARD_WIDTH,
  SharedInviteCard,
} from '@/components/invite/SharedInviteCard';
import { shareInviteCard } from '@/lib/shareInviteCard';
import type { ShareTarget } from '../../../../modules/waves-share';
import { PersonAvatar } from '@/components/PersonAvatar';

const FRIENDS = require('../../../../assets/images/welcome-friends.webp') as number;

// Sizes that make the screen fit one phone (~800dp) with no scrolling: header
// ~50, illustration 72 (16 of it under the card), card ~350, share row ~95,
// button 48, trust line ~28 and the gaps between.
const ILLUSTRATION_HEIGHT = 72;
const QR_SIZE = 148;
// The shared picture is laid out at 360x540 dp and captured at 3x: 1080x1620 px.
const SHARED_CARD_SCALE = 3;
// Room kept at the end of the group row for the members pill that floats over it.
const PILL_RESERVE = 112;

/**
 * The group's durable join link, as an invitation rather than a naked code.
 *
 * The link is one stable, re-showable token per group — the same one every open
 * and on every device — so the QR paints straight from the mirror with no server
 * round-trip once it exists. The first time a group is ever shared, the token is
 * minted on open (a brief spinner).
 *
 * The screen is built around one card, because that is what a person is really
 * handing over: the group's name, who is already in it, and the code, together.
 * A QR alone says "scan this" and nothing about what is on the other side —
 * whoever is holding out the phone then has to say it out loud. The card says
 * it; the shared image says the same in a portrait of its own, drawn
 * off-screen (`SharedInviteCard`).
 *
 * Below it, the three ways to send a link are peers on one row, and copying
 * lives on the link itself rather than pretending to be a fourth channel: it is
 * the same link by a different road, and it belongs where the link is. Rotating
 * the token (an admin's lever against a link that has spread too far) is not
 * reachable from here.
 */
function InviteScreenInner() {
  const theme = useTheme();
  const illustrationWidth = useWindowDimensions().width - theme.spacing.xl * 2;
  const clearance = useScreenClearance();
  const { t, locale } = useStrings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';

  const { group, members, everyone } = useGroup(groupId);
  const { profile } = useAuth();
  const { flush } = useSync();
  const { confirm } = useDialog();

  // The token from the mirror is authoritative; `ensured` is the value ensure/
  // reset just returned, held so the QR appears the instant the RPC replies
  // rather than waiting for the next pull to carry the group row back.
  const [ensured, setEnsured] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // The off-screen picture that "Share invite" captures; never seen on screen.
  const sharedCardRef = useRef<View | null>(null);

  const joinToken = group.data?.join_token ?? ensured;
  const link = joinToken ? groupJoinLink(joinToken) : null;

  const ensure = async (): Promise<void> => {
    // The demo trip has no row on the server for a join link to point at —
    // inviting into it would be a real invite into a group that does not
    // exist. Same sheet every other blocked demo write shows.
    if (isDemoGroupId(groupId)) {
      requestDemoGate();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await ensureGroupJoinToken(groupId);
      setEnsured(token);
      void flush();
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'invite.ensure'));
    } finally {
      setBusy(false);
    }
  };

  // Make the link on open the first time a group is ever shared; if the mirror
  // already carries one, there is nothing to do and the QR is there immediately.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    if (group.isLoading || !group.data) return;
    started.current = true;
    // Already have a link from the mirror → nothing to do; the QR is showing.
    if (group.data.join_token) return;
    // The demo trip never gets a token at all — see `ensure()`.
    if (isDemoGroupId(groupId)) return;
    // Deferred a microtask so the state ensure() sets does not run synchronously
    // inside the effect (that cascades renders); the mint still starts at once.
    void Promise.resolve().then(() => ensure());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.isLoading, group.data, groupId]);

  const iAmAdmin = (members.data ?? []).some(
    (member) => isViewer(member, profile?.id) && member.role === 'admin' && !member.left_at,
  );
  const newLink = async (): Promise<void> => {
    if (!(await confirm({ title: t.people.newLinkConfirm, confirmLabel: t.people.newLink })))
      return;
    setBusy(true);
    setError(null);
    try {
      setEnsured(await resetGroupJoinToken(groupId));
      void flush();
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'invite.reset'));
    } finally {
      setBusy(false);
    }
  };

  const label = groupLabel(group.data, members.data ?? [], profile?.id);
  const isCompany = group.data?.type === 'company';
  const message = (isCompany ? t.people.companyShareMessage : t.people.shareMessage)
    .replace('{group}', label)
    .replace('{link}', link ?? '');

  // Who is already here, for the row of faces on the card. Ghosts are people
  // somebody typed in rather than people who arrived, so they are counted —
  // they are in the group — but the `ghost` styling says which is which.
  // "Scan this QR code to join the trip". Only types that read naturally after
  // "the" get their own word; couple/other fall back to the plain "group".
  const typeKey = group.data?.type;
  const typeWord = t.groupExport.types[inviteTypeWordKey(typeKey)].toLowerCase();

  const present = (members.data ?? []).filter((member) => !member.left_at);
  const faces = present.slice(0, 4);
  const overflow = present.length - faces.length;

  const share = async (): Promise<void> => {
    if (!link) return;
    await Share.share({ message });
  };

  /**
   * Send the complete invitation card, so the person on the other end sees the
   * group name and member context as well as the QR code. `fallback` is the
   * link-only path for when the card cannot be captured. The message and link
   * travel with it (WhatsApp caption, mail body) where the target allows.
   */
  const shareCard = async (
    fallback: () => Promise<void>,
    target: ShareTarget = 'any',
  ): Promise<void> => {
    if (!link) return;
    const outcome = await shareInviteCard({
      cardRef: sharedCardRef,
      width: SHARED_CARD_WIDTH * SHARED_CARD_SCALE,
      height: SHARED_CARD_HEIGHT * SHARED_CARD_SCALE,
      filename: 'waves-invite-card.png',
      dialogTitle: message,
      text: message,
      subject: t.people.emailSubject.replace('{group}', label),
      target,
      fallback,
    });
    if (outcome !== 'cancelled') requestPhonePrompt();
  };

  const openChannelLink = async (channel: 'whatsapp' | 'sms' | 'email'): Promise<void> => {
    const url =
      channel === 'whatsapp'
        ? `whatsapp://send?text=${encodeURIComponent(message)}`
        : channel === 'sms'
          ? `sms:${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(message)}`
          : `mailto:?subject=${encodeURIComponent(t.people.emailSubject.replace('{group}', label))}&body=${encodeURIComponent(message)}`;
    try {
      await Linking.openURL(url);
    } catch {
      // No WhatsApp scheme handler (not installed, or iOS not allow-listing it):
      // the web link opens the app if present or the web page if not.
      if (channel === 'whatsapp') {
        try {
          await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);
          return;
        } catch {
          // fall through to the system sheet
        }
      }
      await Share.share({ message });
    }
  };

  // WhatsApp and email send the card with the message; SMS is text only.
  const shareVia = async (channel: 'whatsapp' | 'sms' | 'email'): Promise<void> => {
    if (!link) return;
    if (channel === 'sms') {
      await openChannelLink(channel);
      requestPhonePrompt();
      return;
    }
    await shareCard(() => openChannelLink(channel), channel);
  };

  const copy = async (): Promise<void> => {
    if (!link) return;
    await Clipboard.setStringAsync(link);
    setCopied(true);
    requestPhonePrompt();
    setTimeout(() => setCopied(false), 2000);
  };

  if (!group.isLoading && !group.data)
    return (
      <Screen edges={[]}>
        <PlainHeader title={t.people.inviteTitle} />
        <EmptyState title={t.group.notFound} />
      </Screen>
    );

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={t.people.inviteTitle}
        subtitle={isCompany ? t.people.companyInviteSubtitle : t.people.inviteSubtitle}
      />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingTop: theme.spacing.xs,
          // Plus a little, so the closing line is not sitting on the
          // navigation bar. Everything is sized to fit one phone without
          // scrolling; the ScrollView is only the net for big text sizes.
          paddingBottom: clearance + theme.spacing.sm,
          gap: theme.spacing.sm,
        }}
        showsVerticalScrollIndicator={false}
      >
        {isCompany ? <RestoreEmployees groupId={groupId} /> : null}
        {link ? (
          <>
            {/* Friends above the card, cropped from the top so it is faces that
                show and the table is hidden by the card riding over it. Kept
                short on purpose: this screen has to fit one phone. */}
            <View style={{ height: ILLUSTRATION_HEIGHT, overflow: 'hidden' }}>
              {/* Sized in numbers, not '100%' + aspectRatio: inside the clipped
                  box Android laid that out far larger than the column, so all
                  that showed was the tops of two heads. */}
              <Image
                source={FRIENDS}
                accessible={false}
                resizeMode="contain"
                style={{ width: illustrationWidth, height: illustrationWidth * (614 / 1200) }}
              />
            </View>

            {/* The invitation. One object: whose group, who is in it, and the
                code to join, then the link under it. */}
            <StandardCard style={{ marginTop: -theme.spacing.lg }}>
              <View style={{ backgroundColor: theme.color.surface, gap: theme.spacing.sm }}>
                <Row style={{ gap: theme.spacing.md, paddingEnd: PILL_RESERVE }}>
                  <RowTile tint={theme.color.brandSoft}>
                    <Ionicons
                      name={TYPE_ICON[group.data?.type ?? ''] ?? 'people'}
                      size={iconSize.xl}
                      color={theme.color.brand}
                    />
                  </RowTile>
                  <View style={{ flex: 1 }}>
                    <Text variant="subheading" numberOfLines={1}>
                      {label}
                    </Text>
                    {present.length > 0 ? (
                      <Text variant="caption" tone="muted" numberOfLines={1}>
                        {plural(locale, present.length, t.people.inviteMembersHere)}
                      </Text>
                    ) : null}
                  </View>
                </Row>

                {faces.length > 0 ? (
                  // Overlapped with a negative *start* margin rather than a left
                  // one, so the stack falls the right way round in Arabic.
                  <Row>
                    {faces.map((member, index) => (
                      <View
                        key={member.id}
                        style={{
                          marginStart: index === 0 ? 0 : -8,
                          borderRadius: 999,
                          borderWidth: 2,
                          borderColor: theme.color.surface,
                        }}
                      >
                        <PersonAvatar
                          member={member}
                          name={displayName(member, profile?.id, null, t.misc.someone)}
                          ghost={isGhost(member)}
                          size={28}
                        />
                      </View>
                    ))}
                    {overflow > 0 ? (
                      <View
                        style={{
                          marginStart: -8,
                          width: 32,
                          height: 32,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderStyle: 'dashed',
                          borderColor: theme.color.brand,
                          backgroundColor: theme.color.brandSoft,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text variant="micro" style={{ color: theme.color.brand }}>
                          {`+${overflow}`}
                        </Text>
                      </View>
                    ) : null}
                  </Row>
                ) : null}

                <Divider />

                <InviteQr link={link} size={QR_SIZE} />

                <Text variant="caption" align="center">
                  {isCompany
                    ? t.people.companyScanToJoin
                    : fill(t.people.scanToJoinType, { type: typeWord })}
                </Text>
              </View>

              {/* Opens the members screen. Over the card's corner rather than in
                  the captured row, and pinned to the end so it mirrors in RTL. */}
              <Pressable
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="button"
                accessibilityLabel={plural(locale, present.length, t.people.inviteMembersPill)}
                onPress={() => router.push(`/group/${groupId}/members`)}
                style={({ pressed }) => ({
                  position: 'absolute',
                  top: theme.spacing.md,
                  end: theme.spacing.md,
                  minHeight: 36,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                  paddingHorizontal: theme.spacing.sm,
                  borderRadius: 999,
                  backgroundColor: theme.color.brandSoft,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Ionicons name="people" size={iconSize.md} color={theme.color.brand} />
                <Text variant="caption" style={{ color: theme.color.brand }} numberOfLines={1}>
                  {plural(locale, present.length, t.people.inviteMembersPill)}
                </Text>
                <Ionicons
                  name={directionalIcon('chevron-forward')}
                  size={iconSize.sm}
                  color={theme.color.brand}
                />
              </Pressable>

              {/* The link, with copying on it rather than beside it. Copy used to
                  be a fifth circle on the channel row, which put the act of
                  taking the link somewhere other than the link itself. */}
              <Row
                style={{
                  gap: theme.spacing.sm,
                  marginTop: theme.spacing.sm,
                  paddingStart: theme.spacing.md,
                  paddingVertical: theme.spacing.xs,
                  paddingEnd: theme.spacing.xs,
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.color.surfaceMuted,
                }}
              >
                <Ionicons name="link" size={iconSize.md} color={theme.color.brand} />
                <Text
                  variant="caption"
                  style={{ flex: 1 }}
                  numberOfLines={1}
                  // The token is the end of the URL and the only part that
                  // differs between groups, so it is the half worth keeping.
                  //
                  // Not `selectable`: Android renders selectable text through a
                  // path that ignores `numberOfLines`, so the URL wrapped and
                  // the second line was clipped by the card. Copy is a tap
                  // away, which is the better way to take a link anyway.
                  ellipsizeMode="middle"
                >
                  {link}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={copied ? t.misc.copied : t.people.copyLink}
                  onPress={() => void copy()}
                  hitSlop={8}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.xs,
                    paddingHorizontal: theme.spacing.md,
                    paddingVertical: theme.spacing.sm,
                    borderRadius: 999,
                    backgroundColor: theme.color.brandSoft,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Ionicons
                    name={copied ? 'checkmark' : 'copy-outline'}
                    size={iconSize.sm}
                    color={theme.color.brand}
                  />
                  <Text variant="caption" style={{ color: theme.color.brand }}>
                    {copied ? t.misc.copied : t.people.copyLink}
                  </Text>
                </Pressable>
              </Row>
            </StandardCard>

            {/* "Share via": the quick roads. Each one opens an app with the link
                already written; a named channel beats the OS sheet when you
                already know where this person lives. */}
            <Row style={{ gap: theme.spacing.md, marginTop: theme.spacing.xs }}>
              <View
                style={{
                  flex: 1,
                  height: StyleSheet.hairlineWidth,
                  backgroundColor: theme.color.border,
                }}
              />
              <Text variant="caption" tone="muted">
                {t.people.shareVia}
              </Text>
              <View
                style={{
                  flex: 1,
                  height: StyleSheet.hairlineWidth,
                  backgroundColor: theme.color.border,
                }}
              />
            </Row>
            <Row style={{ gap: theme.spacing.md }}>
              {(
                [
                  { channel: 'whatsapp', label: t.people.whatsapp, icon: 'logo-whatsapp' },
                  { channel: 'sms', label: t.extras.sms, icon: 'chatbubble' },
                  { channel: 'email', label: t.extras.email, icon: 'mail' },
                ] as const
              ).map((option) => (
                <Pressable
                  key={option.channel}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  onPress={() => void shareVia(option.channel)}
                  style={({ pressed }) => ({
                    flex: 1,
                    alignItems: 'center',
                    gap: 2,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  {/* An explicit square. `width: '100%'` with `aspectRatio`
                      resolved against the column and came out a tall oval on a
                      real screen; a circle is one number, not a proportion. */}
                  <RowTile tint={theme.color.brand}>
                    <Ionicons name={option.icon} size={iconSize.xl} color={theme.color.onBrand} />
                  </RowTile>
                  <Text variant="caption" tone="muted" align="center" numberOfLines={1}>
                    {option.label}
                  </Text>
                </Pressable>
              ))}
              {/* The picture and the OS sheet: same row, one place to share. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.people.shareMore}
                onPress={() => void shareCard(share)}
                style={({ pressed }) => ({
                  flex: 1,
                  alignItems: 'center',
                  gap: 2,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <RowTile tint={theme.color.brand}>
                  <Ionicons name="share-social" size={iconSize.xl} color={theme.color.onBrand} />
                </RowTile>
                <Text variant="caption" tone="muted" align="center" numberOfLines={1}>
                  {t.people.shareMore}
                </Text>
              </Pressable>
            </Row>

            {/* Everything else the phone can do with an invitation, and the one
                path that sends the code as a picture. */}
            {offerNewInviteLink(everyone.data ?? [], iAmAdmin) ? (
              // Said up front: the old link is refused on purpose for someone who was removed.
              <Callout tone="info">
                {isCompany ? t.people.companyRemovedHint : t.people.removedHint}
              </Callout>
            ) : null}

            {/* Said once, at the bottom, naming the group it lets people into —
                a warning is only useful if it says what is being opened. */}
            <Text variant="micro" tone="muted" align="center" numberOfLines={2}>
              {fill(t.people.inviteTrust, { group: label })}
            </Text>
            {offerNewInviteLink(everyone.data ?? [], iAmAdmin) ? (
              <Button
                label={t.people.newLink}
                variant="secondary"
                fullWidth
                disabled={busy}
                onPress={() => void newLink()}
              />
            ) : null}
          </>
        ) : error ? (
          // Minting failed — a retry, not a first step.
          <Button
            label={t.people.createLink}
            size="lg"
            fullWidth
            disabled={busy}
            onPress={() => void ensure()}
          />
        ) : isDemoGroupId(groupId) ? (
          // The demo trip never gets a link (see `ensure()`), so without this it
          // sat on "Loading…" forever. Say what it is, and offer the real thing.
          <EmptyState
            title={t.demo.gateTitle}
            body={t.demo.gateBody}
            action={
              <Button label={t.demo.gateCreateGroup} onPress={() => router.push('/new-group')} />
            }
          />
        ) : (
          // First-ever share (or still loading): the durable link is being made.
          // Hold the card's place so the screen reads as "your code is coming".
          <Card
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: theme.spacing.xxxl,
              gap: theme.spacing.md,
            }}
          >
            <ActivityIndicator color={theme.color.brand} />
            <Text variant="caption" tone="muted">
              {t.common.loading}
            </Text>
          </Card>
        )}

        {error ? <Callout tone="negative">{error}</Callout> : null}
      </ScrollView>

      {/* The picture "Share invite" sends, laid out far off to the side so it
          is never seen. Not `opacity: 0` or hidden: a view that is not painted
          captures blank. `collapsable={false}` keeps the native view that
          `captureRef` needs. */}
      {link ? (
        <View
          ref={sharedCardRef}
          collapsable={false}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', left: -10000, top: 0 }}
        >
          <SharedInviteCard
            groupType={group.data?.type}
            groupName={label}
            peopleLine={
              present.length > 0 ? plural(locale, present.length, t.people.inviteMembersHere) : null
            }
            faces={faces.map((member) => ({
              id: member.id,
              name: displayName(member, profile?.id, null, t.misc.someone),
              ghost: isGhost(member),
            }))}
            link={link}
            subtitle={
              isCompany
                ? t.people.companyCardScanSubtitle
                : fill(t.people.cardScanSubtitle, { type: typeWord })
            }
            strings={{
              scanTitle: t.people.cardScanTitle,
              or: t.people.cardOr,
              joinLink: t.people.cardJoinLink,
              copy: t.people.cardCopy,
              noApp: t.people.cardNoApp,
              joinFast: t.people.cardJoinFast,
              startSplitting: isCompany ? t.people.companyCardStart : t.people.cardStartSplitting,
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}

function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SuspendedGate groupId={id ?? ''}>
      <InviteScreenInner />
    </SuspendedGate>
  );
}

export default withScenicGroup(InviteScreen);
