import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EMPTY_PROFILE,
  hasRecordings,
  loadLatestSession,
  onDeviceFileSupported,
  recorderAvailable,
  requestMic,
  saveProfile,
  loadProfile,
} from '../src/lib/voiceRecorder';

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
const permission = vi.hoisted(() => ({ ensureMicPermission: vi.fn() }));
const disk = vi.hoisted(() => ({ entries: new Map<string, string | Uint8Array>() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
vi.mock('expo-device', () => ({ modelName: null, deviceName: null, osVersion: null }));
vi.mock('expo-file-system', () => {
  class Directory {
    path: string;
    name: string;
    exists: boolean;
    constructor(parent: string | Directory, name: string) {
      this.path = `${typeof parent === 'string' ? parent : parent.path}/${name}`;
      this.name = name;
      this.exists = [...disk.entries.keys()].some((k) => k.startsWith(`${this.path}/`));
    }
    create() {
      this.exists = true;
    }
    list() {
      const found: (Directory | File)[] = [];
      const prefix = `${this.path}/`;
      for (const path of disk.entries.keys()) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length);
        if (!rest.includes('/')) found.push(new File(this, rest));
        else {
          const name = rest.split('/')[0]!;
          if (!found.some((x) => x instanceof Directory && x.name === name))
            found.push(new Directory(this, name));
        }
      }
      return found;
    }
    delete() {
      for (const key of [...disk.entries.keys()])
        if (key.startsWith(`${this.path}/`)) disk.entries.delete(key);
      this.exists = false;
    }
  }
  class File {
    path: string;
    name: string;
    uri: string;
    exists: boolean;
    constructor(parent: Directory | string, name: string) {
      this.path = `${typeof parent === 'string' ? parent : parent.path}/${name}`;
      this.name = name;
      this.uri = `file://${this.path}`;
      this.exists = disk.entries.has(this.path);
    }
    create() {
      this.exists = true;
      disk.entries.set(this.path, '');
    }
    write(value: string | Uint8Array) {
      this.exists = true;
      disk.entries.set(this.path, value);
    }
    textSync() {
      const v = disk.entries.get(this.path);
      return typeof v === 'string' ? v : '';
    }
    async bytes() {
      const v = disk.entries.get(this.path);
      return typeof v === 'string' ? new TextEncoder().encode(v) : (v ?? new Uint8Array());
    }
    delete() {
      disk.entries.delete(this.path);
      this.exists = false;
    }
  }
  return { Directory, File, Paths: { document: '/documents', cache: '/cache' } };
});
vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(async () => false) }));
vi.mock('react-native', () => ({ Platform: { OS: 'android', Version: 32 } }));
vi.mock('@/lib/device', () => ({ appVersion: () => '2.0' }));
vi.mock('@/lib/micPermission', () => permission);

describe('voice recorder local capabilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storage.getItem.mockResolvedValue(null);
    storage.setItem.mockResolvedValue(undefined);
    disk.entries.clear();
  });

  it('defaults corrupted local settings and saves valid consent without exposing native capabilities', async () => {
    storage.getItem.mockResolvedValueOnce('{broken');
    expect(await loadProfile()).toEqual(EMPTY_PROFILE);
    await saveProfile({ ...EMPTY_PROFILE, consented: true });
    expect(storage.setItem).toHaveBeenCalledWith(
      'waves.voiceRecorder.profile.v1',
      expect.stringContaining('"consented":true'),
    );
    expect(recorderAvailable()).toBe(false);
    expect(onDeviceFileSupported()).toBe(false);
    expect(await requestMic()).toBe(false);
  });

  it('treats unavailable recording folders as empty', () => {
    expect(loadLatestSession()).toBeNull();
    expect(hasRecordings()).toBe(false);
  });
  it('writes a session manifest and take, reads the latest session and removes recordings', async () => {
    const {
      createSession,
      writeManifest,
      writeTake,
      deleteTake,
      deleteAllRecordings,
      shareSession,
    } = await import('../src/lib/voiceRecorder');
    createSession('2026-12-17');
    writeManifest({ sessionId: '2026-12-17', prompts: [] } as never);
    const take = writeTake('2026-12-17', 'prompt-1', new Uint8Array(3200));
    expect(take).toMatchObject({
      file: 'prompt-1.wav',
      uri: expect.stringContaining('prompt-1.wav'),
    });
    expect(loadLatestSession()).toMatchObject({ sessionId: '2026-12-17' });
    expect(hasRecordings()).toBe(true);
    deleteTake('2026-12-17', 'prompt-1.wav');
    await expect(shareSession('2026-12-17')).resolves.toBe(false);
    deleteAllRecordings();
    expect(hasRecordings()).toBe(false);
  });
});
