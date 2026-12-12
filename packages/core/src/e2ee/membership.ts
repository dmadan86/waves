import { signDevice, verifyDeviceSignature } from './sign';
import { sha256 } from '@noble/hashes/sha2.js';

/** Two different signed ops for an epoch that already has a settled successor: never adopted. */
export class MembershipForkError extends Error {
  constructor(readonly signerDeviceId: string) {
    super('e2ee: membership fork');
  }
}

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
      /** Exact sender counters accepted by the remover for each device. */
      readonly lastSeen?: Readonly<Record<string, readonly number[]>>;
    }
  | { readonly kind: 'device_add'; readonly device: Omit<DirectoryDevice, 'trusted' | 'active'> }
  | {
      readonly kind: 'key_rotate';
      readonly deviceId: string;
      readonly x25519Key: Uint8Array;
      readonly sigKey: Uint8Array;
      readonly kv: 2 | 3;
    };
type DirectorySnapshot = {
  epoch: number;
  adopted: boolean;
  members: DirectoryMember[];
  devices: DirectoryDevice[];
  removed: [string, { epoch: number; at: number; counters: number[] }][];
  signedKeys?: string[];
  admitted?: [string, number][];
  /** Hash chain over applied ops: the previous-epoch input to the tie-break rank. */
  chain?: string;
  /** Signed-bytes hash per applied epoch (bounded), to recognise a fork. */
  history?: [number, string][];
};
type TieBreak = {
  /** First winner (kept for compatibility); `sig` lists every winner's signed hash. */
  op: SignedDirectoryOp;
  sig?: string;
  equivocators?: string[];
  /** Every verified op seen for this epoch (bounded), so the winner depends on the set, not arrival order. */
  ops?: SignedDirectoryOp[];
  rank: string;
  base: DirectorySnapshot;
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
const concat2 = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};
const signedHash = (op: SignedDirectoryOp): string =>
  hexOf(sha256(concat2(unsigned(op), op.signature)));
/** Tie-break rank: includes the previous-epoch chain so the input is not free to grind. */
const rankOf = (op: SignedDirectoryOp, chain: string): string =>
  hexOf(sha256(concat2(new TextEncoder().encode(chain), concat2(unsigned(op), op.signature))));
/**
 * Bound the rival set per signing device by a function of the SET (lowest hashes kept), so the
 * outcome never depends on arrival order and a flooding device cannot crowd out other signers:
 * two non-revoking ops are enough to prove equivocation; revoking ops (admin removals, rotations) keep four.
 */
function pruneRivals(ops: readonly SignedDirectoryOp[], chain: string): SignedDirectoryOp[] {
  // Group by signer, kind and target so one kind of op can never crowd out another: a device's
  // rotations cannot displace its (or anyone's) removal of a member.
  const target = (o: SignedDirectoryOp): string =>
    o.kind === 'member_remove'
      ? o.memberId
      : o.kind === 'key_rotate'
        ? o.deviceId
        : o.kind === 'member_add'
          ? o.memberId
          : o.device.deviceId;
  const groups = new Map<string, SignedDirectoryOp[]>();
  for (const o of ops) {
    const key = `${o.signerDeviceId}\u0000${o.kind}\u0000${target(o)}`;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  const keep: SignedDirectoryOp[] = [];
  for (const [key, list] of groups) {
    const revoking =
      key.includes('\u0000member_remove\u0000') || key.includes('\u0000key_rotate\u0000');
    keep.push(
      ...list
        .sort((a, b) =>
          rankOf(a, chain) < rankOf(b, chain) ? -1 : rankOf(a, chain) > rankOf(b, chain) ? 1 : 0,
        )
        .slice(0, revoking ? 1 : 2),
    );
  }
  // Non-revoking ops per signer: two are enough to show equivocation.
  const bySigner = new Map<string, SignedDirectoryOp[]>();
  const out: SignedDirectoryOp[] = [];
  for (const o of keep) {
    if (o.kind === 'member_remove' || o.kind === 'key_rotate') out.push(o);
    else bySigner.set(o.signerDeviceId, [...(bySigner.get(o.signerDeviceId) ?? []), o]);
  }
  for (const list of bySigner.values())
    out.push(
      ...list
        .sort((a, b) =>
          rankOf(a, chain) < rankOf(b, chain) ? -1 : rankOf(a, chain) > rankOf(b, chain) ? 1 : 0,
        )
        .slice(0, 2),
    );
  return out;
}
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
  /** Device id -> removal epoch, local apply time, and exact accepted sender counters. */
  private readonly removed = new Map<string, { epoch: number; at: number; counters: number[] }>();
  private readonly admitted = new Map<string, number>();
  /** The state before the current epoch and its winner let a later lower-hash op reconcile. */
  private tieBreak?: TieBreak;
  private chain = '';
  private history: [number, string][] = [];
  epoch = 0;
  /** `deviceId:sigKeyHex` for every key that arrived in a verified signed op (never from server data). */
  private readonly signedKeys = new Set<string>();
  wasRotatedBySignedOp(deviceId: string, sigKey: Uint8Array): boolean {
    return this.signedKeys.has(`${deviceId}:${hexOf(sigKey)}`);
  }
  exportState(): DirectorySnapshot & { tieBreak?: TieBreak } {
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
      admitted: [...this.admitted],
      chain: this.chain,
      history: this.history.map((h) => [...h] as [number, string]),
      ...(this.tieBreak ? { tieBreak: structuredClone(this.tieBreak) } : {}),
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
    state.removed.forEach(([id, value]) =>
      directory.removed.set(id, {
        ...value,
        counters: Array.isArray(value.counters) ? value.counters.slice() : [],
      }),
    );
    (state.signedKeys ?? []).forEach((k) => directory.signedKeys.add(k));
    (state.admitted ?? []).forEach(([id, epoch]) => directory.admitted.set(id, epoch));
    directory.chain = state.chain ?? '';
    directory.history = (state.history ?? []).map((h) => [...h] as [number, string]);
    if ('tieBreak' in state && state.tieBreak) directory.tieBreak = structuredClone(state.tieBreak);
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
        this.admitted.set(d.deviceId, 0);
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
      this.admitted.set(d.deviceId, epoch);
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
    if (epoch < (this.admitted.get(deviceId) ?? 0)) return false;
    if (!r) return active(d) || epoch <= this.epoch;
    return epoch < r.epoch && r.counters.includes(counter);
  }
  private replaceWith(next: DirectorySnapshot & { tieBreak?: TieBreak }): void {
    this.members.clear();
    this.devices.clear();
    this.removed.clear();
    this.admitted.clear();
    this.signedKeys.clear();
    next.members.forEach((m) => this.members.set(m.memberId, m));
    next.devices.forEach((d) => this.devices.set(d.deviceId, d));
    next.removed.forEach(([id, value]) => this.removed.set(id, value));
    next.admitted?.forEach(([id, epoch]) => this.admitted.set(id, epoch));
    next.signedKeys?.forEach((key) => this.signedKeys.add(key));
    this.epoch = next.epoch;
    this.adopted = next.adopted;
    this.chain = next.chain ?? '';
    this.history = (next.history ?? []).map((h) => [...h] as [number, string]);
    this.tieBreak = next.tieBreak;
  }
  /** Verify one op against the current state and apply it (no epoch bookkeeping). */
  private applyOne(op: SignedDirectoryOp, _now: number, authority: Directory = this): void {
    // `authority` is the pre-epoch state when several same-epoch revocations are composed.
    const signer = authority.devices.get(op.signerDeviceId);
    if (
      !signer ||
      !active(signer) ||
      !verifyDeviceSignature(op.signature, unsigned(op), signer.sigKey)
    )
      throw new Error('e2ee: invalid directory signature');
    const signerMember = authority.members.get(signer.memberId);
    if (!signerMember?.active) throw new Error('e2ee: inactive signer');
    if (op.kind === 'member_add' || op.kind === 'member_remove') {
      if (!signerMember.admin) throw new Error('e2ee: admin required');
      if (op.kind === 'member_remove')
        for (const counters of Object.values(op.lastSeen ?? {}))
          if (!Array.isArray(counters) || counters.some((n) => !Number.isInteger(n) || n < 0))
            throw new Error('e2ee: invalid removal counter');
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
          this.admitted.set(d.deviceId, op.epoch);
          this.signedKeys.add(`${d.deviceId}:${hexOf(d.sigKey)}`);
        }
      } else {
        const member = this.members.get(op.memberId);
        if (member) this.members.set(op.memberId, { ...member, active: false });
        for (const [id, d] of this.devices)
          if (d.memberId === op.memberId) {
            this.devices.set(id, { ...d, active: false });
            this.removed.set(id, {
              epoch: op.epoch,
              at: 0, // receipt time is local, so it is not replicated state
              counters: [...(op.lastSeen?.[id] ?? [])],
            });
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
      this.admitted.set(d.deviceId, op.epoch);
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
  }
  /** Pure choice of what an epoch resolves to, from the SET of verified rivals (order-free). */
  private resolve(
    ops: readonly SignedDirectoryOp[],
    pre: Directory,
    chain: string,
  ): { winners: SignedDirectoryOp[]; equivocators: string[] } {
    const byDevice = new Map<string, SignedDirectoryOp[]>();
    for (const o of ops)
      byDevice.set(o.signerDeviceId, [...(byDevice.get(o.signerDeviceId) ?? []), o]);
    const restrictive = (o: SignedDirectoryOp) =>
      o.kind === 'member_remove' || o.kind === 'key_rotate';
    // One op per signing device per epoch; a second distinct op is equivocation. Its removals and
    // rotations stay (the safe direction), its other ops are dropped and the device is flagged.
    const equivocators: string[] = [];
    const pool: SignedDirectoryOp[] = [];
    for (const [id, list] of [...byDevice].sort(([x], [y]) => (x < y ? -1 : 1))) {
      if (list.length === 1) pool.push(list[0]!);
      else {
        equivocators.push(id);
        pool.push(...list.filter(restrictive));
      }
    }
    const memberOf = (id: string) => pre.devices.get(id)?.memberId;
    // Drop every op whose signer is removed or rotated away by ANY other verified op.
    const dead = (x: SignedDirectoryOp) =>
      pool.some(
        (y) =>
          y !== x &&
          ((y.kind === 'member_remove' && memberOf(x.signerDeviceId) === y.memberId) ||
            (y.kind === 'key_rotate' &&
              x.signerDeviceId === y.deviceId &&
              x.kind !== 'key_rotate')),
      );
    const alive = pool.filter((x) => !dead(x));
    const rank = (o: SignedDirectoryOp) => rankOf(o, chain);
    const byRank = (a: SignedDirectoryOp, b: SignedDirectoryOp) =>
      rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0;
    // Anything left that revokes wins and ALL such revocations apply (also when every op was
    // dead because the rules cycle): the most restrictive outcome, never a hash pick.
    const revokers = (alive.length ? alive : pool).filter(restrictive);
    if (revokers.length) return { winners: revokers.sort(byRank), equivocators };
    const admin = alive.filter((o) => o.kind === 'member_add');
    const rest = admin.length ? admin : alive;
    // Only non-conflicting honest ops reach the hash, which just orders them.
    return { winners: rest.length ? [rest.sort(byRank)[0]!] : [], equivocators };
  }
  /** Rebuild this epoch from the base state and the winners of the rival set. */
  private settle(base: DirectorySnapshot, ops: SignedDirectoryOp[], now: number): boolean {
    ops = pruneRivals(ops, base.chain ?? '');
    const pre = Directory.restore(this.groupId, base);
    const { winners, equivocators } = this.resolve(ops, pre, base.chain ?? '');
    const sig = winners.map(signedHash).join(',');
    const next = Directory.restore(this.groupId, base);
    for (const w of winners) {
      try {
        next.applyOne(w, now, pre);
      } catch {
        /* a winner that no longer fits the evolving state is skipped; the rest still apply */
      }
    }
    const epoch = base.epoch + 1;
    const state = next.exportState();
    // Plain code-unit order, not localeCompare: every phone must sort identically.
    const hashes = ops
      .map(signedHash)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .join(',');
    const changed = this.tieBreak?.sig !== sig;
    const history = [...(base.history ?? []), [epoch, hashes] as [number, string]].slice(-4096);
    if (changed || !this.tieBreak) {
      this.replaceWith({
        ...state,
        epoch,
        adopted: true,
        chain: hexOf(sha256(new TextEncoder().encode((base.chain ?? '') + sig))),
        history,
        tieBreak: {
          op: winners[0] ?? ops[0]!,
          ops,
          sig,
          equivocators,
          rank: winners[0] ? rankOf(winners[0], base.chain ?? '') : '',
          base,
        },
      });
    } else {
      this.history = history;
      this.tieBreak = { ...this.tieBreak, ops, equivocators };
    }
    return true; // the rival set grew, so the saved state must be rewritten even if the winner stayed
  }
  /** Devices that signed two different ops for one epoch (flag them; never trust them). */
  equivocators(): string[] {
    return [...(this.tieBreak?.equivocators ?? [])];
  }
  private compete(op: SignedDirectoryOp, now: number): boolean {
    const tb = this.tieBreak!;
    const set = tb.ops ?? [tb.op];
    const sh = signedHash(op);
    if (set.some((o) => signedHash(o) === sh)) return false;
    // Verified against the pre-epoch base before anything changes; throws if not authorised.
    Directory.restore(this.groupId, tb.base).applyOne(op, now);
    return this.settle(tb.base, [...set, op], now);
  }
  apply(op: SignedDirectoryOp, now: number = Date.now()): boolean {
    if (op.groupId !== this.groupId) throw new Error('e2ee: wrong directory group');
    const sh = signedHash(op);
    if (op.epoch < this.epoch || (op.epoch === this.epoch && !this.tieBreak)) {
      const seen = this.history.find(([e]) => e === op.epoch);
      if (!seen || seen[1].split(',').includes(sh)) return false; // duplicate, or too old to compare
      throw new MembershipForkError(op.signerDeviceId); // a different op for a settled epoch
    }
    if (op.epoch === this.epoch) return this.compete(op, now);
    if (op.epoch !== this.epoch + 1) throw new Error('e2ee: non-monotonic membership epoch');
    const base = this.exportState();
    // Keep only the immediate pre-epoch snapshot; older snapshots would grow without bound.
    delete base.tieBreak;
    Directory.restore(this.groupId, base).applyOne(op, now); // validate before touching this
    return this.settle(base, [op], now);
  }
}

/** A sender pauses after a day without a fresh signed membership epoch while online. */
export function membershipIsStale(lastSeenAt: number, now: number, online: boolean): boolean {
  return online && now - lastSeenAt >= 24 * 60 * 60 * 1000;
}
export function acceptSenderEpoch(senderKv: number, pinnedKv: number, wireKv: number): boolean {
  return !(pinnedKv >= 3 && wireKv < 3) && !(senderKv >= 3 && wireKv < 3);
}
