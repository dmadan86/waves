import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AttributedLink } from '@/components/attributed-link';
import {
  CompareShell,
  Points,
  Section,
  TickList,
  compareJsonLd,
  primaryButton,
} from '@/components/compare-page';
import { ArrowRight } from '@/components/icons';
import { PhonePair } from '@/components/phone-pair';
import { Lede, ResourceList } from '@/components/resource-list';
import { bySlug, checkedOnOf, disclaimerFor, type Faq } from '@/content/competitors';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';

/**
 * For someone who has decided to leave Splitwise: is it free, what comes across, how to move.
 * The feature table, Splitwise's strengths and the sources live on /compare/waves-vs-splitwise.
 * Keep them there: when both pages carried them, search engines saw one page twice.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const path = '/alternatives/splitwise-alternative';
const title = 'Free Splitwise alternative, no daily expense limit | Waves';
const description =
  'Leaving Splitwise? Move a group to Waves from its CSV file: what comes across, what does not, how to bring your friends, and what stays free.';

export const metadata: Metadata = socialMetadata({ title, description, path });

const lede = [
  'Most people start looking the day an app tells them to come back tomorrow to add another expense. If that was you, here is the short version: Waves has no daily limit on its free plan, and it can read the file Splitwise lets you export, so you do not start from zero.',
  'This page is about the move itself: what you get without paying, what your file brings with it, and how to switch a group without anyone losing track of what they are owed.',
];

const free = [
  {
    title: 'Always free',
    body: 'Adding expenses, inviting people, using any currency, splitting by shares, percentages, exact amounts or items, working without signal, and settling up. None of these run out.',
  },
  {
    title: 'Free up to a point',
    body: 'Your first 2 groups, then 20 receipt scans and 10 AI voice commands every month. Beyond that you use credits: 6 for another group, 2 for a scan, 1 for a voice command. Watching a short ad earns 6 credits.',
  },
  {
    title: 'The trade',
    body: 'Free shows banner ads on some screens, never on the one where you settle up. Pro removes them, for $1.49 a month or $13.99 a year in the US.',
  },
];

const steps = [
  {
    title: 'Pick one group to try first',
    body: 'Choose something live but small, such as the flat or the next trip. Leave the finished ones where they are; there is no prize for moving history nobody opens.',
  },
  {
    title: 'Tell the group which day you are switching',
    body: 'Ask everyone to add any missing expenses to Splitwise before then. Anything added after the export will be missing from the file.',
  },
  {
    title: 'Download the group as a CSV',
    body: 'Splitwise makes one file per group. Save it to the phone you use for Waves, or send it to yourself.',
  },
  {
    title: 'Open the file in Waves',
    body: 'In the phone app, go to Settings, Your data, Import your data, then choose Import from Splitwise. Tell Waves which name in the file is you. If you are adding to a group you already have in Waves, match the other names too. The preview comes before anything is saved, and lists any row it could not read, such as a refund entered as a negative amount.',
  },
  {
    title: 'Compare the balances, then invite',
    body: "Check each person's balance against Splitwise. When they match, share the group link. Friends open it in a browser or the app, join with a free account and pick their name. You may be asked to approve that, so nobody takes someone else's place.",
  },
];

const comesAcross = [
  'Expenses with their date, name, category and currency',
  "Each person's balance, exact to the last cent",
  'Payments people already made to each other',
  'Friends who are not on Waves yet, kept as names you can invite later',
];

const staysBehind = [
  'Who paid for each expense, and the original split. The file only holds what each person was up or down, so Waves works out a payer and shares that give the same balances, and says so in the preview',
  'Receipt photos and comments, because the CSV has no place for them',
  'Your other groups. Each one is its own file',
];

const stay = [
  {
    title: 'The limit never bothers you',
    body: 'Two flatmates adding a few bills a week may never reach it. Moving would be work for nothing.',
  },
  {
    title: 'Half the group will not move',
    body: 'One shared list beats two better ones. If people will not switch, stay together where you are.',
  },
  {
    title: 'You rely on card import',
    body: 'Splitwise Pro can pull in card transactions in the US. Waves has no bank or card feed.',
  },
];

const faq: Faq[] = [
  {
    q: 'Is there a free alternative to Splitwise with no daily limit?',
    a: 'Yes. Waves has no daily, monthly or total limit on expenses or people on its free plan. Free shows ads on some screens, and extras such as additional groups, scans and exports use credits you can earn.',
  },
  {
    q: 'Will my balances be the same after I move?',
    a: 'Yes, to the cent, if everyone finished adding to Splitwise before the export and the preview lists no rows left out. One thing can delay it: when you import into a group whose members are already on Waves, a past payment may wait for the person who received it to confirm, and counts once they do.',
  },
  {
    q: 'My Splitwise group used several currencies. Does that work?',
    a: 'Yes. Each expense keeps its own currency, and balances in different currencies are kept apart rather than added together, because the file does not say what rate you agreed. The preview shows balances in the main currency and names the others, so check those in the group afterwards.',
  },
  {
    q: 'Should we settle up before switching?',
    a: 'You do not have to, since balances come with the file. If the group is nearly square anyway, settling first and starting an empty group in Waves is even simpler.',
  },
  {
    q: 'Can I look at my Splitwise file without joining anything?',
    a: 'Yes. The free Splitwise CSV viewer on this site shows spending, balances and the biggest expenses in your browser. The file stays on your device and there is no sign-in.',
  },
  {
    q: 'What happens to my Splitwise account?',
    a: 'Nothing. Exporting a file does not change or close it. Keep it until you are happy with the new group.',
  },
];

const more = [
  {
    href: '/en/compare/waves-vs-splitwise',
    title: 'Waves vs Splitwise, side by side',
    body: 'The full feature table with sources, including the things Splitwise does better.',
  },
  {
    href: '/en/tools/splitwise-viewer',
    title: 'Splitwise CSV viewer',
    body: 'See your spending by category and month from the exported file. Nothing is uploaded.',
  },
  {
    href: '/en/blog/splitwise-pro-price',
    title: 'What Splitwise Pro costs',
    body: 'Prices, what the free plan limits, and what paying adds.',
  },
  {
    href: '/en/best-bill-splitting-apps',
    title: 'Other bill splitting apps',
    body: 'If Waves is not the one, these might be. Each is listed with who it suits.',
  },
];

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="mt-2 list-disc space-y-2 ps-5 text-[0.9rem] leading-[1.6] text-ink-2 marker:text-ink-3">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export default async function SplitwiseAlternative({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const c = bySlug('splitwise');
  if (!isLocale(locale) || locale !== 'en' || !c) notFound();
  const t = await getDictionary('en');

  const crumbs = [
    { name: 'Waves', path: '' },
    { name: 'Compare', path: '/compare' },
    { name: 'Splitwise alternative', path },
  ];

  return (
    <CompareShell
      current
      t={t}
      jsonLd={compareJsonLd({ path, name: title, crumbs, faq, description })}
    >
      <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
        <Link href="/en" className="hover:text-ink">
          Waves
        </Link>{' '}
        <span aria-hidden="true">/</span>{' '}
        <Link href="/en/compare" className="hover:text-ink">
          Compare
        </Link>{' '}
        <span aria-hidden="true">/</span> <span aria-current="page">Splitwise alternative</span>
      </nav>

      <div className="mt-6 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <h1 className="display text-[clamp(2.25rem,5vw,3.75rem)] text-ink">
            A free Splitwise alternative.
            <br />
            <span className="text-blue">Bring your group with you.</span>
          </h1>
          <Lede paragraphs={lede} />
          <div className="mt-7 flex flex-wrap gap-3">
            <AttributedLink
              href={site.appUrl}
              kind="web"
              placement="compare-hero"
              className={primaryButton}
            >
              Try Waves free <ArrowRight className="h-4 w-4" />
            </AttributedLink>
            <a
              href="#move"
              className="inline-flex min-h-12 items-center rounded-sm border border-line-strong px-6 text-sm font-semibold text-ink hover:bg-chip"
            >
              How to move a group
            </a>
          </div>
          <TickList items={['No daily limit', 'Reads your Splitwise CSV', 'No card to sign up']} />
        </div>
        <div className="mx-auto w-full max-w-[24rem]">
          <PhonePair
            eager
            alt="Two Waves phone screens: a Lisbon trip group with its expenses, and a dinner added by voice, split four ways"
          />
        </div>
      </div>

      <div className="mx-auto max-w-3xl">
        <Section id="free" title="What stays free, and what does not">
          <Points items={free} />
        </Section>

        <Section id="move" title="How to move a Splitwise group to Waves">
          <ol className="space-y-5">
            {steps.map((step, i) => (
              <li key={step.title} className="flex items-start gap-4">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue/10 text-sm font-semibold text-blue"
                >
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-[0.95rem] font-semibold text-ink">{step.title}</h3>
                  <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="file" title="What your Splitwise file brings with it">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-accent/40 bg-accent-wash p-5">
              <h3 className="text-[0.95rem] font-semibold text-ink">Comes across</h3>
              <Bullets items={comesAcross} />
            </div>
            <div className="rounded-xl border border-line bg-surface p-5">
              <h3 className="text-[0.95rem] font-semibold text-ink">Stays behind</h3>
              <Bullets items={staysBehind} />
            </div>
          </div>
        </Section>

        <Section id="stay" title="When you should not switch">
          <Points items={stay} />
        </Section>

        <Section id="faq" title="Questions about switching">
          <dl className="space-y-5 text-[0.95rem] leading-[1.65]">
            {faq.map((item) => (
              <div key={item.q}>
                <dt className="font-semibold text-ink">{item.q}</dt>
                <dd className="mt-1 text-ink-2">{item.a}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <ResourceList id="more" heading="Before you decide" items={more} />

        <p className="mt-8 text-[0.78rem] leading-[1.6] text-ink-3">
          {disclaimerFor(checkedOnOf(c))}
        </p>
      </div>
    </CompareShell>
  );
}
