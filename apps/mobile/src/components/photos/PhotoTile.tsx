/**
 * One square in a group's Photos grid (A88).
 *
 * Drawn from the phone's own copy when there is one (the picked file while it
 * uploads, the kept original, or the small thumbnail), else from a signed URL.
 * A PDF is a document tile, never decoded. A bill photo wears its bill's total
 * bottom-left on a dark chip (readable on any picture); a party-only one a lock.
 * An upload shows what it is doing over the picture: a spinner, "Waiting" for a
 * connection, or that it was not sent.
 */

import { memo } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import type { GridPhoto } from '@/lib/groupPhotoGrid';
import type { PhotoUpload } from '@/lib/groupPhotoUploads';
import { useStrings } from '@/i18n';

import { localPhotoThumb, localPhotoUri, useRemotePhotoUrl } from './usePhotoUrl';

/** The dark chip behind white text on a photo: legible over anything. */
const SCRIM = 'rgba(14, 14, 26, 0.78)';

function PhotoTileImpl({
  photo,
  upload,
  size,
  badge,
  label,
  onPress,
}: {
  photo: GridPhoto;
  /** Set while this picture (or its replacement) is on its way up. */
  upload: PhotoUpload | null;
  size: number;
  /** The bill total to show bottom-left, already formatted. */
  badge: string | null;
  /** The whole tile's spoken name. */
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.photos;
  const white = theme.color.fixedWhite;
  const isDocument = (upload?.kind ?? photo.kind) === 'document';
  const local = isDocument
    ? null
    : (upload?.uri ?? localPhotoThumb(photo) ?? localPhotoUri(photo) ?? null);
  const remote = useRemotePhotoUrl(photo, !isDocument && local === null && !photo.pending);
  const uri = local ?? remote ?? null;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        overflow: 'hidden',
        backgroundColor: theme.color.surfaceMuted,
      }}
    >
      {isDocument ? (
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.xs,
            padding: theme.spacing.sm,
            backgroundColor: theme.color.surface,
          }}
        >
          <Ionicons name="document-text-outline" size={iconSize.xl} color={theme.color.brand} />
          <Text variant="micro" tone="muted" numberOfLines={2} style={{ textAlign: 'center' }}>
            {photo.caption ?? s.document}
          </Text>
        </View>
      ) : uri || photo.preview ? (
        <Image
          source={uri ? { uri } : null}
          placeholder={photo.preview ? { uri: photo.preview } : undefined}
          placeholderContentFit="cover"
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={160}
          recyclingKey={photo.key}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {remote === undefined ? (
            <ActivityIndicator color={theme.color.textFaint} />
          ) : (
            <Ionicons name="image-outline" size={iconSize.lg} color={theme.color.textFaint} />
          )}
        </View>
      )}

      {badge ? (
        <View
          style={{
            position: 'absolute',
            insetInlineStart: 5,
            bottom: 5,
            maxWidth: size - 10,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 3,
            paddingStart: 4,
            paddingEnd: 6,
            paddingVertical: 2,
            borderRadius: 6,
            backgroundColor: SCRIM,
          }}
        >
          <Ionicons name="receipt-outline" size={11} color={white} />
          <Text
            variant="micro"
            numberOfLines={1}
            style={{ color: white, fontVariant: ['tabular-nums'], flexShrink: 1 }}
          >
            {badge}
          </Text>
        </View>
      ) : null}

      {photo.isPrivate ? (
        <View
          style={{
            position: 'absolute',
            insetInlineEnd: 5,
            top: 5,
            width: 20,
            height: 20,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: SCRIM,
          }}
        >
          <Ionicons name="lock-closed" size={11} color={white} />
        </View>
      ) : null}

      {upload ? (
        <View
          style={{
            position: 'absolute',
            inset: 0,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            backgroundColor: 'rgba(14, 14, 26, 0.45)',
          }}
        >
          {upload.status === 'uploading' ? <ActivityIndicator color={white} /> : null}
          {upload.status === 'waiting' ? (
            <>
              <Ionicons name="cloud-upload-outline" size={iconSize.lg} color={white} />
              <Text variant="micro" style={{ color: white }}>
                {s.tileWaiting}
              </Text>
            </>
          ) : null}
          {upload.status === 'failed' || upload.status === 'full' ? (
            <>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.negative,
                }}
              >
                <Ionicons name="alert" size={iconSize.md} color={white} />
              </View>
              <Text variant="micro" style={{ color: white }}>
                {upload.status === 'full' ? s.storageFullButton : s.tileFailed}
              </Text>
            </>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

export const PhotoTile = memo(PhotoTileImpl);
