/**
 * Photos and PDFs on a loan (sanction letter, statements). Same on-phone document store the
 * rental and kids papers use (`lib/propertyDocs`), keyed by the loan's id. A loan not yet saved
 * has a draft key; the caller re-keys it once the record exists.
 */
import { useCallback, useEffect, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { View } from 'react-native';

import { ListCard, ListItem } from '@/components/standard';
import { DetailRow } from '@/components/DetailRows';
import { localIsoDate } from '@/data/personal';
import { useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';
import { pickReceiptImage, pickReceiptPhoto } from '@/lib/image';
import { attachDoc, deleteLocalDoc, openLocalDoc, readIndex } from '@/lib/propertyDocs';
import { docMime, docsOf, type LocalDoc } from '@/lib/propertyDocsPure';
import { useTheme } from '@waves/ui';

export function LoanAttachments({
  ownerId,
  tint,
  locked = false,
}: {
  ownerId: string;
  /** The sheet's field fill. */
  tint: string;
  locked?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.wealth;
  const { choose, confirm, notify } = useDialog();
  const [docs, setDocs] = useState<readonly LocalDoc[]>([]);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => setDocs(docsOf(await readIndex(), ownerId)), [ownerId]);
  useEffect(() => {
    let live = true;
    void readIndex().then((i) => {
      if (live) setDocs(docsOf(i, ownerId));
    });
    return () => {
      live = false;
    };
  }, [ownerId]);

  const fail = () => notify({ title: w.documents, body: w.docOpenFailed, tone: 'danger' });
  const add = async (): Promise<void> => {
    if (busy) return;
    const way = await choose({
      title: w.attachDoc,
      options: [
        { id: 'camera', label: t.personalReceipt.camera, icon: 'camera-outline' },
        { id: 'library', label: t.personalReceipt.library, icon: 'images-outline' },
        { id: 'file', label: w.attachFile, icon: 'document-text-outline' },
      ],
    });
    if (!way) return;
    setBusy(true);
    try {
      const stamp = localIsoDate(new Date());
      if (way === 'file') {
        const picked = await DocumentPicker.getDocumentAsync({
          type: ['application/pdf', 'image/*'],
          copyToCacheDirectory: true,
          multiple: true,
        });
        if (picked.canceled) return;
        for (const a of picked.assets) {
          const mime = docMime(a.name, a.mimeType);
          if (!mime) {
            await notify({ title: w.documents, body: w.docBadType, tone: 'danger' });
            continue;
          }
          await attachDoc(ownerId, {
            uri: a.uri,
            name: a.name,
            mime,
            size: a.size ?? new FileSystem.File(a.uri).size,
          });
        }
      } else {
        const p = way === 'camera' ? await pickReceiptPhoto() : await pickReceiptImage();
        if (!p) return;
        await attachDoc(ownerId, {
          uri: p.uri,
          name: `${t.loanTerms.attach} ${stamp}.jpg`,
          mime: 'image/jpeg',
          size: new FileSystem.File(p.uri).size,
        });
      }
      await reload();
    } catch {
      await fail();
    } finally {
      setBusy(false);
    }
  };

  const open = async (d: LocalDoc): Promise<void> => {
    try {
      if (!(await openLocalDoc(ownerId, d))) await fail();
    } catch {
      await fail();
    }
  };
  const remove = async (d: LocalDoc): Promise<void> => {
    const ok = await confirm({
      title: t.common.delete,
      body: w.docRemoveBody.replace('{n}', '1').replace('{name}', d.name),
      confirmLabel: t.common.delete,
      tone: 'danger',
    });
    if (!ok) return;
    await deleteLocalDoc(ownerId, d.id);
    await reload();
  };

  return (
    <View style={{ gap: theme.spacing.xs }}>
      {locked ? null : (
        <View
          style={{
            borderRadius: 16,
            backgroundColor: tint,
            paddingHorizontal: 16,
          }}
        >
          <DetailRow
            icon="attach-outline"
            label={t.loanTerms.attach}
            value={docs.length ? String(docs.length) : ''}
            onPress={() => void add()}
          />
        </View>
      )}
      {docs.length > 0 ? (
        <ListCard>
          {docs.map((d, i) => (
            <ListItem
              key={d.id}
              divider={i > 0}
              title={d.name}
              onPress={() => void open(d)}
              onLongPress={locked ? undefined : () => void remove(d)}
            />
          ))}
        </ListCard>
      ) : null}
    </View>
  );
}
