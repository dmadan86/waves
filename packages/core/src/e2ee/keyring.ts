import { generateDeviceKeyPair, type DeviceKeyPair, type RandomBytes } from './keys';

export const KEY_ROTATE_AFTER_MS = 90 * 24 * 60 * 60 * 1000;
export const RETIRED_KEY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** In-memory primitive; callers persist both slots using their platform secure storage. */
export class DeviceKeyring {
  private previous: { pair: DeviceKeyPair; expiresAt: number }[] = [];
  constructor(
    private currentPair: DeviceKeyPair,
    private createdAt: number,
  ) {}
  current(): DeviceKeyPair {
    return this.currentPair;
  }
  exportState(): {
    current: DeviceKeyPair;
    createdAt: number;
    previous: { pair: DeviceKeyPair; expiresAt: number }[];
  } {
    return { current: this.currentPair, createdAt: this.createdAt, previous: this.previous };
  }
  restorePrevious(pair: DeviceKeyPair, expiresAt: number): void {
    this.previous.push({ pair, expiresAt });
  }
  shouldRotate(now: number): boolean {
    return now - this.createdAt >= KEY_ROTATE_AFTER_MS;
  }
  rotate(now: number, randomBytes: RandomBytes): DeviceKeyPair {
    this.purge(now);
    this.previous.push({ pair: this.currentPair, expiresAt: now + RETIRED_KEY_TTL_MS });
    this.currentPair = generateDeviceKeyPair(randomBytes);
    this.createdAt = now;
    return this.currentPair;
  }
  rotateIfDue(now: number, randomBytes: RandomBytes): DeviceKeyPair {
    return this.shouldRotate(now) ? this.rotate(now, randomBytes) : this.currentPair;
  }
  openWith<T>(now: number, open: (pair: DeviceKeyPair) => T): T {
    try {
      return open(this.currentPair);
    } catch (first) {
      for (const previous of this.previous) {
        if (now >= previous.expiresAt) continue;
        try {
          return open(previous.pair);
        } catch {
          /* try the next unexpired retired identity */
        }
      }
      throw first;
    }
  }
  purge(now: number): void {
    const retained = this.previous.filter(({ expiresAt }) => {
      if (now < expiresAt) return true;
      return false;
    });
    for (const previous of this.previous) {
      if (now >= previous.expiresAt) previous.pair.privateKey.fill(0);
    }
    this.previous = retained;
  }
}
