import { describe, expect, it } from 'vitest';

import { countDevices } from '../src/lib/deviceCounts';

describe('countDevices', () => {
  it('counts distinct devices per person with a platform breakdown', () => {
    const m = countDevices([
      { profile_id: 'a', device: 'i1', platform: 'android 15' },
      { profile_id: 'a', device: 'i1', platform: 'android 15' },
      { profile_id: 'a', device: 'i2', platform: 'ios 18.1' },
      { profile_id: 'a', device: 'i3', platform: 'web' },
      { profile_id: 'a', device: null, platform: 'web' },
      { profile_id: 'b', device: 'x', platform: null },
      { profile_id: 'b', device: 'x', platform: 'ios' },
    ]);
    expect(m.get('a')).toEqual({ count: 3, platforms: ['Android', 'iOS', 'Web'] });
    expect(m.get('b')).toEqual({ count: 1, platforms: ['iOS'] });
    expect(m.get('c')).toBeUndefined();
  });
});
