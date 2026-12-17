// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';
beforeAll(installDom);
describe('ItemizeForm', () => {
  it('loads group members for an itemized bill', async () => {
    const { ItemizeForm } = await import('../../../src/components/ItemizeForm');
    seedGroup();
    mount(<ItemizeForm groupId="g1" myProfileId="p1" />);
    await waitFor(() => expect(api.calls.some((c) => c.path === 'group')).toBe(true));
    expect(document.body.textContent).toMatch(/item|bill|amount/i);
  });
});
