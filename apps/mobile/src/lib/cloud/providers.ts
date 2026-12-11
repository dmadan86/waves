/** The provider registry — the one place that knows the implementations. */

import { Platform } from 'react-native';

import { googleDrive } from './googleDrive';
import { iCloud } from './iCloud';
import { CLOUD_PROVIDER_IDS, type CloudProvider, type CloudProviderId } from './types';

const REGISTRY: Record<CloudProviderId, CloudProvider> = {
  gdrive: googleDrive,
  icloud: iCloud,
};

export function providerFor(id: CloudProviderId): CloudProvider {
  return REGISTRY[id];
}

export function allProviders(): readonly CloudProvider[] {
  return CLOUD_PROVIDER_IDS.map((id) => REGISTRY[id]);
}

/**
 * iOS defaults to iCloud when it is signed in and reachable, otherwise Google
 * Drive. Android is always Drive. Pure, so it is tested without a device.
 */
export function chooseProvider(platform: string, icloudAvailable: boolean): CloudProviderId {
  return platform === 'ios' && icloudAvailable ? 'icloud' : 'gdrive';
}

export function defaultProviderId(): CloudProviderId {
  return chooseProvider(Platform.OS, iCloud.isConfigured());
}

/** Restore asks the default provider first, then the other one(s). */
export function restoreOrder(): readonly CloudProviderId[] {
  const first = defaultProviderId();
  return [
    first,
    ...CLOUD_PROVIDER_IDS.filter(
      (id) => id !== first && (id !== 'icloud' || REGISTRY.icloud.isConfigured()),
    ),
  ];
}
