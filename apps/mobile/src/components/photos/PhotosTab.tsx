/**
 * A group's Photos tab (A88, docs/group-photos.md; mock frames 1, 4, 5a, 5b).
 *
 * One grid of every picture the group holds: group photos and PDFs, the bill
 * photos (attachments the viewer can see, and kept bills). Filter chips split
 * it into Bills · Trip photos · Mine; days head their pictures, three to a row.
 * The storage meter is the uploader's own (bytes count against whoever adds
 * them), amber from 80%, and at the limit the tab says so and stops adding —
 * viewing, sharing, captions and links all keep working.
 *
 * Adding goes through `groupPhotoUploads`: a picked picture is a tile at once,
 * showing whether it is uploading, waiting for a connection or not sent; the
 * row is recorded through the sync queue once its bytes are up.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList } from '@shopify/flash-list';
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { Pressable, RefreshControl, View, useWindowDimensions } from 'react-native';

import { format, money, type CurrencyCode } from '@waves/core';
import { Button, ChipRow, iconSize, Row, Text, useTheme } from '@waves/ui';

import { EmptyStateCta } from '@/components/EmptyStateCta';
import { useFamilyViewer } from '@/data/familyDependents';
import { useGroupPhotoGrid, useStorageUsage, type PhotoBill } from '@/data/groupPhotos';
import { fill, plural, useStrings } from '@/i18n';
import { formatBytes } from '@/lib/bytes';
import { useBottomClearance } from '@/lib/clearance';
import { localDayKey } from '@/lib/dates/day';
import { formatMonth, formatWith } from '@/lib/dates/format';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import {
  base64Bytes,
  filterCounts,
  filterPhotos,
  fitBatch,
  gridRows,
  newestFirst,
  storageLevel,
  type GridPhoto,
  type GridRow,
  type PhotoFilter,
} from '@/lib/groupPhotoGrid';
import {
  discardPhotoUpload,
  enqueuePhotoUploads,
  onPhotoUploadSettled,
  resumePhotoUploads,
  retryPhotoUpload,
  useGroupPhotoUploads,
  type NewUpload,
  type PhotoUpload,
} from '@/lib/groupPhotoUploads';
import { captureReceipt, pickAlbumPhotos, takeAlbumPhoto, type PickedImage } from '@/lib/image';
import { router } from '@/lib/navigation';
import { usePullRefresh } from '@/lib/pullRefresh';
import { handOffReceipt } from '@/lib/receiptHandoff';
import { useToast } from '@/lib/toast';
import { useSync } from '@/sync';

import { AddPhotosSheet, type AddSource } from './AddPhotosSheet';
import { extFor, imageType, recordNewPhoto } from './photoActions';
import { PhotoTile } from './PhotoTile';

/** Square tiles with a 3pt gutter; the page keeps its 16pt margin so the grid lines up with the pills. */
const GAP = 3;
/** The largest PDF a group's Photos takes (r2-sign's object ceiling). */
const MAX_DOCUMENT_BYTES = 12 * 1024 * 1024;

/** A picture on its way up, drawn in the grid like the photo it will be. */
function uploadAsPhoto(upload: PhotoUpload, meId: string | null): GridPhoto {
  return {
    key: `groupPhoto:${upload.id}`,
    source: 'groupPhoto',
    id: upload.id,
    groupId: upload.groupId,
    bucket: 'trip-photos',
    path: upload.path,
    subjectId: null,
    kind: upload.kind,
    contentType: upload.contentType,
    createdAt: upload.createdAt,
    day: upload.day,
    caption: null,
    addedBy: meId,
    expenseIds: [],
    isPrivate: false,
    pending: true,
    preview: null,
  };
}

export function PhotosTab({
  groupId,
  groupType,
  top,
  nameOf,
}: {
  groupId: string;
  groupType: string | null | undefined;
  /** The screen's own header above the grid (a spacer under a floating hero). */
  top?: ReactNode;
  /** A member's name ("You" for the viewer). */
  nameOf: (memberId: string | null) => string;
}): React.JSX.Element {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.photos;
  const toast = useToast();
  const { choose } = useDialog();
  const { mutate } = useSync();
  const pull = usePullRefresh();
  const clearance = useBottomClearance();
  const { width } = useWindowDimensions();
  const { meId } = useFamilyViewer(groupId);
  const { photos, bills } = useGroupPhotoGrid(groupId);
  const uploads = useGroupPhotoUploads(groupId);
  const usage = useStorageUsage();
  const [filter, setFilter] = useState<PhotoFilter>('all');
  const [adding, setAdding] = useState(false);
  const [linkIds, setLinkIds] = useState<ReadonlySet<string>>(() => new Set());

  // Pictures picked while offline go up when the tab is next in view; each one
  // that lands changes the meter.
  const { refetch } = usage;
  useEffect(() => {
    resumePhotoUploads();
    return onPhotoUploadSettled(() => void refetch());
  }, [refetch]);

  const tile = Math.floor((width - theme.spacing.lg * 2 - GAP * 2) / 3);

  // The grid: stored photos plus new ones still on their way up.
  const { all, uploadFor } = useMemo(() => {
    const ids = new Set(photos.map((photo) => photo.id));
    const byPhoto = new Map<string, PhotoUpload>();
    const fresh: GridPhoto[] = [];
    for (const upload of uploads) {
      if (upload.replaces) byPhoto.set(upload.replaces, upload);
      else if (!ids.has(upload.id)) {
        byPhoto.set(upload.id, upload);
        fresh.push(uploadAsPhoto(upload, meId));
      }
    }
    return { all: [...fresh, ...photos].sort(newestFirst), uploadFor: byPhoto };
  }, [photos, uploads, meId]);

  const counts = useMemo(() => filterCounts(all, meId), [all, meId]);
  const rows = useMemo(() => gridRows(filterPhotos(all, filter, meId)), [all, filter, meId]);

  const used = usage.data?.usedBytes ?? 0;
  const cap = usage.data?.capBytes ?? 0;
  const level = usage.data ? storageLevel(used, cap) : 'ok';
  const refusedFull = uploads.some((upload) => upload.status === 'full');
  const full = level === 'full' || refusedFull;
  // What is left once what is already waiting has gone up.
  const queuedBytes = uploads
    .filter((upload) => upload.status === 'waiting' || upload.status === 'uploading')
    .reduce((sum, upload) => sum + upload.bytes, 0);
  const leftBytes = usage.data && cap > 0 ? Math.max(0, cap - used - queuedBytes) : null;

  const billList = useMemo(() => [...bills.values()], [bills]);
  const payerLabel = (bill: PhotoBill): string => {
    const payer = bill.payerIds[0] ?? null;
    if (payer !== null && payer === meId) return s.youPaid;
    return fill(s.paidBy, { name: nameOf(payer) });
  };
  const amountOf = (bill: PhotoBill): string =>
    format(money(bill.amountMinor, bill.currency as CurrencyCode), { locale, trimZeros: true });
  const dayLabel = (day: string): string =>
    day ? formatWith(day, locale, { weekday: 'short', day: 'numeric', month: 'short' }) : s.undated;

  // ─── adding ───

  const enqueueImages = (images: readonly PickedImage[]) => {
    const sizes = images.map((image) => base64Bytes(image.base64));
    const fits = leftBytes === null ? images.length : fitBatch(sizes, leftBytes);
    const today = localDayKey(Date.now());
    const items: NewUpload[] = images.slice(0, fits).map((image, i) => {
      const id = randomUUID();
      const contentType = imageType(image.mimeType);
      return {
        id,
        groupId,
        path: `${groupId}/${id}.${extFor(contentType)}`,
        uri: image.uri,
        base64: image.base64,
        contentType,
        kind: 'image',
        day: today,
        bytes: sizes[i] ?? 0,
      };
    });
    enqueuePhotoUploads(items, recordNewPhoto(mutate, groupId, [...linkIds]));
    setLinkIds(new Set());
    const left = images.length - fits;
    if (left > 0) toast.show(plural(locale, left, s.leftOut), 'warning');
  };

  const addDocument = async () => {
    // Loaded on demand, like every native picker the app reaches for rarely.
    const DocumentPicker = await import('expo-document-picker');
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    const isPdf = asset.mimeType === 'application/pdf' || /\.pdf$/i.test(asset.name);
    if (!isPdf) {
      toast.show(s.documentWrongType, 'negative');
      return;
    }
    if (asset.size !== undefined && asset.size > MAX_DOCUMENT_BYTES) {
      toast.show(s.documentTooBig, 'negative');
      return;
    }
    const base64 = await new File(asset.uri).base64();
    const bytes = base64Bytes(base64);
    if (bytes > MAX_DOCUMENT_BYTES) {
      toast.show(s.documentTooBig, 'negative');
      return;
    }
    if (leftBytes !== null && bytes > leftBytes) {
      toast.show(plural(locale, 1, s.leftOut), 'warning');
      return;
    }
    const id = randomUUID();
    enqueuePhotoUploads(
      [
        {
          id,
          groupId,
          path: `${groupId}/${id}.pdf`,
          uri: asset.uri,
          base64,
          contentType: 'application/pdf',
          kind: 'document',
          day: localDayKey(Date.now()),
          bytes,
        },
      ],
      recordNewPhoto(mutate, groupId, [...linkIds]),
    );
    setLinkIds(new Set());
  };

  const scanBill = async () => {
    const receipt = await captureReceipt();
    if (!receipt) return;
    // The bill scan reads it on arrival and starts an expense; its photo then
    // lands in this grid as the bill's, badge and all.
    const key = handOffReceipt(receipt);
    router.push(`/group/${groupId}/add-expense?receipt=${key}&shared=1`);
  };

  const onPick = (source: AddSource) => {
    void (async () => {
      try {
        if (source === 'camera') {
          const image = await takeAlbumPhoto();
          if (image) enqueueImages([image]);
        } else if (source === 'gallery') {
          const images = await pickAlbumPhotos();
          if (images.length > 0) enqueueImages(images);
        } else if (source === 'document') {
          await addDocument();
        } else {
          await scanBill();
        }
      } catch (caught) {
        toast.show(friendlyError(caught, s.addFailed, 'photos.add'), 'negative');
      }
    })();
  };

  const onUploadPress = async (upload: PhotoUpload) => {
    if (upload.status !== 'failed' && upload.status !== 'full') return;
    const answer = await choose({
      title: upload.status === 'full' ? s.fullTitle : s.uploadOptions,
      options: [
        { id: 'retry', label: s.retryUpload, icon: 'refresh' },
        { id: 'discard', label: s.discardUpload, icon: 'trash-outline', tone: 'danger' },
      ],
    });
    if (answer === 'retry') retryPhotoUpload(upload.id);
    if (answer === 'discard') discardPhotoUpload(upload.id);
  };

  const openPhoto = (photo: GridPhoto) => {
    const upload = uploadFor.get(photo.id);
    if (upload && upload.status !== 'uploading' && upload.status !== 'waiting') {
      void onUploadPress(upload);
      return;
    }
    if (photo.pending && upload) return;
    router.push(
      `/group/${groupId}/photo-viewer?key=${encodeURIComponent(photo.key)}&filter=${filter}`,
    );
  };

  const tileLabel = (photo: GridPhoto): string => {
    const upload = uploadFor.get(photo.id);
    const parts = [
      fill(photo.kind === 'document' ? s.tileDocument : s.tilePhoto, { day: dayLabel(photo.day) }),
    ];
    const bill = photo.expenseIds[0] ? bills.get(photo.expenseIds[0]) : undefined;
    if (bill) parts.push(fill(s.tileBill, { amount: amountOf(bill) }));
    if (photo.isPrivate) parts.push(s.tilePrivate);
    if (upload?.status === 'uploading') parts.push(s.tileUploading);
    if (upload?.status === 'waiting') parts.push(s.tileWaiting);
    if (upload?.status === 'failed') parts.push(s.tileFailed);
    if (upload?.status === 'full') parts.push(s.storageFullButton);
    if (photo.caption) parts.push(photo.caption);
    return parts.join(', ');
  };

  const badgeOf = (photo: GridPhoto): string | null => {
    const bill = photo.expenseIds[0] ? bills.get(photo.expenseIds[0]) : undefined;
    if (!bill) return null;
    const more = photo.expenseIds.length - 1;
    return more > 0 ? `${amountOf(bill)} +${more}` : amountOf(bill);
  };

  const renderItem = ({ item }: { item: GridRow<GridPhoto> }) => {
    if (item.kind === 'month') {
      return (
        <Text
          variant="heading"
          accessibilityRole="header"
          style={{ paddingTop: theme.spacing.lg, paddingBottom: theme.spacing.xs }}
        >
          {item.month ? formatMonth(`${item.month}-01`, locale) : s.undated}
        </Text>
      );
    }
    if (item.kind === 'day') {
      return (
        <Row
          style={{
            justifyContent: 'space-between',
            alignItems: 'baseline',
            paddingTop: theme.spacing.sm,
            paddingBottom: theme.spacing.xs,
          }}
        >
          <Text variant="subheading">{dayLabel(item.day)}</Text>
          <Text variant="caption" tone="muted">
            {plural(locale, item.count, s.dayCount)}
          </Text>
        </Row>
      );
    }
    return (
      <Row style={{ gap: GAP, marginBottom: GAP }}>
        {item.items.map((photo) => (
          <PhotoTile
            key={photo.key}
            photo={photo}
            upload={uploadFor.get(photo.id) ?? null}
            size={tile}
            badge={badgeOf(photo)}
            label={tileLabel(photo)}
            onPress={() => openPhoto(photo)}
          />
        ))}
      </Row>
    );
  };

  const addSheet = (
    <AddPhotosSheet
      visible={adding}
      onClose={() => setAdding(false)}
      onPick={onPick}
      bills={billList}
      payerLabel={payerLabel}
      storageLeftBytes={leftBytes}
      linkIds={linkIds}
      onLinkIds={setLinkIds}
    />
  );

  // Nothing to filter or measure: the two ways to start are the screen.
  if (all.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        {top}
        <View style={{ paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.xxl }}>
          <EmptyStateCta
            title={s.emptyTitle}
            body={s.emptyBody}
            action={s.add}
            onAdd={() => setAdding(true)}
            secondary={{ label: s.scanBill, onPress: () => onPick('scan') }}
          />
        </View>
        {addSheet}
      </View>
    );
  }

  const filters: { value: PhotoFilter; label: string }[] = [
    { value: 'all', label: `${s.filters.all} ${counts.all}` },
    { value: 'bills', label: `${s.filters.bills} ${counts.bills}` },
    {
      value: 'photos',
      label: `${groupType === 'trip' ? s.filters.tripPhotos : s.filters.groupPhotos} ${counts.photos}`,
    },
    { value: 'mine', label: `${s.filters.mine} ${counts.mine}` },
  ];

  const meterColor =
    level === 'full'
      ? theme.color.negative
      : level === 'near'
        ? theme.color.warning
        : theme.color.brand;

  const header = (
    <View style={{ gap: theme.spacing.sm, paddingTop: theme.spacing.sm }}>
      <View style={{ marginHorizontal: -theme.spacing.lg, paddingStart: theme.spacing.lg }}>
        <ChipRow options={filters} value={filter} onChange={setFilter} />
      </View>
      {full ? (
        <View
          style={{
            gap: theme.spacing.xs,
            padding: theme.spacing.md,
            borderRadius: theme.radius.lg,
            borderWidth: 1,
            borderColor: theme.color.negativeSoft,
            backgroundColor: theme.color.surface,
          }}
        >
          <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
            <Ionicons
              name="cloud-offline-outline"
              size={iconSize.md}
              color={theme.color.negative}
            />
            <Text variant="subheading" style={{ color: theme.color.negativeText }}>
              {s.fullTitle}
            </Text>
          </Row>
          <Text variant="caption">{s.fullBody}</Text>
          <Row style={{ gap: theme.spacing.sm, marginTop: theme.spacing.xs }}>
            <Button
              label={s.freeUp}
              size="sm"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => router.push('/settings/storage')}
            />
            <Button
              label={s.upgrade}
              size="sm"
              style={{ flex: 1 }}
              onPress={() => router.push('/settings/upgrade')}
            />
          </Row>
        </View>
      ) : null}
      {usage.data ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${plural(locale, counts.all, s.groupCount)}. ${fill(s.storageOf, {
            used: formatBytes(used, locale),
            cap: formatBytes(cap, locale),
          })}. ${s.storageA11y}`}
          onPress={() => router.push('/settings/storage')}
          style={{
            gap: theme.spacing.sm,
            padding: theme.spacing.md,
            borderRadius: theme.radius.lg,
            borderWidth: 1,
            borderColor: theme.color.border,
            backgroundColor: theme.color.surface,
          }}
        >
          <Row style={{ justifyContent: 'space-between', gap: theme.spacing.sm }}>
            <Text variant="caption" tone="muted" style={{ flexShrink: 1 }} numberOfLines={1}>
              {plural(locale, counts.all, s.groupCount)}
            </Text>
            <Text
              variant="caption"
              numberOfLines={1}
              style={{
                fontWeight: '600',
                color: level === 'ok' ? theme.color.text : meterColor,
              }}
            >
              {level === 'near'
                ? `${s.storageNear} · `
                : level === 'full'
                  ? `${s.storageFullShort} · `
                  : ''}
              {fill(s.storageOf, {
                used: formatBytes(used, locale),
                cap: formatBytes(cap, locale),
              })}
            </Text>
          </Row>
          <View
            style={{
              height: 6,
              borderRadius: theme.radius.pill,
              overflow: 'hidden',
              backgroundColor: theme.color.surfaceMuted,
            }}
          >
            <View
              style={{
                height: '100%',
                width: `${Math.min(100, cap > 0 ? (used / cap) * 100 : 0)}%`,
                borderRadius: theme.radius.pill,
                backgroundColor: meterColor,
              }}
            />
          </View>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {top}
      <FlashList
        data={rows}
        renderItem={renderItem}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        extraData={`${filter}|${locale}|${theme.scheme}|${tile}|${uploads.map((u) => `${u.id}:${u.status}`).join(',')}|${bills.size}`}
        drawDistance={1500}
        ListHeaderComponent={header}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + 52 + theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={theme.color.brand}
          />
        }
      />
      <Pressable
        onPress={() => setAdding(true)}
        disabled={full}
        accessibilityRole="button"
        accessibilityLabel={full ? s.storageFullButton : s.add}
        accessibilityState={{ disabled: full }}
        style={({ pressed }) => [
          {
            position: 'absolute',
            end: theme.spacing.lg,
            bottom: clearance + theme.spacing.sm,
            height: 52,
            paddingStart: theme.spacing.md,
            paddingEnd: theme.spacing.lg,
            borderRadius: theme.radius.pill,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.sm,
            backgroundColor: full
              ? theme.color.border
              : pressed
                ? theme.color.brandPressed
                : theme.color.brand,
          },
          full ? null : theme.shadow.lifted,
        ]}
      >
        <Ionicons
          name={full ? 'cloud-offline-outline' : 'add'}
          size={iconSize.lg}
          color={full ? theme.color.textMuted : theme.color.onBrand}
        />
        <Text
          variant="subheading"
          style={{ color: full ? theme.color.textMuted : theme.color.onBrand }}
        >
          {full ? s.storageFullButton : s.add}
        </Text>
      </Pressable>
      {addSheet}
    </View>
  );
}
