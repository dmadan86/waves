/** Who is in each department: active people only (left or removed members are skipped). */

interface Person {
  readonly id: string;
  readonly role: string;
  readonly left_at: string | null;
  readonly department_id?: string | null;
}

export function peopleByDepartment<P extends Person>(
  members: readonly P[],
): ReadonlyMap<string, readonly P[]> {
  const out = new Map<string, P[]>();
  for (const m of members) {
    if (m.left_at || m.role === 'vendor' || !m.department_id) continue;
    out.set(m.department_id, [...(out.get(m.department_id) ?? []), m]);
  }
  return out;
}
