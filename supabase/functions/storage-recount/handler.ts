/**
 * storage-recount — reconcile a committed object's size after it was rewritten
 * out-of-band (A44).
 *
 * The optional R2 image worker transcodes an object to WebP in place, which
 * shrinks it; the `storage_objects` ledger still holds the pre-transcode size, so
 * the free-tier cap would over-count until the next re-upload. The worker POSTs
 * `{bucket, path}` here after it rewrites the object; this HEADs the object for
 * its true size and records it (`waves_storage_recount`).
 *
 * Like the sweep, this is the service role's business — the gate is the service
 * key, not a user JWT — because it is called machine-to-machine by the worker.
 */

import { errorResponse, HttpError, json, type AppClients } from '../_shared/auth.ts';
import { LOGICAL_BUCKETS, type LogicalBucket, objectUrl, r2, r2Configured } from '../_shared/r2.ts';
import { cronAuthorised } from '../_shared/cronAuth.ts';

export async function handleStorageRecount(request: Request, app: AppClients): Promise<Response> {
  try {
    if (request.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'POST {bucket, path} to reconcile a size');
    }

    if (!cronAuthorised(request.headers.get('Authorization'), (n) => Deno.env.get(n))) {
      throw new HttpError(401, 'NOT_AUTHORISED', 'This endpoint is not for clients');
    }
    if (!r2Configured()) {
      throw new HttpError(503, 'R2_NOT_CONFIGURED', 'R2 is not configured on this deployment');
    }

    const body = (await request.json().catch(() => ({}))) as { bucket?: unknown; path?: unknown };
    const bucket = body.bucket;
    const path = body.path;
    if (typeof bucket !== 'string' || !LOGICAL_BUCKETS.includes(bucket as LogicalBucket)) {
      throw new HttpError(400, 'BAD_BUCKET', 'Unknown storage bucket');
    }
    if (typeof path !== 'string' || path.length === 0 || path.length > 512) {
      throw new HttpError(400, 'BAD_PATH', 'Missing object path');
    }

    const head = await r2().client.fetch(objectUrl(bucket as LogicalBucket, path, app.schema), {
      method: 'HEAD',
    });
    if (!head.ok) throw new HttpError(404, 'NOT_FOUND', 'Object not found in R2');
    const size = Number(head.headers.get('content-length') ?? '0');
    const contentType = head.headers.get('content-type') ?? 'image/webp';

    const service = app.asService();
    const { error } = await service.rpc('waves_storage_recount', {
      p_logical_bucket: bucket,
      p_path: path,
      p_bytes: size,
      p_content_type: contentType,
    });
    if (error) {
      console.error(JSON.stringify({ fn: 'storage-recount', detail: error.message }));
      throw new HttpError(500, 'INTERNAL', 'Could not complete request');
    }

    return json({ ok: true, bytes: size });
  } catch (error) {
    return errorResponse(error, {
      fn: app.schema === 'business' ? 'business-storage-recount' : 'storage-recount',
    });
  }
}
