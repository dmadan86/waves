export interface DeviceSeen {
  profile_id: string;
  /** app_events.install_id, or device_sessions.device_id. */
  device: string | null;
  platform: string | null;
}

export interface DeviceCount {
  count: number;
  /** Platform names (first word, title-cased), most devices first. */
  platforms: string[];
}

const label = (p: string | null) => {
  const w = (p ?? '').split(' ')[0]!.toLowerCase();
  if (!w || w === 'unknown') return null;
  return w === 'ios' ? 'iOS' : w.charAt(0).toUpperCase() + w.slice(1);
};

/**
 * Distinct devices per person. A device seen in both app_events and
 * device_sessions with the same id counts once; rows without an id are skipped.
 */
export function countDevices(rows: DeviceSeen[]): Map<string, DeviceCount> {
  const seen = new Map<string, Map<string, string | null>>();
  for (const r of rows) {
    if (!r.device) continue;
    const devices = seen.get(r.profile_id) ?? new Map<string, string | null>();
    // keep the first known platform for a device
    if (!devices.get(r.device)) devices.set(r.device, label(r.platform));
    seen.set(r.profile_id, devices);
  }
  const out = new Map<string, DeviceCount>();
  for (const [id, devices] of seen) {
    const per = new Map<string, number>();
    for (const p of devices.values()) if (p) per.set(p, (per.get(p) ?? 0) + 1);
    const platforms = [...per]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([p]) => p);
    out.set(id, { count: devices.size, platforms });
  }
  return out;
}
