/**
 * The Photos tab's add sheet (A88, mock frame 4): take a photo, several from
 * the gallery, a PDF, or hand off to the bill scan. An optional bill link is set
 * once, up front, and applies to the whole batch. The foot says what is
 * already true in code (location and camera details are stripped before
 * upload) and how much of the person's storage is left, before they pick.
 *
 * The chosen source runs once the sheet has left the screen (`onClosed`): a
 * system picker opened under a closing sheet is the overlay-on-overlay race
 * `useOverlay` warns about.
 */

import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Button, iconSize, ListRow, Sheet, Text, useTheme } from '@waves/ui';

import type { PhotoBill } from '@/data/groupPhotos';
import { fill, plural, useStrings } from '@/i18n';
import { formatBytes } from '@/lib/bytes';
import { ALBUM_BATCH_LIMIT } from '@/lib/image';

import { BillPicker } from './BillPicker';

export type AddSource = 'camera' | 'gallery' | 'document' | 'scan';

type IconName = keyof typeof Ionicons.glyphMap;

export function AddPhotosSheet({
  visible,
  onClose,
  onPick,
  bills,
  payerLabel,
  storageLeftBytes,
  linkIds,
  onLinkIds,
}: {
  visible: boolean;
  onClose: () => void;
  /** Runs after the sheet has closed. */
  onPick: (source: AddSource) => void;
  bills: readonly PhotoBill[];
  payerLabel: (bill: PhotoBill) => string;
  /** What is left of the person's storage, or null when it is not counted. */
  storageLeftBytes: number | null;
  /** The bills the batch will be linked to. */
  linkIds: ReadonlySet<string>;
  onLinkIds: (ids: ReadonlySet<string>) => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.photos;
  const [page, setPage] = useState<'sources' | 'link'>('sources');
  const [query, setQuery] = useState('');
  const chosen = useRef<AddSource | null>(null);

  const pick = (source: AddSource) => {
    chosen.current = source;
    onClose();
  };

  const toggle = (id: string) => {
    const next = new Set(linkIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onLinkIds(next);
  };

  const row = (source: AddSource, icon: IconName, title: string, subtitle: string) => (
    <ListRow
      key={source}
      title={title}
      subtitle={subtitle}
      onPress={() => pick(source)}
      leading={
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: theme.radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <Ionicons name={icon} size={iconSize.md} color={theme.color.brand} />
        </View>
      }
    />
  );

  const linkSummary = linkIds.size === 0 ? s.none : plural(locale, linkIds.size, s.billsChosen);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      closeLabel={t.common.close}
      title={page === 'link' ? s.linkTitle : s.addTitle}
      onClosed={() => {
        setPage('sources');
        setQuery('');
        const source = chosen.current;
        chosen.current = null;
        if (source) onPick(source);
      }}
    >
      {page === 'link' ? (
        <View style={{ gap: theme.spacing.md }}>
          <Text variant="caption" tone="muted">
            {s.linkBody}
          </Text>
          <BillPicker
            bills={bills}
            photoDay={null}
            selected={linkIds}
            onToggle={toggle}
            query={query}
            onQuery={setQuery}
            payerLabel={payerLabel}
          />
          <Button label={t.common.done} fullWidth onPress={() => setPage('sources')} />
        </View>
      ) : (
        <View>
          {row('camera', 'camera-outline', s.takePhoto, s.takePhotoSub)}
          {row(
            'gallery',
            'images-outline',
            s.fromGallery,
            fill(s.fromGallerySub, { n: ALBUM_BATCH_LIMIT }),
          )}
          {row('document', 'document-text-outline', s.addDocument, s.addDocumentSub)}
          {row('scan', 'scan-outline', s.scanBill, s.scanBillSub)}

          {bills.length > 0 ? (
            <>
              <Text
                variant="micro"
                tone="muted"
                style={{ marginTop: theme.spacing.md, marginBottom: theme.spacing.xs }}
              >
                {s.optional}
              </Text>
              <ListRow
                title={s.linkToBill}
                subtitle={s.linkToBillSub}
                onPress={() => setPage('link')}
                leading={
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: theme.radius.md,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.surfaceMuted,
                    }}
                  >
                    <Ionicons name="link-outline" size={iconSize.md} color={theme.color.text} />
                  </View>
                }
                trailing={
                  <Text variant="caption" tone={linkIds.size > 0 ? 'brand' : 'muted'}>
                    {linkSummary}
                  </Text>
                }
              />
            </>
          ) : null}

          <View
            style={{ flexDirection: 'row', gap: theme.spacing.sm, marginTop: theme.spacing.md }}
          >
            <Ionicons
              name="shield-checkmark-outline"
              size={iconSize.sm}
              color={theme.color.textMuted}
            />
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              {storageLeftBytes === null
                ? s.privacyNote
                : `${s.privacyNote} ${fill(s.storageLeft, {
                    left: formatBytes(Math.max(0, storageLeftBytes), locale),
                  })}`}
            </Text>
          </View>
        </View>
      )}
    </Sheet>
  );
}
