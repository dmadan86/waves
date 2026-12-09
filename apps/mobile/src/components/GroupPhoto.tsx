/**
 * A group's picture, and how one gets chosen.
 *
 * The bucket is private (ADR-013), so a photo is read through a short-lived
 * signed URL rather than a public link. That means the URL has to be fetched
 * and can fail, which is why the emoji is not a placeholder shown while
 * loading — it is the real fallback, and a group that never gets a photo looks
 * finished rather than broken.
 *
 * Choosing a photo lives in `@/lib/image`, with the downscaling every upload in
 * the app goes through.
 */

import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useTheme } from '@waves/ui';

import { useStrings } from '@/i18n';

import { GroupMark } from './GroupMark';
import { useCoverTile } from '@/lib/groupCoverColor';
import { groupPhotoUrl } from '@/data/api';
import { localThumbUri } from '@/lib/storage/thumbStore';
import { useSignedUrl } from '@/lib/useSignedUrl';

interface GroupPhotoProps {
  photoPath?: string | null;
  /** A locally chosen image that has not been uploaded yet. */
  localUri?: string | null;
  emoji?: string | null;
  /** The group's `cover_color` key; null draws the default tile. */
  color?: string | null;
  size?: number;
  onPress?: () => void;
  busy?: boolean;
  /**
   * What tapping this does, when it is not "choose a photo". On the group's own
   * settings screen the mark is the door to every way of changing the cover —
   * the drawn marks, a photo, removing one — so announcing it as "Add group
   * photo" describes a button that no longer exists.
   */
  accessibilityLabel?: string;
  /** The tile behind the mark, when not the soft brand fill — the group hero
   *  sets it white so the mark reads on its scene. */
  background?: string;
  /** No tile of its own: the caller already drew the colour behind it and this
   *  only needs the matching ink for the mark. */
  bare?: boolean;
  /** A circle rather than the rounded square. */
  round?: boolean;
  /** Draw as a company logo even before it has a `logo.*` path (a staged pick). */
  logo?: boolean;
}

export function GroupPhoto({
  photoPath,
  localUri,
  emoji,
  color,
  size = 64,
  onPress,
  busy = false,
  accessibilityLabel,
  background,
  bare = false,
  round = false,
  logo = false,
}: GroupPhotoProps) {
  const theme = useTheme();
  const { t } = useStrings();
  const tile = useCoverTile(color, background ?? theme.color.brandSoft);
  const url = useGroupPhotoUrl(photoPath);
  // The cover's low-resolution copy kept on the phone (`thumbStore`): what is
  // drawn offline, and under the full image while it loads online.
  const thumb = localThumbUri('group-photos', photoPath);
  const source = localUri ?? url ?? thumb;
  // A company logo (`<group>/logo.*`, or `logo-<version>.*` since uploads are
  // versioned) is fitted with padding on a white tile, never cropped.
  const isLogo = logo || Boolean(photoPath && /\/logo(-[a-z0-9]+)?\.[a-z0-9]+$/i.test(photoPath));

  const body = (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: round ? size / 2 : size / 3,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: isLogo && source ? '#FFFFFF' : bare ? 'transparent' : tile.backgroundColor,
        padding: isLogo && source ? size * 0.08 : 0,
      }}
    >
      {busy ? (
        <ActivityIndicator color={theme.color.brand} />
      ) : source ? (
        <Image
          source={{ uri: source }}
          // In a recycled list row, a different group's cover clears at once
          // instead of showing the previous row's until the new one loads.
          // Deliberately no `cacheKey={photoPath}`: a cover is overwritten in
          // place at `<groupId>/cover.<ext>`, so a path key would keep showing
          // the old photo from disk after it is replaced. The shared signed URL
          // (`signedUrlCache`) is what keeps the cache warm between mounts.
          recyclingKey={photoPath ?? localUri ?? undefined}
          placeholder={thumb && source !== thumb ? { uri: thumb } : undefined}
          placeholderContentFit={isLogo ? 'contain' : 'cover'}
          style={{ width: '100%', height: '100%' }}
          contentFit={isLogo ? 'contain' : 'cover'}
          transition={150}
        />
      ) : (
        // The drawn mark, not the raw character: see `GroupMark` for why an
        // emoji rendered as text never sat right beside the app's own icons.
        // A cover with no mark still falls back to the character there, so a
        // group keeps whatever picture it has always had.
        <GroupMark emoji={emoji} size={size * 0.55} color={tile.ink} />
      )}

      {onPress && !busy ? (
        <View
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: size * 0.34,
            height: size * 0.34,
            borderRadius: size,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.buttonPrimary,
          }}
        >
          <Ionicons name="camera" size={size * 0.18} color={theme.color.onButtonPrimary} />
        </View>
      ) : null}
    </View>
  );

  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? (source ? t.misc.changeGroupPhoto : t.misc.addGroupPhoto)
      }
    >
      {body}
    </Pressable>
  );
}

/**
 * Resolves a storage path to a signed URL, re-resolving when it changes and
 * re-minting before the URL can expire (see `useSignedUrl`).
 */
export function useGroupPhotoUrl(photoPath: string | null | undefined): string | null {
  return useSignedUrl(photoPath, groupPhotoUrl);
}
