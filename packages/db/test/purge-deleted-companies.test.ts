/**
 * A deleted company is erased after 30 days (migration 20270424090000), files
 * queued for the storage sweep, and one company that cannot be erased never
 * holds back the others.
 */
import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { ucEnv } from './company-uc-harness';
import { seedGroup } from './helpers';

const { env, q, row, as, scenario } = ucEnv();
const DAY = '2026-01-10';

/** Tables that outlive the company on purpose, or hold only ids. */
const KEPT = [
  'company_complaints',
  'company_moderation_log',
  'company_image_keys',
  'company_slots',
  // A person's own list preference, keyed by the reader.
  'group_mutes',
  'group_pins',
  // Analytics rows, detached from the group.
  'usage_events',
];

/** Tables whose `id` is generated from another column. */
const GENERATED_ID = [
  'company_project_budgets',
  'company_details',
  'company_details_secure',
  'company_vendor_details',
];

async function insert(table: string, values: Record<string, unknown>): Promise<string> {
  const id = (values.id as string | undefined) ?? randomUUID();
  const all: Record<string, unknown> = { id, group_id: env.g.groupId, ...values };
  if (GENERATED_ID.includes(table)) delete all.id;
  const keys = Object.keys(all);
  await q(
    `INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(',')})`,
    Object.values(all),
  );
  return id;
}

const deleteCompany = (id: string, days: number) =>
  q('UPDATE groups SET deleted_at=now()-make_interval(days=>$2) WHERE id=$1', [id, days]);
const purge = async () => Number((await row('SELECT waves_purge_deleted_groups(100000) n')).n);
const exists = async (id: string) =>
  (await q('SELECT 1 FROM groups WHERE id=$1', [id])).rowCount === 1;

/** One row in every company table, linked the way the app links them. */
async function fillCompany() {
  const [owner, manager, worker] = env.g.memberIds as [string, string, string];
  const profile = env.g.profileIds[0]!;
  // Fixture rows only: skip the write guards. The purge itself runs with every trigger on.
  await q('SET LOCAL session_replication_role = replica');

  const project = await insert('company_projects', { name: 'Site A' });
  await insert('company_project_budgets', { project_id: project, budget_minor: 1000 });
  await insert('company_project_members', { project_id: project, member_id: worker });

  const money = {
    amount: 1000,
    currency: 'INR',
    occurred_on: DAY,
    created_by: owner,
    updated_by: owner,
  };
  const payout = await insert('company_entries', {
    ...money,
    member_id: worker,
    entry_kind: 'reimbursement',
    direction: 'company_to_employee',
    calc_mode: 'typed',
    status: 'approved',
    reimbursement_details: '{}',
  });
  const claim = await insert('company_entries', {
    ...money,
    member_id: worker,
    entry_kind: 'expense',
    calc_mode: 'typed',
    status: 'reimbursed',
    reviewed_by: manager,
    reimbursement_id: payout,
    project_id: project,
    funding_manager_id: manager,
  });
  await insert('company_entries', {
    ...money,
    member_id: manager,
    funding_manager_id: manager,
    entry_kind: 'allocation',
    calc_mode: 'typed',
    status: 'approved',
  });
  const run = await insert('company_wage_runs', {
    period_start: DAY,
    period_end: DAY,
    paid_on: DAY,
    created_by: owner,
    request_hash: 'x',
  });
  const wage = await insert('company_entries', {
    ...money,
    member_id: worker,
    entry_kind: 'wage_payment',
    calc_mode: 'fixed_weekly',
    status: 'approved',
    wage_run_id: run,
    gross_minor: 1000,
    claims_minor: 0,
    recovery_minor: 0,
    period_start: DAY,
    period_end: DAY,
  });
  await insert('company_wage_splits', { entry_id: wage, project_id: project, amount_minor: 1000 });

  const task = await insert('company_work_tasks', {
    member_id: worker,
    day: DAY,
    title: 'Fix gate',
    project_id: project,
    created_by: manager,
  });
  const vendor = await insert('company_vendors', { name: 'Ravi Steel', added_by: manager });
  await insert('company_vendor_details', { vendor_id: vendor, phone: '1' });
  const bill = await insert('company_vendor_entries', {
    vendor_id: vendor,
    kind: 'bill',
    amount: 500,
    occurred_on: DAY,
    created_by: manager,
    project_id: project,
  });
  const order = await insert('company_vendor_orders', {
    vendor_id: vendor,
    order_no: 1,
    created_by: manager,
  });
  await insert('company_vendor_order_items', {
    order_id: order,
    name: 'Rod',
    qty: 1,
    unit: 'pieces',
    unit_price: 5,
    position: 0,
  });
  await insert('company_vendor_order_events', {
    order_id: order,
    status: 'sent',
    actor_id: profile,
  });

  const paths: string[] = [];
  for (const [table, parent] of [
    ['company_entry_attachments', claim],
    ['company_vendor_entry_attachments', bill],
    ['company_work_task_attachments', task],
  ] as const) {
    const id = randomUUID();
    const path = `${parent}/${id}/${randomUUID()}.jpg`;
    await insert(table, { id, entry_id: parent, uploader_member_id: worker, storage_path: path });
    paths.push(path);
  }

  const client = await insert('company_clients', {
    name: 'Client',
    owner_member_id: manager,
    created_by: manager,
  });
  await insert('company_client_notes', { client_id: client, body: 'Called', created_by: manager });
  await insert('company_client_assignees', { client_id: client, member_id: worker });
  const inquiry = await insert('company_inquiries', {
    client_id: client,
    number: 1,
    title: 'Paint',
    created_by: manager,
    updated_by: manager,
  });
  await insert('company_documents', {
    doc_type: 'estimate',
    number: 1,
    customer_name: 'Client',
    doc_date: DAY,
    items: JSON.stringify([{ name: 'Paint' }]),
    total_minor: 100,
    currency: 'INR',
    status: 'draft',
    client_id: client,
    inquiry_id: inquiry,
    created_by: manager,
    updated_by: profile,
  });
  const ticket = await insert('company_tickets', {
    client_id: client,
    number: 1,
    title: 'Leak',
    assignee_member_id: worker,
    due_at: DAY,
    created_by: manager,
    updated_by: manager,
  });
  await insert('company_ticket_events', {
    ticket_id: ticket,
    kind: 'created',
    created_by: manager,
  });

  await insert('company_attendance', {
    member_id: worker,
    day: DAY,
    status: 'present',
    marked_by: manager,
  });
  await insert('company_holidays', {
    start_day: DAY,
    end_day: DAY,
    name: 'Pongal',
    created_by: owner,
  });
  const leaveType = await insert('company_leave_types', { name: 'Purge test leave' });
  await insert('company_leave', {
    member_id: worker,
    start_day: DAY,
    end_day: DAY,
    kind: 'casual',
    leave_type_id: leaveType,
    decided_by: owner,
    created_by: worker,
  });
  await insert('company_events', {
    title: 'Meet',
    day: DAY,
    project_id: project,
    created_by: owner,
  });
  // Some rows exist from the moment the company is created; replace those.
  for (const table of ['company_member_dates', 'company_details', 'company_details_secure'])
    await q(`DELETE FROM ${table} WHERE group_id=$1`, [env.g.groupId]);
  await insert('company_member_dates', { member_id: worker, joined_on: DAY });
  await insert('company_details', { phone: '1' });
  await insert('company_details_secure', { bank_name: 'Bank' });
  await insert('company_agent_links', { profile_id: profile, client_id: 'assistant' });
  await q(
    "INSERT INTO company_market_links(group_id,key_enc,buyer_name,linked_by) VALUES($1,'sealed','Ganesh',$2)",
    [env.g.groupId, profile],
  );

  const folder = await insert('company_file_folders', { name: 'Papers', created_by: owner });
  const file = randomUUID();
  const fileKey = `cf/${env.g.groupId}/${file}`;
  await insert('company_files', {
    id: file,
    folder_id: folder,
    kind: 'file',
    name: 'Contract',
    r2_key: fileKey,
    size_bytes: 10,
    mime: 'application/pdf',
    created_by: owner,
  });
  paths.push(fileKey);
  for (const path of paths)
    await q(
      `INSERT INTO storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,counted)
       VALUES('company-entry-images',$1,$2,$3,$3,10,false)`,
      [path, profile, env.g.groupId],
    );

  await q(
    `INSERT INTO agent_writes(profile_id,client_id,action,group_id,amount_minor,currency)
     VALUES($1,'assistant','company_entry.create',$2,100,'INR')`,
    [profile, env.g.groupId],
  );
  await q("INSERT INTO sync_refusals(profile_id,group_id,kind,code) VALUES($1,$2,'x','X')", [
    profile,
    env.g.groupId,
  ]);
  await q(
    "INSERT INTO company_complaints(group_id,reporter_role,category,body) VALUES($1,'member','other','x')",
    [env.g.groupId],
  );
  await q('SET LOCAL session_replication_role = origin');
  return paths;
}

const groupTables = async () =>
  (
    await q(
      `SELECT DISTINCT c.relname::text AS t FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid
       WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('r','p') AND a.attname='group_id'
         AND NOT a.attisdropped ORDER BY 1`,
    )
  ).rows.map((r) => r.t as string);
const countIn = async (table: string) =>
  Number((await row(`SELECT count(*) n FROM ${table} WHERE group_id=$1`, [env.g.groupId])).n);

describe('purging a deleted company', () => {
  it('erases every table and queues every file, keeping only what must outlive it', () =>
    scenario(async () => {
      const paths = await fillCompany();
      const tables = await groupTables();
      const empty: string[] = [];
      for (const table of tables)
        if (table.startsWith('company_') && !KEPT.includes(table) && (await countIn(table)) === 0)
          empty.push(table);
      // A new company table must be added to fillCompany, or this test proves nothing about it.
      expect(empty).toEqual([]);

      await deleteCompany(env.g.groupId, 31);
      await purge();

      expect(await exists(env.g.groupId)).toBe(false);
      const left: string[] = [];
      for (const table of tables)
        if (!KEPT.includes(table) && (await countIn(table)) > 0) left.push(table);
      expect(left).toEqual([]);
      expect(await countIn('company_complaints')).toBe(1);

      const queued = await q(
        "SELECT path FROM storage_orphans WHERE logical_bucket='company-entry-images' AND path=ANY($1)",
        [paths],
      );
      expect(queued.rowCount).toBe(paths.length);
    }));

  it('lets the owner delete a company whose paid claim has a photo, and only then clears it', () =>
    scenario(async () => {
      const paths = await fillCompany();
      const clear = 'UPDATE company_entry_attachments SET deleted_at=now() WHERE group_id=$1';
      await q('SAVEPOINT live');
      await expect(q(clear, [env.g.groupId])).rejects.toThrow(/ENTRY_REIMBURSED/);
      await q('ROLLBACK TO SAVEPOINT live');

      await as(0, () => q('SELECT waves_delete_group($1)', [env.g.groupId]));

      const photo = await row(
        'SELECT deleted_at FROM company_entry_attachments WHERE group_id=$1',
        [env.g.groupId],
      );
      expect(photo.deleted_at).not.toBeNull();
      const queued = await q('SELECT 1 FROM storage_orphans WHERE path=ANY($1)', [paths]);
      expect(queued.rowCount).toBe(paths.length);
    }));

  it('leaves a live company and one deleted 29 days ago alone', () =>
    scenario(async () => {
      await purge();
      expect(await exists(env.g.groupId)).toBe(true);
      await deleteCompany(env.g.groupId, 29);
      await purge();
      expect(await exists(env.g.groupId)).toBe(true);
    }));

  it('keeps a company it cannot erase whole, and still erases the rest', () =>
    scenario(async () => {
      const trip = await seedGroup(env.db);
      await fillCompany();
      const other = randomUUID();
      await q(
        "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Other','company','INR','IN',$2)",
        [other, env.g.profileIds[0]],
      );
      await q('CREATE TABLE purge_blocker(group_id uuid REFERENCES groups(id))');
      await q('INSERT INTO purge_blocker VALUES($1)', [env.g.groupId]);
      await deleteCompany(env.g.groupId, 60);
      await deleteCompany(other, 40);
      await deleteCompany(trip.groupId, 40);

      await purge();

      expect(await exists(other)).toBe(false);
      expect(await exists(trip.groupId)).toBe(false);
      expect(await exists(env.g.groupId)).toBe(true);
      expect(await countIn('company_vendor_entries')).toBe(1);
      expect(await countIn('agent_writes')).toBe(1);
    }));

  it('puts the append-only guards back', () =>
    scenario(async () => {
      await deleteCompany(env.g.groupId, 31);
      await purge();
      const off = await q(
        "SELECT tgname FROM pg_trigger WHERE tgenabled='D' AND tgrelid IN ('activity_log'::regclass,'expense_versions'::regclass,'expenses'::regclass,'settlements'::regclass)",
      );
      expect(off.rows).toEqual([]);
    }));

  it('every plain foreign key on a company table can wait for the end of the purge', async () => {
    const fixed = await q(
      `SELECT conrelid::regclass::text AS t, conname FROM pg_constraint
       WHERE contype='f' AND confdeltype IN ('a','r') AND NOT condeferrable
         AND conrelid::regclass::text LIKE 'company\\_%'`,
    );
    expect(fixed.rows).toEqual([]);
  });

  it('still refuses to remove a member who is named on company rows', () =>
    scenario(async () => {
      await fillCompany();
      await q('SAVEPOINT s');
      await expect(
        q('DELETE FROM group_members WHERE id=$1', [env.g.memberIds[1]]),
      ).rejects.toThrow(/foreign key/);
      await q('ROLLBACK TO SAVEPOINT s');
    }));
});
