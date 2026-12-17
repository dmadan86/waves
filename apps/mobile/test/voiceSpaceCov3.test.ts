import { describe, expect, it } from 'vitest';
import {
  canAddInto,
  canMoveInto,
  copyStep,
  mapMove,
  moveTargets,
  planMove,
  resolveVoiceSpace,
} from '../src/lib/voiceSpace';

describe('voice space rules', () => {
  it('prefers launch space and accepts a saved space only while membership remains', () => {
    expect(
      resolveVoiceSpace({ launchId: 'launch', defaultId: 'saved', memberIds: new Set() }),
    ).toBe('launch');
    expect(
      resolveVoiceSpace({ launchId: null, defaultId: 'saved', memberIds: new Set(['saved']) }),
    ).toBe('saved');
    expect(resolveVoiceSpace({ launchId: null, defaultId: 'saved', memberIds: null })).toBeNull();
  });
  it('filters archived move targets and checks company/currency restrictions', () => {
    const targets = [{ id: 'from' }, { id: 'ok' }, { id: 'old', archived_at: 'y' }];
    expect(moveTargets(targets, 'from').map((x) => x.id)).toEqual(['ok']);
    expect(canAddInto({ id: 'c', type: 'company', suspended_at: 'y' }, 'member')).toBe(false);
    expect(canAddInto({ id: 'c', type: 'company' }, 'vendor')).toBe(false);
    expect(
      canMoveInto({ id: 'c', type: 'company', default_currency: 'INR' }, 'member', 'USD'),
    ).toBe(false);
    expect(
      canMoveInto(
        { id: 'g', default_currency: 'INR', convert_to_group_currency: true },
        'member',
        'USD',
      ),
    ).toBe(false);
  });
  it('only removes an original after confirmed copy and maps company category defaults', () => {
    expect(copyStep({ landed: true, queuedId: null })).toBe('resume');
    expect(copyStep({ landed: false, queuedId: 'q' })).toBe('wait');
    expect(copyStep({ landed: false, queuedId: null })).toBe('create');
    expect(
      mapMove(
        { amount: 50n, currency: 'INR', date: 'today', note: '', category: null },
        { type: 'company' },
      ).category,
    ).toBe('other');
    expect(
      planMove(
        { splitKind: 'equal', payerProfileIds: ['p'], participantProfileIds: ['p'], photoCount: 0 },
        {},
        [{ id: 'm', profile_id: 'p' }],
        'p',
      ),
    ).toEqual({ payerId: 'm', participantIds: ['m'] });
  });
});
