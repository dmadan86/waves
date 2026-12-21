// @vitest-environment happy-dom
import { waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';

beforeAll(installDom);

const KEY = 'waves.afterSignIn';

describe('AfterSignIn', () => {
  it('does nothing when nothing is queued', async () => {
    const { AfterSignIn } = await import('../../../src/components/AfterSignIn');
    window.localStorage.removeItem(KEY);
    mount(<AfterSignIn />);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.router.replace).not.toHaveBeenCalled();
  });

  it('returns to a waiting join link', async () => {
    const { AfterSignIn } = await import('../../../src/components/AfterSignIn');
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ kind: 'join', token: 'a b', at: Date.now() }),
    );
    mount(<AfterSignIn />);
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/join?resume=1#a%20b'));
  });

  it('rejoins queued groups, goes to the first, and requeues the failure', async () => {
    const { AfterSignIn } = await import('../../../src/components/AfterSignIn');
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ kind: 'rejoin', tokens: ['t1', 't2'], at: Date.now(), attempts: 0 }),
    );
    api.handlers.acceptInvite = (arg: unknown) => {
      if ((arg as { token: string }).token === 't2') throw new Error('revoked');
      return { group: { id: 'g7' } };
    };
    mount(<AfterSignIn />);
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g7'));
    expect(JSON.parse(window.localStorage.getItem(KEY)!)).toMatchObject({
      kind: 'rejoin',
      tokens: ['t2'],
      attempts: 1,
    });
    window.localStorage.removeItem(KEY);
  });
});
