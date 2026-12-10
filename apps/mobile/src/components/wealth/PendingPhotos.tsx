/**
 * "Photos & documents" on an add form (vehicle, licence). Picked photos wait in the form's state and are
 * copied into the phone-only document store after the record is saved: never uploaded, never synced.
 */
import { type Dispatch, type SetStateAction, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';

import { Button, iconSize, Row, Text, useTheme } from '@waves/ui';

import { FieldLabel } from '@/components/company/EntryForm';
import { localIsoDate } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { pickReceiptImage, pickReceiptPhoto } from '@/lib/image';
import { reportHandled } from '@/lib/observability';
import { keepPendingPhotos, type PendingPhoto, pendingPhotoExt } from '@/lib/pendingPhotos';
import { attachDoc } from '@/lib/propertyDocs';

/** Enough for the papers of one vehicle; more can be added from its page. */
export const MAX_PENDING_PHOTOS = 10;
const THUMB = 72;

/** Copy the photos into the record's local folder. Returns how many could not be kept. */
export function keepPhotosOnPhone(
  ownerId: string,
  photos: readonly PendingPhoto[],
  name: string,
  where: string,
  /** A fixed slot when the papers are of one kind (a licence); else they land under "Other". */
  slot?: { id: string },
): Promise<number> {
  const stamp = localIsoDate(new Date());
  return keepPendingPhotos(
    ownerId,
    photos,
    (id, p, n) =>
      attachDoc(
        id,
        {
          uri: p.uri,
          name: `${name} ${stamp}${photos.length > 1 ? ` ${n}` : ''}.${pendingPhotoExt(p)}`,
          mime: p.mime ?? 'image/jpeg',
          size: new FileSystem.File(p.uri).size,
        },
        slot,
      ),
    (caught) => reportHandled(caught, where),
  );
}

export function PendingPhotos({
  photos,
  onChange,
  disabled = false,
  onPickingChange,
}: {
  photos: readonly PendingPhoto[];
  /** A state setter: a pick that finishes after a removal must add to the list as it is then. */
  onChange: Dispatch<SetStateAction<PendingPhoto[]>>;
  /** The form is saving: no picking or removing while it writes. */
  disabled?: boolean;
  /** A photo is still being picked or shrunk: the form must not save without it. */
  onPickingChange?: (picking: boolean) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const v = t.vehicles;
  const [picking, setPicking] = useState(false);
  const full = photos.length >= MAX_PENDING_PHOTOS;
  const off = disabled || picking || full;

  const pick = async (way: 'camera' | 'library'): Promise<void> => {
    if (off) return;
    setPicking(true);
    onPickingChange?.(true);
    try {
      const p = way === 'camera' ? await pickReceiptPhoto() : await pickReceiptImage();
      if (p) onChange((prev) => [...prev, { key: randomUUID(), uri: p.uri, mime: p.mimeType }]);
    } catch (caught) {
      reportHandled(caught, 'vehicles.add.pickPhoto');
    } finally {
      setPicking(false);
      onPickingChange?.(false);
    }
  };

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <FieldLabel>{v.photosTitle}</FieldLabel>
      <Text variant="caption" tone="muted">
        {v.photosHint}
      </Text>
      {photos.length > 0 ? (
        <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {photos.map((p, i) => (
            <View key={p.key}>
              <Image
                source={{ uri: p.uri }}
                style={{ width: THUMB, height: THUMB, borderRadius: theme.radius.md }}
                contentFit="cover"
                accessibilityIgnoresInvertColors
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={fill(v.removePhoto, { n: i + 1 })}
                accessibilityState={{ disabled }}
                disabled={disabled}
                hitSlop={8}
                onPress={() => onChange((prev) => prev.filter((x) => x.key !== p.key))}
                style={{
                  position: 'absolute',
                  top: theme.spacing.xs,
                  end: theme.spacing.xs,
                  backgroundColor: theme.color.surface,
                  borderRadius: iconSize.md,
                }}
              >
                <Ionicons name="close-circle" size={iconSize.md} color={theme.color.text} />
              </Pressable>
            </View>
          ))}
        </Row>
      ) : null}
      <Row style={{ gap: theme.spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Button
            variant="secondary"
            fullWidth
            label={t.personalReceipt.camera}
            disabled={off}
            onPress={() => void pick('camera')}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            variant="secondary"
            fullWidth
            label={t.personalReceipt.library}
            disabled={off}
            onPress={() => void pick('library')}
          />
        </View>
      </Row>
    </View>
  );
}
