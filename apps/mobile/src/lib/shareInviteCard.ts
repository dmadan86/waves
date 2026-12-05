import { decode as decodeBase64 } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import { shareImageWithText, type ShareTarget } from '../../modules/waves-share';

type CaptureTarget = Parameters<typeof captureRef>[0];

export interface ShareInviteCardOptions {
  readonly cardRef: CaptureTarget;
  /** Output size in pixels; the card is laid out in dp, so this sets how crisp the PNG is. */
  readonly width?: number;
  readonly height?: number;
  readonly filename: string;
  readonly dialogTitle: string;
  readonly fallback: () => Promise<void>;
  /**
   * With `text` and `target`, the card and the message go out together in one
   * WhatsApp message / mail / share sheet instead of the card alone. If that
   * cannot be done (no native module, WhatsApp or a mail app not installed),
   * `fallback` runs for `whatsapp` / `email`, and the plain image share for
   * `any`.
   */
  readonly text?: string;
  readonly subject?: string;
  readonly target?: ShareTarget;
}

/**
 * Share the invitation picture as a PNG.
 *
 * The QR widget can export only itself, which drops the group name and member
 * context, so the caller hands over a dedicated, fixed-size card view instead
 * and it is captured whole. If capture or native sharing is unavailable, the
 * caller's link-only share remains the fallback.
 */
/** `'cancelled'` when the person closed the share sheet without sharing. */
export async function shareInviteCard(
  options: ShareInviteCardOptions,
): Promise<'done' | 'cancelled'> {
  try {
    // The native share does not need expo-sharing, so only a card-only share
    // is cut short by its absence.
    const withText = options.text != null && options.target != null;
    if (!withText && !(await Sharing.isAvailableAsync())) {
      await options.fallback();
      return 'done';
    }

    const base64 = await captureRef(options.cardRef, {
      format: 'png',
      quality: 1,
      ...(options.width != null && options.height != null
        ? { width: options.width, height: options.height }
        : null),
      result: 'base64',
    });
    if (!base64) {
      await options.fallback();
      return 'done';
    }

    const file = new FileSystem.File(FileSystem.Paths.cache, options.filename);
    if (file.exists) file.delete();
    file.create();
    file.write(new Uint8Array(decodeBase64(base64)));
    if (options.text != null && options.target != null) {
      const result = await shareImageWithText({
        fileUri: file.uri,
        mimeType: 'image/png',
        text: options.text,
        subject: options.subject,
        target: options.target,
      });
      if (result === 'shared' || result === 'cancelled')
        return result === 'shared' ? 'done' : 'cancelled';
      if (options.target !== 'any' || !(await Sharing.isAvailableAsync())) {
        await options.fallback();
        return 'done';
      }
    }
    await Sharing.shareAsync(file.uri, {
      mimeType: 'image/png',
      dialogTitle: options.dialogTitle,
      UTI: 'public.png',
    });
  } catch {
    await options.fallback();
  }
  return 'done';
}
