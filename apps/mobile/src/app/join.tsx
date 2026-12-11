import { useEffect, useRef, useState, type ComponentProps } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import {
  Badge,
  Button,
  Callout,
  Card,
  directionalIcon,
  EmptyState,
  iconSize,
  Row,
  Screen,
  Text,
  useTheme,
} from '@waves/ui';

import {
  isAccountRequired,
  isLeftGroup,
  isVendorInviteForMember,
  isNotEmployedFailure,
  isRemovedFromGroup,
  JoinGate,
  joinGate,
  shouldAutoJoin,
} from '@waves/core';

import { fill, plural, useStrings } from '@/i18n';
import { friendlyError } from '@/lib/errors';

import { COMPANIES_ENABLED, COMPANIES_SOON_MESSAGE } from '@/lib/companiesEnabled';
import { acceptInvite, previewInvite, type InvitePreview } from '@/data/api';
import { likelyClaim } from '@/lib/duplicateMembersPure';
import { keys, useGroups } from '@/data/hooks';
import { useAuth } from '@/lib/auth';
import { nameForField, nameFromEmail } from '@/lib/firstRunFlow';
import { joinActions, routeForJoinAction, type JoinAction } from '@/lib/joinActions';
import { joinFailureKind, type JoinFailure } from '@/lib/joinFailure';
import { pendingInvite } from '@/lib/pendingInvite';
import { familyRefusalKind, hasVerifiedPhone, isFamilyType } from '@/lib/familyMembers';
import { expectGroup } from '@/lib/groupArrival';
import { useRememberSpace } from '@/lib/useSpaces';
import { requestPhonePrompt } from '@/lib/phonePrompt';
import { requestJoinPushPrompt } from '@/lib/pushPromptStore';
import { router, useGoBack } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { useSync } from '@/sync';
import { TranslucentBackButton } from '@/components/ContactPickerScene';
import { PersonAvatar } from '@/components/PersonAvatar';

/**
 * Landing screen for an invite link (ADR-006).
 *
 * The link shows a real preview of the group before asking for anything, and
 * the "is one of these you?" step is the ghost-claim flow: pick your name and
 * every expense already recorded against it becomes yours.
 */
export default function JoinScreen() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const toast = useToast();
  const remember = useRememberSpace();
  // `from` says how the link was opened. The scanner sends `scan`, because a
  // link that turns out to be dead has a different next step there: point the
  // camera at another code, rather than being shown the door to the app.
  // `resume` is set by the screen that brings a person back after signing up or
  // logging in: they already said they want to join, so it finishes by itself.
  const { token, from, resume, declined } = useLocalSearchParams<{
    token?: string;
    declined?: string;
    from?: string;
    resume?: string;
  }>();
  const { session, isGuest, profile, updateProfile } = useAuth();
  // Joining a shared group needs an account (ADR-006 amendment, 2026-10-11):
  // nothing on this screen joins as a guest.
  const gate = joinGate({ signedIn: Boolean(session), anonymous: isGuest });
  const autoJoinAttempted = useRef(false);
  const queryClient = useQueryClient();
  const { flush } = useSync();
  const goBack = useGoBack('/');
  const { width, height: windowHeight } = useWindowDimensions();
  const myGroups = useGroups();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  // A family or couple group, and this account has no verified number yet.
  const familyNeedsPhone =
    gate === JoinGate.Ready &&
    isFamilyType(preview?.group?.type) &&
    !hasVerifiedPhone(session?.user);
  // undefined = not chosen yet: then the placeholder whose name best fits the joiner's own is
  // the default. Only a default: the claim still needs an admin, and "I'm new" or another
  // name replaces it.
  const [chosenClaim, setClaimId] = useState<string | null | undefined>(undefined);
  const claimId =
    chosenClaim !== undefined
      ? chosenClaim
      : gate === JoinGate.Ready
        ? likelyClaim(
            nameForField(profile?.display_name) || nameFromEmail(session?.user.email),
            preview?.claimable ?? [],
          )
        : null;
  const [busy, setBusy] = useState(Boolean(token));
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<JoinFailure | null>(null);
  // Bumped by Retry to run the preview again after a network failure.
  const [attempt, setAttempt] = useState(0);
  /** The group whose admin has been asked, once a claim has been sent. */
  const [pending, setPending] = useState<string | null>(null);

  /**
   * Whether the route parameters have had a chance to arrive.
   *
   * A link with no token looked like something that could be judged during the
   * first render. It cannot: a deep link is parsed a frame later, so on a real
   * invite opened on a real phone the screen said "This link is missing its
   * invite code" and then went on saying it while the group name, the member
   * list and a working Join button loaded underneath. Waiting a tick before
   * calling a link broken is the whole fix.
   */
  const [settled, setSettled] = useState(Boolean(token));
  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => setSettled(true), 0);
    return () => clearTimeout(timer);
  }, [settled]);

  const shown = error ?? (!token && settled ? t.misc.linkMissingCode : null);

  useEffect(() => {
    let active = true;
    if (!token) return;
    void (async () => {
      try {
        const result = await previewInvite(token);
        if (active) setPreview(result);
      } catch (caught) {
        if (active) {
          setFailure(joinFailureKind(caught));
          setError(friendlyError(caught, t.misc.couldNotJoin, 'join.preview'));
        }
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, t.misc.couldNotJoin, attempt]);

  /**
   * `claim` is passed rather than read from state because "join as someone new
   * instead" clears it and joins in the same tap — and a state update is not
   * visible to the call that follows it, so the old claim would be sent again.
   */
  const join = async (claim: string | null = claimId): Promise<void> => {
    if (!token) return;
    // The buttons below never offer a join to a signed-out person or a guest;
    // this is the same rule for any other caller, and the server enforces it
    // regardless (`ACCOUNT_REQUIRED`).
    if (gate !== JoinGate.Ready) return;
    // Family and couple groups take only an account with a verified number;
    // the button below sends them to add one first, and the server refuses
    // regardless (`PHONE_REQUIRED`).
    if (familyNeedsPhone) return;
    if (!COMPANIES_ENABLED && preview?.group?.type === 'company') return;
    setJoining(true);
    setError(null);
    try {
      const result = await acceptInvite({ token, claimMemberId: claim });
      // Claiming somebody's place only asks. Routing into the group here would
      // land on a screen the person cannot read yet, because they are not a
      // member until an admin agrees.
      if ('pending' in result) {
        setPending(result.group.name);
        return;
      }

      // A joiner with no name shows to the owner as "Someone": give them one from their email, only once the join has succeeded (a refused invite must not rename the account).
      const given = nameFromEmail(session?.user.email);
      if (profile && !nameForField(profile.display_name) && given)
        await updateProfile({ display_name: given }).catch(() => undefined);
      await queryClient.invalidateQueries({ queryKey: keys.groups });
      // The membership exists on the server; this phone's mirror does not have
      // the group yet, and the group screens read the mirror. Pull it before
      // landing there, and say it is expected so a flush that was already in
      // flight (and answered before the join) cannot make the screen announce
      // "not found" — it keeps loading until the group arrives or the window ends.
      // Twice on purpose: a flush already in flight is joined rather than
      // restarted, and that one never asked for this group. The second runs
      // fresh with the id. Bounded, so a hung request cannot hold the button.
      if (result.group.type === 'company') remember(result.group.id);
      expectGroup(result.group.id);
      const pull = async (): Promise<void> => {
        await flush([result.group.id]).catch(() => undefined);
        await flush([result.group.id]).catch(() => undefined);
      };
      await Promise.race([pull(), new Promise<void>((done) => setTimeout(done, 6_000))]);
      if (resume === '1') {
        // Reached by replacing the screen the person signed in on, so the
        // invite they first opened is still on the stack: clear back to the
        // root so Back from the group does not return to a finished invite.
        router.dismissAll();
        router.push(`/group/${result.group.id}`);
      } else {
        router.replace(`/group/${result.group.id}`);
      }
      // A company member (new or already in) lands on the company home; a vendor's is their ledger.
      if (result.group.name) toast.show(fill(t.misc.joinedToast, { name: result.group.name }));
      // A good moment to offer notifications, if the phone is not yet set up.
      requestJoinPushPrompt(result.group.name);
      requestPhonePrompt();
    } catch (caught) {
      setError(
        isAccountRequired(caught)
          ? t.misc.joinAccountRequired
          : familyRefusalKind(caught) === 'needsPhone'
            ? t.family.joinNeedsPhone
            : isNotEmployedFailure(caught)
              ? t.misc.joinNotEmployed
              : isRemovedFromGroup(caught)
                ? preview?.group?.type === 'company'
                  ? t.misc.joinRemovedCompany
                  : t.misc.joinRemoved
                : isLeftGroup(caught)
                  ? preview?.group?.type === 'company'
                    ? t.misc.joinLeftCompany
                    : t.misc.joinLeft
                  : isVendorInviteForMember(caught)
                    ? t.misc.joinVendorForMember
                    : friendlyError(caught, t.misc.couldNotJoin, 'join.accept'),
      );
    } finally {
      setJoining(false);
    }
  };

  /** Sign up, log in, or (a guest) create an account — then come back and join. */
  const startAccount = async (action: Exclude<JoinAction, 'join'>): Promise<void> => {
    if (!token) return;
    await pendingInvite.remember(token);
    router.push(routeForJoinAction(action));
  };

  // The far side of signing up or logging in: finish the join without asking
  // again, unless there are unclaimed people to choose from first.
  const claimableCount = preview?.claimable.length ?? 0;
  useEffect(() => {
    if (
      !shouldAutoJoin({
        gate,
        resume: resume === '1',
        claimableCount,
        attempted: autoJoinAttempted.current,
      }) ||
      !preview?.group ||
      pending
    ) {
      return;
    }
    autoJoinAttempted.current = true;
    void join(null);
    // `join` closes over state that only changes with these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gate, resume, claimableCount, preview, pending]);

  if (busy) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={theme.color.brand} />
        </View>
      </Screen>
    );
  }

  if (!preview?.group) {
    return (
      <Screen>
        <BackRow onPress={goBack} label={t.common.back} />
        <EmptyState
          title={
            declined && !token
              ? t.misc.claimDeclinedTitle
              : failure === 'invalid' || !token
                ? t.misc.linkNoLongerWorks
                : t.misc.linkNetworkTitle
          }
          body={
            declined && !token
              ? t.misc.claimDeclinedBody
              : failure === 'network'
                ? t.misc.linkNetworkBody
                : failure === 'invalid'
                  ? t.misc.linkNoLongerWorksBody
                  : (shown ?? t.misc.linkNoLongerWorksBody)
          }
          action={
            from === 'scan' || failure === 'network' ? (
              <View style={{ alignItems: 'center', gap: theme.spacing.sm }}>
                {failure === 'network' ? (
                  <Button
                    label={t.retry}
                    onPress={() => {
                      setError(null);
                      setFailure(null);
                      setBusy(true);
                      setAttempt((n) => n + 1);
                    }}
                  />
                ) : null}
                {from === 'scan' ? (
                  <Button
                    label={t.misc.scanAnother}
                    variant={failure === 'network' ? 'ghost' : 'primary'}
                    onPress={() => router.replace('/scan')}
                  />
                ) : null}
                <Button
                  label={t.misc.goToWaves}
                  variant="ghost"
                  onPress={() => router.replace('/')}
                />
              </View>
            ) : (
              <Button label={t.misc.goToWaves} onPress={() => router.replace('/')} />
            )
          }
        />
      </Screen>
    );
  }

  if (!COMPANIES_ENABLED && preview.group.type === 'company') {
    return (
      <Screen>
        <BackRow onPress={goBack} label={t.common.back} />
        <EmptyState
          title={preview.group.name}
          body={COMPANIES_SOON_MESSAGE}
          action={<Button label={t.misc.goToWaves} onPress={() => router.replace('/')} />}
        />
      </Screen>
    );
  }

  if (pending) {
    const claimed = preview.claimable.find((candidate) => candidate.memberId === claimId);
    return (
      <Screen edges={['top', 'bottom']}>
        <BackRow onPress={goBack} label={t.common.back} />
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            paddingHorizontal: theme.spacing.xl,
            gap: theme.spacing.xl,
          }}
        >
          <Card style={{ alignItems: 'center', gap: theme.spacing.md }}>
            <Ionicons name="hourglass-outline" size={iconSize.hero} color={theme.color.brand} />
            <Text variant="subheading" align="center">
              {t.claims.waitingTitle}
            </Text>
            <Text variant="caption" tone="muted" align="center">
              {fill(t.claims.waitingBody, {
                group: pending,
                name: claimed?.name ?? t.misc.unnamed,
              })}
            </Text>
          </Card>

          {/* The way out of waiting on an admin who never opens the app. The
              claim is left standing: if they answer it later and this person
              has since joined as themselves, the approval refuses rather than
              making them a member twice. */}
          <Button
            label={t.claims.joinAsNewInstead}
            variant="secondary"
            fullWidth
            disabled={joining}
            onPress={() => {
              setClaimId(null);
              setPending(null);
              void join(null);
            }}
          />
          <Button label={t.misc.goToWaves} variant="ghost" onPress={() => router.replace('/')} />
        </View>
      </Screen>
    );
  }

  const isCompany = preview.group.type === 'company';
  // Already in it (a link opened again, a QR scanned twice): "Join" would be wrong, and
  // joining again only lands on the same home, so the button opens it.
  const groupId = preview.group.id;
  const alreadyIn = gate === JoinGate.Ready && myGroups.data.some((g) => g.id === groupId);
  const features: { icon: ComponentProps<typeof Ionicons>['name']; title: string; body: string }[] =
    isCompany
      ? [
          {
            icon: 'add-circle',
            title: preview.vendor ? t.misc.joinVendorAddTitle : t.misc.joinCompanyAddTitle,
            body: preview.vendor ? t.misc.joinVendorAddBody : t.misc.joinCompanyAddBody,
          },
          {
            icon: 'lock-closed',
            title: t.misc.joinCompanyPrivateTitle,
            body: t.misc.joinCompanyPrivateBody,
          },
          {
            icon: 'people',
            title: preview.vendor ? t.misc.joinVendorTeamTitle : t.misc.joinCompanyTeamTitle,
            body: preview.vendor ? t.misc.joinVendorTeamBody : t.misc.joinCompanyTeamBody,
          },
        ]
      : [
          { icon: 'flash', title: t.misc.joinFeatureQuickTitle, body: t.misc.joinFeatureQuickBody },
          {
            icon: 'shield-outline',
            title: t.misc.joinFeatureAccountTitle,
            body: t.misc.joinFeatureAccountBody,
          },
          {
            icon: 'people',
            title: t.misc.joinFeatureTogetherTitle,
            body: t.misc.joinFeatureTogetherBody,
          },
        ];

  // The foot scene is backdrop, not content: on a short screen it would sit
  // under the button, so it is left out rather than shrunk to a sliver.
  const showScene = windowHeight >= 700 && !isCompany;
  // Roughly square art: about 70% of the width, capped, and smaller on short
  // screens so the Join button stays in view without scrolling.
  const heroSize = Math.min(
    width * 0.7,
    300,
    windowHeight < 700 ? 150 : windowHeight < 800 ? 190 : 300,
  );

  return (
    <Screen edges={['top', 'bottom']}>
      {showScene ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            width,
            height: (width * 330) / 849,
          }}
        >
          <Image
            source={SCENE}
            accessible={false}
            resizeMode="contain"
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      ) : null}
      <ScrollView
        contentContainerStyle={{
          paddingBottom: theme.spacing.xl,
          gap: theme.spacing.lg,
          flexGrow: 1,
        }}
      >
        <BackRow onPress={goBack} label={t.common.back} />
        <View style={{ alignItems: 'center' }}>
          <Image
            source={isCompany ? COMPANY_HERO : HERO}
            accessible={false}
            resizeMode="contain"
            style={{ width: heroSize, height: heroSize * (1000 / 1010) }}
          />
          {/* The card overlaps the foot of the art, which is painted with its own
              ground and would otherwise show a seam. */}
          <Card
            style={{
              alignItems: 'center',
              gap: theme.spacing.sm,
              marginTop: -20,
              marginHorizontal: theme.spacing.xl,
              alignSelf: 'stretch',
            }}
          >
            <Text variant="title" align="center">
              {preview.group.name}
            </Text>
            <Text variant="caption" tone="muted" align="center">
              {isCompany
                ? t.misc.joinCompanyLine
                : plural(locale, preview.memberCount, t.misc.peopleSplitting)}
            </Text>
            <Badge label={t.misc.joinFreeBadge} tone="positive" />
            <Row style={{ alignItems: 'flex-start', marginTop: theme.spacing.sm }}>
              {features.map((feature, index) => (
                <Row key={feature.icon} style={{ flex: 1, alignItems: 'stretch' }}>
                  {index > 0 ? (
                    <View style={{ width: 1, backgroundColor: theme.color.border }} />
                  ) : null}
                  <View style={{ flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: 4 }}>
                    <View
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.brandSoft,
                      }}
                    >
                      <Ionicons
                        name={feature.icon}
                        size={iconSize.base}
                        color={theme.color.brand}
                      />
                    </View>
                    <Text variant="micro" align="center" style={{ fontWeight: '700' }}>
                      {feature.title}
                    </Text>
                    <Text variant="micro" tone="muted" align="center" numberOfLines={2}>
                      {feature.body}
                    </Text>
                  </View>
                </Row>
              ))}
            </Row>
          </Card>
        </View>

        <View style={{ paddingHorizontal: theme.spacing.xl, gap: theme.spacing.lg }}>
          {gate === JoinGate.Ready && preview.claimable.length > 0 ? (
            <Card style={{ gap: theme.spacing.md }}>
              <Text variant="subheading">{t.misc.isOneOfTheseYou}</Text>
              <Text variant="caption" tone="muted">
                {t.extras.claimHistoryNote}
              </Text>
              <Row style={{ flexWrap: 'wrap', gap: theme.spacing.md }}>
                {preview.claimable.map((candidate) => (
                  <Pressable
                    key={candidate.memberId}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: claimId === candidate.memberId }}
                    accessibilityLabel={candidate.name ?? t.misc.unnamed}
                    onPress={() =>
                      setClaimId(claimId === candidate.memberId ? null : candidate.memberId)
                    }
                    style={{
                      alignItems: 'center',
                      gap: 4,
                      opacity: claimId === candidate.memberId ? 1 : 0.5,
                    }}
                  >
                    <PersonAvatar name={candidate.name ?? '?'} ghost size={52} />
                    <Text variant="micro" tone={claimId === candidate.memberId ? 'brand' : 'muted'}>
                      {candidate.name ?? t.misc.unnamed}
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: claimId === null }}
                  accessibilityLabel={t.claims.imNew}
                  onPress={() => setClaimId(null)}
                  style={{ alignItems: 'center', gap: 4, opacity: claimId === null ? 1 : 0.5 }}
                >
                  <PersonAvatar name="+" ghost size={52} />
                  <Text variant="micro" tone={claimId === null ? 'brand' : 'muted'}>
                    {t.claims.imNew}
                  </Text>
                </Pressable>
              </Row>
              {claimId ? (
                <Row style={{ gap: theme.spacing.sm }}>
                  <Ionicons
                    name="information-circle-outline"
                    size={iconSize.base}
                    color={theme.color.brand}
                  />
                  <Text variant="micro" tone="brand" style={{ flex: 1 }}>
                    {`${t.extras.theirPastBecomesYours} ${t.claims.needsConfirming}`}
                  </Text>
                </Row>
              ) : null}
            </Card>
          ) : null}

          {shown ? <Callout tone="negative">{shown}</Callout> : null}

          {gate === JoinGate.Ready && familyNeedsPhone && !alreadyIn ? (
            <>
              {/* Family and couple: everyone joins with their own account and a
                  verified number. Account settings is pushed, so this screen is
                  still here to Join from once the number is added. */}
              <View style={{ gap: 2 }}>
                <Text variant="subheading">{t.family.joinNeedsPhoneTitle}</Text>
                <Text variant="caption" tone="muted">
                  {t.family.joinNeedsPhoneBody}
                </Text>
              </View>
              <Button
                label={t.family.addMyNumber}
                size="lg"
                fullWidth
                onPress={() => router.push('/settings/account?reason=family')}
              />
            </>
          ) : gate === JoinGate.Ready ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: joining, busy: joining }}
              disabled={joining}
              onPress={() => (alreadyIn ? router.replace(`/group/${groupId}`) : void join())}
              style={({ pressed }) => ({
                minHeight: 54,
                borderRadius: 12,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: theme.spacing.sm,
                backgroundColor: pressed ? theme.color.brandPressed : theme.color.brand,
                opacity: joining ? 0.7 : 1,
              })}
            >
              {/* Claiming asks; joining as somebody new does not. The button says
                which of the two is about to happen. */}
              <Text variant="subheading" style={{ color: theme.color.onBrand }}>
                {alreadyIn
                  ? isCompany
                    ? t.misc.joinOpenCompany
                    : t.misc.joinOpenGroup
                  : claimId
                    ? fill(t.claims.askToJoinAs, {
                        name:
                          preview.claimable.find((candidate) => candidate.memberId === claimId)
                            ?.name ?? t.misc.unnamed,
                      })
                    : isCompany
                      ? t.misc.joinCompany
                      : t.misc.joinGroup}
              </Text>
              {joining ? (
                <ActivityIndicator color={theme.color.onBrand} />
              ) : (
                <Ionicons
                  name={directionalIcon('arrow-forward')}
                  size={iconSize.base}
                  color={theme.color.onBrand}
                />
              )}
            </Pressable>
          ) : (
            <>
              {/* Why, in the person's terms: the account is what keeps their
                  expenses theirs on every device. There is no guest option. */}
              <Row style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={iconSize.base}
                  color={theme.color.brand}
                />
                <Text variant="caption" tone="muted" style={{ flex: 1 }} testID="join-account-why">
                  {fill(
                    gate === JoinGate.UpgradeGuest ? t.misc.joinGuestWhy : t.misc.joinAccountWhy,
                    {
                      group: preview.group.name,
                    },
                  )}
                </Text>
              </Row>
              {joinActions(gate).map((action, index) =>
                action === 'join' ? null : (
                  <Button
                    key={action}
                    testID={`join-${action.replace('_', '-')}`}
                    label={
                      action === 'sign_up'
                        ? t.misc.joinSignUp
                        : action === 'create_account'
                          ? t.misc.joinGuestUpgrade
                          : t.misc.joinLogIn
                    }
                    variant={index === 0 ? 'primary' : 'secondary'}
                    size="lg"
                    fullWidth
                    onPress={() => void startAccount(action)}
                  />
                ),
              )}
            </>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

const HERO = require('../../assets/images/join-hero.webp') as number;
const COMPANY_HERO = require('../../assets/images/company/hero-building.webp') as number;
const SCENE = require('../../assets/images/join-scene.webp') as number;

/** The round back button, on the page background above whatever state follows. */
function BackRow({ onPress, label }: { onPress: () => void; label: string }) {
  const theme = useTheme();
  return (
    <View style={{ paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.xs }}>
      <TranslucentBackButton label={label} onPress={onPress} />
    </View>
  );
}
