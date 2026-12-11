// iCloud Drive container access for the backup provider (iOS only).
//
// Resolved optionally so Android, web and binaries built before this module
// existed see `null` and the provider reports itself unavailable.
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

/** One file in the backup folder, as the native side reports it. */
export interface ICloudFileInfo {
  readonly name: string;
  readonly size: number;
  /** Epoch ms of the last write, or null. */
  readonly modifiedAt: number | null;
}

interface WavesICloudNative {
  /** Cheap: whether an iCloud account is signed in (ubiquityIdentityToken). */
  isSignedIn(): boolean;
  /** Resolves the container; false when it is unreachable. Off the main thread. */
  isContainerReachable(): Promise<boolean>;
  list(): Promise<ICloudFileInfo[]>;
  read(name: string): Promise<string>;
  /** Atomic coordinated write; replaces an existing file of that name. */
  write(name: string, content: string): Promise<ICloudFileInfo>;
  /** Replace `to` with `from` (an atomic publish). */
  rename(from: string, to: string): Promise<ICloudFileInfo>;
  /** Missing file is a success. */
  remove(name: string): Promise<void>;
}

export const nativeICloud: WavesICloudNative | null =
  Platform.OS === 'ios' ? requireOptionalNativeModule<WavesICloudNative>('WavesICloud') : null;
