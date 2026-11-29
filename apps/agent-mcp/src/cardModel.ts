/**
 * What each card shows, mapped from what the tool already returns. Pure, so it
 * can be tested without a host. Amounts stay integer minor-unit strings; the
 * card formats them with Intl in the viewer's own locale.
 */

type Party = { name?: unknown; isYou?: unknown; rail?: unknown; handle?: unknown };

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

/** BigInt from a minor-unit value, or null when it is not an integer. */
export function minor(v: unknown): bigint | null {
  try {
    return typeof v === 'string' || typeof v === 'number' ? BigInt(v) : null;
  } catch {
    return null;
  }
}

export type BalancesCard = {
  card: 'balances';
  settled: boolean;
  currencies: {
    currency: string;
    rows: { name: string; isYou: boolean; minor: string; direction: 'owed' | 'owes' }[];
  }[];
};

/** get_balances rows → per currency, largest first; zero balances are dropped. */
export function balancesModel(rows: unknown): BalancesCard {
  const by = new Map<string, BalancesCard['currencies'][number]['rows']>();
  for (const r of Array.isArray(rows) ? (rows as Record<string, unknown>[]) : []) {
    const n = minor(r.balance);
    if (n === null || n === 0n) continue;
    const currency = str(r.currency, '').toUpperCase();
    if (!currency) continue;
    const list = by.get(currency) ?? [];
    list.push({
      name: str(r.name, 'Unnamed'),
      isYou: r.isYou === true,
      minor: (n < 0n ? -n : n).toString(),
      direction: n < 0n ? 'owes' : 'owed',
    });
    by.set(currency, list);
  }
  const currencies = [...by].map(([currency, list]) => ({
    currency,
    rows: list.sort((a, b) => (BigInt(b.minor) > BigInt(a.minor) ? 1 : -1)),
  }));
  return { card: 'balances', settled: currencies.length === 0, currencies };
}

export type PlanCard = {
  card: 'plan';
  groupId: string | null;
  settled: boolean;
  pending: number;
  transfers: {
    from: { name: string; isYou: boolean };
    to: { name: string; isYou: boolean; rail: 'upi' | 'paypal' | null; handle: string | null };
    minor: string;
    currency: string;
  }[];
};

/** settlement_plan result → the payments to make. Display only: nothing here pays. */
export function planModel(plan: unknown, groupId: string | null = null): PlanCard {
  const p = (plan ?? {}) as { transfers?: unknown; pending?: unknown };
  const transfers: PlanCard['transfers'] = [];
  for (const t of Array.isArray(p.transfers) ? (p.transfers as Record<string, unknown>[]) : []) {
    const amount = minor(t.amount);
    if (amount === null || amount <= 0n) continue;
    const from = (t.from ?? {}) as Party;
    const to = (t.to ?? {}) as Party;
    const rail = to.rail === 'upi' || to.rail === 'paypal' ? to.rail : null;
    transfers.push({
      from: { name: str(from.name, 'Unnamed'), isYou: from.isYou === true },
      to: {
        name: str(to.name, 'Unnamed'),
        isYou: to.isYou === true,
        rail,
        handle: rail ? str(to.handle) || null : null,
      },
      minor: amount.toString(),
      currency: str(t.currency).toUpperCase(),
    });
  }
  return {
    card: 'plan',
    groupId,
    settled: transfers.length === 0,
    pending: Array.isArray(p.pending) ? p.pending.length : 0,
    transfers,
  };
}

export type ConfirmCard = {
  card: 'confirm';
  status: 'pending' | 'added';
  group: string;
  description: string;
  minor: string;
  currency: string;
  payer: string;
  people: string[];
  split: { kind: string; shares?: { name: string; minor: string }[] };
  date: string | null;
  /** The exact arguments Confirm sends to add_expense; present while pending. */
  args?: Record<string, unknown>;
};

export type ExpenseInput = {
  groupId: string;
  description: string;
  amount: string;
  currency?: string;
  paidBy?: string;
  people?: string[];
  participants?: string[];
  split?: { kind: string; amounts?: Record<string, string> };
  expenseDate?: string;
  category?: string;
  notes?: string;
};

/** add_expense arguments + looked-up names → what to confirm, or what was added. */
export function confirmModel(
  input: ExpenseInput,
  ctx: { group: string; currency: string; names: Record<string, string> },
  status: ConfirmCard['status'],
): ConfirmCard {
  const nameOf = (id: string) => ctx.names[id] ?? 'Member';
  const people = input.participants?.map(nameOf) ?? input.people ?? [];
  const exact = input.split?.kind === 'exact' ? input.split.amounts : undefined;
  return {
    card: 'confirm',
    status,
    group: ctx.group,
    description: input.description,
    minor: input.amount,
    currency: (input.currency ?? ctx.currency).toUpperCase(),
    payer: input.paidBy ? nameOf(input.paidBy) : 'You',
    people,
    split: {
      kind: input.split?.kind ?? 'equal',
      ...(exact && {
        shares: Object.entries(exact).map(([id, m]) => ({ name: nameOf(id), minor: m })),
      }),
    },
    date: input.expenseDate ?? null,
    ...(status === 'pending' && { args: input as Record<string, unknown> }),
  };
}

/** The same card as plain words, for hosts that show no UI. */
export function confirmText(c: ConfirmCard): string {
  const verb =
    c.status === 'added'
      ? 'Added'
      : 'Not added yet. Ask the user to confirm, then call add_expense with args:';
  const body = `${c.description}: ${c.minor} minor units ${c.currency} in ${c.group}, paid by ${c.payer}, split ${c.split.kind}${c.people.length ? ` between ${c.people.join(', ')}` : ''}.`;
  return c.status === 'added' ? `${verb} ${body}` : `${verb} ${JSON.stringify(c.args)}\n${body}`;
}
