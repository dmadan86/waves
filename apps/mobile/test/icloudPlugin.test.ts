import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const plugin = require('../plugins/withICloudBackup.js') as {
  _internals: {
    addICloud: (e: Record<string, unknown>) => Record<string, unknown>;
    CONTAINER: string;
  };
};
const { addICloud, CONTAINER } = plugin._internals;

describe('withICloudBackup', () => {
  it('uses the portal container id', () => expect(CONTAINER).toBe('iCloud.app.wavs.mobile'));

  it('adds the container and the CloudDocuments service, keeping other entitlements', () => {
    const out = addICloud({ 'com.apple.security.application-groups': ['group.app.wavs.mobile'] });
    expect(out['com.apple.developer.icloud-container-identifiers']).toEqual([CONTAINER]);
    expect(out['com.apple.developer.ubiquity-container-identifiers']).toEqual([CONTAINER]);
    expect(out['com.apple.developer.icloud-services']).toEqual(['CloudDocuments']);
    expect(out['com.apple.security.application-groups']).toEqual(['group.app.wavs.mobile']);
  });

  it('is idempotent', () => {
    const once = addICloud({});
    expect(addICloud({ ...once })).toEqual(once);
  });
});
