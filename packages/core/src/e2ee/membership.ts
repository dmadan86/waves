import { signDevice, verifyDeviceSignature } from './sign';

export interface DirectoryMember {
  readonly memberId: string;
  readonly admin: boolean;
  readonly active: boolean;
}
export interface DirectoryDevice {
  readonly deviceId: string;
  readonly memberId: string;
  readonly x25519Key: Uint8Array;
  readonly sigKey: Uint8Array;
  readonly kv: 2 | 3;
  readonly trusted: boolean;
  readonly active: boolean;
}
type OpBody =
  | {
      readonly kind: 'member_add';
      readonly memberId: string;
      readonly admin?: boolean;
      readonly devices: readonly Omit<DirectoryDevice, 'trusted' | 'active'>[];
    }
  | {
      readonly kind: 'member_remove';
      readonly memberId: string;
      /** Highest sender counter the remover's phone had seen from each of the member's devices. */
      readonly lastSeen?: Readonly<Record<string, number>>;
    }
  | { readonly kind: 'device_add'; readonly device: Omit<DirectoryDevice, 'trusted' | 'active'> }
  | {
      readonly kind: 'key_rotate';
      readonly deviceId: string;
      readonly x25519Key: Uint8Array;
      readonly sigKey: Uint8Array;
      readonly kv: 2 | 3;
    };
export type SignedDirectoryOp = OpBody & {
  readonly groupId: string;
  readonly epoch: number;
  readonly signerDeviceId: string;
  readonly signature: Uint8Array;
};

function bytes(value: Uint8Array): number[] {
  return [...value];
}
function unsigned(op: object): Uint8Array {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(op))
    if (k !== 'signature') obj[k] = v instanceof Uint8Array ? bytes(v) : v;
  return new TextEncoder().encode(JSON.stringify(obj));
}
const hexOf = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const active = (d: DirectoryDevice): boolean => d.active && d.trusted;
function validateDevice(d: Omit<DirectoryDevice, 'trusted' | 'active'>): void {
  if (
    !d.deviceId ||
    !d.memberId ||
    d.x25519Key.length !== 32 ||
    d.sigKey.length !== 32 ||
    (d.kv !== 2 && d.kv !== 3)
  )
    throw new Error('e2ee: invalid directory device');
}

export function signDirectoryOp(
  body: OpBody,
  groupId: string,
  epoch: number,
  signerDeviceId: string,
  seed: Uint8Array,
): SignedDirectoryOp {
  const unsignedOp = { ...body, groupId, epoch, signerDeviceId } as OpBody & {
    groupId: string;
    epoch: number;
    signerDeviceId: string;
  };
  return { ...unsignedOp, signature: signDevice(seed, unsigned(unsignedOp)) };
}

/** Local authoritative view. Server directory rows never make a device trusted by themselves. */
export class Directory {
  private readonly members = new Map<string, DirectoryMember>();
  private readonly devices = new Map<string, DirectoryDevice>();
  private adopted = false;
  /** Device id -> removal epoch and the time (ms) this phone applied the removal. */
  private readonly removed = new Map<string, { epoch: number; at: number; last: number }>();
  epoch = 0;
  /** `deviceId:sigKeyHex` for every key that arrived in a verified signed op (never from server data). */
  private readonly signedKeys = new Set<string>();
  wasRotatedBySignedOp(deviceId: string, sigKey: Uint8Array): boolean {
    return this.signedKeys.has(`${deviceId}:${hexOf(sigKey)}`);
  }
  exportState(): {
    epoch: number;
    adopted: boolean;
    members: DirectoryMember[];
    devices: DirectoryDevice[];
    removed: [string, { epoch: number; at: number; last?: number }][];
    signedKeys?: string[];
  } {
    return {
      epoch: this.epoch,
      adopted: this.adopted,
      members: [...this.members.values()].map((m) => ({ ...m })),
      devices: [...this.devices.values()].map((d) => ({
        ...d,
        x25519Key: d.x25519Key.slice(),
        sigKey: d.sigKey.slice(),
      })),
      removed: [...this.removed.entries()],
      signedKeys: [...this.signedKeys],
    };
  }
  static restore(groupId: string, state: ReturnType<Directory['exportState']>): Directory {
    const directory = new Directory(groupId);
    directory.epoch = state.epoch;
    directory.adopted = state.adopted;
    state.members.forEach((m) => directory.members.set(m.memberId, { ...m }));
    state.devices.forEach((d) =>
      directory.devices.set(d.deviceId, {
        ...d,
        x25519Key: d.x25519Key.slice(),
        sigKey: d.sigKey.slice(),
      }),
    );
    state.removed.forEach(([id, value]) => directory.removed.set(id, { last: 0, ...value }));
    (state.signedKeys ?? []).forEach((k) => directory.signedKeys.add(k));
    return directory;
  }
  constructor(
    readonly groupId: string,
    baseline?: {
      epoch: number;
      members: readonly DirectoryMember[];
      devices: readonly Omit<DirectoryDevice, 'trusted' | 'active'>[];
    },
  ) {
    if (baseline) {
      this.epoch = baseline.epoch;
      this.adopted = true;
      baseline.members.forEach((m) => this.members.set(m.memberId, { ...m }));
      baseline.devices.forEach((d) => {
        validateDevice(d);
        this.devices.set(d.deviceId, { ...d, trusted: true, active: true });
      });
    }
  }
  hasAdopted(): boolean {
    return this.adopted;
  }
  getDevice(id: string): DirectoryDevice | undefined {
    const d = this.devices.get(id);
    return d && { ...d };
  }
  recipients(): DirectoryDevice[] {
    return [...this.devices.values()].filter(active).map((d) => ({ ...d }));
  }
  canSend(deviceId: string, flagEnabled: boolean): boolean {
    if (!flagEnabled || !this.adopted) return true;
    const device = this.devices.get(deviceId);
    return !!device && active(device);
  }
  /** Imports first-adoption membership as grandfathered trust exactly once. */
  adopt(
    epoch: number,
    members: readonly DirectoryMember[],
    devices: readonly Omit<DirectoryDevice, 'trusted' | 'active'>[],
  ): void {
    if (this.adopted) throw new Error('e2ee: directory already adopted');
    if (epoch < 0 || !Number.isInteger(epoch)) throw new Error('e2ee: invalid epoch');
    members.forEach((m) => this.members.set(m.memberId, { ...m }));
    devices.forEach((d) => {
      validateDevice(d);
      this.devices.set(d.deviceId, { ...d, trusted: true, active: true });
    });
    this.epoch = epoch;
    this.adopted = true;
  }
  /**
   * For open3's acceptHistoricalEpoch: an old-epoch envelope is fine from a device that was a
   * member at that epoch, and (if since removed) was sealed before the removal epoch with a signed
   * sender counter no higher than the remover had seen. Relay timestamps are never trusted.
   */
  wasRemoved(deviceId: string): boolean {
    return this.removed.has(deviceId);
  }
  acceptHistorical(deviceId: string, epoch: number, counter: number): boolean {
    const d = this.devices.get(deviceId);
    if (!d) return false;
    const r = this.removed.get(deviceId);
    if (!r) return active(d) || epoch <= this.epoch;
    return epoch < r.epoch && counter <= r.last;
  }
  apply(op: SignedDirectoryOp, now: number = Date.now()): boolean {
    if (op.groupId !== this.groupId) throw new Error('e2ee: wrong directory group');
    if (op.epoch <= this.epoch) return false; // duplicate or replay is idempotently ignored
    if (op.epoch !== this.epoch + 1) throw new Error('e2ee: non-monotonic membership epoch');
    const signer = this.devices.get(op.signerDeviceId);
    if (
      !signer ||
      !active(signer) ||
      !verifyDeviceSignature(op.signature, unsigned(op), signer.sigKey)
    )
      throw new Error('e2ee: invalid directory signature');
    const signerMember = this.members.get(signer.memberId);
    if (!signerMember?.active) throw new Error('e2ee: inactive signer');
    if (op.kind === 'member_add' || op.kind === 'member_remove') {
      if (!signerMember.admin) throw new Error('e2ee: admin required');
      if (op.kind === 'member_remove')
        for (const n of Object.values(op.lastSeen ?? {}))
          if (!Number.isInteger(n) || n < 0) throw new Error('e2ee: invalid removal counter');
      if (op.kind === 'member_add') {
        if (!op.memberId || this.members.get(op.memberId)?.active)
          throw new Error('e2ee: invalid member add');
        for (const d of op.devices) {
          validateDevice(d);
          if (d.memberId !== op.memberId) throw new Error('e2ee: device member mismatch');
        }
        this.members.set(op.memberId, {
          memberId: op.memberId,
          admin: op.admin === true,
          active: true,
        });
        for (const d of op.devices) {
          this.devices.set(d.deviceId, { ...d, trusted: true, active: true });
          this.signedKeys.add(`${d.deviceId}:${hexOf(d.sigKey)}`);
        }
      } else {
        const member = this.members.get(op.memberId);
        if (member) this.members.set(op.memberId, { ...member, active: false });
        for (const [id, d] of this.devices)
          if (d.memberId === op.memberId) {
            this.devices.set(id, { ...d, active: false });
            this.removed.set(id, { epoch: op.epoch, at: now, last: op.lastSeen?.[id] ?? 0 });
          }
      }
    } else if (op.kind === 'device_add') {
      const d = op.device;
      validateDevice(d);
      if (
        !this.members.get(d.memberId)?.active ||
        (signer.memberId !== d.memberId && !signerMember.admin)
      )
        throw new Error('e2ee: device approval required');
      if (this.devices.has(d.deviceId)) throw new Error('e2ee: device already exists');
      this.devices.set(d.deviceId, { ...d, trusted: true, active: true });
      this.signedKeys.add(`${d.deviceId}:${hexOf(d.sigKey)}`);
    } else {
      if (op.x25519Key.length !== 32 || op.sigKey.length !== 32 || (op.kv !== 2 && op.kv !== 3))
        throw new Error('e2ee: invalid rotated device key');
      const d = this.devices.get(op.deviceId);
      if (!d || !active(d) || d.deviceId !== signer.deviceId)
        throw new Error('e2ee: old device key required');
      this.devices.set(d.deviceId, { ...d, x25519Key: op.x25519Key, sigKey: op.sigKey, kv: op.kv });
      this.signedKeys.add(`${d.deviceId}:${hexOf(op.sigKey)}`);
    }
    this.epoch = op.epoch;
    this.adopted = true;
    return true;
  }
}

/** A sender pauses after a day without a fresh signed membership epoch while online. */
export function membershipIsStale(lastSeenAt: number, now: number, online: boolean): boolean {
  return online && now - lastSeenAt >= 24 * 60 * 60 * 1000;
}
export function acceptSenderEpoch(senderKv: number, pinnedKv: number, wireKv: number): boolean {
  return !(pinnedKv >= 3 && wireKv < 3) && !(senderKv >= 3 && wireKv < 3);
}
