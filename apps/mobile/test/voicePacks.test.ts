import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  downloadSize,
  finishedText,
  packDownloads,
  packFor,
  packsToShow,
  packUrl,
  readHeard,
  VAD_FILE,
  VOICE_PACKS,
} from '@/lib/voicePacksPure';

const disk = vi.hoisted(() => ({
  files: new Map<string, number>(),
  free: 1e12,
  fail: false,
  fetched: [] as string[],
  bytes: new Map<string, number>(),
}));
const native = vi.hoisted(() => ({
  isSupported: () => true,
  unpack: vi.fn(),
  unload: vi.fn(async () => true),
}));

vi.mock('@/lib/voiceListenModule', () => ({ listenModule: () => native }));
vi.mock('@/lib/netLog', () => ({ recordConnection: vi.fn() }));
vi.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
  }
  class File extends Directory {
    get exists(): boolean {
      return disk.files.has(this.uri);
    }
    get size(): number {
      return disk.files.get(this.uri) ?? 0;
    }
    delete(): void {
      disk.files.delete(this.uri);
    }
    static createDownloadTask(url: string, to: File, options: { signal: AbortSignal }) {
      return {
        downloadAsync: async () => {
          disk.fetched.push(url);
          if (disk.fail) throw new Error('offline');
          if (options.signal.aborted) throw new Error('aborted');
          disk.files.set(to.uri, 1);
        },
      };
    }
  }
  return {
    Directory,
    File,
    Paths: {
      document: { uri: 'doc' },
      cache: { uri: 'cache' },
      get availableDiskSpace() {
        return disk.free;
      },
    },
  };
});

describe('the pack list', () => {
  it('is pinned to the commit the native library is built from', () => {
    const cargo = readFileSync(
      join(process.cwd(), 'modules/waves-listen/native/Cargo.toml'),
      'utf8',
    );
    const rev = /rev\s*=\s*"([0-9a-f]{40})"/.exec(cargo)?.[1];
    expect(rev).toBeTruthy();
    for (const pack of VOICE_PACKS) expect(packUrl(pack.file)).toContain(`/${rev}/`);
  });

  it('has a hash and sizes for every file, and no English', () => {
    for (const file of [VAD_FILE, ...VOICE_PACKS.map((p) => p.file)]) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(file.bytes).toBeGreaterThan(file.downloadBytes);
    }
    expect(packFor('en')).toBeNull();
    expect(packFor('ta')?.code).toBe('ta');
  });

  it('adds the shared file only to the first download', () => {
    const pack = VOICE_PACKS[0]!;
    expect(packDownloads(pack, false)).toEqual([VAD_FILE, pack.file]);
    expect(packDownloads(pack, true)).toEqual([pack.file]);
    expect(downloadSize([VAD_FILE, pack.file])).toBe(
      VAD_FILE.downloadBytes + pack.file.downloadBytes,
    );
  });

  it('lists the app language and whatever else is on the phone', () => {
    const shown = (language: string, here: ('ta' | 'hi' | 'ar')[]): string[] =>
      packsToShow(language, new Set(here)).map((p) => p.language);
    expect(shown('ta', [])).toEqual(['ta']);
    expect(shown('en', [])).toEqual([]);
    expect(shown('en', ['ar'])).toEqual(['ar']);
    expect(shown('hi', ['ta'])).toEqual(['ta', 'hi']);
  });
});

describe('what the engine answers', () => {
  it('splits settled words from open ones', () => {
    expect(readHeard('paid 500\u001f for  tea ')).toEqual({
      settled: 'paid 500',
      all: 'paid 500 for tea',
    });
    expect(readHeard('\u001f')).toEqual({ settled: '', all: '' });
  });

  it('drops closing marks but never a digit or a decimal point', () => {
    expect(finishedText("500 ரூபாய்.'")).toBe('500 ரூபாய்');
    expect(finishedText('paid Ravi...')).toBe('paid Ravi');
    expect(finishedText('चाय 12.50')).toBe('चाय 12.50');
  });
});

describe('downloading', () => {
  beforeEach(() => {
    vi.resetModules();
    disk.files.clear();
    disk.fetched.length = 0;
    disk.free = 1e12;
    disk.fail = false;
    native.unpack.mockReset().mockImplementation(async (from: string, to: string) => {
      disk.files.delete(from);
      const file = [VAD_FILE, ...VOICE_PACKS.map((p) => p.file)].find((f) =>
        to.endsWith(f.name.replace('.gz', '')),
      );
      disk.files.set(to, file!.bytes);
      return true;
    });
  });
  const tamil = packFor('ta')!;

  it('makes the pack usable, then deletes it and the shared file', async () => {
    const packs = await import('@/lib/voicePacks');
    expect(packs.installedPack('ta')).toBeNull();
    expect(await packs.downloadPack(tamil)).toBeNull();
    expect(packs.installedPack('ta')?.uri).toBe('doc/voice-packs/ta-te-kn-ml.tzf');
    expect(packs.packToOffer('ta')).toBeNull();
    await packs.deletePack('ta');
    expect(packs.installedPack('ta')).toBeNull();
    expect(disk.files.size).toBe(0);
  });

  it('keeps the shared file while another pack needs it', async () => {
    const packs = await import('@/lib/voicePacks');
    await packs.downloadPack(tamil);
    await packs.downloadPack(packFor('hi')!);
    expect(disk.fetched.filter((u) => u.includes('silero'))).toHaveLength(1);
    await packs.deletePack('ta');
    expect(packs.installedPack('hi')).not.toBeNull();
  });

  it('is not installed when the download fails or does not match', async () => {
    const packs = await import('@/lib/voicePacks');
    disk.fail = true;
    expect(await packs.downloadPack(tamil)).toBe('download');
    disk.fail = false;
    native.unpack.mockResolvedValue(false);
    expect(await packs.downloadPack(tamil)).toBe('download');
    expect(packs.installedPack('ta')).toBeNull();
    expect(packs.getPacks().downloading).toBeNull();
  });

  it('asks for room first, and a cancel is not a failure', async () => {
    const packs = await import('@/lib/voicePacks');
    disk.free = 1e6;
    expect(await packs.downloadPack(tamil)).toBe('space');
    expect(disk.fetched).toHaveLength(0);
    disk.free = 1e12;
    const running = packs.downloadPack(tamil);
    packs.cancelPackDownload();
    expect(await running).toBeNull();
    expect(packs.installedPack('ta')).toBeNull();
  });
});
