/**
 * Pictures on their way into a group's Photos tab (A88, docs/group-photos.md).
 *
 * Adding a photo is two steps: the bytes go to R2 (`putImage`, bucket
 * `trip-photos`, which is where the per-person storage cap answers), then the
 * row is recorded through the sync queue (`trip_photo.add`, or `.replace`). The
 * second step is offline-safe already; this module carries the first, so a
 * picture shows in the grid the moment it is picked — from its local file,
 * wearing the state it is in: waiting for a connection, uploading, refused
 * because the person's storage is full, or not sent.
 *
 * One upload at a time, in the order picked. Work is driven by events (a new
 * pick, the connection coming back, a retry), never a timer. The pictures live
 * in memory: an app killed before the bytes are up loses the pick, never a row
 * (nothing was recorded yet). Views subscribe through `useGroupPhotoUploads`.
 */

import { useMemo, useSyncExternalStore } from 'react';
import { decode } from 'base64-arraybuffer';
import * as Network from 'expo-network';

import type { TripPhotoContentType } from '@waves/core';

import { networkPermits } from '@/lib/receiptQueue';
import { putImage, StorageCapError } from '@/lib/storage';
import { cacheImageBytes } from '@/lib/storage/imageCache';

export type PhotoUploadStatus = 'waiting' | 'uploading' | 'failed' | 'full';

export interface PhotoUpload {
  /** The photo's id (a new photo) or a fresh key (a replacement). */
  readonly id: string;
  readonly groupId: string;
  /** Where the bytes go in `trip-photos`: `<groupId>/…`. */
  readonly path: string;
  /** The local file, to draw before anything is sent. */
  readonly uri: string;
  readonly contentType: TripPhotoContentType;
  readonly kind: 'image' | 'document';
  /** 'YYYY-MM-DD', the day it is filed under while it waits. */
  readonly day: string;
  readonly createdAt: string;
  readonly bytes: number;
  /** The photo this replaces, when it is a replacement (its tile stays where it is). */
  readonly replaces: string | null;
  readonly status: PhotoUploadStatus;
}

/** Records the row once the bytes are up. Throws to leave the upload as not sent. */
export type RecordUpload = (upload: PhotoUpload) => Promise<void>;

interface Entry {
  view: PhotoUpload;
  base64: string;
  record: RecordUpload;
}

let entries: Entry[] = [];
let snapshot: readonly PhotoUpload[] = [];
const listeners = new Set<() => void>();
let running = false;
let networkSub: { remove: () => void } | null = null;
/** Told when an upload finishes (to re-read the storage meter). */
const settledListeners = new Set<() => void>();

function publish(): void {
  snapshot = entries.map((entry) => entry.view);
  for (const listener of listeners) listener();
  // Listen for the connection only while something is waiting for it.
  const waiting = entries.some((entry) => entry.view.status === 'waiting');
  if (waiting && !networkSub) {
    networkSub = Network.addNetworkStateListener((state) => {
      if (state.isConnected) void drain();
    });
  } else if (!waiting && networkSub) {
    networkSub.remove();
    networkSub = null;
  }
}

function setStatus(id: string, status: PhotoUploadStatus): void {
  entries = entries.map((entry) =>
    entry.view.id === id ? { ...entry, view: { ...entry.view, status } } : entry,
  );
  publish();
}

function drop(id: string): void {
  entries = entries.filter((entry) => entry.view.id !== id);
  publish();
}

/** A transport failure: the bytes never reached a server, so it waits rather than fails. */
function isOffline(caught: unknown): boolean {
  const message = caught instanceof Error ? caught.message : '';
  return /network|fetch|timed out|aborted|offline/i.test(message);
}

async function drain(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const next = entries.find((entry) => entry.view.status === 'waiting');
      if (!next) return;
      if (!(await networkPermits())) return;
      let online = true;
      try {
        const state = await Network.getNetworkStateAsync();
        online = state.isInternetReachable ?? state.isConnected ?? true;
      } catch {
        online = true;
      }
      if (!online) return;

      const { view } = next;
      setStatus(view.id, 'uploading');
      try {
        await putImage({
          bucket: 'trip-photos',
          path: view.path,
          base64: next.base64,
          contentType: view.contentType,
          groupId: view.groupId,
        });
      } catch (caught) {
        if (caught instanceof StorageCapError) {
          // Full for this one is full for the rest of this person's batch too.
          entries = entries.map((entry) =>
            entry.view.status === 'waiting' || entry.view.id === view.id
              ? { ...entry, view: { ...entry.view, status: 'full' } }
              : entry,
          );
          publish();
          return;
        }
        setStatus(view.id, isOffline(caught) ? 'waiting' : 'failed');
        if (isOffline(caught)) return;
        continue;
      }
      // Keep the bytes on the phone under their stored key, so the tile and the
      // viewer read them from disk from here on, online or off.
      if (view.kind === 'image') {
        cacheImageBytes('trip-photos', view.path, new Uint8Array(decode(next.base64)));
      }
      try {
        await next.record(view);
      } catch {
        // The bytes are up; recording is the sync queue's job and offline-safe,
        // so a throw here is a refusal before it was queued (a demo group).
        setStatus(view.id, 'failed');
        continue;
      }
      drop(view.id);
      for (const listener of settledListeners) listener();
    }
  } finally {
    running = false;
  }
}

export interface NewUpload {
  readonly id: string;
  readonly groupId: string;
  readonly path: string;
  readonly uri: string;
  readonly base64: string;
  readonly contentType: TripPhotoContentType;
  readonly kind: 'image' | 'document';
  readonly day: string;
  readonly bytes: number;
  readonly replaces?: string | null;
}

/** Put pictures in line to upload, in this order, and start if the connection allows. */
export function enqueuePhotoUploads(items: readonly NewUpload[], record: RecordUpload): void {
  if (items.length === 0) return;
  const now = new Date().toISOString();
  entries = [
    ...entries,
    ...items.map((item): Entry => ({
      base64: item.base64,
      record,
      view: {
        id: item.id,
        groupId: item.groupId,
        path: item.path,
        uri: item.uri,
        contentType: item.contentType,
        kind: item.kind,
        day: item.day,
        createdAt: now,
        bytes: item.bytes,
        replaces: item.replaces ?? null,
        status: 'waiting',
      },
    })),
  ];
  publish();
  void drain();
}

/** Send a refused or failed upload again (after freeing space, say). */
export function retryPhotoUpload(id: string): void {
  const entry = entries.find((candidate) => candidate.view.id === id);
  if (!entry || entry.view.status === 'uploading') return;
  setStatus(id, 'waiting');
  void drain();
}

/** Forget an upload that has not been sent. Nothing was recorded, so nothing else changes. */
export function discardPhotoUpload(id: string): void {
  const entry = entries.find((candidate) => candidate.view.id === id);
  if (!entry || entry.view.status === 'uploading') return;
  drop(id);
}

/** Try what is waiting now (the tab coming into view). */
export function resumePhotoUploads(): void {
  void drain();
}

/** Run `listener` each time an upload lands. Returns the unsubscribe. */
export function onPhotoUploadSettled(listener: () => void): () => void {
  settledListeners.add(listener);
  return () => {
    settledListeners.delete(listener);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): readonly PhotoUpload[] => snapshot;

/** The uploads for one group, newest first, re-rendering as they move. */
export function useGroupPhotoUploads(groupId: string): readonly PhotoUpload[] {
  const all = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(
    () => all.filter((upload) => upload.groupId === groupId).reverse(),
    [all, groupId],
  );
}

/** For tests: start from nothing. */
export function resetPhotoUploadsForTests(): void {
  entries = [];
  snapshot = [];
  running = false;
  networkSub?.remove();
  networkSub = null;
}
