/**
 * One group picture, full screen (A88, mock frames 2 and 2b).
 *
 * Swipes through the pictures the grid was showing (the same filter, the same
 * order), pinch and double-tap to zoom, on the dark backdrop the receipt viewer
 * uses. Details live in a sheet: who added it and when, the caption, and the
 * bills it is on, each a card that opens the bill.
 *
 * What a person can do follows who they are. Anyone can share or save it. A
 * group photo can be linked to bills by anyone; only its uploader or a group
 * admin can change its caption, replace it or delete it. A bill photo (an
 * attachment, or a kept bill) is managed on its bill, where its party-only
 * rules live, so here it is view and share only.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueries } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { ActivityIndicator, Pressable, StatusBar, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { format, money, type CurrencyCode } from '@waves/core';
import { Button, EmptyState, iconSize, Row, Sheet, Text, ThemeProvider, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { BillPicker } from '@/components/photos/BillPicker';
import {
  extFor,
  freeOldBytes,
  imageType,
  recordReplacement,
  shareName,
  sharePhotoFile,
} from '@/components/photos/photoActions';
import { localPhotoUri, photoUrlQuery } from '@/components/photos/usePhotoUrl';
import { ViewerButton } from '@/components/ViewerButton';
import { ZoomableGallery } from '@/components/ZoomableGallery';
import { useBlockedUsers } from '@/data/blocked';
import { expenseTitle } from '@/data/expenseTitle';
import { useFamilyViewer } from '@/data/familyDependents';
import {
  useDeleteGroupPhoto,
  useGroupPhotoGrid,
  useLinkGroupPhoto,
  useSetGroupPhotoCaption,
  useUnlinkGroupPhoto,
  type PhotoBill,
} from '@/data/groupPhotos';
import { memberLookup, useGroup } from '@/data/hooks';
import { fill, plural, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { formatDateTime } from '@/lib/dates/format';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import {
  canLinkPhoto,
  canManagePhoto,
  filterPhotos,
  linkChanges,
  photoFilterFromParam,
  type GridPhoto,
} from '@/lib/groupPhotoGrid';
import { enqueuePhotoUploads, useGroupPhotoUploads } from '@/lib/groupPhotoUploads';
import { pickAlbumPhoto, takeAlbumPhoto } from '@/lib/image';
import { memberNameById } from '@/lib/memberName';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { useSync } from '@/sync';

/** The dark chip behind white text over a picture. */
const SCRIM = 'rgba(14, 14, 26, 0.72)';

export default function PhotoViewerScreen(): React.JSX.Element {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t, locale } = useStrings();
  const s = t.photos;
  const toast = useToast();
  const { confirm, choose } = useDialog();
  const { mutate, flushGroup } = useSync();
  const params = useLocalSearchParams<{ id: string; key?: string; filter?: string }>();
  const groupId = params.id;
  const filter = photoFilterFromParam(params.filter);

  const viewer = useFamilyViewer(groupId);
  const { photos, bills } = useGroupPhotoGrid(groupId);
  const uploads = useGroupPhotoUploads(groupId);
  const list = useMemo(
    () => filterPhotos(photos, filter, viewer.meId),
    [photos, filter, viewer.meId],
  );
  const { group, everyone } = useGroup(groupId);
  const viewerId = useViewerId();
  const { blockedIds } = useBlockedUsers();
  const lookup = useMemo(() => memberLookup(everyone.data), [everyone.data]);
  const nameOf = (memberId: string | null): string =>
    memberNameById(lookup, memberId, {
      viewerId,
      blocked: blockedIds,
      someone: t.misc.someone,
      leftLabel: t.misc.memberLeft,
    });

  // Follow the picture, not the position: a photo deleted or added elsewhere
  // shifts the list under us.
  const [currentKey, setCurrentKey] = useState(params.key ?? '');
  const found = list.findIndex((photo) => photo.key === currentKey);
  const index = found >= 0 ? found : 0;
  const photo: GridPhoto | undefined = list[index];

  const [infoOpen, setInfoOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [captionOpen, setCaptionOpen] = useState(false);
  const [busy, setBusy] = useState<null | 'share' | 'delete' | 'link' | 'caption'>(null);

  // Signed URLs for this picture and its neighbours, so a swipe lands on pixels.
  const windowed = [index - 1, index, index + 1]
    .map((i) => list[i])
    .filter((item): item is GridPhoto => item !== undefined);
  const remote = useQueries({
    queries: windowed.map((item) =>
      photoUrlQuery(item, item.kind === 'image' && localPhotoUri(item) === null && !item.pending),
    ),
  });
  const urlOf = new Map<string, string | null>();
  windowed.forEach((item, i) => {
    urlOf.set(item.key, localPhotoUri(item) ?? remote[i]?.data ?? null);
  });
  const pages = list.map((item) => ({
    url: item.kind === 'image' ? (urlOf.get(item.key) ?? null) : null,
    preview: item.preview,
  }));
  const currentUrl = photo ? (urlOf.get(photo.key) ?? null) : null;
  const currentLoading =
    photo?.kind === 'image' && currentUrl === null && remote[windowed.indexOf(photo)]?.isPending;

  const manage = photo ? canManagePhoto(photo, viewer) : false;
  const linkable = photo ? canLinkPhoto(photo) : false;
  const uploading = photo ? uploads.some((upload) => upload.replaces === photo.id) : false;
  const linked: PhotoBill[] = photo
    ? photo.expenseIds.flatMap((id) => {
        const bill = bills.get(id);
        return bill ? [bill] : [];
      })
    : [];
  const billList = useMemo(() => [...bills.values()], [bills]);
  const amountOf = (bill: PhotoBill, minor: bigint = bill.amountMinor): string =>
    format(money(minor, bill.currency as CurrencyCode), { locale, trimZeros: true });
  const payerLabel = (bill: PhotoBill): string => {
    const payer = bill.payerIds[0] ?? null;
    if (payer !== null && payer === viewer.meId) return s.youPaid;
    return fill(s.paidBy, { name: nameOf(payer) });
  };

  // ─── actions ───

  const setCaption = useSetGroupPhotoCaption(groupId);
  const link = useLinkGroupPhoto(groupId);
  const unlink = useUnlinkGroupPhoto(groupId);
  const deletePhoto = useDeleteGroupPhoto(groupId);

  const share = async () => {
    if (!photo || busy) return;
    setBusy('share');
    try {
      let source = localPhotoUri(photo) ?? currentUrl;
      if (!source) {
        const query = photoUrlQuery(photo, true);
        source = await query.queryFn();
      }
      const ok = source
        ? await sharePhotoFile(
            source,
            photo.contentType ?? (photo.kind === 'document' ? 'application/pdf' : 'image/jpeg'),
            shareName(photo.id, photo.path),
          )
        : false;
      if (!ok) toast.show(photo.kind === 'document' ? s.documentFailed : s.shareFailed, 'negative');
    } catch (caught) {
      toast.show(friendlyError(caught, s.shareFailed, 'photos.share'), 'negative');
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!photo || busy || !manage) return;
    const billNames = linked.map((bill) => expenseTitle(bill.description, bill.category, t));
    const ok = await confirm({
      title: s.deleteTitle,
      body: fill(s.deleteBodyNoSize, { group: group.data?.name ?? '' }),
      note:
        billNames.length > 0 ? fill(s.deleteBillNote, { bills: billNames.join(', ') }) : undefined,
      confirmLabel: s.delete,
      cancelLabel: s.keep,
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('delete');
    try {
      await deletePhoto.mutateAsync(photo.id);
      freeOldBytes(flushGroup, groupId, photo.path);
      // Step to a neighbour, or leave when it was the last one.
      const next = list[index + 1] ?? list[index - 1];
      if (next) setCurrentKey(next.key);
      else router.back();
    } catch (caught) {
      toast.show(friendlyError(caught, s.deleteFailed, 'photos.delete'), 'negative');
    } finally {
      setBusy(null);
    }
  };

  const replace = async () => {
    if (!photo || busy || !manage || photo.source !== 'groupPhoto') return;
    try {
      if (photo.kind === 'document') {
        const DocumentPicker = await import('expo-document-picker');
        const picked = await DocumentPicker.getDocumentAsync({
          type: 'application/pdf',
          copyToCacheDirectory: true,
        });
        const asset = picked.canceled ? null : picked.assets[0];
        if (!asset) return;
        if (asset.mimeType !== 'application/pdf' && !/\.pdf$/i.test(asset.name)) {
          toast.show(s.documentWrongType, 'negative');
          return;
        }
        if (asset.size !== undefined && asset.size > 12 * 1024 * 1024) {
          toast.show(s.documentTooBig, 'negative');
          return;
        }
        const base64 = await new File(asset.uri).base64();
        const key = randomUUID();
        enqueuePhotoUploads(
          [
            {
              id: key,
              groupId,
              path: `${groupId}/${key}.pdf`,
              uri: asset.uri,
              base64,
              contentType: 'application/pdf',
              kind: 'document',
              day: photo.day,
              bytes: Math.floor((base64.length * 3) / 4),
              replaces: photo.id,
            },
          ],
          recordReplacement(mutate, flushGroup, groupId, photo.path),
        );
        return;
      }
      const source = await choose({
        title: s.replace,
        layout: 'tiles',
        options: [
          { id: 'camera', label: s.takePhoto, icon: 'camera-outline' },
          { id: 'gallery', label: s.fromGallery, icon: 'images-outline' },
        ],
      });
      if (!source) return;
      const image = source === 'camera' ? await takeAlbumPhoto() : await pickAlbumPhoto();
      if (!image) return;
      const key = randomUUID();
      const contentType = imageType(image.mimeType);
      enqueuePhotoUploads(
        [
          {
            id: key,
            groupId,
            path: `${groupId}/${key}.${extFor(contentType)}`,
            uri: image.uri,
            base64: image.base64,
            contentType,
            kind: 'image',
            day: photo.day,
            bytes: Math.floor((image.base64.length * 3) / 4),
            replaces: photo.id,
          },
        ],
        recordReplacement(mutate, flushGroup, groupId, photo.path),
      );
    } catch (caught) {
      toast.show(friendlyError(caught, s.replaceFailed, 'photos.replace'), 'negative');
    }
  };

  // The link sheet's ticks start from what the photo is on now.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const openLinks = () => {
    if (!photo) return;
    setTicked(new Set(photo.expenseIds));
    setQuery('');
    setLinkOpen(true);
  };
  const saveLinks = async () => {
    if (!photo || busy) return;
    const changes = linkChanges(photo.expenseIds, ticked);
    if (changes.link.length === 0 && changes.unlink.length === 0) {
      setLinkOpen(false);
      return;
    }
    setBusy('link');
    try {
      if (changes.link.length > 0) {
        await link.mutateAsync({ photoId: photo.id, expenseIds: changes.link });
      }
      for (const expenseId of changes.unlink) {
        await unlink.mutateAsync({ photoId: photo.id, expenseId });
      }
      setLinkOpen(false);
    } catch (caught) {
      toast.show(friendlyError(caught, s.linkFailed, 'photos.link'), 'negative');
    } finally {
      setBusy(null);
    }
  };

  const [draft, setDraft] = useState('');
  const openCaption = () => {
    setDraft(photo?.caption ?? '');
    setCaptionOpen(true);
  };
  const saveCaption = async () => {
    if (!photo || busy) return;
    setBusy('caption');
    try {
      const next = draft.trim();
      await setCaption.mutateAsync({ photoId: photo.id, caption: next === '' ? null : next });
      setCaptionOpen(false);
    } catch (caught) {
      toast.show(friendlyError(caught, s.captionFailed, 'photos.caption'), 'negative');
    } finally {
      setBusy(null);
    }
  };

  // ─── drawing ───

  if (!photo) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center' }}>
        <StatusBar barStyle="light-content" />
        <ThemeProvider forceScheme="dark">
          <View style={{ paddingHorizontal: theme.spacing.xl, gap: theme.spacing.lg }}>
            <EmptyState title={s.notFound} />
            <Button label={t.common.close} onPress={() => router.back()} />
          </View>
        </ThemeProvider>
      </View>
    );
  }

  const ticks = linkChanges(photo.expenseIds, ticked);
  const linkLabel =
    ticked.size === 0
      ? photo.expenseIds.length > 0
        ? s.unlinkAll
        : s.linkUnchanged
      : ticks.link.length === 0 && ticks.unlink.length === 0
        ? s.linkUnchanged
        : plural(locale, ticked.size, s.linkCount);

  const kindLabel =
    photo.kind === 'document'
      ? s.kindDocument
      : photo.expenseIds.length > 0
        ? s.kindBill
        : s.kindPhoto;
  const addedLine =
    photo.addedBy !== null && photo.addedBy === viewer.meId
      ? s.addedByYou
      : fill(s.addedBy, { name: photo.addedBy ? nameOf(photo.addedBy) : s.someone });

  const actions: {
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    onPress: () => void;
    danger?: boolean;
  }[] = [
    {
      key: 'info',
      icon: 'information-circle-outline',
      label: s.info,
      onPress: () => setInfoOpen(true),
    },
    ...(linkable
      ? [{ key: 'bills', icon: 'receipt-outline' as const, label: s.bills, onPress: openLinks }]
      : []),
    ...(manage
      ? [
          {
            key: 'replace',
            icon: 'swap-horizontal-outline' as const,
            label: s.replace,
            onPress: () => void replace(),
          },
        ]
      : []),
    { key: 'share', icon: 'share-outline', label: s.share, onPress: () => void share() },
    ...(manage
      ? [
          {
            key: 'delete',
            icon: 'trash-outline' as const,
            label: s.delete,
            onPress: () => void remove(),
            danger: true,
          },
        ]
      : []),
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <StatusBar barStyle="light-content" />

      <ZoomableGallery
        pages={pages}
        index={index}
        onIndexChange={(next) => {
          const item = list[next];
          if (item) setCurrentKey(item.key);
        }}
      />

      {photo.kind === 'document' ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.md,
            paddingHorizontal: theme.spacing.xl,
          }}
        >
          <Ionicons name="document-text-outline" size={72} color={theme.color.fixedWhite} />
          <Text variant="heading" style={{ color: theme.color.fixedWhite, textAlign: 'center' }}>
            {photo.caption ?? s.kindDocument}
          </Text>
          <Button label={s.openDocument} onPress={() => void share()} disabled={busy !== null} />
        </View>
      ) : currentLoading ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}
        >
          <ActivityIndicator color={theme.color.fixedWhite} />
        </View>
      ) : null}

      {/* Top: close, and where this picture sits in the set. */}
      <Row
        style={{
          position: 'absolute',
          top: insets.top + theme.spacing.sm,
          left: theme.spacing.xl,
          right: theme.spacing.xl,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <ViewerButton icon="close" label={t.common.close} onPress={() => router.back()} />
        <View
          style={{
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.xs,
            borderRadius: theme.radius.pill,
            backgroundColor: SCRIM,
          }}
        >
          <Text
            variant="caption"
            style={{ color: theme.color.fixedWhite, fontVariant: ['tabular-nums'] }}
          >
            {fill(s.position, { n: index + 1, total: list.length })}
          </Text>
        </View>
        {uploading ? (
          <ActivityIndicator color={theme.color.fixedWhite} />
        ) : (
          <View style={{ width: 40 }} />
        )}
      </Row>

      {/* Bottom: the caption line and the actions this person has. */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingTop: theme.spacing.md,
          paddingBottom: insets.bottom + theme.spacing.sm,
          paddingHorizontal: theme.spacing.lg,
          gap: theme.spacing.sm,
          backgroundColor: SCRIM,
        }}
      >
        {photo.caption && photo.kind !== 'document' ? (
          <Text variant="body" numberOfLines={2} style={{ color: theme.color.fixedWhite }}>
            {photo.caption}
          </Text>
        ) : null}
        <Row style={{ justifyContent: 'space-around' }}>
          {actions.map((action) => (
            <Pressable
              key={action.key}
              onPress={action.onPress}
              disabled={busy !== null}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              accessibilityState={{ disabled: busy !== null }}
              style={{
                minWidth: 56,
                minHeight: 48,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                opacity: busy !== null ? 0.6 : 1,
              }}
            >
              {busy === action.key ? (
                <ActivityIndicator color={theme.color.fixedWhite} />
              ) : (
                <Ionicons
                  name={action.icon}
                  size={iconSize.lg}
                  color={action.danger ? theme.color.negative : theme.color.fixedWhite}
                />
              )}
              <Text variant="micro" style={{ color: theme.color.fixedWhite }}>
                {action.label}
              </Text>
            </Pressable>
          ))}
        </Row>
      </View>

      {/* Details: who, when, what, the caption, the bills. */}
      <Sheet
        visible={infoOpen}
        onClose={() => setInfoOpen(false)}
        closeLabel={t.common.close}
        title={kindLabel}
      >
        <View style={{ gap: theme.spacing.md }}>
          <View style={{ gap: 2 }}>
            <Text variant="subheading">{addedLine}</Text>
            {photo.createdAt ? (
              <Text variant="caption" tone="muted">
                {formatDateTime(photo.createdAt, locale)}
              </Text>
            ) : null}
            {photo.isPrivate ? (
              <Text variant="caption" tone="muted">
                {s.tilePrivate}
              </Text>
            ) : null}
          </View>

          {photo.source === 'groupPhoto' ? (
            <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
              <Text
                variant="body"
                tone={photo.caption ? undefined : 'muted'}
                style={{ flex: 1 }}
                numberOfLines={3}
              >
                {photo.caption ?? (manage ? s.addCaption : '')}
              </Text>
              {manage ? (
                <Button
                  label={photo.caption ? s.editCaption : s.addCaption}
                  size="sm"
                  variant="secondary"
                  onPress={() => {
                    setInfoOpen(false);
                    openCaption();
                  }}
                />
              ) : null}
            </Row>
          ) : null}

          <Text variant="micro" tone="muted">
            {s.billsHeading}
          </Text>
          {linked.length === 0 ? (
            linkable ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.notLinked}
                onPress={() => {
                  setInfoOpen(false);
                  openLinks();
                }}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <Text variant="body" tone="brand">
                  {s.notLinked}
                </Text>
              </Pressable>
            ) : null
          ) : (
            linked.map((bill) => {
              const title = expenseTitle(bill.description, bill.category, t);
              const share =
                bill.myShareMinor > 0n
                  ? fill(s.yourShare, { amount: amountOf(bill, bill.myShareMinor) })
                  : null;
              return (
                <Pressable
                  key={bill.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}, ${amountOf(bill)}, ${payerLabel(bill)}${share ? `, ${share}` : ''}. ${s.openBill}`}
                  onPress={() => {
                    setInfoOpen(false);
                    router.push(`/group/${groupId}/expense/${bill.id}`);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.md,
                    padding: theme.spacing.md,
                    borderRadius: theme.radius.lg,
                    borderWidth: 1,
                    borderColor: theme.color.border,
                  }}
                >
                  <CategoryBadge
                    category={bill.category}
                    description={bill.description}
                    size={40}
                    shape="square"
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="subheading" numberOfLines={1}>
                      {title}
                    </Text>
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {payerLabel(bill)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                      {amountOf(bill)}
                    </Text>
                    {share ? (
                      <Text variant="caption" style={{ color: theme.color.oweText }}>
                        {share}
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={iconSize.sm}
                    color={theme.color.textFaint}
                  />
                </Pressable>
              );
            })
          )}
        </View>
      </Sheet>

      {/* Link to bills: tick several, or none. */}
      <Sheet
        visible={linkOpen}
        onClose={() => (busy === 'link' ? undefined : setLinkOpen(false))}
        closeLabel={t.common.close}
        title={s.linkTitle}
      >
        <View style={{ gap: theme.spacing.md }}>
          <Text variant="caption" tone="muted">
            {s.linkBody}
          </Text>
          <BillPicker
            bills={billList}
            photoDay={photo.day || null}
            selected={ticked}
            onToggle={(id) => {
              const next = new Set(ticked);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              setTicked(next);
            }}
            query={query}
            onQuery={setQuery}
            payerLabel={payerLabel}
            disabled={busy === 'link'}
          />
          <Button
            label={linkLabel}
            fullWidth
            disabled={busy !== null}
            onPress={() => void saveLinks()}
          />
        </View>
      </Sheet>

      {/* Caption: the uploader's or an admin's. */}
      <Sheet
        visible={captionOpen}
        onClose={() => (busy === 'caption' ? undefined : setCaptionOpen(false))}
        closeLabel={t.common.close}
        title={photo.caption ? s.editCaption : s.addCaption}
      >
        <View style={{ gap: theme.spacing.md }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={s.captionPlaceholder}
            placeholderTextColor={theme.color.textMuted}
            accessibilityLabel={s.captionPlaceholder}
            maxLength={280}
            multiline
            autoFocus
            editable={busy !== 'caption'}
            selectionColor={theme.color.brand}
            style={{
              minHeight: 88,
              padding: theme.spacing.md,
              borderRadius: theme.radius.md,
              backgroundColor: theme.color.surfaceMuted,
              color: theme.color.text,
              fontSize: 16,
              textAlignVertical: 'top',
            }}
          />
          <Button
            label={s.saveCaption}
            fullWidth
            disabled={busy !== null}
            onPress={() => void saveCaption()}
          />
        </View>
      </Sheet>
    </View>
  );
}
