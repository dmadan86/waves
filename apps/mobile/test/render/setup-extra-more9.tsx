import { createElement, Fragment, type ReactNode } from 'react';
import { vi } from 'vitest';

vi.mock('react-native', async (loadOriginal) => {
  const actual = await loadOriginal<typeof import('react-native')>();
  return {
    ...actual,
    Modal: ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children),
  };
});
