import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AttributedLink } from '@/components/attributed-link';
import { CompareShell, comparePageUrl, TickList } from '@/components/compare-page';
import { ArrowRight } from '@/components/icons';
import { StoreBadges } from '@/components/store-badges';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';
import { organizationNode } from '@/lib/structured-data';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const title = 'Invite friends to Waves: you both get 50 credits';
const description =
  'Invite a friend to Waves and you both get 50 credits once they join and add their first shared expense. How it works, the rules, and where to find your invite link.';

export const metadata: Metadata = socialMetadata({ title, description, path: '/invite' });

const steps = [
  {
    title: 'Open your invite link',
    body: 'In the Waves app, open your Profile and tap Invite your friends. You will see your own 8-character code and a link to share.',
  },
  {
    title: 'Send it to a friend',
    body: 'Tap Share invite link and pick any chat or app. A friend who prefers can type your code in instead.',
  },
  {
    title: 'They join and add a first expense',
    body: 'Your friend makes a new account, then adds their first expense in a group of two or more people. Sharing a group with you is the easy way.',
  },
  {
    title: 'You both get 50 credits',
    body: 'Credits land in both wallets once that first shared expense is in. Until then the app shows your friend as joined, not yet rewarded.',
  },
];

const rules = [
  [
    'New accounts only',
    'The friend must be new, and a code only works within 7 days of signing up.',
  ],
  [
    'A real first expense',
    'The reward comes after they add a first expense in a group of two or more people, not at sign-up.',
  ],
  [
    'Up to 10 friends',
    'You are paid for up to 10 friends (500 credits). After that your friends still get their 50 credits, and the app tells you that you have reached the limit.',
  ],
  [
    'One reward per person',
    'Each person can be rewarded once, so a second account, the same device or your own code do not count.',
  ],
  ['Needs an account', 'Guest accounts have no invite link. Make an account first, then invite.'],
];

const faq = [
  {
    q: 'How much do I get for inviting a friend?',
    a: 'You and your friend each get 50 credits, once they have joined and added their first expense in a group of two or more people.',
  },
  {
    q: 'Is there a limit?',
    a: 'Yes. You are paid for up to 10 friends, which is 500 credits. After that you can keep inviting, and your friends still get their 50 credits.',
  },
  {
    q: 'Where do I find my invite link?',
    a: 'Open your Profile in the Waves app and tap Invite your friends. Your code and the Share invite link button are there. If the screen says invites are not available right now, try again in a moment.',
  },
  {
    q: 'My friend already has Waves. Can they still use my code?',
    a: 'Only if the account is new: a code works for accounts within 7 days of signing up, and each person can use one invite.',
  },
  {
    q: 'My friend joined but I have not been paid.',
    a: 'The reward comes after your friend adds their first expense in a group of two or more people. Until then the app lists them as joined, not yet rewarded.',
  },
  {
    q: 'What can I do with credits?',
    a: 'Credits cover extras on the Free plan, such as AI voice commands and receipt scans after the monthly free allowance. They are held in one wallet that does not expire.',
  },
  {
    q: 'Does inviting cost my friend anything?',
    a: 'No. Waves is free to start, and your friend gets 50 credits too.',
  },
];

export default async function InvitePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { name: 'Waves', path: '' },
          { name: 'Invite friends', path: '/invite' },
        ].map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: comparePageUrl(c.path),
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };
  const h2 = 'text-[1.25rem] font-semibold tracking-[-0.02em] text-ink';
  const card = 'rounded-xl bg-surface px-4 py-3 shadow-[var(--w-shadow-sm)]';

  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <article className="mx-auto max-w-3xl pt-4">
        <p className="text-xs font-semibold tracking-[0.18em] text-blue uppercase">Invite</p>
        <h1 className="display mt-3 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">
          Invite friends, you both get 50 credits
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">
          Share Waves with someone you split money with. When they join and add their first shared
          expense, you each get 50 credits.
        </p>
        <StoreBadges t={t.stores} className="mt-6" />
        <TickList items={['50 credits each', 'Up to 10 friends', 'Free to start']} />

        <section className="mt-10" aria-labelledby="steps-h">
          <h2 id="steps-h" className={h2}>
            How it works
          </h2>
          <ol className="mt-3 space-y-3">
            {steps.map((s, i) => (
              <li key={s.title} className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">
                  {i + 1}. {s.title}
                </h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{s.body}</p>
              </li>
            ))}
          </ol>
          <AttributedLink
            href={site.appUrl}
            kind="web"
            placement="invite-open-app"
            className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue underline underline-offset-4"
          >
            Open the web app <ArrowRight className="h-4 w-4" />
          </AttributedLink>
        </section>

        <section className="mt-10" aria-labelledby="rules-h">
          <h2 id="rules-h" className={h2}>
            The rules
          </h2>
          <ul className="mt-3 space-y-3">
            {rules.map(([k, v]) => (
              <li key={k} className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">{k}</h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{v}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10" aria-labelledby="faq-h">
          <h2 id="faq-h" className={h2}>
            Questions
          </h2>
          <dl className="mt-3 space-y-3">
            {faq.map((f) => (
              <div key={f.q} className={card}>
                <dt className="text-[0.95rem] font-semibold text-ink">{f.q}</dt>
                <dd className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <p className="mt-8 text-[0.9rem] text-ink-2">
          Not sure Waves is for you yet?{' '}
          <Link href="/en/compare" className="text-blue underline">
            Compare it with other apps
          </Link>
          .
        </p>
      </article>
    </CompareShell>
  );
}
