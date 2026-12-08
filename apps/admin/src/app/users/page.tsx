import { TestSwitch } from '@/components/TestSwitch';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { CsrfField } from '@/components/CsrfField';
import { Icon } from '@/components/icons';
import {
  Badge,
  Card,
  Empty,
  Field,
  Lede,
  Outcome,
  PageHeader,
  TableScroll,
  type Tone,
} from '@/components/ui';
import { assertSameOrigin, guardMutation } from '@/lib/csrf';
import { countryLabel } from '@/lib/country';
import { userSignal } from '@/lib/uninstalls';
import {
  confirmUserEmail,
  deadPushUsers,
  guestFunnel,
  listUsers,
  markTestByEmail,
  setUserTest,
  upgradeUser,
  type AdminUserListRow,
} from '@/lib/data';

export const dynamic = 'force-dynamic';

const PAGE = 25;

function when(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function kind(u: AdminUserListRow): { label: string; tone: Tone } {
  if (u.is_anonymous) return { label: 'guest', tone: 'neutral' };
  if (u.is_plus && u.trial_until !== undefined) {
    return {
      label: u.trial_until ? `pro trial · ends ${when(u.trial_until)}` : 'pro trial',
      tone: 'warn',
    };
  }
  if (u.is_plus) return { label: 'pro', tone: 'accent' };
  return { label: 'free', tone: 'ok' };
}

/** 'ios 27.0' → 'iOS': the app a person uses, readable at a glance. */
function appType(platform: string | null): string {
  const os = (platform ?? '').split(' ')[0]?.toLowerCase();
  if (os === 'ios') return 'iOS';
  if (os === 'android') return 'Android';
  if (os === 'web') return 'Web';
  return os || '—';
}

/** Carry the current filter + page through an action's redirect. */
function backTo(name: string, country: string, test: string, offset: number): string {
  const p = new URLSearchParams();
  if (name) p.set('name', name);
  if (country) p.set('country', country);
  if (test) p.set('test', test);
  if (offset) p.set('offset', String(offset));
  const qs = p.toString();
  return qs ? `/users?${qs}` : '/users';
}

/** Only a same-site path: `/users...`, never `//host` or a scheme. */
function safeBack(raw: FormDataEntryValue | null): string {
  const to = typeof raw === 'string' ? raw : '';
  return /^\/(?![/\\])/.test(to) ? to : '/users';
}

export default async function Users({
  searchParams,
}: {
  searchParams: Promise<{
    name?: string;
    country?: string;
    test?: string;
    offset?: string;
    error?: string;
    done?: string;
  }>;
}) {
  const sp = await searchParams;
  const name = (sp.name ?? '').trim();
  const country = (sp.country ?? '').trim();
  const test = sp.test === 'only' || sp.test === 'show' ? sp.test : '';
  const rawOffset = Number(sp.offset ?? 0);
  const offset = Number.isSafeInteger(rawOffset) && rawOffset > 0 ? rawOffset : 0;

  const [{ total, testTotal, rows }, funnel] = await Promise.all([
    listUsers({
      limit: PAGE,
      offset,
      namePrefix: name,
      country,
      // Default hides test accounts; 'show' = everybody (no filter).
      test: test === 'show' ? undefined : test || 'hide',
    }),
    guestFunnel(30),
  ]);
  const dead = await deadPushUsers(rows.map((r) => r.id)).catch(() => new Map<string, string>());
  const back = backTo(name, country, test, offset);
  const filtered = Boolean(name || country || test);

  async function filter(formData: FormData) {
    'use server';
    // Navigation only, so no CSRF token — but still refuse a cross-site POST.
    await assertSameOrigin();
    const p = new URLSearchParams();
    const n = String(formData.get('name') ?? '').trim();
    const c = String(formData.get('country') ?? '')
      .trim()
      .toUpperCase();
    if (n) p.set('name', n);
    if (c) p.set('country', c);
    const t = String(formData.get('test') ?? '');
    if (t === 'only' || t === 'show') p.set('test', t);
    const qs = p.toString();
    redirect(qs ? `/users?${qs}` : '/users');
  }

  async function confirm(formData: FormData) {
    'use server';
    const id = String(formData.get('id') ?? '');
    const to = safeBack(formData.get('back'));
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      await confirmUserEmail(id);
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    const sep = to.includes('?') ? '&' : '?';
    if (failure) redirect(`${to}${sep}error=${encodeURIComponent(failure)}`);
    revalidatePath('/users');
    redirect(`${to}${sep}done=${encodeURIComponent('Email confirmed.')}`);
  }

  async function toggleTest(formData: FormData) {
    'use server';
    const id = String(formData.get('id') ?? '');
    const mark = formData.get('mark') === '1';
    const to = safeBack(formData.get('back'));
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      await setUserTest(id, mark);
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    const sep = to.includes('?') ? '&' : '?';
    if (failure) redirect(`${to}${sep}error=${encodeURIComponent(failure)}`);
    revalidatePath('/users');
    redirect(`${to}${sep}done=${encodeURIComponent(mark ? 'Marked as test.' : 'Unmarked.')}`);
  }

  async function markByEmail(formData: FormData) {
    'use server';
    const pattern = String(formData.get('pattern') ?? '');
    const to = safeBack(formData.get('back'));
    let message: string | null = null;
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      const n = await markTestByEmail(pattern);
      message = `Marked ${n} account${n === 1 ? '' : 's'} as test.`;
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    const sep = to.includes('?') ? '&' : '?';
    if (failure) redirect(`${to}${sep}error=${encodeURIComponent(failure)}`);
    revalidatePath('/users');
    redirect(`${to}${sep}done=${encodeURIComponent(message ?? 'Done.')}`);
  }

  async function upgrade(formData: FormData) {
    'use server';
    const id = String(formData.get('id') ?? '');
    const days = Number(formData.get('days') ?? 365);
    const to = safeBack(formData.get('back'));
    let message: string | null = null;
    let failure: string | null = null;
    try {
      await guardMutation(formData);
      message = await upgradeUser(id, days);
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : String(caught);
    }
    const sep = to.includes('?') ? '&' : '?';
    if (failure) redirect(`${to}${sep}error=${encodeURIComponent(failure)}`);
    revalidatePath('/users');
    redirect(`${to}${sep}done=${encodeURIComponent(message ?? 'Upgraded.')}`);
  }

  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE, total);

  return (
    <main className="page">
      <PageHeader
        eyebrow="People"
        title="Users"
        actions={
          <>
            <span className="small muted">
              {total.toLocaleString('en-IN')} signups · {testTotal.toLocaleString('en-IN')} test
            </span>
            <TestSwitch
              path="/users"
              show={test === 'show'}
              query={{ ...(name && { name }), ...(country && { country }) }}
            />
          </>
        }
      />
      <Outcome error={sp.error} done={sp.done} />

      <Lede>
        Sorted newest first. Type comes from the account and its subscription. App version comes
        from the newest registered device, or from the latest app event when the person has none
        (guests, for one). Devices (90d) counts distinct devices seen in the last 90 days.
      </Lede>
      {funnel ? (
        <p className="small muted">
          Guests (last 30 days): {funnel.guests.toLocaleString('en-IN')} signed up ·{' '}
          {funnel.converted.toLocaleString('en-IN')} became accounts (
          {funnel.guests > 0 ? Math.round((funnel.converted / funnel.guests) * 100) : 0}%)
        </p>
      ) : null}

      <Card bare>
        <form action={filter} className="form card-body" role="search">
          <Field label="Name or email" hint="starts with">
            <input type="text" name="name" defaultValue={name} placeholder="asha" />
          </Field>
          <Field label="Country" hint="two letters">
            <input
              type="text"
              name="country"
              defaultValue={country}
              placeholder="IN"
              maxLength={2}
              size={4}
            />
          </Field>
          <Field label="Accounts">
            <select name="test" defaultValue={test}>
              <option value="">Real customers only</option>
              <option value="show">All</option>
              <option value="only">Test only</option>
            </select>
          </Field>
          <button type="submit" className="btn">
            {Icon.search}
            <span>Filter</span>
          </button>
          {filtered ? (
            <a className="btn btn-quiet" href="/users">
              Clear
            </a>
          ) : null}
        </form>
      </Card>

      <Card bare>
        <form action={markByEmail} className="form card-body">
          <CsrfField />
          <input type="hidden" name="back" value={back} />
          <Field
            label="Mark test accounts by email"
            hint="% is a wildcard; needs @ and 3 letters first"
          >
            <input type="text" name="pattern" placeholder="you+%@gmail.com" required />
          </Field>
          <button type="submit" className="btn btn-outline">
            Mark test
          </button>
        </form>
      </Card>

      <div className="stack-gap" style={{ marginTop: '1rem' }}>
        <Card bare>
          {rows.length === 0 ? (
            <Empty title={filtered ? 'Nothing matches that filter' : 'No signups yet'}>
              {filtered
                ? 'Try a shorter prefix, or clear the filter to see everybody.'
                : 'Nobody has created an account on this project.'}
            </Empty>
          ) : (
            <TableScroll>
              <table>
                <caption className="sr-only">
                  Signups {from}–{to} of {total}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Type</th>
                    <th scope="col">Country</th>
                    <th
                      scope="col"
                      className="n"
                      title="Distinct devices seen in the last 90 days. A reinstall resets the install id, so it counts as another device."
                    >
                      Devices (90d)
                    </th>
                    <th scope="col" className="n">
                      Businesses
                    </th>
                    <th scope="col">App</th>
                    <th scope="col">Joined</th>
                    <th scope="col">Last seen</th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => {
                    const k = kind(u);
                    return (
                      <tr key={u.id}>
                        <th scope="row" style={{ maxWidth: '17rem' }}>
                          <span className="row-title">{u.display_name ?? '—'}</span>
                          <span className="row-sub">
                            {u.email ?? u.phone ?? '(no contact)'}
                            {u.email && !u.email_confirmed ? ' · unconfirmed' : ''}
                          </span>
                        </th>
                        <td>
                          <Badge tone={k.tone}>{k.label}</Badge>
                          {u.is_test ? <Badge tone="warn">Test</Badge> : null}
                          {(() => {
                            const s = userSignal({
                              diedAt: dead.get(u.id) ?? null,
                              lastSeen: u.last_sign_in_at,
                            });
                            if (s === 'probably-uninstalled')
                              return <Badge tone="danger">Probably uninstalled</Badge>;
                            return s === 'inactive' ? <Badge>Inactive 14d+</Badge> : null;
                          })()}
                        </td>
                        <td>{countryLabel(u.country_code) ?? <span className="muted">—</span>}</td>
                        <td className="n">
                          {u.device_count > 0 ? (
                            <span title={u.device_platforms?.join(', ')}>
                              {u.device_count}
                              {u.device_platforms?.length ? (
                                <span className="small muted">
                                  {' '}
                                  · {u.device_platforms.join(', ')}
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td className="n">
                          {u.companies_created > 0 ? (
                            u.companies_created
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td>
                          {u.app_version || u.platform ? (
                            <>
                              {appType(u.platform)}
                              <span className="row-sub">
                                {[u.app_version, u.platform].filter(Boolean).join(' · ')}
                              </span>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>{when(u.created_at)}</td>
                        <td>{when(u.last_sign_in_at)}</td>
                        <td>
                          <div className="row-actions">
                            {u.email_confirmed || !u.email ? null : (
                              <form action={confirm}>
                                <CsrfField />
                                <input type="hidden" name="id" value={u.id} />
                                <input type="hidden" name="back" value={back} />
                                <button
                                  type="submit"
                                  className="btn btn-quiet btn-sm"
                                  title="Confirm this email by hand"
                                >
                                  Confirm
                                </button>
                              </form>
                            )}
                            <form action={toggleTest}>
                              <CsrfField />
                              <input type="hidden" name="id" value={u.id} />
                              <input type="hidden" name="back" value={back} />
                              <input type="hidden" name="mark" value={u.is_test ? '0' : '1'} />
                              <button type="submit" className="btn btn-quiet btn-sm">
                                {u.is_test ? 'Unmark' : 'Mark test'}
                              </button>
                            </form>
                            <form action={upgrade} className="row" style={{ gap: '0.25rem' }}>
                              <CsrfField />
                              <input type="hidden" name="id" value={u.id} />
                              <input type="hidden" name="back" value={back} />
                              <input
                                type="number"
                                name="days"
                                min={1}
                                max={3650}
                                defaultValue={365}
                                aria-label={`Days of Pro to grant ${u.display_name ?? u.id}`}
                                style={{ width: '4.5rem' }}
                              />
                              <button
                                type="submit"
                                className="btn btn-outline btn-sm"
                                title="Comp a paid grant"
                              >
                                Upgrade
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableScroll>
          )}
        </Card>
      </div>

      {/* A real nav landmark: this is the only pagination in the console and
          it is worth being able to jump to. */}
      <nav className="row spread" style={{ marginTop: '1rem' }} aria-label="Pages of signups">
        <span className="small muted">
          {from}–{to} of {total.toLocaleString('en-IN')}
        </span>
        <span className="row" style={{ gap: '0.5rem' }}>
          {offset > 0 ? (
            <a
              className="btn btn-quiet btn-sm"
              href={backTo(name, country, test, Math.max(0, offset - PAGE))}
            >
              {Icon.arrowLeft}
              <span>Previous</span>
            </a>
          ) : (
            <span className="btn btn-quiet btn-sm" aria-disabled="true">
              {Icon.arrowLeft}
              <span>Previous</span>
            </span>
          )}
          {offset + PAGE < total ? (
            <a className="btn btn-quiet btn-sm" href={backTo(name, country, test, offset + PAGE)}>
              <span>Next</span>
              {Icon.arrowRight}
            </a>
          ) : (
            <span className="btn btn-quiet btn-sm" aria-disabled="true">
              <span>Next</span>
              {Icon.arrowRight}
            </span>
          )}
        </span>
      </nav>
    </main>
  );
}
