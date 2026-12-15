import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LegalPage, type LegalSection } from '@/components/legal-page';
import { isLocale, locales } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { proTrialDays, receiptScans, usdPlans, voiceCommands } from '@/lib/plans';
import { pageMetadata, site } from '@/lib/site';

const UPDATED = '15 December 2026';

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getDictionary(locale);
  return pageMetadata({
    locale,
    path: '/support',
    title: t.legal.supportTitle,
    description: t.legal.supportDesc,
    // English-first: the other languages keep their translated short title for now.
    fullTitle: locale === 'en' ? 'Waves support: groups, accounts and troubleshooting' : undefined,
  });
}

const sections: LegalSection[] = [
  {
    heading: 'Talk to a person',
    body: [
      `Email ${site.supportEmail}. A person reads every message, and we reply within 2 business days.`,
      'It helps to include the email on your account, your phone model and app version, and a screenshot if something looks wrong.',
    ],
  },
  {
    heading: 'Account and sign-in',
    body: [
      'Waves signs you in with a one-time code sent to your email or phone, or with Google or Apple. If a code does not arrive, check spam and ask for a new one after a minute; codes expire after a short time.',
      `To delete your account and your data, follow the steps at ${site.url}/en/delete-account.`,
    ],
  },
  {
    heading: 'Inviting people to a group',
    body: [
      'Share the group link or its QR code. People can join and see the group in a browser, with no download; joining needs a free account, made in a minute with Google, Apple or an email address.',
      'Someone who is not on Waves yet can still be in the group: a name is enough to start. Send them the invite link when they are ready to join.',
    ],
  },
  {
    heading: 'Adding and splitting expenses',
    body: [
      'Pick who paid and who was in, then split equally, by exact amounts, by shares, by percentage or item by item. The shares always add up to the total. For rent and other bills that come back, add the expense once and turn on Repeat.',
      `You can also say an expense or scan the bill. Free includes ${voiceCommands.free} AI voice commands and ${receiptScans.free} receipt scans a month; after that, a voice command is 1 credit and a scan is 2. Either way you check the details before anything is saved.`,
    ],
  },
  {
    heading: 'Groups, expenses and balances',
    body: [
      'Balances are worked out from what the people in a group entered. If a balance looks wrong, open the group and check the expense list and Activity for an entry that was added, changed or deleted.',
      'When a friend wants to leave a group, Waves asks them to settle up first, so no balance is left hanging. What they added stays in the history.',
    ],
  },
  {
    heading: 'Offline and sync',
    body: [
      'Waves works offline. Every expense is saved on your phone first and sent in order when you are back online, and a retry never counts an expense twice.',
      'If the server refuses a change, it stays on your screen with Try again or Discard, so nothing disappears without you knowing. If something still looks out of date, check that you are signed in to the same account on each device.',
    ],
  },
  {
    heading: 'Settling up',
    body: [
      'Open Settle up to see who pays whom and how much, in the fewest payments. Tap to pay and Waves hands the amount to the payment app you already use. Paid in cash? Record it and the balance clears.',
      'Waves is not a bank and never holds or moves your money, so a payment problem is one for your payment app or bank.',
    ],
  },
  {
    heading: 'Phones, the web and your data',
    body: [
      `Sign in with the same account on each phone and your ledger syncs between them; Pro covers up to 3 devices at a time. The web app at ${site.appUrl} shows the same groups and balances in any browser.`,
      'Export your ledger as JSON, CSV or PDF (on Free an export costs 6 credits), or import expenses into a group from a CSV or Excel file, including one exported from another split app.',
    ],
  },
  {
    heading: 'Subscriptions and refunds',
    body: [
      `New accounts get ${proTrialDays} days of Pro free, with no card needed; when it ends you stay on Free. In the US Pro is $${usdPlans.pro.monthly} a month or $${usdPlans.pro.yearly} a year, and other countries see their local price in the app store.`,
      'Pro is billed through Google Play or the Apple App Store and is managed there.',
      `How to cancel, and how refunds work: ${site.url}/en/refund. What each plan includes: ${site.url}/en/pricing.`,
    ],
  },
  {
    heading: 'Privacy and security',
    body: [
      `What we hold and what we do not: ${site.url}/en/privacy. To report a security problem, write to ${site.supportEmail} with "Security" in the subject.`,
    ],
  },
  {
    heading: 'More help',
    body: [
      'Many questions already have a short answer on the Answers page. If you connect Waves to Claude, ChatGPT or another assistant, the set-up steps and fixes for common connection problems are on the AI assistant page.',
    ],
    links: [
      { label: 'Answers', href: '/en/answers' },
      { label: 'Connect an AI assistant', href: '/en/mcp' },
      { label: 'About Waves', href: '/en/about' },
    ],
  },
];

export default async function SupportPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getDictionary(locale);

  return (
    <LegalPage
      locale={locale}
      path="/support"
      t={t.legal}
      title={t.legal.supportTitle}
      updated={UPDATED}
      intro={`Help with ${site.name}, and how to reach us.`}
      sections={sections}
      toc
    />
  );
}
