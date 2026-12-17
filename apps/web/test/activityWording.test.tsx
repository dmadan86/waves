import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { activityAmount, describeActivity, VerbIcon } from '../src/lib/activity';

const row = (verb: string, payload: Record<string, unknown> | null = null, extra: object = {}) =>
  ({
    id: 'a1',
    verb,
    object_type: 'expense',
    object_id: 'e1',
    actor: { id: 'm2', profile_id: 'p2', ghost_name: null, profile: { display_name: 'Bo' } },
    payload,
    ...extra,
  }) as never;

const say = (verb: string, payload: Record<string, unknown> | null = null, extra: object = {}) =>
  describeActivity(row(verb, payload, extra), 'p1');

describe('describeActivity', () => {
  it('words expense verbs with the description, or a fallback', () => {
    expect(say('added', { description: 'Dinner' })).toBe('Bo added Dinner');
    expect(say('edited')).toBe('Bo edited an expense');
    expect(say('commented', { description: 'Taxi' })).toBe('Bo commented on Taxi');
    expect(say('disputed', { description: 'Taxi' })).toBe('Bo says Taxi is not right');
    expect(say('withdrew_dispute')).toBe('Bo took back their correction to an expense');
    expect(say('accepted_dispute')).toBe('Bo agreed an expense needs fixing');
    expect(say('rejected_dispute')).toBe('Bo says an expense is correct as it stands');
    expect(say('recurring_created', { description: 'Rent' })).toBe('Bo set Rent to repeat');
    expect(say('recurring_stopped')).toBe('Bo stopped the repeating expense');
  });

  it('takes the name of a deleted expense from the lookup', () => {
    const names = new Map([['e1', 'Pizza']]);
    expect(describeActivity(row('deleted'), 'p1', names)).toBe('Bo deleted Pizza');
    expect(describeActivity(row('restored'), 'p1', names)).toBe('Bo restored Pizza');
    expect(describeActivity(row('added'), 'p1', names)).toBe('Bo added an expense');
  });

  it('says "You" for the reader', () => {
    expect(
      describeActivity(
        row('joined', null, {
          actor: { id: 'm1', profile_id: 'p1', ghost_name: null, profile: { display_name: 'Me' } },
        }),
        'p1',
      ),
    ).toMatch(/^You/);
  });

  it('words people, settlements and imports', () => {
    expect(say('left_out', { names: ['A', 'B'], description: 'Cab' })).toBe(
      'A, B had left the group, so Cab was split without them',
    );
    expect(say('left_out')).toBe('Someone had left the group, so a bill was split without them');
    expect(say('settle_disputed', { reason: ' no ' })).toBe(
      `Bo says a payment didn't reach them — "no"`,
    );
    expect(say('settle_disputed')).toBe(`Bo says a payment didn't reach them`);
    expect(say('settled')).toBe('Bo recorded a settlement');
    expect(say('cancelled')).toBe('Bo cancelled a recorded payment');
    expect(say('confirmed')).toBe('Bo confirmed a settlement');
    expect(say('auto_confirmed')).toMatch(/automatically/);
    expect(say('group_deleted', { name: 'Goa' })).toBe('Bo deleted Goa');
    expect(say('group_deleted')).toBe('Bo deleted the group');
    expect(say('imported', { expenses: 12 }, { object_type: 'import_batch' })).toBe(
      'Bo imported 12 expenses',
    );
    expect(say('imported')).toBe('Bo imported expense');
    expect(say('import_undone')).toBe('Bo undid an import');
    expect(say('created', { name: ' Goa ' })).toBe('Bo created Goa');
    expect(say('created')).toBe('Bo created the group');
    expect(say('member_added', { name: 'Cy' })).toBe('Bo added Cy');
    expect(say('member_removed')).toBe('Bo removed someone');
    expect(say('member_left', null, { object_id: 'm2' })).toBe('Bo left the group');
    expect(say('member_left', { name: 'Cy' }, { object_id: 'p9' })).toBe('Bo removed Cy');
    expect(say('member_role_changed', { to: 'admin', name: 'Cy' })).toBe('Bo made Cy an admin');
    expect(say('member_role_changed', { to: 'member', name: 'Cy' })).toBe('Bo made Cy a member');
    expect(say('claimed')).toBe('Bo claimed their place');
    expect(say('merged', { from_name: 'Dee' })).toBe('Bo merged Dee into one person');
    expect(say('merged')).toBe('Bo merged a placeholder into one person');
    expect(say('superseded')).toBe("Bo's edit replaced an earlier one");
    expect(say('mystery')).toBe('Bo mystery expense');
  });

  it.each([
    [{ field: 'name', to: 'Goa' }, 'renamed the group to Goa'],
    [{ field: 'name', to: '' }, 'cleared the group name'],
    [{ field: 'description' }, 'changed the description'],
    [{ field: 'type' }, 'changed the group type to other'],
    [{ field: 'dates', to: {} }, 'cleared the dates'],
    [{ field: 'tag', to: 'trip' }, 'changed the tag to trip'],
    [{ field: 'tag' }, 'cleared the tag'],
    [{ field: 'currency', to: 'USD' }, 'changed the currency to USD'],
    [{ field: 'convert', to: true, currency: 'INR' }, 'turned on Convert to INR'],
    [{ field: 'convert', to: false }, 'turned off Convert'],
    [{ field: 'cover' }, 'changed the cover'],
    [{ field: 'fx', change: 'added', currency: 'EUR' }, 'added EUR'],
    [{ field: 'fx', change: 'removed', currency: 'EUR' }, 'removed EUR'],
    [{ field: 'fx', currency: 'EUR' }, 'changed the EUR rate'],
    [{ field: 'archived', to: true }, 'archived the group'],
    [{ field: 'archived', to: false }, 'unarchived the group'],
    [{ field: 'simplify', to: true }, 'turned on Fewer repayments'],
    [{ field: 'simplify', to: false }, 'turned off Fewer repayments'],
    [{ field: 'budget', to: { amount: '500', currency: 'INR' } }, 'set the budget to 500 INR'],
    [{ field: 'budget' }, 'cleared the budget'],
    [{ field: 'stops' }, 'changed the trip stops'],
    [{ field: 'other' }, 'changed the group settings'],
  ])('words a group change %j', (payload, clause) => {
    expect(say('group_updated', payload)).toBe(`Bo ${clause}`);
  });

  it('words a dated group change with both ends', () => {
    expect(
      say('group_updated', { field: 'dates', to: { start: '2026-01-02', end: '2026-01-05' } }),
    ).toMatch(/^Bo set the dates to .+ – .+/);
  });
});

describe('activityAmount', () => {
  const figures = new Map([['e1', { amount: '900', currency: 'INR' }]]);
  it('reads the payload for added/edited, the lookup for deleted/restored', () => {
    expect(activityAmount(row('added', { amount: '250', currency: 'USD' }), figures)).toEqual({
      minor: 250n,
      currency: 'USD',
    });
    expect(activityAmount(row('edited'), figures)).toEqual({ minor: 900n, currency: 'INR' });
    expect(activityAmount(row('deleted'), figures)).toEqual({ minor: 900n, currency: 'INR' });
  });
  it('has nothing for other verbs, objects or a bad payload', () => {
    expect(activityAmount(row('commented'), figures)).toBeNull();
    expect(activityAmount(row('added', null, { object_type: 'group' }), figures)).toBeNull();
    expect(activityAmount(row('added', { amount: '1.5', currency: 'INR' }))).toBeNull();
  });
});

describe('VerbIcon', () => {
  it.each(['added', 'deleted', 'disputed', 'settled', 'joined', 'mystery'])(
    'draws an svg for %s',
    (verb) => {
      expect(renderToString(<VerbIcon verb={verb} />)).toContain('<svg');
    },
  );
});
