/**
 * expo-router 58 binds its `router` in place after the root mounts. The seam
 * must read it at call time, or it keeps the pre-mount stubs that throw.
 */
import { expect, it, vi } from 'vitest';

const unbound = () => {
  throw new Error('The imperative router is unavailable before the first render has finished.');
};
const expoRouter = vi.hoisted(() => ({}) as Record<string, unknown>);

vi.mock('expo-router', () => ({ router: expoRouter, useRouter: vi.fn() }));

it('reads expo-router at call time, after the root binds it', async () => {
  Object.assign(expoRouter, { canGoBack: unbound, canDismiss: unbound, setParams: unbound });
  const { router } = await import('../src/lib/navigation');

  Object.assign(expoRouter, {
    canGoBack: () => true,
    canDismiss: () => false,
    setParams: vi.fn(),
  });

  expect(router.canGoBack()).toBe(true);
  expect(router.canDismiss()).toBe(false);
  router.setParams({ a: '1' });
  expect(expoRouter.setParams).toHaveBeenCalledWith({ a: '1' });
});
