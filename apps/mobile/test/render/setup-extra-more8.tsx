import React from 'react';
import { vi } from 'vitest';

// react-native-web portals modals out of server markup; render visible modal
// contents inline so component copy remains testable in the SSR harness.
vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-native')>();
  return {
    ...actual,
    Modal: ({ children, visible }: { children?: React.ReactNode; visible?: boolean }) =>
      visible ? React.createElement(actual.View, null, children) : null,
  };
});
