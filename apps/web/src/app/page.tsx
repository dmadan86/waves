import type { Metadata } from 'next';

import HomeClient from '@/components/HomeClient';

export const metadata: Metadata = {
  title: 'Sign in to Waves',
  description: 'Sign in to Waves to see your groups, family and personal money.',
};

export default function Home() {
  return <HomeClient />;
}
