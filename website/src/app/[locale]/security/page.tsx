import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LegalPage, type LegalSection } from '@/components/legal-page';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';

/**
 * Every claim here is taken from the privacy policy (`../privacy/page.tsx`), the
 * delete-account page, the MCP page or the code, and must agree with them. If a
 * claim changes there, change it here and bump UPDATED. Where something could
 * not be verified it is left out rather than softened into a promise.
 */
const UPDATED = '3 January 2027';
const title = 'Is Waves safe? Security at Waves';
const description =
  'How Waves keeps shared money safe: open source, encrypted in transit and at rest, never holding your money, and plain about what is not end-to-end encrypted.';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

export const metadata: Metadata = socialMetadata({ title, description, path: '/security' });

const safeAnswer =
  'Yes. Waves never holds or moves your money: when you settle up, the payment happens in your own payment app. The code is open source, so anyone can check how it works. Your data is encrypted in transit and at rest, and you can delete your account at any time.';

const sections: LegalSection[] = [
  {
    heading: 'Is the Waves app safe?',
    body: [safeAnswer],
  },
  {
    heading: 'Open source, so you do not have to take our word for it',
    body: [
      'Waves is open source under AGPL-3.0. The app and the server code are public, so how money, data and sync are handled can be read, not just claimed.',
    ],
    links: [{ label: 'github.com/dmadan86/waves', href: site.githubUrl }],
  },
  {
    heading: 'We never hold or move your money',
    body: [
      'Waves works out who owes whom and hands the amount to your payment app. The payment itself happens between you and that provider. We never take custody of your money.',
      'Subscriptions are billed by Google Play or the App Store; we only receive your subscription status, through RevenueCat, and never see your card or bank details.',
    ],
  },
  {
    heading: 'Your data is encrypted',
    body: [
      'Data is encrypted in transit. On your phone, the local copy is encrypted at rest with a key held in the device keystore; the key never leaves the phone and is destroyed when you sign out, which makes the local copy unreadable.',
      'The server copy lives in a managed Postgres database (Supabase) with row-level security, so a request can only reach rows belonging to a group you are in or, for your private Personal tab, to you. It is encrypted at rest by our hosting providers. Receipts and photos sit in Cloudflare R2 and are fetched through short-lived signed links.',
    ],
  },
  {
    heading: 'Why not end-to-end encrypted?',
    body: [
      'Group and Personal data is not end-to-end encrypted, and we would rather say so than imply otherwise. Our servers can read it. That is what lets several phones agree on one shared ledger, lets you sign in on a new phone or the web app, and powers features such as voice entry, receipt scanning and AI assistant connectors.',
      'The exception is rentals, vehicles, kids’ records, loans, investments and goals kept in a Family space, which are end-to-end encrypted between the members’ phones. Our servers hold only the encrypted message until the other phone collects it.',
      'We have not had an independent third-party security audit yet. We have reviewed the database rules, server functions and storage ourselves, and the code is public for anyone else to do the same.',
    ],
  },
  {
    heading: 'Sign-in and access',
    body: [
      'You sign in with an email one-time code, Google, Apple, or a phone number verified with a one-time code (sent through Google Firebase or Twilio, by SMS or WhatsApp). Under Settings you can see the phones signed in to your account and sign them out.',
      'In a business space, the owner can turn on two-step verification, where available: everyone in that business confirms a code from an authenticator app before its data opens. The secret behind that code is stored encrypted.',
    ],
  },
  {
    heading: 'What we share, and what we do not',
    body: [
      'We do not sell your data, and we do not share it with data brokers. We never share your expenses, groups or balances with advertisers.',
      'Waves is not free of third parties, so here is what does leave your phone. On the Free plan, ads are served by Google AdMob and are non-personalized; AdMob can read your device’s advertising ID and receives device and IP-level information to serve the ad and prevent fraud. Pro has no ads. We count a few app steps, such as an install or finishing onboarding, against a random install ID; the IP address on those steps is hashed and the hash dropped within two days. Crash reports go to Sentry with personal details scrubbed. Session replay by Microsoft Clarity is off unless you turn it on under Privacy in Settings.',
      'AI features send only what they need to a model provider. Advanced voice is streamed for transcription only after you agree to it in the app, and we do not store the recording. Model requests are normally routed only to providers that do not store them or train on them, with a documented fallback that carries no such setting. The Privacy Policy lists every provider and what each receives.',
    ],
    links: [{ label: 'Privacy Policy', href: '/en/privacy' }],
  },
  {
    heading: 'Do not store secrets in Waves',
    body: [
      'Waves is for shared money, not for passwords, card numbers, PINs or API keys. Notes and comments are stored on our servers and are visible to the people you share a group with, so keep out anything you would not want them to read.',
    ],
  },
  {
    heading: 'Delete your account and data',
    body: [
      `In the app, go to Settings, scroll to the bottom and choose Delete my data. It shows what you will lose, offers an export first and asks you to type DELETE. It takes effect immediately and cannot be undone. If you cannot open the app, write to ${site.supportEmail} from the address the account uses.`,
      'Deleting removes your profile, sign-in, devices and notification history. Expenses and settlements you added inside shared groups stay, with your name detached, so other people’s balances do not silently change. A group you delete is permanently erased about 30 days later. Crash reports are kept for 90 days.',
      'You can also export your ledger as CSV, JSON or PDF at any time, and import from a CSV or Excel file.',
    ],
    links: [{ label: 'How deletion works, in full', href: '/en/delete-account' }],
  },
  {
    heading: 'AI assistants and connectors',
    body: [
      'You can connect an assistant you choose, such as ChatGPT or Claude. Connecting is always your decision: you sign in on a consent screen that names the assistant and says what it will be able to do. It acts as you, through the same rules as the app, and can reach only what you can.',
      'You can disconnect it at any time under Connected apps in Settings, which cuts off its access straight away, and you can make a connection view-only so it can only look. If you pick a business on the consent screen, the assistant can work in that one business only. Each connection has a request limit and caps on what it may write, and it never moves money.',
      'Every write an assistant makes in your name is logged and visible to you in the app. Whatever the assistant reads is then handled by its provider under that provider’s own terms, so connect only assistants you trust.',
    ],
    links: [{ label: 'Connect an AI agent', href: '/en/mcp' }],
  },
  {
    heading: 'Report a security problem',
    id: 'report',
    body: [
      `Please report security problems privately, not in a public issue. Use the "Report a vulnerability" button on our GitHub repository's Security tab, or email ${site.supportEmail} with the subject "Security report". Tell us what you found and how to reproduce it.`,
      'We reply within 7 days. There is no bug bounty. If you want credit for the find, tell us and we will name you in the fix.',
    ],
    links: [
      {
        label: 'Report a vulnerability on GitHub',
        href: `${site.githubUrl}/security/advisories/new`,
      },
    ],
  },
  {
    heading: 'The full documents',
    body: ['This page is a summary. The Privacy Policy and the Terms are the binding documents.'],
    links: [
      { label: 'Privacy Policy', href: '/en/privacy' },
      { label: 'Terms', href: '/en/terms' },
    ],
  },
];

export default async function SecurityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  return (
    <LegalPage
      locale="en"
      path="/security"
      t={t.legal}
      title={title}
      updated={UPDATED}
      note="Published in English."
      toc
      intro="Your shared money data is yours. Our job is to keep it safe, and to be plain about where the limits are."
      sections={sections}
      faq={[['Is the Waves app safe?', safeAnswer]]}
    />
  );
}
