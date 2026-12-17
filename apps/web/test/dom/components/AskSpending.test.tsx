// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('AskSpending', () => {
  it('respects disabled feature flag or loading plan state', async () => {
    const { AskSpending } = await import('../../../src/components/AskSpending');
    mount(<AskSpending month="2026-01" currency="INR" />);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
