'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

import { sendPageEvent } from '@/lib/page-views';

/** Counts one view per route change. Renders nothing. */
export function PageViewBeacon() {
  const pathname = usePathname();
  useEffect(() => {
    sendPageEvent('view');
  }, [pathname]);
  return null;
}
