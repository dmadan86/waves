/**
 * The language packs the phone can listen with on its own (Android), and the
 * rules about them. Pure, so it is tested without a device.
 *
 * Only languages where a pack is the better choice are here. English is not: on
 * the same 290 spoken amounts the phone's own offline recogniser read 85%
 * correctly and the English pack 81%.
 *
 * The files are pinned to one TinyASR commit, the one the native library is
 * built from (`modules/waves-listen/native/Cargo.toml`), and checked against
 * their SHA-256 before use. Move both together.
 */

export type PackLanguage = 'ta' | 'hi' | 'ar';

export interface PackFile {
  /** The name on the server (gzip) and, without `.gz`, on the phone. */
  readonly name: string;
  readonly downloadBytes: number;
  /** Size once unpacked: a file of any other size is not a finished pack. */
  readonly bytes: number;
  /** SHA-256 of the download. */
  readonly sha256: string;
}

export interface VoicePack {
  readonly language: PackLanguage;
  /** The code the pack itself uses for the language. */
  readonly code: string;
  readonly file: PackFile;
}

const TINYASR_COMMIT = 'c2e03f26442ab2e4b9e14c3919a85eede2f86d84';
const PACK_BASE_URL = `https://raw.githubusercontent.com/dkaraush/tinyasr/${TINYASR_COMMIT}/models`;

export const packUrl = (file: PackFile): string => `${PACK_BASE_URL}/${file.name}`;
export const packFileName = (file: PackFile): string => file.name.replace(/\.gz$/, '');

/** Tells speech from silence; every pack needs it, so it is downloaded with the first. */
export const VAD_FILE: PackFile = {
  name: 'silero_vad.onnx.gz',
  downloadBytes: 1_936_861,
  bytes: 2_204_103,
  sha256: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
};

export const VOICE_PACKS: readonly VoicePack[] = [
  {
    language: 'ta',
    code: 'ta',
    file: {
      name: 'ta-te-kn-ml.tzf.gz',
      downloadBytes: 38_749_394,
      bytes: 43_324_246,
      sha256: '650a602c38c3472f0edc7aed79419fa059dc1b8887dc2e49e2333503add04853',
    },
  },
  {
    language: 'hi',
    code: 'hi',
    file: {
      name: 'hi-mr-ur.tzf.gz',
      downloadBytes: 31_845_599,
      bytes: 42_916_681,
      sha256: '5f537351717b1770462a9d5b5c073e02a8f861b7610afcf517f7b7127cff3840',
    },
  },
  {
    language: 'ar',
    code: 'ar-Gulf',
    file: {
      name: 'ar.tzf.gz',
      downloadBytes: 31_288_207,
      bytes: 47_732_701,
      sha256: '5fe1ead077de58c3ad899b9ca8f25bf64797872ca8f8a380d41a8ed927e8cbb4',
    },
  },
];

/** The pack for a language, or null when it has none. */
export function packFor(language: string): VoicePack | null {
  return VOICE_PACKS.find((pack) => pack.language === language) ?? null;
}

/** What has to be downloaded for a pack: itself, and the shared file when it is missing. */
export function packDownloads(pack: VoicePack, hasVad: boolean): readonly PackFile[] {
  return hasVad ? [pack.file] : [VAD_FILE, pack.file];
}

export const downloadSize = (files: readonly PackFile[]): number =>
  files.reduce((sum, file) => sum + file.downloadBytes, 0);

/**
 * The packs Settings lists: the app language's own, and any other still on the
 * phone, so it can be deleted.
 */
export function packsToShow(
  language: string,
  installed: ReadonlySet<PackLanguage>,
): readonly VoicePack[] {
  return VOICE_PACKS.filter((p) => p.language === language || installed.has(p.language));
}

/** Between the settled words and those that may still change, in the engine's answers. */
const SEPARATOR = '\u001f';

export interface HeardText {
  readonly settled: string;
  /** Settled words plus the ones still open. */
  readonly all: string;
}

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim();

export function readHeard(answer: string): HeardText {
  const [settled = '', open = ''] = answer.split(SEPARATOR);
  return { settled: tidy(settled), all: tidy(`${settled} ${open}`) };
}

/** The finished sentence without the marks the engine closes one with ("ரூபாய்.'", "to Ravi..."). */
export function finishedText(text: string): string {
  return tidy(text).replace(/(?:[.…]+['’"]?|['’"])$/u, '');
}
