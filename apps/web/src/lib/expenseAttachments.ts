/**
 * Receipts on an expense: pick, shrink, upload, attach, remove.
 *
 * Same rules as the phone: the bytes go to the private `expense-attachments`
 * bucket (R2 only; `putImage` refuses otherwise), under `<expenseId>/…`, and
 * `waves_attach_expense_attachment` makes them findable. Only a payer or the
 * author may attach, so the expense must already be saved. If the row cannot be
 * written the stored object is taken back out, or it would sit in the bucket
 * counting against the storage allowance with nothing able to reach it.
 */

import { putImage, removeRestrictedImage } from '@/lib/upload';
import { supabase } from '@/lib/waves';

export type AttachmentVisibility = 'group' | 'parties';

/** Longest edge kept, and the quality it is re-encoded at. Re-encoding also drops EXIF (location, device). */
export const MAX_EDGE = 2000;
export const JPEG_QUALITY = 0.85;
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

/** The target size for a source image, never enlarging. */
export function fitWithin(width: number, height: number, edge = MAX_EDGE) {
  const longest = Math.max(width, height);
  if (longest <= edge) return { width, height };
  const scale = edge / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** True for a file the picker may take: an image, within the size ceiling. */
export function isAttachable(file: Pick<File, 'type' | 'size'>): boolean {
  return file.type.startsWith('image/') && file.size > 0 && file.size <= MAX_SOURCE_BYTES;
}

/** Decode, scale down and re-encode as JPEG. Falls back to the original if the browser cannot decode it. */
export async function shrinkImage(file: File): Promise<{ body: Blob; contentType: string }> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return { body: file, contentType: file.type || 'image/jpeg' };
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
    );
    return blob
      ? { body: blob, contentType: 'image/jpeg' }
      : { body: file, contentType: file.type };
  } catch {
    return { body: file, contentType: file.type || 'image/jpeg' };
  }
}

/** May one more image be added to this expense? (The phone's affordance; the attach RPC enforces it too.) */
export async function canAddAttachment(expenseId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('waves_can_add_expense_attachment', {
    p_expense_id: expenseId,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

/** Upload one receipt image to a saved expense. @throws StorageCapError, or an Error with the server's code in its message. */
export async function attachReceipt(input: {
  groupId: string;
  expenseId: string;
  file: File;
  visibility: AttachmentVisibility;
}): Promise<void> {
  // Ask first, so a full expense never leaves an uploaded object nothing points at.
  if (!(await canAddAttachment(input.expenseId))) throw new Error('ATTACHMENT_CAP');
  const { body, contentType } = await shrinkImage(input.file);
  const attachmentId = crypto.randomUUID();
  const path = `${input.expenseId}/${crypto.randomUUID()}.${contentType === 'image/png' ? 'png' : 'jpg'}`;
  await putImage({
    bucket: 'expense-attachments',
    path,
    body,
    contentType,
    groupId: input.groupId,
    subjectId: input.expenseId,
  });
  const { error } = await supabase.rpc('waves_attach_expense_attachment', {
    p_expense_id: input.expenseId,
    p_storage_path: path,
    p_visibility: input.visibility,
    p_attachment_id: attachmentId,
    p_preview: null,
  });
  if (error) {
    await removeRestrictedImage('expense-attachments', input.expenseId, path);
    throw new Error(error.message);
  }
}

/** Soft-delete the row, then free the bytes. */
export async function removeAttachment(input: {
  expenseId: string;
  attachmentId: string;
  storagePath: string;
}): Promise<void> {
  const { error } = await supabase.rpc('waves_remove_expense_attachment', {
    p_attachment_id: input.attachmentId,
  });
  if (error) throw new Error(error.message);
  await removeRestrictedImage('expense-attachments', input.expenseId, input.storagePath);
}
