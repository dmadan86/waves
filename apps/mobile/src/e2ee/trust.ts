import { e2ee } from '@waves/core';

import { loadDeviceKey } from './deviceKey';
import { ensureDeviceId, getActiveE2eeProfileId, getActiveMailbox } from './runtime';
import { deviceFingerprint, fingerprintMatches } from './trustFormat';
export { deviceFingerprint, fingerprintMatches, formatSafetyNumber } from './trustFormat';

export type TrustStatus = 'trusted' | 'pending' | 'quarantined';
export interface TrustState {
  enabled: boolean;
  ownDevice: {
    deviceId: string;
    fingerprint: { hex: string; digits: string } | null;
    status: TrustStatus;
  } | null;
  members: {
    memberId: string;
    devices: {
      deviceId: string;
      status: TrustStatus;
      verified: boolean;
      safetyNumber: string | null;
      safetyFingerprint: string | null;
    }[];
  }[];
}

export async function getTrustState(groupId: string): Promise<TrustState> {
  const mailbox = getActiveMailbox();
  const enabled = await mailbox.v3Enabled();
  if (!enabled) return { enabled: false, ownDevice: null, members: [] };
  const profileId = getActiveE2eeProfileId();
  if (!profileId) return { enabled: false, ownDevice: null, members: [] };
  const ownDeviceId = await ensureDeviceId();
  const devices = await mailbox.groupDevices(groupId);
  const directory = await mailbox.getDirectory(groupId);
  const state = directory?.exportState();
  const pair = await loadDeviceKey(profileId);
  const ownSig = e2ee.signingPublicKey(pair.privateKey);
  const own = devices.find((d) => d.deviceId === ownDeviceId);
  let ownStatus: TrustStatus = 'pending';
  const membersById = new Map<string, TrustState['members'][number]>();
  for (const member of state?.members ?? [])
    membersById.set(member.memberId, { memberId: member.memberId, devices: [] });
  for (const device of devices) {
    const inDirectory = directory?.getDevice(device.deviceId);
    const pin = await mailbox.trustMeta(`sigpin:${groupId}:${device.deviceId}`);
    const serverSigKey = `\\x${Array.from(device.sigKey ?? [], (b) => b.toString(16).padStart(2, '0')).join('')}`;
    const authorizedRotation =
      !!device.sigKey &&
      (
        directory as
          | (typeof directory & { wasRotatedBySignedOp?: (id: string, key: Uint8Array) => boolean })
          | null
      )?.wasRotatedBySignedOp?.(device.deviceId, device.sigKey);
    const quarantined =
      (await mailbox.trustMeta(`sigquarantine:${groupId}:${device.deviceId}`)) !== null ||
      (!!pin && pin !== serverSigKey && !authorizedRotation);
    const adopted = directory?.hasAdopted() ?? false;
    const status: TrustStatus = quarantined
      ? 'quarantined'
      : adopted
        ? device.kv < 3 || (inDirectory?.active && inDirectory.trusted)
          ? 'trusted'
          : 'pending'
        : device.kv >= 3
          ? 'pending'
          : 'trusted';
    if (device.deviceId === ownDeviceId) ownStatus = status;
    const safety =
      device.deviceId === ownDeviceId
        ? null
        : await mailbox.safetyOf(groupId, device.deviceId, devices);
    const verified =
      device.deviceId === ownDeviceId
        ? false
        : await mailbox.isVerified(groupId, device.deviceId, devices);
    let member = membersById.get(device.memberId);
    if (!member) {
      member = { memberId: device.memberId, devices: [] };
      membersById.set(device.memberId, member);
    }
    member.devices.push({
      deviceId: device.deviceId,
      status,
      verified,
      safetyNumber: safety?.number ?? null,
      safetyFingerprint: safety?.fingerprint ?? null,
    });
  }
  return {
    enabled: true,
    ownDevice: {
      deviceId: ownDeviceId,
      fingerprint: own ? deviceFingerprint(own.deviceId, pair.publicKey, ownSig) : null,
      status: ownStatus,
    },
    members: [...membersById.values()],
  };
}

/** `proof` is the QR text or typed 60 digits shown on the new phone; it must match the keys the relay lists. */
export async function approveDevice(
  groupId: string,
  deviceId: string,
  proof: string,
): Promise<void> {
  const profileId = getActiveE2eeProfileId();
  if (!profileId) throw new Error('E2EE session not ready');
  const mailbox = getActiveMailbox();
  if (!(await mailbox.v3Enabled())) throw new Error('E2EE trust is disabled');
  const directory = await mailbox.getDirectory(groupId);
  if (!directory) throw new Error('Signed membership is not ready');
  const devices = await mailbox.groupDevices(groupId);
  const target = devices.find((d) => d.deviceId === deviceId);
  if (!target || target.kv < 3 || directory.getDevice(deviceId))
    throw new Error('Device is not awaiting approval');
  if (
    !target.sigKey ||
    !fingerprintMatches(proof, deviceFingerprint(target.deviceId, target.publicKey, target.sigKey))
  )
    throw new Error('Approval code does not match this phone');
  const signerId = await ensureDeviceId();
  const signer = directory.getDevice(signerId);
  if (!signer?.active || !signer.trusted) throw new Error('This phone is not approved');
  const pair = await loadDeviceKey(profileId);
  const op = e2ee.signDirectoryOp(
    {
      kind: 'device_add',
      device: {
        deviceId: target.deviceId,
        memberId: target.memberId,
        x25519Key: target.publicKey,
        sigKey: target.sigKey!,
        kv: 3,
      },
    },
    groupId,
    directory.epoch + 1,
    signerId,
    pair.privateKey,
  );
  await mailbox.publishControlOp(groupId, op);
}

export async function markVerified(
  groupId: string,
  deviceId: string,
  displayedFingerprint: string,
): Promise<void> {
  await getActiveMailbox().markVerified(groupId, deviceId, displayedFingerprint);
}
