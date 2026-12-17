// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('MePage', () => {
  it('renders the personal ledger heading', async () => {
    const { MePage } = await import('../../../src/components/MePage');
    mount(<MePage profileId="p1" />);
    expect(screen.getByRole('heading', { name: /me|personal/i })).toBeTruthy();
  });
});
