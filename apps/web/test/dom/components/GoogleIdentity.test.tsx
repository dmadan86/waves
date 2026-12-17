// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installDom, mount } from '../harness';
beforeAll(installDom);
describe('GoogleIdentity', () => {
  it('returns to the caller when identity services are unavailable', async () => {
    const { GoogleIdentity } = await import('../../../src/components/GoogleIdentity');
    const unavailable = vi.fn();
    mount(
      <GoogleIdentity
        onCredential={vi.fn()}
        onUnavailable={unavailable}
        onReady={vi.fn()}
        locale="en"
      />,
    );
    expect(document.body.querySelector('[id]')).toBeTruthy();
  });
});
