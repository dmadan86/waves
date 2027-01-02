import { Fragment, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Keyboard, Platform, Pressable, TextInput, View } from 'react-native';

import {
  Button,
  Callout,
  directionalIcon,
  Divider,
  iconSize,
  MoneyText,
  Row,
  Sheet,
  Text,
  Toggle,
  useTheme,
  useTabBarClearance,
} from '@waves/ui';

import {
  canSwitchLedgerMode,
  format,
  isPoolGroup,
  ledgerModeOf,
  money,
  switchKeepsOpenBalances,
  type CurrencyCode,
} from '@waves/core';

import { withScenicGroup } from '@/components/ScenicScope';
import { GroupPhoto } from '@/components/GroupPhoto';
import { CompanyLogoField } from '@/components/company/CompanyLogoField';
import { AgentAccessSection } from '@/components/company/AgentAccessSection';
import { CompanyRules } from '@/components/company/CompanyRules';
import { useCompanyEntries } from '@/data/companyEntries';
import { removeImage } from '@/lib/storage';
import { useStorageUsage } from '@/data/groupPhotos';
import { formatBytes } from '@/lib/bytes';
import { directionForViewer } from '@/lib/groupBalanceList';
import { LinkMemberSheet } from '@/components/LinkMemberSheet';
import { linkReasonText, membersAsPeople, type LinkPerson } from '@/lib/linkMember';
import {
  ListRow,
  PlainHeader,
  RowTile,
  SCENIC_OVERLAP,
  ScenicHeader,
  SectionHeader,
  SegmentedPills,
  StandardCard,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { CompanySettingsTop } from '@/components/company/CompanySettingsTop';
import { type PickedContact } from '@/components/ContactPicker';
import { offerFromOtherGroups } from '@/lib/addFromAnotherGroup';
import { requestAddFromAnotherGroup } from '@/lib/addFromAnotherGroupBridge';
import { addSomeoneRoutes, type AddSomeoneRoute } from '@/lib/addSomeoneRoutes';
import { addPickedBatch } from '@/lib/addPickedBatch';
import { classifyDepartedExpenses, departedIds } from '@/lib/departedExpenses';
import { syncEngine } from '@/sync';
import { friendlyError } from '@/lib/errors';
import { isLastCompanyOwner, isLastMember } from '@/lib/leaveGroup';
import { openBalances, removeMemberBody } from '@/data/removeMemberConfirm';
import { groupDeleteWarning, orderDebtsForWarning } from '@/lib/groupDeleteWarning';
import { normaliseGroupDescription } from '@/lib/groupDescription';
import { pickGroupPhoto, type PickedImage } from '@/lib/image';
import { backend } from '@/lib/backend';
import {
  availableClaimTemplates,
  resolveClaimTemplate,
  type ClaimTemplateId,
} from '@/lib/claim/claimTemplates';
import { logoRefusal } from '@/lib/logoGate';
import { requestContacts } from '@/lib/contactPickerBridge';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { isPhoneCountryError } from '@/lib/phone';
import { GroupCoverSheet } from '@/components/CoverEmojiPicker';
import { useRemoveDemo } from '@/demo/useRemoveDemo';
import { EditGroupSheetBody } from '@/components/EditGroupSheetBody';
import { TagSheetBody } from '@/components/TagSheetBody';
import { DatesSheetBody } from '@/components/DatesSheetBody';
import { gregorianFormatter } from '@/lib/calendarGrid';
import { tripDateFromIso } from '@/lib/tripDateRange';
import { normaliseGroupTag } from '@/lib/groupTypeTag';
import { groupSettingsRows } from '@/lib/groupSettingsRows';
import { MissingRatesCard } from '@/components/MissingRates';
import { OtherCurrenciesSheetBody } from '@/components/OtherCurrenciesSheetBody';
import { useGroupTripRateStore } from '@/components/TripRates';
import { photoGateParam, photoGateStatus } from '@/lib/groupPhotoGate';
import { canEditSettlementCurrency } from '@/lib/currencyChoices';
import { canUploadGroupPhoto, removeGroupPhoto, uploadGroupPhoto } from '@/data/api';
import {
  useAddGhostMember,
  useGroupMuted,
  useSetGroupMute,
  useDeleteGroup,
  useGroup,
  useGroupFxRates,
  useGroupLedger,
  useGroups,
  useLeaveGroup,
  LeaveUnsentError,
  useCancelMemberLink,
  useGroupMemberLinks,
  useGroupInvites,
  useMergeMemberInto,
  useRemoveMember,
  useRequestMemberLink,
  useSetMemberRole,
  useUpdateGroup,
} from '@/data/hooks';
import { inviteLabel, inviteStatusByMember } from '@/lib/groupInvite';
import { useKnownContacts } from '@/data/knownContacts';
import { GroupNotFound } from '@/components/GroupNotFound';
import { GroupSkeleton } from '@/components/Skeletons';
import { deviceSupportsUpi, fill, plural, useStrings, withDialCode } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useGuestGuard } from '@/lib/guestGuard';
import { useFlagEnabled } from '@/lib/flags';
import { familyLabel, familyOf, familyRows, warningTransfers } from '@/lib/families';
import { useFavorites } from '@/lib/favorites';
import { useBlockedUsers } from '@/data/blocked';
import { SettleFirstDialog } from '@/components/SettleFirstDialog';
import { useDialog } from '@/lib/dialog';
import { type DialogRow } from '@/lib/dialogQueue';
import {
  displayName,
  groupLabel,
  GroupType,
  isBlockedMember,
  type MemberRow,
  isGhost,
  isViewer,
  payableAt,
  SettlementStatus,
} from '@/data/types';
import { PersonAvatar } from '@/components/PersonAvatar';
import { FamilyInviteForm } from '@/components/FamilyInviteForm';
import { isFamilyType } from '@/lib/familyMembers';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { useRowAnchors } from '@/lib/useOverflowAnchor';
import { fetchTwoStepStatus } from '@/lib/useTwoStep';
import { settleHref } from '@/lib/groupTab';
import { StatusScrollView } from '@/components/standard/StatusScrollView';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** One entry in a member's ⋮ menu. */
interface MemberAction {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  destructive?: boolean;
  /** Undefined draws the row but does nothing, for an action that is not possible yet. */
  onPress?: () => void;
}

const ARCHIVE_ART = require('../../../../assets/images/archive-group-art.webp') as number;

function GroupSettingsScreen() {
  const theme = useTheme();
  // This screen renders under the persistent bottom nav, so it must pad for the
  // bar, not just the system inset — with the plain inset the last of the exit
  // rows sat behind the bar and could not be reached.
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  // The uploader's own storage (photos, bills, PDFs): shown here, not on the Photos tab.
  const storageUsage = useStorageUsage();
  const { confirm, choose, notify } = useDialog();
  // Why the group is still here. It sits under the delete row rather than
  // fading, because a refused delete leaves the screen looking exactly as it
  // did and a line that is gone in three seconds is a tap that did nothing.
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const companyView = useCompanyEntries(groupId);
  const tripRates = useGroupFxRates(groupId);
  const tripRateStore = useGroupTripRateStore(groupId);

  // Identity for "which member am I", from the session rather than the profile:
  // the session is on the device at launch, the profile is a fetch that lands
  // later, and in the gap `profile?.id` is undefined — which `isViewer` refuses
  // to match, but only if it is given the right thing to compare. See
  // `lib/auth.useViewerId`.
  const viewerId = useViewerId();
  const guestGuard = useGuestGuard();

  const { group, members, everyone, expenses, settlements } = useGroup(groupId);
  const ledger = useGroupLedger(groupId, viewerId);
  const updateGroup = useUpdateGroup(groupId);
  const removeDemo = useRemoveDemo(() => router.dismissTo('/'));
  const toast = useToast();
  const leaveGroup = useLeaveGroup(groupId, () => router.dismissTo('/'));
  const deleteGroup = useDeleteGroup(groupId, () => router.dismissTo('/'));
  const { isFavorite, toggle: toggleFavorite } = useFavorites();
  const { blockedIds } = useBlockedUsers();
  const addGhost = useAddGhostMember(groupId);
  const inviteStates = inviteStatusByMember(useGroupInvites(groupId).data);
  const muted = useGroupMuted(groupId);
  const setGroupMute = useSetGroupMute();
  // Families (behind `group_units`): the row says how many, and how many people in them.
  const familiesOn = useFlagEnabled('group_units');
  const families = familyRows(group.data?.units, members.data ?? []).families;
  const canImport =
    !group.data?.isDemo &&
    (guestGuard.gate?.canWrite ?? true) &&
    (members.data ?? []).some((member) => isViewer(member, viewerId) && !member.left_at);

  // A name is enough to start splitting with someone (ADR-006). Adding by name
  // or from the phone's contacts both live here; the members screen keeps the
  // extra email/phone address field for the case that needs it.
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [addingContacts, setAddingContacts] = useState(false);
  // The "Add someone" sheet, opened from the "+ Add" pill beside the member count.
  const [addOpen, setAddOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  // Company only: "More settings" expands inline; the Branding tile and the logo badge
  // open the Branding sheet, where the logo lives.
  const [moreOpen, setMoreOpen] = useState(false);
  const [brandingOpen, setBrandingOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [settleFirstOpen, setSettleFirstOpen] = useState(false);
  // Who was just added by name, shown in the sheet so adding several people in
  // a row has an answer each time.
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const addMember = (): void => {
    // The button disables while pending, but the keyboard's "done"
    // (onSubmitEditing) can still fire — guard so a second tap can't queue the
    // same person twice.
    if (addGhost.isPending) return;
    const person = newName.trim();
    if (!person) return;
    setAddError(null);
    setJustAdded(null);
    addGhost.mutate(
      { name: person },
      {
        // Only clear the field if it still holds what we submitted, so a name
        // typed for the next person isn't wiped when this add lands.
        onSuccess: () => {
          setNewName((current) => (current.trim() === person ? '' : current));
          setJustAdded(person);
        },
        onError: (caught) =>
          setAddError(friendlyError(caught, t.misc.couldNotAddGeneric, 'groupSettings.addGhost')),
      },
    );
  };

  /**
   * Several people ticked out of the phone's contacts, one call each — the same
   * add path the members screen uses (the server takes one member per request,
   * so batching would only hide which of them failed). A failure part-way does
   * not undo the ones already in: the honest report is which names did not make
   * it, keeping the first refusal's words so the message can say why.
   */
  const addPicked = async (people: readonly PickedContact[]): Promise<void> => {
    setAddError(null);
    setAddingContacts(true);
    const { failed, reason } = await addPickedBatch(
      people,
      (person) => addGhost.mutateAsync(person),
      (caught) =>
        isPhoneCountryError(caught)
          ? withDialCode(t.people.phoneNeedsCountryCode)
          : friendlyError(caught, t.misc.tryAgainMoment, 'groupSettings.addPicked'),
    );
    setAddingContacts(false);
    if (failed.length === 0) return;
    setAddError(fill(t.misc.couldNotAddSome, { reason }));
  };

  // Addresses already in the group, so the picker greys them out rather than
  // letting somebody add the same person twice. The server would collapse it
  // anyway — this just makes the reason visible.
  const alreadyAdded = new Set(
    (members.data ?? []).flatMap((member) =>
      [member.invite_email, member.invite_phone].filter((value): value is string => Boolean(value)),
    ),
  );

  /**
   * The ways in, named: what each row of the "add someone" section offers and
   * where it leads. The list itself is decided in `lib/addSomeoneRoutes` so it
   * can be read — and tested — without a renderer.
   *
   * `addressBook` is the device question, not the permission one. Web has no
   * `expo-contacts` at all, so that row would be a door into an apology and is
   * dropped; a phone that *can* be asked keeps the row whatever the answer
   * turns out to be, because the answer is the picker's to get.
   */
  /**
   * Follow one of them.
   *
   * The contacts row leaves its intent with the bridge before navigating,
   * because the picker is a pushed route and cannot hand a value back the way
   * an inline callback could; the ticked people come back through `addPicked`.
   * It also means the OS permission sheet is never raised cold — it is asked on
   * the way into the screen this row has just opened, and a refusal is answered
   * there, leaving every other way in this section exactly as it was.
   *
   * The address book is read on the device and stays on it: only the people
   * ticked are sent anywhere, and only as the name and address needed to invite
   * them (ADR-006).
   */
  const openRoute = (route: AddSomeoneRoute): void => {
    setAddOpen(false);
    if (route.key === 'contacts') {
      requestContacts({
        initial: [],
        existing: alreadyAdded,
        onPicked: (people) => void addPicked(people),
      });
    }
    // Same shape, same reason: the picker is a pushed route and cannot hand a
    // value back, so the intent is left with the bridge before navigating and
    // the ticked people arrive through `addPicked` like every other way in.
    if (route.key === 'fromAnotherGroup') {
      requestAddFromAnotherGroup({ groupId, onPicked: (people) => void addPicked(people) });
    }
    router.push(route.href as never);
  };

  /**
   * The other route in from `lib/addFromAnotherGroup`: the people already in
   * your other groups — the same five friends, a new trip. `addSomeoneRoutes`
   * (PR #784) names this gap and deliberately returns no row for it because
   * nothing built it yet; this is that flow, wired in ahead of that screen's
   * merge (see the header comment on `lib/addFromAnotherGroup` for the full
   * shape and the identity/consent decisions behind it).
   *
   * Whether the row is worth drawing at all is decided the same way that
   * module decides everything else — run the real selection, not a proxy
   * like "is in more than one group", since a lone other group made up of
   * real-account members alone (nobody to copy) must not offer a door that
   * opens onto an empty list.
   */
  const { membersByGroup } = useKnownContacts();
  const otherGroups = useGroups();
  const sourceGroups = (otherGroups.data ?? []).map((sourceGroup) => {
    const raw = membersByGroup.get(sourceGroup.id) ?? [];
    return {
      groupId: sourceGroup.id,
      groupLabel: groupLabel(sourceGroup, raw, viewerId),
      members: raw.map((member) => ({
        memberId: member.id,
        profileId: member.profile_id,
        name: displayName(member, viewerId),
        email: member.invite_email ?? null,
        phone: member.invite_phone ?? null,
        leftAt: member.left_at,
      })),
    };
  });
  const fromAnotherGroupOffer = offerFromOtherGroups({
    currentGroupId: groupId,
    viewerProfileId: viewerId,
    groups: sourceGroups,
  });

  // Leaves its intent with the bridge, same as the contacts row — the ticked
  // people come back through the very same `addPicked`, so a batch from
  // another group fails and reports exactly the way a batch from contacts
  // already does (see `addPicked` above).
  const routes = addSomeoneRoutes({
    groupId,
    t,
    addressBook: Platform.OS !== 'web',
    otherGroupPeople: fromAnotherGroupOffer.length > 0,
  });

  const [name, setName] = useState(group.data?.name ?? '');
  // Seed the name field once the group query resolves (and re-seed if the
  // loaded group changes) — synced in render, the app's idiom for following a
  // value until the user edits it, rather than a setState-in-effect.
  const [seededId, setSeededId] = useState<string | null>(null);
  // The name last handed to the server, so a rename is not sent twice while the
  // group query is still catching up (see `commitName`). Cleared alongside the
  // field whenever a different group is loaded into this screen.
  const [sentName, setSentName] = useState<string | null>(null);
  // The description follows the name exactly: same seeding, same
  // commit-on-blur, same guard against the double trigger. It is the other half
  // of what the group says about itself, so it is edited the same way rather
  // than acquiring a Save button of its own.
  const [description, setDescription] = useState(group.data?.description ?? '');
  // `undefined` is "nothing sent yet", and it has to be distinguishable from
  // the `null` a cleared description normalises to — otherwise the very first
  // clear would compare equal to "nothing sent" and be swallowed, and the
  // description would be unclearable. The name field gets away with a plain
  // null here only because its empty value is '' rather than null.
  const [sentDescription, setSentDescription] = useState<string | null | undefined>(undefined);
  const [tag, setTag] = useState(group.data?.custom_tag ?? '');
  if (group.data && seededId !== group.data.id) {
    setSeededId(group.data.id);
    setName(group.data.name ?? '');
    setSentName(null);
    setDescription(group.data.description ?? '');
    setSentDescription(undefined);
    setTag(group.data.custom_tag ?? '');
  }
  const [status, setStatusText] = useState<string | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const setStatus = (message: string | null): void => {
    setStatusFailed(false);
    setStatusText(message);
  };
  // A failure is drawn in the error tone, never the green one.
  const fail = (message: string): void => {
    setStatusText(message);
    setStatusFailed(true);
  };
  const [uploading, setUploading] = useState(false);
  // Whether the cover sheet is open.
  const [coverOpen, setCoverOpen] = useState(false);

  /**
   * Save the name, if it has actually changed.
   *
   * There used to be a Save button beside the field, which asked for a tap to
   * confirm a change the person had already made and then sat disabled for the
   * rest of the screen's life. Committing on blur and on "done" is the same
   * act with one fewer control. The first guard compares against what the group
   * already carries rather than against emptiness, because clearing the field
   * is a real choice: the group goes back to being named after the people in
   * it, and that is a change worth sending.
   *
   * The second guard is about the two triggers overlapping. Pressing "done"
   * both submits and blurs, so this runs twice in a row, and the second run
   * still sees the old name on `group.data` because the mutation has not come
   * back yet — without `sentName` the same rename would be queued twice.
   */
  // mutate() only reports the latest call, so a sheet that closes with several
  // edits would hide earlier failures; each write awaits its own result.
  const saveEach = (patch: Parameters<typeof updateGroup.mutateAsync>[0], onFail?: () => void) =>
    updateGroup.mutateAsync(patch).then(
      () => setStatus(t.account.saved),
      () => {
        onFail?.();
        fail(t.couldNotSave);
      },
    );

  const commitName = (): void => {
    const next = name.trim();
    // A group must keep a name: an empty field puts the saved one back.
    if (!next) {
      setName(group.data?.name ?? '');
      return;
    }
    if (next === (group.data?.name ?? '') || next === sentName) return;
    setSentName(next);
    saveEach({ name: next || null }, () => setSentName(null));
  };

  /** Save the tag on blur or a chip tap; clearing it writes NULL. */
  const commitTag = (raw: string): void => {
    const next = normaliseGroupTag(raw);
    if (next === (group.data?.custom_tag ?? null)) return;
    saveEach({ custom_tag: next });
  };

  /**
   * Save the description, on the same two triggers and with the same two
   * guards as the name above.
   *
   * The comparison is against the normalised form on both sides, not against
   * the raw field: a description that differs from the stored one only by the
   * whitespace somebody left at the end is not a change, and queueing it would
   * put a mutation on the wire and a "Saved" on the screen for nothing.
   */
  const commitDescription = (): void => {
    const next = normaliseGroupDescription(description);
    if (next === (group.data?.description ?? null) || next === sentDescription) return;
    setSentDescription(next);
    saveEach({ description: next }, () => setSentDescription(undefined));
  };

  // A group photo is a paid feature; the cover emoji is free. The group may
  // carry a photo if anyone in it is paid (or it holds a pass) — a server-side
  // question, since one member cannot read another's subscription.
  const photoGate = useQuery({
    queryKey: ['photoGate', groupId],
    queryFn: () => canUploadGroupPhoto(photoGateParam(groupId)),
    enabled: groupId.length > 0,
  });
  const photoStatus = photoGateStatus(photoGate.data, photoGate.isLoading);

  const changePhoto = async (): Promise<void> => {
    const picked = await pickGroupPhoto();
    if (!picked) return;
    setStatus(null);
    setUploading(true);
    try {
      const old = group.data?.photo_path ?? null;
      const path = await uploadGroupPhoto({
        groupId,
        base64: picked.base64,
        mimeType: picked.mimeType,
      });
      // Each upload has its own name now, so the replaced cover is dropped (best effort).
      if (old && old !== path) await removeImage('group-photos', old).catch(() => undefined);
      await group.refetch();
      setStatus(t.group.photoUpdated);
    } catch (caught) {
      fail(friendlyError(caught, t.couldNotSave, 'groupSettings.changePhoto'));
    } finally {
      setUploading(false);
    }
  };

  // Company logo: admin only. The client asks the server first and never tries an
  // upload it would refuse; the result is an inline message, not a thrown error.
  // The company's claim PDF layout: a direct admin RPC, then the row is read again.
  const saveClaimTemplate = async (template: ClaimTemplateId): Promise<void> => {
    try {
      const { error } = await backend.rpc('waves_company_claim_template_set', {
        p_group_id: groupId,
        p_template: template,
      });
      if (error) throw new Error(error.message);
      await group.refetch();
    } catch (caught) {
      setStatus(friendlyError(caught, t.couldNotSave, 'groupSettings.claimTemplate'));
    }
  };
  const saveLogo = async (picked: PickedImage): Promise<string | null> => {
    try {
      // A company still on its way to the server: the server does not know the
      // caller is its admin yet, so its "no" would read as "only an admin".
      if (await syncEngine.isGroupUnsynced(groupId)) return t.company.logoSyncing;
      if (!(await canUploadGroupPhoto(groupId))) {
        // An owner whose company asks for two-step is refused until this session verifies:
        // say that, not "only an admin". No answer (offline, older server) keeps the old line.
        const status = await fetchTwoStepStatus().catch(() => null);
        return logoRefusal(status, groupId) === 'twoStep'
          ? t.company.logoTwoStep
          : t.company.logoLocked;
      }
      const old = group.data?.photo_path ?? null;
      const path = await uploadGroupPhoto({
        groupId,
        base64: picked.base64,
        mimeType: picked.mimeType,
        kind: 'logo',
      });
      // Each upload has its own name, so the old one is a separate object: drop it (best effort).
      if (old && old !== path) await removeImage('group-photos', old).catch(() => undefined);
      await group.refetch();
      // The logo is the Branding sheet's only job: close it, so "Logo updated" (the
      // page's status line) is read on the page instead of under the sheet's scrim.
      setBrandingOpen(false);
      setStatus(t.company.logoSaved);
      return null;
    } catch (caught) {
      return friendlyError(caught, t.couldNotSave, 'groupSettings.saveLogo');
    }
  };

  /** Returns the error to show beside the logo (it sits in the Branding sheet, over the page's status line). */
  const dropPhoto = async (): Promise<string | null> => {
    setStatus(null);
    try {
      await removeGroupPhoto(groupId, group.data?.photo_path ?? null);
      await group.refetch();
      return null;
    } catch (caught) {
      return friendlyError(caught, t.couldNotSave, 'groupSettings.dropPhoto');
    }
  };

  const [editOpen, setEditOpen] = useState(false);
  /** Saves whatever the edit sheet's fields hold: name, description and tag. */
  const commitPending = (): void => {
    commitName();
    commitDescription();
    commitTag(tag);
  };
  /** Closing commits whatever is still being typed: a Modal does not always blur its fields. */
  const closeEdit = (): void => {
    Keyboard.dismiss();
    commitPending();
    setEditOpen(false);
  };
  // A member's ⋮ menu (by member id), and which ⓘ explanation is open.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const rowMenu = useRowAnchors<string>();
  // The exit menu opens from two places, the header ⋮ and the "Archive, leave or
  // delete" row at the foot of the page; each measures itself when pressed, so
  // the menu drops from the one tapped, wherever the page has scrolled to.
  const exitMenu = useRowAnchors<'header' | 'row'>();
  const [info, setInfo] = useState<'simplify' | 'mute' | null>(null);
  const removeFromGroup = useRemoveMember(groupId);
  const setRole = useSetMemberRole(groupId);
  // "Link to a Waves user" (admin-only, as on the member screen): what this
  // group's admins have asked and are still waiting on, and the ways to act.
  const links = useGroupMemberLinks(groupId);
  const mergeInto = useMergeMemberInto(groupId);
  const requestLink = useRequestMemberLink(groupId);
  const cancelLink = useCancelMemberLink(groupId);
  const [linkFor, setLinkFor] = useState<string | null>(null);

  if (group.isLoading) return <GroupSkeleton />;

  if (!group.data) {
    return <GroupNotFound groupId={groupId} />;
  }

  const settled = openBalances(ledger.net, ledger.myMemberId).length === 0;
  const currency = group.data.default_currency;

  // Deleting a group is an admin power (like changing roles). A non-admin never
  // sees the button; the RPC refuses it regardless (NOT_ADMIN).
  const isAdmin = (members.data ?? []).some(
    (member) => isViewer(member, viewerId) && member.role === 'admin',
  );
  const canChangeCurrency = canEditSettlementCurrency(
    isAdmin,
    // `rows`, not `data`: the first expense of an offline session is in the
    // queue and nowhere else, and the server would happily take a currency
    // change queued behind it — leaving one bill counted in a currency the
    // group no longer settles in.
    expenses.rows.length,
    tripRates.data?.length ?? 0,
    // The server freezes the currency on a recorded settlement too.
    (settlements.data ?? []).length,
  );
  const liveSettlementCount = (settlements.data ?? []).filter(
    (row) => row.status !== SettlementStatus.Cancelled,
  ).length;

  // A business shows its people only to its owners, so to anyone else the
  // roster is just themselves, and "you are the only member" would be false:
  // a business always keeps an owner, and only a non-owner can leave freely.
  const lastMember =
    !(group.data.type === GroupType.Company && !isAdmin) && isLastMember(members.data ?? []);

  // A business is not a "group" to the people in it: the exit menu, its
  // dialogs and the actions section name it as a business.
  const business = group.data.type === GroupType.Company;
  const word = business
    ? {
        actions: t.company.bizActions,
        muteSub: t.company.bizMuteSub,
        archive: t.company.bizArchive,
        archiveQuestion: t.company.bizArchiveQuestion,
        archiveBody: t.company.bizArchiveBody,
        leave: t.company.bizLeave,
        leaveHint: t.company.bizLeaveHint,
        leaveQuestion: t.company.bizLeaveQuestion,
        leaveBody: t.company.bizLeaveBody,
        delete: t.company.bizDelete,
        deleteQuestion: t.company.bizDeleteQuestion,
      }
    : {
        actions: t.group.groupActions,
        muteSub: t.group.muteSub,
        archive: t.group.archiveGroup,
        archiveQuestion: t.group.archiveQuestion,
        archiveBody: t.group.archiveBody,
        leave: t.group.leaveGroup,
        leaveHint: t.group.leaveHint,
        leaveQuestion: t.group.leaveQuestion,
        leaveBody: t.group.leaveBody,
        delete: t.group.deleteGroup,
        deleteQuestion: t.group.deleteQuestion,
      };

  const leaveNow = async (): Promise<boolean> => {
    if (!ledger.myMemberId || leaveGroup.isPending) return false;
    setStatus(null);
    try {
      await leaveGroup.mutateAsync(ledger.myMemberId);
      toast.show(
        fill(t.group.leftToast, { name: groupLabel(group.data, members.data ?? [], viewerId) }),
      );
      return true;
    } catch (caught) {
      const lastOwner = /LAST_OWNER/.test((caught as { message?: string } | null)?.message ?? '');
      fail(
        caught instanceof LeaveUnsentError
          ? t.group.leaveUnsent
          : lastOwner
            ? t.group.leaveLastOwner
            : friendlyError(caught, t.couldNotSave, 'settings.leaveGroup'),
      );
      return false;
    }
  };

  const leave = async (): Promise<void> => {
    // A company's only owner cannot leave its people without an owner; the server refuses it too.
    if (
      group.data?.type === GroupType.Company &&
      isLastCompanyOwner(members.data ?? [], viewerId)
    ) {
      await notify({ title: word.leaveQuestion, body: t.group.leaveLastOwner });
      return;
    }
    // With a balance the person is asked to settle first, in the illustrated
    // dialog. The server allows leaving regardless, so "Leave anyway" is there.
    if (!settled) {
      setSettleFirstOpen(true);
      return;
    }
    await confirm({
      title: word.leaveQuestion,
      body: lastMember ? t.group.leaveLastBody : word.leaveBody,
      confirmLabel: t.group.leave,
      tone: 'danger',
      onConfirm: leaveNow,
    });
  };

  // Archiving puts a group away; it does not throw anything out, and it can be
  // undone from the archive. So it asks in the ordinary voice — no warning mark,
  // no red door — which is the difference the native alert could not draw.
  const archive = async (): Promise<void> => {
    const ok = await confirm({
      title: word.archiveQuestion,
      body: word.archiveBody,
      confirmLabel: t.group.archive,
      confirmIcon: 'file-tray-stacked-outline',
      art: ARCHIVE_ART,
    });
    if (ok) {
      updateGroup.mutate(
        { archived_at: new Date().toISOString() },
        {
          onError: () => toast.show(t.couldNotSave, 'negative'),
          onSuccess: () => {
            router.replace('/');
            // Putting it away is one tap to take back.
            toast.show(
              fill(t.group.archivedToast, {
                name: groupLabel(group.data, members.data ?? [], viewerId),
              }),
              'positive',
              { label: t.common.undo, onPress: () => updateGroup.mutate({ archived_at: null }) },
            );
          },
        },
      );
    }
  };

  // An archived group can now be opened, so this screen has to offer the way
  // back. Before, the only Unarchive in the app was on the archive shelf in
  // settings, because a group there was the one place you could reach it from;
  // arriving here instead — from a balance on the Friends list, say — and being
  // offered "Archive" on a group that is already archived would be a control
  // that does nothing you can see. No confirmation: putting something back is
  // not a decision that wants a second thought, and it stays on the screen so
  // the row simply flips.
  const archived = Boolean(group.data?.archived_at);
  const unarchive = (): void => {
    updateGroup.mutate(
      { archived_at: null },
      { onError: () => toast.show(t.couldNotSave, 'negative') },
    );
  };

  /**
   * The open debts — "Asha owes Ravi", and ₹500 beside it — for the delete
   * warning. Read off the same `transfers` the who-pays-whom screen shows, so
   * the amounts in the warning are the amounts the group has been looking at,
   * and across every currency rather than only the group default.
   *
   * The money is handed over as money rather than formatted into the sentence.
   * The native alert could be told nothing but strings, so four real debts
   * arrived as one paragraph; a row keeps the name and the amount apart, and
   * `MoneyText` then draws the amount the way every other amount in this app is
   * drawn, with the spoken label it carries everywhere else.
   *
   * Names are the plain member names, never "You": the line has to read the
   * same to whoever is holding the phone, and "You owes Ravi" is not a
   * sentence in any of the four languages. A blocked person keeps the ghost
   * they wear everywhere else (A62) — the block is about not seeing a name all
   * day, and a warning is not the place to hand it back.
   */
  const outstandingDebts = (): DialogRow[] => {
    const nameFor = (memberId: string): string => {
      // `everyone`, not `members`: a person who has left still owes, and is named.
      const member = (everyone.data ?? []).find((row) => row.id === memberId);
      // The label for a member with no name of their own is passed in rather
      // than left to the default, which is the English word: this dialog is the
      // last thing somebody reads before destroying a record, and half of it
      // arriving in another language is not the moment for it.
      return member ? displayName(member, undefined, blockedIds, t.misc.someone) : t.misc.someone;
    };
    // With families, the debts are the families' — one line per family pair,
    // labelled the way the Balances tab labels them ("Sharma family (Ravi)").
    const byFamily = familiesOn && families.length > 0;
    const transfers = byFamily ? warningTransfers(ledger, group.data?.units) : ledger.transfers;
    const labelFor = (memberId: string): string =>
      byFamily ? familyLabel(group.data?.units, memberId, nameFor(memberId)) : nameFor(memberId);
    return orderDebtsForWarning(transfers, currency).map((transfer) => ({
      // Two members and a currency are exactly one debt in `transfers`, so this
      // is stable across a re-render and unique within the list.
      key: `${transfer.from}:${transfer.to}:${transfer.currency}`,
      label: fill(t.group.deleteOwesWho, {
        from: labelFor(transfer.from),
        to: labelFor(transfer.to),
      }),
      amount: { minor: transfer.amount, currency: transfer.currency as CurrencyCode },
    }));
  };

  // Delete removes the group for everyone (A49), immediately and with no undo,
  // so the confirmation is written to be read rather than tapped through.
  //
  // It used to refuse outright unless the whole group was square. That rule is
  // gone — a group whose balances will never reach zero (the trip nobody
  // settled, the group created by mistake) could otherwise never be deleted by
  // anybody, including the person who created it. What replaces it is honesty:
  // when balances are open, the dialog names them and says plainly that
  // deleting throws that record away for every member, not only for the admin
  // tapping. This is the dialog the whole replacement was for: it is the one
  // place in the app where the consequence of a tap is a list of real people
  // and real money, and the native alert rendered it as a wall of prose.
  const confirmDelete = async (): Promise<void> => {
    const debts = ledger.groupSettled ? [] : outstandingDebts();
    // Enough rows to make the loss concrete without turning the dialog into a
    // ledger; the rest are counted, since the point is the size of what goes.
    const warning = groupDeleteWarning({
      groupSettled: ledger.groupSettled,
      debts,
      locale,
      text: t.group,
    });

    const ok = await confirm({
      title: word.deleteQuestion,
      body: warning.body,
      rows: warning.rows,
      moreRows: warning.moreRows,
      note: warning.note,
      // "Delete anyway" when there is something to lose, so the button itself
      // admits what the rows above it just showed.
      confirmLabel: ledger.groupSettled ? t.group.delete : t.group.deleteAnyway,
      tone: 'danger',
    });
    if (!ok || deleteGroup.isPending) return;
    setDeleteError(null);

    deleteGroup.mutate(undefined, {
      onError: (caught) => {
        // The one coded refusal left carries a `code` (set in api.deleteGroup);
        // show its localized line directly. Anything else is unknown and goes
        // through friendlyError, which never echoes raw backend text.
        //
        // Neither a second dialog nor a toast: stacking a dialog on the one just
        // dismissed is how somebody taps through a sentence without reading it,
        // and a toast that fades leaves a screen that looks untouched with no
        // explanation on it. It stays under the row that was refused.
        const code = (caught as { code?: string } | null)?.code;
        setDeleteError(
          code === 'NOT_ADMIN'
            ? t.group.deleteAdminOnly
            : friendlyError(caught, t.misc.tryAgainMoment, 'groupSettings.delete'),
        );
      },
    });
  };

  const memberCount = (members.data ?? []).length;
  // A business shows its roster only to its owners; anyone else's list is just
  // themselves, so a count would read "1 member". They see no count at all.
  const countLabel =
    group.data?.type === GroupType.Company && !isAdmin
      ? null
      : plural(locale, memberCount, t.memberCount);
  const created = new Date(group.data.created_at);
  const createdLabel = Number.isNaN(created.getTime())
    ? null
    : fill(t.group.createdOn, {
        date: dateTimeFormat(locale, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }).format(created),
      });
  const groupName = groupLabel(group.data, members.data ?? [], viewerId);
  const menuMember = (members.data ?? []).find((row) => row.id === menuFor) ?? null;
  const linkMember = (members.data ?? []).find((row) => row.id === linkFor) ?? null;
  const tint = (hex: string): string => `${hex}${theme.scheme === 'dark' ? '38' : '24'}`;

  /** The tinted circle on a row's left, as in the mockup. */
  const chip = (icon: keyof typeof Ionicons.glyphMap, hex: string | null): ReactNode => (
    <RowTile tint={hex ? tint(hex) : theme.color.brandSoft}>
      <Ionicons name={icon} size={iconSize.lg} color={hex ?? theme.color.brand} />
    </RowTile>
  );

  /** The ⓘ beside a title; the explanation opens under the row. */
  // Switch Split <-> Share. Allowed with open balances; says they stay.
  const switchMode = async (): Promise<void> => {
    const from = ledgerModeOf(group.data);
    const picked = await choose({
      title: t.household.settingsTitle,
      body: switchKeepsOpenBalances(ledger.transfers.length)
        ? t.household.openBalancesNote
        : undefined,
      options: [
        { id: 'split', label: t.household.splitTitle },
        { id: 'pool', label: t.household.shareTitle },
      ],
    });
    if (picked !== 'split' && picked !== 'pool') return;
    if (!canSwitchLedgerMode(isAdmin, from, picked)) return;
    updateGroup.mutate(
      { ledger_mode: picked },
      { onError: () => toast.show(t.couldNotSave, 'negative') },
    );
  };

  const infoDot = (key: 'simplify' | 'mute', title: string): ReactNode => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: info === key }}
      accessibilityLabel={t.common.about.replace('{title}', title)}
      hitSlop={8}
      onPress={() => setInfo(info === key ? null : key)}
    >
      <Ionicons
        name={info === key ? 'information-circle' : 'information-circle-outline'}
        size={iconSize.md}
        color={info === key ? theme.color.brand : theme.color.textFaint}
      />
    </Pressable>
  );
  const infoText = (key: 'simplify' | 'mute', body: string): ReactNode =>
    info === key ? (
      <Text variant="caption" tone="muted">
        {body}
      </Text>
    ) : null;

  const removeMember = async (member: MemberRow): Promise<void> => {
    if (removeFromGroup.isPending) return;
    const realName = displayName(member, null, blockedIds, t.misc.someone);
    await confirm({
      title: fill(t.people.removeConfirmTitle, { name: realName }),
      body: removeMemberBody({
        name: realName,
        balance: ledger.balances.get(member.id) ?? 0n,
        open: openBalances(ledger.net, member.id),
        currency,
        locale,
        strings: {
          body:
            group.data?.type === 'company'
              ? t.people.removeConfirmBodyCompany
              : t.people.removeConfirmBody,
          stillOwes: t.people.removeStillOwes,
          isOwed: t.people.removeIsOwed,
        },
      }),
      confirmLabel: t.people.removeFromGroup,
      tone: 'danger',
      onConfirm: async () => {
        setStatus(null);
        try {
          await removeFromGroup.mutateAsync(member.id);
          toast.show(fill(t.people.removedToast, { name: realName }));
          const { equal, custom } = classifyDepartedExpenses(
            expenses.rows,
            member.id,
            undefined,
            departedIds(everyone.data),
          );
          if (!equal.length && !custom.some((c) => !c.noneRemaining)) return true;
          // The member list comes from the mirror; pull the successful removal before opening it.
          await syncEngine.flush({ groupIds: [groupId] }).catch(() => undefined);
          router.push(`/group/${groupId}/departed/${member.id}`);
          return true;
        } catch (caught) {
          fail(friendlyError(caught, t.couldNotSave, 'settings.removeMember'));
          return false;
        }
      },
    });
  };

  const toggleRole = (member: MemberRow): void => {
    if (setRole.isPending || isGhost(member)) return;
    setStatus(null);
    setRole.mutate(
      { memberId: member.id, role: member.role === 'admin' ? 'member' : 'admin' },
      {
        onSuccess: () => setStatus(t.account.saved),
        onError: (caught) => fail(friendlyError(caught, t.couldNotSave, 'settings.setRole')),
      },
    );
  };

  const pendingLinkFor = (memberId: string) =>
    links.data?.find((ask) => ask.member_id === memberId) ?? null;

  /** The same person is already here: fold the placeholder into them. */
  const confirmMerge = async (
    member: MemberRow,
    into: { memberId: string; name: string },
  ): Promise<void> => {
    const placeholderName = member.ghost_name ?? t.misc.someone;
    const balance = ledger.balances.get(member.id) ?? 0n;
    const involved = expenses.rows.filter((expense) =>
      expense.currentVersion?.shares.some((share) => share.member_id === member.id),
    );
    const ok = await confirm({
      title: fill(t.link.mergeConfirmTitle, { name: placeholderName, who: into.name }),
      body: fill(t.link.mergeConfirmBody, {
        name: placeholderName,
        who: into.name,
        expenses: plural(locale, involved.length, t.link.mergeExpenses),
        balance: format(money(balance < 0n ? -balance : balance, currency as CurrencyCode), {
          locale,
        }),
      }),
      confirmLabel: t.link.mergeAction,
      tone: 'danger',
    });
    if (!ok) return;
    setStatus(null);
    mergeInto.mutate(
      { memberId: member.id, intoMemberId: into.memberId },
      {
        onSuccess: (verdict) => {
          if (!verdict.ok) fail(linkReasonText(verdict.reason, t));
        },
        onError: (caught) => fail(friendlyError(caught, t.link.failed, 'settings.merge')),
      },
    );
  };

  /** The person is not in this group: ask them; nothing attaches until they say yes. */
  const confirmAsk = async (member: MemberRow, person: LinkPerson): Promise<void> => {
    const placeholderName = member.ghost_name ?? t.misc.someone;
    const me = (members.data ?? []).find((row) => isViewer(row, viewerId));
    const ok = await confirm({
      title: fill(t.link.askConfirmTitle, { who: person.name }),
      body: fill(t.link.askConfirmBody, {
        me: me ? displayName(me, null, blockedIds, t.misc.someone) : t.misc.someone,
        name: placeholderName,
        group: groupName,
      }),
      confirmLabel: t.link.askAction,
    });
    if (!ok) return;
    setStatus(null);
    requestLink.mutate(
      { memberId: member.id, targetProfileId: person.profileId },
      {
        onSuccess: (verdict) => {
          if (verdict.ok) {
            setStatus(fill(t.link.askSent, { who: person.name }));
          } else if (verdict.reason === 'ALREADY_IN_GROUP' && verdict.member_id) {
            void confirmMerge(member, { memberId: verdict.member_id, name: person.name });
          } else {
            fail(linkReasonText(verdict.reason, t));
          }
        },
        onError: (caught) => fail(friendlyError(caught, t.link.failed, 'settings.link')),
      },
    );
  };

  const confirmCancelAsk = async (member: MemberRow): Promise<void> => {
    const ask = pendingLinkFor(member.id);
    if (!ask) return;
    const ok = await confirm({
      title: fill(t.link.waiting, { who: ask.target_name ?? t.misc.someone }),
      body: t.link.waitingHint,
      confirmLabel: t.link.cancelAsk,
      tone: 'danger',
    });
    if (!ok) return;
    cancelLink.mutate(ask.id, {
      onError: (caught) => fail(friendlyError(caught, t.link.failed, 'settings.linkCancel')),
    });
  };

  /**
   * The actions in a member's ⋮ menu. Open, role and remove are the ones the
   * member's own screen has always had; anything else a person can do to a
   * member joins this list, so the menu stays the one place to look.
   *
   * "Link to a Waves user" is admin-only and for placeholders only, exactly as
   * on the member screen; while an ask waits the row says so and a tap takes it back.
   */
  const toMenuItem = (action: MemberAction): OverflowMenuItem => ({
    icon: action.icon,
    label: action.title,
    subtitle: action.subtitle,
    tone: action.destructive ? 'danger' : 'default',
    disabled: !action.onPress,
    onPress: action.onPress,
  });
  const memberActions = (member: MemberRow): MemberAction[] => {
    const isMe = isViewer(member, viewerId);
    const ghost = isGhost(member);
    const actions: MemberAction[] = [
      {
        key: 'open',
        icon: 'person-outline',
        title: t.group.openMember,
        onPress: () => router.push(`/group/${groupId}/member/${member.id}`),
      },
    ];
    if (ghost && isAdmin && !member.left_at) {
      const ask = pendingLinkFor(member.id);
      actions.push(
        ask
          ? {
              key: 'link',
              icon: 'hourglass-outline',
              title: fill(t.link.waiting, { who: ask.target_name ?? t.misc.someone }),
              subtitle: t.link.waitingHint,
              onPress: cancelLink.isPending ? undefined : () => void confirmCancelAsk(member),
            }
          : {
              key: 'link',
              icon: 'link-outline',
              title: t.link.row,
              subtitle: fill(t.link.rowHint, { name: member.ghost_name ?? t.misc.someone }),
              onPress:
                mergeInto.isPending || requestLink.isPending
                  ? undefined
                  : () => setLinkFor(member.id),
            },
      );
    }
    if (isAdmin && !isMe) {
      // A guest (not on Waves) cannot hold a role, so the option is not drawn.
      if (!ghost) {
        actions.push({
          key: 'role',
          icon: member.role === 'admin' ? 'shield-outline' : 'shield-checkmark-outline',
          title: t.people.manageRole,
          subtitle:
            member.role === 'admin' ? t.people.currentRoleAdmin : t.people.currentRoleMember,
          onPress: () => toggleRole(member),
        });
      }
      if (!member.left_at) {
        actions.push({
          key: 'remove',
          icon: 'person-remove-outline',
          title: t.people.removeFromGroup,
          subtitle: t.people.removeFromGroupHint,
          destructive: true,
          onPress: () => void removeMember(member),
        });
      }
    }
    return actions;
  };

  const divider = <Divider />;
  const chevron = (
    <Ionicons
      name={directionalIcon('chevron-forward')}
      size={iconSize.md}
      color={theme.color.textMuted}
    />
  );
  // The kinds a group can be, with the icons the create screen's chips wear.
  const typeOptions: { value: GroupType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { value: GroupType.Trip, label: t.extras.typeTrip, icon: 'airplane' },
    { value: GroupType.Home, label: t.extras.typeHome, icon: 'home' },
    { value: GroupType.Event, label: t.extras.typeEvent, icon: 'sparkles' },
    { value: GroupType.Friends, label: t.extras.typeFriends, icon: 'people-circle' },
    { value: GroupType.Other, label: t.extras.typeOther, icon: 'people' },
  ];
  // The column is NOT NULL DEFAULT 'other' on the server, so a missing value
  // only means a mirror row that predates this field syncing: fall back to that
  // same default so the current kind always shows.
  const groupType = group.data.type ?? GroupType.Other;
  const isCompany = groupType === GroupType.Company;
  const shows = groupSettingsRows(group.data);
  const currentType = typeOptions.find((option) => option.value === groupType) ?? typeOptions[5]!;
  const hasDates = groupType === GroupType.Trip || groupType === GroupType.Event;
  const datesSummary = (() => {
    const from = tripDateFromIso(group.data.start_date);
    const to = tripDateFromIso(group.data.end_date);
    if (!from) return t.pickers.notSet;
    const fmt = gregorianFormatter(locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const text = (value: Date): string => fmt?.format(value) ?? value.toDateString();
    return to ? `${text(from)} ${locale === 'ar' ? '←' : '→'} ${text(to)}` : text(from);
  })();

  const exitButton = (
    <Pressable
      accessibilityRole="button"
      ref={exitMenu.ref('header')}
      collapsable={false}
      accessibilityLabel={t.group.exitActions}
      hitSlop={10}
      onPress={() => exitMenu.open('header', () => setExitOpen(true))}
    >
      <Ionicons name="ellipsis-vertical" size={iconSize.xl} color={theme.color.text} />
    </Pressable>
  );
  const openBranding = () => setBrandingOpen(true);
  // Company: tiles that go somewhere. Branding only for an admin (the logo card is theirs).
  const companyTiles = [
    {
      key: 'team',
      icon: 'people-outline' as const,
      title: t.company.barTeam,
      subtitle: countLabel ?? undefined,
      onPress: () => router.push(`/group/${groupId}/company-team`),
    },
    {
      key: 'currency',
      icon: 'cash-outline' as const,
      title: t.company.tileCurrency,
      subtitle:
        tripRateStore.rows.length > 0
          ? [currency, ...tripRateStore.rows.map((row) => row.from)].join(', ')
          : fill(t.fx.currencyOnly, { currency }),
      onPress: () => setRatesOpen(true),
    },
    {
      key: 'details',
      icon: 'business-outline' as const,
      title: t.company.tileDetails,
      subtitle: `${t.companyDetails.address}, ${t.companyDetails.phone}`,
      onPress: () => router.push(`/group/${groupId}/company-details`),
    },
    ...(isAdmin
      ? [
          {
            key: 'branding',
            icon: 'image-outline' as const,
            title: t.company.tileBranding,
            subtitle: t.company.tileBrandingHint,
            onPress: openBranding,
          },
        ]
      : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
      {/* A company's photo hero scrolls away with the body; the plain header stays pinned. */}
      {isCompany ? null : (
        <PlainHeader title={t.group.settings} trailing={exitButton} collapse={collapse} />
      )}
      <StatusScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: clearance }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {isCompany ? (
          <ScenicHeader title={t.company.companySettings} action={exitButton} />
        ) : (
          <LargeTitle collapse={collapse} title={t.group.settings} padded />
        )}

        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            gap: isCompany ? theme.spacing.xl : theme.spacing.lg,
            marginTop: isCompany ? -SCENIC_OVERLAP : 0,
          }}
        >
          {/* Changes save as they are made, so a plain "Saved" is not news;
              only other messages (an error, a person added) are shown. */}
          {status && status !== t.account.saved ? (
            <Text
              variant="caption"
              tone={statusFailed ? 'negative' : 'positive'}
              accessibilityRole={statusFailed ? 'alert' : undefined}
            >
              {status}
            </Text>
          ) : null}
          {/* A company deletes from the header menu, and its actions card is
              folded away under "More", so a refused delete is said up here. */}
          {isCompany && deleteError !== null ? (
            <Callout tone="negative">{deleteError}</Callout>
          ) : null}

          {/* One card: the group (cover, name, members, when it began) and, under
              hairlines, everything about how it is set up, each as a circular
              tile, a title, a quiet subtitle and a trailing control. Country is
              what the settle screen's payment rails follow. Settles in is what
              the group counts in; only an admin can choose it, and it stops being
              a control once anything depends on it: either entries counted in it,
              or pinned rates whose stored ratios all convert into it. Trip rates
              can be re-pinned at any time, because a bill keeps the rate it was
              saved with (ADR-003). The last row is whether foreign bills count in
              that currency at their own saved rates (ADR-003 amendment): on for
              new groups; an existing group opts in once every foreign bill has a
              rate. */}
          {isCompany ? (
            <CompanySettingsTop
              photoPath={group.data.photo_path}
              busy={uploading}
              name={groupName}
              meta={[countLabel, createdLabel]
                .filter((part): part is string => Boolean(part))
                .map((part) => part.replace(/ /g, ' '))
                .join(' • ')}
              onEditName={() => setEditOpen(true)}
              onLogo={isAdmin ? openBranding : undefined}
              tiles={companyTiles}
            />
          ) : (
            <StandardCard style={{ paddingVertical: theme.spacing.xs }}>
              <Row
                style={{
                  alignItems: 'center',
                  gap: theme.spacing.md,
                  paddingVertical: theme.spacing.md,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.group.changeCover}
                  onPress={() => setCoverOpen(true)}
                >
                  <GroupPhoto
                    photoPath={group.data.photo_path}
                    emoji={group.data.cover_emoji}
                    color={group.data.cover_color}
                    size={72}
                    busy={uploading}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      right: -2,
                      bottom: -2,
                      width: 28,
                      height: 28,
                      borderRadius: theme.radius.pill,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.selectedFill,
                      borderWidth: 2,
                      borderColor: theme.color.surface,
                    }}
                  >
                    <Ionicons name="camera" size={14} color={theme.color.onSelectedFill} />
                  </View>
                </Pressable>
                <View style={{ flex: 1, gap: 2 }}>
                  <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
                    <Text
                      variant="heading"
                      numberOfLines={1}
                      style={{
                        fontSize: theme.typography.title.fontSize,
                        fontWeight: '800',
                        flexShrink: 1,
                      }}
                    >
                      {groupName}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isCompany ? t.company.editBusiness : t.group.editGroup}
                      hitSlop={10}
                      onPress={() => setEditOpen(true)}
                    >
                      <Ionicons
                        name="create-outline"
                        size={iconSize.md}
                        color={theme.color.brand}
                      />
                    </Pressable>
                  </Row>
                  <Row style={{ alignItems: 'center', gap: theme.spacing.xs, flexWrap: 'wrap' }}>
                    {/* The kind of group, tappable: it only changes the label, cover
                        default and trip affordances; nothing already recorded moves. */}
                    {!isCompany ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${t.extras.groupTypeTitle}: ${currentType.label}`}
                        hitSlop={8}
                        onPress={() => setTypeOpen(true)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                      >
                        <Ionicons
                          name={currentType.icon}
                          size={iconSize.sm}
                          color={theme.color.brand}
                        />
                        <Text
                          variant="caption"
                          style={{ color: theme.color.brand, fontWeight: '600' }}
                        >
                          {currentType.label}
                        </Text>
                        <Text variant="caption" tone="muted">
                          {'\u2022'}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Text variant="caption" tone="muted" numberOfLines={2}>
                      {/* Non-breaking spaces keep each part whole, so a narrow
                        screen wraps between them rather than inside "4 members". */}
                      {[countLabel, createdLabel]
                        .filter((part): part is string => Boolean(part))
                        .map((part) => part.replace(/ /g, '\u00A0'))
                        .join(' \u2022 ')}
                    </Text>
                  </Row>
                </View>
              </Row>
              {/* Trip and event dates appear for a trip or an event and go when the
              type changes. */}
              {hasDates ? (
                <>
                  {divider}
                  <ListRow
                    leading={
                      <RowTile tint={theme.color.positiveSoft}>
                        <Ionicons
                          name="calendar-outline"
                          size={iconSize.lg}
                          color={theme.color.positive}
                        />
                      </RowTile>
                    }
                    title={t.extras.datesRow}
                    subtitle={datesSummary}
                    trailing={chevron}
                    onPress={() => setDatesOpen(true)}
                  />
                </>
              ) : null}
              {divider}
              {/* The currencies this group is also paid in, beside its own: one per
              pinned rate. Any kind of group — a flat with a bill in dollars
              counts as much as a trip — and the same sheet of rates behind it. */}
              <ListRow
                leading={
                  <RowTile tint={theme.color.warningSoft}>
                    <Ionicons name="cash-outline" size={iconSize.lg} color={theme.color.warning} />
                  </RowTile>
                }
                title={t.fx.otherCurrencies}
                subtitle={
                  tripRateStore.rows.length > 0
                    ? `${currency} · ${tripRateStore.rows.map((row) => row.from).join(', ')}`
                    : fill(t.fx.currencyOnly, { currency })
                }
                trailing={chevron}
                onPress={() => setRatesOpen(true)}
              />
              {familiesOn && shows.families ? (
                <>
                  {divider}
                  <ListRow
                    leading={
                      <RowTile tint={theme.color.brandSoft}>
                        <Ionicons
                          name="people-outline"
                          size={iconSize.lg}
                          color={theme.color.brand}
                        />
                      </RowTile>
                    }
                    title={t.families.title}
                    subtitle={
                      families.length > 0
                        ? `${plural(locale, families.length, t.families.summary)} · ${plural(
                            locale,
                            families.reduce((sum, family) => sum + family.members.length, 0),
                            t.families.people,
                          )}`
                        : t.families.rowHint
                    }
                    trailing={chevron}
                    onPress={() => router.push(`/group/${groupId}/families`)}
                  />
                </>
              ) : null}
              {shows.tag ? (
                <>
                  {divider}
                  {/* The member's own short tag, shown instead of the automatic type tag
              on Home and the group header: one row here, edited in a sheet. */}
                  <ListRow
                    leading={
                      <RowTile tint={theme.color.brandSoft}>
                        <Ionicons
                          name="pricetag-outline"
                          size={iconSize.lg}
                          color={theme.color.brand}
                        />
                      </RowTile>
                    }
                    title={t.extras.tagLabel}
                    subtitle={tag.trim() || t.extras.tagPlaceholder}
                    trailing={chevron}
                    onPress={() => setTagOpen(true)}
                  />
                </>
              ) : null}
            </StandardCard>
          )}
          <MissingRatesCard groupId={groupId} />
          {!isCompany ? (
            <View style={{ gap: theme.spacing.md }}>
              <SectionHeader title={t.group.dataSection} />
              <StandardCard style={{ paddingHorizontal: 14, paddingVertical: 8 }}>
                {canImport ? (
                  <ListRow
                    leading={
                      <RowTile tint={theme.color.brandSoft}>
                        <Ionicons
                          name="cloud-upload-outline"
                          size={iconSize.lg}
                          color={theme.color.brand}
                        />
                      </RowTile>
                    }
                    title={t.groupImport.menu}
                    divider
                    onPress={() => router.push(`/group/${groupId}/import`)}
                  />
                ) : null}
                <ListRow
                  leading={
                    <RowTile tint={theme.color.brandSoft}>
                      <Ionicons
                        name="download-outline"
                        size={iconSize.lg}
                        color={theme.color.brand}
                      />
                    </RowTile>
                  }
                  title={t.groupExport.menu}
                  divider={!!storageUsage.data}
                  onPress={() => router.push(`/group/${groupId}/export`)}
                />
                {storageUsage.data ? (
                  <ListRow
                    leading={
                      <RowTile tint={theme.color.brandSoft}>
                        <Ionicons
                          name="cloud-outline"
                          size={iconSize.lg}
                          color={theme.color.brand}
                        />
                      </RowTile>
                    }
                    title={t.photos.storageRow}
                    subtitle={fill(t.photos.storageOf, {
                      used: formatBytes(storageUsage.data.usedBytes, locale),
                      cap: formatBytes(storageUsage.data.capBytes, locale),
                    })}
                    onPress={() => router.push('/settings/storage')}
                  />
                ) : null}
              </StandardCard>
            </View>
          ) : null}
          {isCompany && companyView.isAdmin && !companyView.suspended ? (
            <StandardCard>
              <ListRow
                leading={
                  <RowTile tint={theme.color.brandSoft}>
                    <Ionicons name="cloud-upload-outline" size={20} color={theme.color.brand} />
                  </RowTile>
                }
                title={t.companyImport.menuRow}
                subtitle={t.companyImport.menuRowSub}
                subtitleLines={2}
                onPress={() => router.push(`/group/${groupId}/company-import`)}
              />
            </StandardCard>
          ) : null}
          {isCompany && companyView.isOwner ? (
            <View style={{ gap: theme.spacing.md }}>
              <SectionHeader title={t.company.companyRulesTitle} />
              <CompanyRules groupId={groupId} view={companyView} part="main" />
            </View>
          ) : null}
          {isCompany ? (
            <StandardCard style={{ paddingHorizontal: 14, paddingVertical: 8 }}>
              <ListRow
                leading={
                  <RowTile tint={theme.color.brandSoft}>
                    <Ionicons
                      name="settings-outline"
                      size={iconSize.lg}
                      color={theme.color.brand}
                    />
                  </RowTile>
                }
                title={t.company.moreSettings}
                subtitle={t.company.moreSettingsHint}
                subtitleLines={2}
                trailing={
                  <Ionicons
                    name={moreOpen ? 'chevron-up' : directionalIcon('chevron-forward')}
                    size={iconSize.sm}
                    color={theme.color.textFaint}
                  />
                }
                onPress={() => setMoreOpen((open) => !open)}
              />
            </StandardCard>
          ) : null}
          {isCompany && moreOpen && companyView.isOwner ? (
            <>
              <CompanyRules groupId={groupId} view={companyView} part="more" />
              <AgentAccessSection groupId={groupId} />
            </>
          ) : null}

          {/* A company's people live in People (company bar), not here. */}
          {!isCompany ? (
            <View style={{ gap: theme.spacing.md }}>
              <SectionHeader
                title={fill(t.group.membersTitle, { n: memberCount })}
                trailing={
                  <Pressable
                    hitSlop={{ top: 3, bottom: 3 }}
                    accessibilityRole="button"
                    accessibilityLabel={t.group.addMembers}
                    onPress={() => {
                      // Nothing in the sheet should be typing yet: drop any focus
                      // left on the page's own fields so the keyboard does not
                      // open over the sheet. The name field is focused by a tap.
                      Keyboard.dismiss();
                      setAddOpen(true);
                    }}
                    style={{
                      minHeight: 38,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.spacing.sm,
                      paddingHorizontal: theme.spacing.lg,
                      borderRadius: theme.radius.pill,
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <Ionicons
                      name="person-add-outline"
                      size={iconSize.base}
                      color={theme.color.brand}
                    />
                    <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
                      {t.group.addMembers}
                    </Text>
                  </Pressable>
                }
              />

              {/* The picker routes close the sheet before the people come back, so
                their progress and any refusal are shown here, on the page, where
                the person is looking. While the sheet is open it shows its own. */}
              {!addOpen && addingContacts ? <ActivityIndicator color={theme.color.brand} /> : null}
              {!addOpen && addError ? <Callout tone="negative">{addError}</Callout> : null}

              {/* The roster, so seeing who is in the group costs no tap through to
                the members screen. A row opens the person; ⋮ lists what can be
                done to them. */}
              <StandardCard>
                {(members.data ?? []).map((member, memberIndex, roster) => {
                  const isMe = isViewer(member, viewerId);
                  const ghost = isGhost(member) || isBlockedMember(member, blockedIds);
                  return (
                    <ListRow
                      key={member.id}
                      title={displayName(member, viewerId, blockedIds, t.misc.someone)}
                      subtitle={
                        isGhost(member)
                          ? pendingLinkFor(member.id)
                            ? fill(t.link.waiting, {
                                who: pendingLinkFor(member.id)?.target_name ?? t.misc.someone,
                              })
                            : (inviteLabel(inviteStates.get(member.id), t) ?? t.notJoinedYet)
                          : // A handle carries a name, an address or a phone number,
                            // so a blocked person's is masked here exactly as it is
                            // on the members screen.
                            isBlockedMember(member, blockedIds)
                            ? deviceSupportsUpi()
                              ? t.misc.noUpiYet
                              : t.misc.noPaymentYet
                            : // The rail pair, not the legacy UPI column alone.
                              (payableAt(member)?.handle ??
                              (deviceSupportsUpi() ? t.misc.noUpiYet : t.misc.noPaymentYet))
                      }
                      leading={
                        <PersonAvatar
                          member={member}
                          name={displayName(member, viewerId, blockedIds, t.misc.someone)}
                          ghost={ghost}
                        />
                      }
                      onPress={() => router.push(`/group/${groupId}/member/${member.id}`)}
                      divider={memberIndex < roster.length - 1}
                      trailing={
                        <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
                          {familiesOn && familyOf(group.data?.units, member.id) ? (
                            <View
                              style={{
                                paddingHorizontal: theme.spacing.md,
                                paddingVertical: 4,
                                borderRadius: theme.radius.pill,
                                backgroundColor: theme.color.brandSoft,
                              }}
                            >
                              <Text
                                variant="caption"
                                style={{ color: theme.color.brand, fontWeight: '700' }}
                              >
                                {familyOf(group.data?.units, member.id)?.name}
                              </Text>
                            </View>
                          ) : null}
                          {member.role === 'admin' && !isGhost(member) ? (
                            <View
                              style={{
                                paddingHorizontal: theme.spacing.md,
                                paddingVertical: 4,
                                borderRadius: theme.radius.pill,
                                backgroundColor: theme.color.brand,
                              }}
                            >
                              <Text
                                variant="caption"
                                style={{ color: theme.color.onBrand, fontWeight: '700' }}
                              >
                                {t.group.adminTitle}
                              </Text>
                            </View>
                          ) : null}
                          <MoneyText
                            amount={ledger.balances.get(member.id) ?? 0n}
                            currency={currency}
                            locale={locale}
                            mode="balance"
                            direction={directionForViewer(
                              ledger.balances.get(member.id) ?? 0n,
                              isMe,
                            )}
                          />
                          {isMe ? null : (
                            <Pressable
                              ref={rowMenu.ref(member.id)}
                              collapsable={false}
                              accessibilityRole="button"
                              accessibilityLabel={`${t.group.memberMenu}: ${displayName(member, null, blockedIds, t.misc.someone)}`}
                              hitSlop={8}
                              onPress={() => rowMenu.open(member.id, () => setMenuFor(member.id))}
                            >
                              <Ionicons
                                name="ellipsis-vertical"
                                size={iconSize.lg}
                                color={theme.color.textMuted}
                              />
                            </Pressable>
                          )}
                        </Row>
                      }
                    />
                  );
                })}
              </StandardCard>
            </View>
          ) : null}

          {!isCompany || moreOpen ? (
            <View style={{ gap: theme.spacing.md }}>
              <SectionHeader title={word.actions} />
              <StandardCard>
                {/* ADR-009: simplification is presentation only — the pairwise ledger
                underneath is untouched, so this is safe to toggle at any time.
                Mute is this person's own switch, not the group's: pushes about
                the group stop reaching them, the inbox keeps everything, and the
                others are never told (the `group_mutes` migration). */}
                {/* Shared pot: only a group already in pool mode shows this, so it
                    has a way back to tracking who owes whom. New groups are never
                    asked; they start on the split ledger. Open balances stay until
                    settled, so the switch is allowed with a note. */}
                {shows.sharedPot && isPoolGroup(group.data) ? (
                  <ListRow
                    leading={chip('people-outline', null)}
                    title={t.household.settingsTitle}
                    subtitle={
                      isAdmin
                        ? t.household.shareBody
                        : `${t.household.shareBody} · ${t.household.adminOnly}`
                    }
                    subtitleLines={2}
                    divider
                    onPress={isAdmin ? () => void switchMode() : undefined}
                  />
                ) : null}
                {/* A company records, never splits: nothing to simplify. */}
                {shows.simplify ? (
                  <ListRow
                    leading={chip('swap-horizontal', null)}
                    title={t.group.simplifyDebts}
                    subtitle={t.group.simplifyDebtsSub}
                    subtitleLines={2}
                    titleAccessory={infoDot('simplify', t.group.simplifyDebts)}
                    footer={infoText('simplify', t.group.simplifyDebtsBody)}
                    divider
                    trailing={
                      <Toggle
                        value={group.data.simplify_debts}
                        onValueChange={(value) =>
                          updateGroup.mutate(
                            { simplify_debts: value },
                            { onError: () => toast.show(t.couldNotSave, 'negative') },
                          )
                        }
                        accessibilityLabel={t.group.simplifyDebts}
                      />
                    }
                  />
                ) : null}
                <ListRow
                  leading={chip('notifications-outline', null)}
                  title={t.group.muteNotifications}
                  subtitle={word.muteSub}
                  subtitleLines={2}
                  titleAccessory={infoDot('mute', t.group.muteNotifications)}
                  footer={infoText('mute', t.group.muteNotificationsBody)}
                  trailing={
                    <Toggle
                      value={muted}
                      onValueChange={(value) =>
                        setGroupMute.mutate(
                          { groupId, muted: value },
                          { onError: () => toast.show(t.couldNotSave, 'negative') },
                        )
                      }
                      accessibilityLabel={t.group.muteNotifications}
                    />
                  }
                  divider
                />
                {group.data?.isDemo ? (
                  // The demo group has exactly one way out — archiving and leaving
                  // both assume a real membership and a real server row, neither
                  // of which this group has.
                  <ListRow
                    leading={chip('flask-outline', theme.color.negative)}
                    title={t.demo.removeAction}
                    subtitle={t.demo.removeHint}
                    destructive
                    onPress={() => void removeDemo()}
                  />
                ) : (
                  <>
                    {shows.duplicate ? (
                      <ListRow
                        leading={chip('copy-outline', theme.color.brand)}
                        title={t.clone.duplicateTitle}
                        subtitle={t.clone.duplicateHint}
                        onPress={() => router.push(`/new-group?from=${groupId}`)}
                        divider
                      />
                    ) : null}
                    <ListRow
                      leading={chip(
                        isFavorite(groupId) ? 'star' : 'star-outline',
                        theme.color.warning,
                      )}
                      title={t.clone.favoriteTitle}
                      subtitle={isCompany ? t.clone.favoriteHintBusiness : t.clone.favoriteHint}
                      subtitleLines={2}
                      divider
                      trailing={
                        <Toggle
                          value={isFavorite(groupId)}
                          onValueChange={() => toggleFavorite(groupId)}
                          accessibilityLabel={t.clone.favoriteTitle}
                        />
                      }
                    />
                    {/* Archive, leave and delete are rare and final, so they share
                      one row that opens a menu, dropped from the row itself,
                      instead of taking three. */}
                    <View ref={exitMenu.ref('row')} collapsable={false}>
                      <ListRow
                        leading={chip('exit-outline', theme.color.negative)}
                        // A member can only leave (archive and delete are an admin's), so
                        // the row says that and leaves at once, rather than promising a
                        // menu of three that holds one.
                        title={isAdmin ? t.group.exitActions : word.leave}
                        subtitle={isAdmin ? t.group.exitActionsHint : word.leaveHint}
                        onPress={() =>
                          isAdmin ? exitMenu.open('row', () => setExitOpen(true)) : void leave()
                        }
                      />
                    </View>
                  </>
                )}
              </StandardCard>
              {/* Why the group is still here, under the card rather than fading: a
                refused delete leaves the screen looking exactly as it did. The
                unsettled warning lives in the confirm dialog itself. */}
              {!isCompany && deleteError !== null ? (
                <Callout tone="negative">{deleteError}</Callout>
              ) : null}
            </View>
          ) : null}
        </View>
      </StatusScrollView>

      {isCompany && isAdmin ? (
        <Sheet
          visible={brandingOpen}
          onClose={() => setBrandingOpen(false)}
          title={t.company.tileBranding}
          closeLabel={t.common.close}
        >
          <CompanyLogoField
            photoPath={group.data.photo_path}
            busy={uploading}
            onImage={saveLogo}
            onRemove={dropPhoto}
            errorAction={{
              forError: t.company.logoTwoStep,
              label: t.company.logoTwoStepVerify,
              onPress: () => {
                setBrandingOpen(false);
                router.push('/settings/two-step');
              },
            }}
          />
          <Text variant="body" style={{ fontWeight: '700', marginTop: theme.spacing.lg }}>
            {t.claim.companyTemplate}
          </Text>
          <Text variant="caption" tone="muted" style={{ marginBottom: theme.spacing.sm }}>
            {t.claim.companyTemplateHint}
          </Text>
          <SegmentedPills
            options={availableClaimTemplates().map((id) => ({
              value: id,
              label:
                id === 'classic'
                  ? t.claim.templateClassic
                  : id === 'compact'
                    ? t.claim.templateCompact
                    : t.claim.templateModern,
            }))}
            value={resolveClaimTemplate({ companyDefault: group.data.company_claim_template })}
            onChange={(next) => void saveClaimTemplate(next)}
          />
        </Sheet>
      ) : null}
      <Sheet
        visible={typeOpen}
        onClose={() => setTypeOpen(false)}
        title={t.extras.groupTypeTitle}
        closeLabel={t.common.close}
      >
        {typeOptions.map((option, index) => (
          <ListRow
            key={option.value}
            leading={
              <RowTile tint={theme.color.brandSoft}>
                <Ionicons name={option.icon} size={iconSize.lg} color={theme.color.brand} />
              </RowTile>
            }
            title={option.label}
            trailing={
              option.value === groupType ? (
                <Ionicons name="checkmark" size={iconSize.lg} color={theme.color.brand} />
              ) : null
            }
            divider={index < typeOptions.length - 1}
            onPress={() => {
              setTypeOpen(false);
              if (option.value !== groupType) {
                updateGroup.mutate(
                  { type: option.value },
                  {
                    onSuccess: () => setStatus(t.account.saved),
                    onError: () => fail(t.couldNotSave),
                  },
                );
              }
            }}
          />
        ))}
      </Sheet>

      <Sheet
        visible={datesOpen}
        onClose={() => setDatesOpen(false)}
        closeLabel={t.common.close}
        style={{ maxHeight: '90%' }}
      >
        {/* Mounted only while open, so each opening starts a fresh draft from
            the saved range and closing discards it. */}
        {datesOpen ? (
          <DatesSheetBody
            group={group.data}
            locale={locale}
            forEvent={groupType === GroupType.Event}
            onClose={() => setDatesOpen(false)}
            onSave={(patch) =>
              updateGroup.mutate(patch, {
                onSuccess: () => setStatus(t.account.saved),
                onError: () => fail(t.couldNotSave),
              })
            }
          />
        ) : null}
      </Sheet>

      <Sheet
        visible={ratesOpen}
        onClose={() => setRatesOpen(false)}
        closeLabel={t.common.close}
        style={{ maxHeight: '90%' }}
      >
        <OtherCurrenciesSheetBody
          store={tripRateStore}
          groupCurrency={currency}
          canEdit={isAdmin}
          forTrip={groupType === GroupType.Trip}
          onClose={() => setRatesOpen(false)}
          groupId={groupId}
          currencyLocked={!canChangeCurrency}
          onChangeCurrency={(default_currency) =>
            updateGroup.mutate(
              { default_currency },
              { onSuccess: () => setStatus(t.account.saved), onError: () => fail(t.couldNotSave) },
            )
          }
          convertOn={group.data?.convert_to_group_currency === true}
          isAdmin={isAdmin}
          settlementCount={liveSettlementCount}
        />
      </Sheet>

      {/* Leaving with a balance: settle first, or leave anyway (the server allows
          it). Only reached through `leave()`, so the balance is never zero here. */}
      <SettleFirstDialog
        visible={settleFirstOpen}
        onClose={() => setSettleFirstOpen(false)}
        amount={format(
          money(
            ledger.myBalance < 0n ? -ledger.myBalance : ledger.myBalance,
            ledger.myCurrency as CurrencyCode,
          ),
          { locale },
        )}
        onSettle={() => {
          setSettleFirstOpen(false);
          router.push(settleHref(groupId));
        }}
        onLeaveAnyway={async () => {
          await leaveNow();
          setSettleFirstOpen(false);
        }}
      />

      {/* The "Add someone" sheet, opened from "Add members". */}
      <Sheet visible={tagOpen} onClose={() => setTagOpen(false)} closeLabel={t.common.close}>
        {/* Mounted only while open: each opening starts a draft from the saved
            tag, and closing any other way than Save discards it. */}
        {tagOpen ? (
          <TagSheetBody
            value={tag}
            onClose={() => setTagOpen(false)}
            onSave={(next) => {
              setTag(next);
              commitTag(next);
            }}
          />
        ) : null}
      </Sheet>

      <OverflowMenu
        visible={exitOpen}
        onClose={() => setExitOpen(false)}
        anchor={exitMenu.anchor}
        items={[
          // Archiving is the group's, so only an admin is offered it.
          ...(isAdmin
            ? [
                {
                  icon: 'archive-outline',
                  label: archived ? t.group.unarchive : word.archive,
                  subtitle: archived ? t.group.unarchiveHint : t.group.archiveHintShort,
                  onPress: () => {
                    if (archived) unarchive();
                    else void archive();
                  },
                } as OverflowMenuItem,
              ]
            : []),
          {
            icon: 'person-remove-outline',
            label: word.leave,
            subtitle: word.leaveHint,
            tone: 'danger',
            onPress: () => void leave(),
          },
          ...(isAdmin
            ? [
                {
                  icon: 'trash-outline' as const,
                  label: word.delete,
                  subtitle: t.group.deleteHintShort,
                  tone: 'danger' as const,
                  disabled: deleteGroup.isPending,
                  onPress: () => void confirmDelete(),
                },
              ]
            : []),
        ]}
      />

      <Sheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        title={t.people.addSomeone}
        closeLabel={t.common.close}
      >
        {/* The ways in, each one named.

              This section used to ask you to guess. A text field with nothing
              over it but the words "Add someone", a ghost button under it
              reading "Browse my contacts", and — four rows further down the
              page, in a card of its own — the invite link. Three different ways
              of getting a person into the group, and none of the three said
              where that person was coming from before you pressed it; the one
              most people actually want (send a link, they join themselves) did
              not look like part of adding anybody at all.

              So the doors come first, as rows with a mark, a name and a line
              saying what the tap does, ordered by how often each is the right
              answer rather than alphabetically. Typing a name follows under a
              rule, as the fallback it is — the same shape the members screen
              settled on, drawn in this screen's own row idiom.

              `ListRow` rather than a `DetailRow`: these are entries you *open*,
              each with a name and a subtitle, not facts about the group with a
              value on the right. That is the row this screen already wears for
              duplicate, favourite and the three ways out, so the section reads
              as part of the page instead of introducing a fourth kind of row.

              Missing, and worth saying out loud: the people already in your
              other groups — the same friends, a new trip — which is very likely
              the commonest reason this section is opened. No flow exists for it
              yet, and a row leading nowhere is worse than no row, so none is
              drawn (see `lib/addSomeoneRoutes`). */}
        {/* Family and couple: invited by phone number only; everyone joins with
          their own Waves account, so there is no add-by-name here. */}
        {isFamilyType(groupType) ? (
          <FamilyInviteForm groupId={groupId} />
        ) : (
          <View style={{ gap: theme.spacing.md }}>
            {/* The hairline belongs to the gap, not to the row: drawn by the
                row itself it would leave a stray line under the last one. Keyed
                off the position in the list that was actually returned, so a
                row that is absent (no address book) takes its divider with it
                rather than leaving a line with nothing on one side of it. */}
            <View>
              {routes.map((route, index) => (
                <Fragment key={route.key}>
                  {index > 0 ? (
                    <View style={{ height: 1, backgroundColor: theme.color.border }} />
                  ) : null}
                  <ListRow
                    title={route.title}
                    subtitle={route.hint}
                    // The name alone says a place, not an act. A reader hears
                    // both halves — "From your contacts, pick names out of this
                    // phone's address book" — which is the whole point of the
                    // rewrite and would be lost to a label of just the title.
                    accessibilityLabel={route.spoken}
                    leading={
                      <Ionicons
                        name={route.icon}
                        size={iconSize.xl}
                        color={theme.color.textMuted}
                      />
                    }
                    onPress={() => openRoute(route)}
                    trailing={
                      <Ionicons
                        // Content, not layout: RN mirrors the row in RTL but
                        // leaves the glyph pointing whichever way it was drawn.
                        name={directionalIcon('chevron-forward')}
                        size={iconSize.md}
                        color={theme.color.textFaint}
                      />
                    }
                  />
                </Fragment>
              ))}
            </View>

            {/* A rule with the alternative written into it, so the field below
                reads as the other way rather than as the only way — the same
                divider, and the same string, the members screen uses. */}
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
              <Text variant="micro" tone="faint">
                {t.people.orByName}
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
            </Row>

            <Row style={{ gap: theme.spacing.sm }}>
              <TextInput
                value={newName}
                autoFocus={false}
                onChangeText={setNewName}
                placeholder={t.people.namePlaceholder}
                placeholderTextColor={theme.color.textFaint}
                accessibilityLabel={t.common.name}
                onSubmitEditing={addMember}
                // Both add flows drive the one `addGhost` mutation and the one
                // `addError`; gate each on the other so a name typed mid-batch
                // cannot race the contacts loop and clobber its result.
                editable={!addGhost.isPending && !addingContacts}
                returnKeyType="done"
                style={{
                  flex: 1,
                  fontSize: theme.typography.heading.fontSize,
                  fontWeight: '600',
                  color: theme.color.text,
                  paddingVertical: theme.spacing.sm,
                }}
              />
              <Button
                label={t.add}
                size="sm"
                variant="secondary"
                disabled={!newName.trim() || addGhost.isPending || addingContacts}
                onPress={addMember}
              />
            </Row>

            {/* Every way in is a row above; what is left at the foot of the
                card is the one spinner and the one error line, because all of
                them drive the same mutation and beside-the-button would mean
                three of each. */}
            {addingContacts ? <ActivityIndicator color={theme.color.brand} /> : null}
            {justAdded ? (
              <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
                <Ionicons name="checkmark-circle" size={iconSize.md} color={theme.color.positive} />
                <Text variant="caption" tone="muted">
                  {justAdded}
                </Text>
              </Row>
            ) : null}
            {addError ? <Callout tone="negative">{addError}</Callout> : null}
          </View>
        )}
      </Sheet>

      {/* One sheet for the cover: icon and colour, or a photo. */}
      <GroupCoverSheet
        visible={coverOpen}
        onClose={() => setCoverOpen(false)}
        value={group.data.cover_emoji}
        color={group.data.cover_color ?? null}
        name={groupName}
        onColorChange={(cover_color) =>
          updateGroup.mutate(
            { cover_color },
            { onSuccess: () => setStatus(t.account.saved), onError: () => fail(t.couldNotSave) },
          )
        }
        // Says "Saved" like every other setting on this screen. The mark is
        // drawn, so a changed cover has no words of its own to confirm it.
        onChange={(emoji) =>
          updateGroup.mutate(
            { cover_emoji: emoji },
            { onSuccess: () => setStatus(t.account.saved), onError: () => fail(t.couldNotSave) },
          )
        }
        hasPhoto={Boolean(group.data.photo_path)}
        photoStatus={photoStatus}
        onPickPhoto={() => void changePhoto()}
        onRemovePhoto={() => void dropPhoto().then((message) => message && setStatus(message))}
        onUpgrade={() => router.push('/settings/upgrade')}
      />

      {/* A member's ⋮ menu: the person's own page, their role, removing them. */}
      <OverflowMenu
        visible={menuMember !== null}
        onClose={() => setMenuFor(null)}
        anchor={rowMenu.anchor}
        items={menuMember ? memberActions(menuMember).map(toMenuItem) : []}
      />

      {/* "Who is Renee?" — picks a person; what the pick means is decided above. */}
      {linkMember ? (
        <LinkMemberSheet
          visible
          groupId={groupId}
          placeholderName={linkMember.ghost_name ?? t.misc.someone}
          inGroup={membersAsPeople(members.data ?? [], viewerId, linkMember.id)}
          onPick={(person) => {
            setLinkFor(null);
            if (person.memberId) {
              void confirmMerge(linkMember, { memberId: person.memberId, name: person.name });
            } else {
              void confirmAsk(linkMember, person);
            }
          }}
          onClose={() => setLinkFor(null)}
        />
      ) : null}

      {/* Everything that used to be laid out down this page and is not in the
          mockup: name, description, kind and tag, then the group's details —
          country, currency, trip rates, trip dates. One scrolling sheet, opened
          by the pencil. */}
      <Sheet
        visible={editOpen}
        onClose={closeEdit}
        closeLabel={t.common.close}
        style={{ maxHeight: '90%' }}
      >
        {/* Mounted only while open. Name and description save on blur, on
            "done", on Done and on every way of closing, so the subtitle's
            "Changes save automatically" is true. An empty name is never saved. */}
        {editOpen ? (
          <EditGroupSheetBody
            business={isCompany}
            cover={
              <GroupPhoto
                photoPath={group.data.photo_path}
                emoji={group.data.cover_emoji}
                color={group.data.cover_color}
                size={88}
                busy={uploading}
              />
            }
            onCoverPress={() => {
              // One modal at a time: save and close this sheet, then pick.
              closeEdit();
              setCoverOpen(true);
            }}
            name={name}
            onNameChange={setName}
            onNameCommit={commitName}
            description={description}
            onDescriptionChange={setDescription}
            onDescriptionCommit={commitDescription}
            onDone={closeEdit}
            onClose={closeEdit}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

export default withScenicGroup(GroupSettingsScreen);
