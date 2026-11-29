import { expect, it } from 'vitest';

import config from '../next.config';

// The Siri link /settle-up is claimed by the AASA; the web page lives at /settle.
it('sends /settle-up to /settle instead of a 404', async () => {
  const rules = await (
    config as { redirects?: () => Promise<{ source: string; destination: string }[]> }
  ).redirects?.();
  expect(rules).toContainEqual(
    expect.objectContaining({ source: '/settle-up', destination: '/settle' }),
  );
});
