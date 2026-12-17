// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('StatementImport', () => {
  it('shows a file picker and import guidance', async () => {
    const { StatementImport } = await import('../../../src/components/StatementImport');
    mount(<StatementImport profileId="p1" />);
    expect(screen.getByTestId('statement-file')).toBeTruthy();
    expect(document.body.textContent).toMatch(/statement|import/i);
  });
});
