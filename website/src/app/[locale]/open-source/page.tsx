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

const title = 'Waves is open source (AGPL-3.0): code, licence, run it yourself';
const description =
  'The whole Waves app is open source under the AGPL-3.0 licence. What is in the repo, how to run it yourself, how to contribute, and why most people use the hosted app.';

export const metadata: Metadata = socialMetadata({ title, description, path: '/open-source' });

const repo = site.githubUrl;
const links = {
  start: `${repo}#getting-started`,
  stack: `${repo}#running-the-full-stack`,
  contributing: `${repo}/blob/main/CONTRIBUTING.md`,
  security: `${repo}/blob/main/SECURITY.md`,
  licence: `${repo}/blob/main/LICENSE`,
};

const layout: [string, string][] = [
  ['apps/mobile', 'The iPhone and Android app (Expo, React, TypeScript)'],
  ['apps/web', 'The app in a browser, and the guest invite view'],
  ['apps/admin', 'The operator console'],
  ['apps/api', 'The public developer API'],
  ['apps/agent-mcp', 'An MCP server that acts as a signed-in Waves user'],
  ['packages/core', 'The money, split, balance and settle-up logic, with no dependencies'],
  ['packages/db', 'The database schema and migrations'],
  ['packages/ui', 'Design tokens and components'],
  ['supabase', 'Local stack config and edge functions'],
  ['website', 'This marketing site'],
];

const faq = [
  {
    q: 'What licence is Waves under?',
    a: 'The GNU Affero General Public License v3.0 only (SPDX identifier AGPL-3.0-only). The full text is in the LICENSE file in the repository.',
  },
  {
    q: 'What does the AGPL mean for me?',
    a: 'You can read, run, change and share the code. If you run a modified version as a network service or app, the AGPL requires you to offer its source to your users.',
  },
  {
    q: 'Can I self-host Waves?',
    a: 'The repository includes the app, the database schema and the edge functions, and the README explains how to start and how to run the full stack on your own machine. It is built for developers, so expect to run Node, pnpm and Docker.',
  },
  {
    q: 'Does open source mean it is audited?',
    a: 'No. There is no independent security audit yet, and the shared ledger is not end-to-end encrypted. Open code means you can check how money, data and sync are handled, not that someone has certified it.',
  },
  {
    q: 'How do I report a security problem?',
    a: 'Follow SECURITY.md in the repository, and do not use public issues for it.',
  },
  {
    q: 'How can I contribute?',
    a: 'Pull requests are welcome. Start with CONTRIBUTING.md, which covers setup and good first contributions, and follow the Code of Conduct.',
  },
];

export default async function OpenSourcePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'SoftwareSourceCode',
        name: 'Waves',
        codeRepository: repo,
        license: 'https://www.gnu.org/licenses/agpl-3.0.html',
        programmingLanguage: 'TypeScript',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { name: 'Waves', path: '' },
          { name: 'Open source', path: '/open-source' },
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
  const link = 'text-blue underline';

  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <article className="mx-auto max-w-3xl pt-4">
        <p className="text-xs font-semibold tracking-[0.18em] text-blue uppercase">Open source</p>
        <h1 className="display mt-3 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">
          Waves is open source
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">
          The whole app is public under the AGPL-3.0 licence, so you can read how money, data and
          sync are handled instead of taking our word for it.
        </p>
        <a
          href={repo}
          rel="noopener"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-sm bg-ink px-5 text-sm font-semibold text-bg"
        >
          View the code on GitHub <ArrowRight className="h-4 w-4" />
        </a>
        <TickList items={['AGPL-3.0-only', 'The whole app, not a stripped copy', 'PRs welcome']} />

        <section className="mt-10" aria-labelledby="licence-h">
          <h2 id="licence-h" className={h2}>
            The licence
          </h2>
          <p className="mt-3 text-[0.9rem] leading-[1.6] text-ink-2">
            Waves is released under the GNU Affero General Public License v3.0 only (SPDX:{' '}
            <code>AGPL-3.0-only</code>). You can read, run, change and share it. If you run a
            modified version as a network service or app, the AGPL requires you to offer its source
            to your users. The{' '}
            <a href={links.licence} className={link} rel="noopener">
              full text
            </a>{' '}
            is in the repository.
          </p>
        </section>

        <section className="mt-10" aria-labelledby="inside-h">
          <h2 id="inside-h" className={h2}>
            What is in the repo
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {layout.map(([dir, what]) => (
              <li key={dir} className={card}>
                <code className="text-[0.85rem] font-semibold text-ink">{dir}</code>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{what}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[0.85rem] leading-relaxed text-ink-2">
            The money logic in <code>packages/core</code> has no runtime dependencies, so the app,
            the web client and the edge functions all use the same code to decide who owes what.
          </p>
        </section>

        <section className="mt-10" aria-labelledby="run-h">
          <h2 id="run-h" className={h2}>
            Run it yourself
          </h2>
          <p className="mt-3 text-[0.9rem] leading-[1.6] text-ink-2">
            The README has a{' '}
            <a href={links.start} className={link} rel="noopener">
              Getting started
            </a>{' '}
            section (Node 24 or newer, pnpm 11 or newer, and Docker for the database tests) and a
            guide to{' '}
            <a href={links.stack} className={link} rel="noopener">
              running the full stack
            </a>
            . It is built for developers, so expect a terminal.
          </p>
        </section>

        <section className="mt-10" aria-labelledby="hosted-h">
          <h2 id="hosted-h" className={h2}>
            Why most people use the hosted app
          </h2>
          <ul className="mt-3 space-y-3">
            {[
              [
                'Sync across devices',
                'Your groups and expenses follow you between your phone and the web app, and your friends see the same numbers.',
              ],
              [
                'The app stores',
                'Install Waves on iPhone or Android in a minute, and get updates without building anything.',
              ],
              [
                'No servers to run',
                'There is no database, edge function or mail setup to look after. Free is free, and Pro is optional.',
              ],
            ].map(([k, v]) => (
              <li key={k} className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">{k}</h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{v}</p>
              </li>
            ))}
          </ul>
          <StoreBadges t={t.stores} className="mt-5" />
          <AttributedLink
            href={site.appUrl}
            kind="web"
            placement="open-source-web-app"
            className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-blue underline underline-offset-4"
          >
            Or open the web app <ArrowRight className="h-4 w-4" />
          </AttributedLink>
        </section>

        <section className="mt-10" aria-labelledby="contribute-h">
          <h2 id="contribute-h" className={h2}>
            How to contribute
          </h2>
          <p className="mt-3 text-[0.9rem] leading-[1.6] text-ink-2">
            Pull requests are welcome. Start with{' '}
            <a href={links.contributing} className={link} rel="noopener">
              CONTRIBUTING.md
            </a>
            , which covers setup and good first contributions. Security problems go through{' '}
            <a href={links.security} className={link} rel="noopener">
              SECURITY.md
            </a>
            , not public issues.
          </p>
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
          Read our{' '}
          <Link href="/en/security" className={link}>
            security page
          </Link>{' '}
          or{' '}
          <Link href="/en/compare" className={link}>
            compare Waves with other apps
          </Link>
          .
        </p>
      </article>
    </CompareShell>
  );
}
