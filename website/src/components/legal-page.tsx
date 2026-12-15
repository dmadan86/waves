import Link from 'next/link';

import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/dictionaries';
import { site } from '@/lib/site';
import { PageJsonLd } from './page-jsonld';
import { ArrowRight } from './icons';
import { Wordmark } from './logo';
import { Container } from './ui';

export type LegalSection = {
  heading: string;
  body: string[];
  /** Optional links shown under the paragraphs. */
  links?: { label: string; href: string }[];
  /** Anchor id; defaults to a slug of the heading. */
  id?: string;
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * The shell every legal page shares. The document itself is published in
 * English in all four locales and carries `lang="en"` so a screen reader
 * switches voice rather than reading English with a Tamil pronunciation — a
 * translated policy that nobody has had reviewed would be worse than an honest
 * English one.
 */
export function LegalPage({
  locale,
  title,
  updated,
  intro,
  sections,
  t,
  note,
  path,
  toc,
  faq,
}: {
  locale: Locale;
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
  t: Dictionary['legal'];
  /**
   * Overrides the "published in English" line. The default names our *legal
   * documents*, which is the wrong noun on a page that is a guide rather than
   * a policy — and this shell is now used for both.
   */
  note?: string;
  /** Locale-less path (`/privacy`), for the breadcrumb. */
  path?: string;
  /** Show an in-page table of contents above the sections (long pages). */
  toc?: boolean;
  /** Questions the page renders, emitted as FAQPage JSON-LD. */
  faq?: readonly (readonly [string, string])[];
}) {
  return (
    <>
      {path ? <PageJsonLd locale={locale} path={path} name={title} english faq={faq} /> : null}
      <header className="border-b border-line">
        <Container className="flex h-16 items-center justify-between">
          <Link href={`/${locale}`} aria-label={site.name}>
            <Wordmark />
          </Link>
          <Link
            href={`/${locale}`}
            className="group inline-flex items-center gap-2 rounded-xs text-sm text-ink-2 transition-colors hover:text-ink"
          >
            {t.backHome}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" />
          </Link>
        </Container>
      </header>

      <main id="main" tabIndex={-1} className="py-20 sm:py-28">
        <Container className="max-w-3xl">
          <p className="font-mono text-[0.6875rem] tracking-[0.12em] text-ink-3 uppercase">
            {t.lastUpdated} · {updated}
          </p>
          <h1 className="display mt-4 text-[2.25rem] text-ink sm:text-[3rem]">{title}</h1>
          <p className="mt-3 font-mono text-[0.75rem] text-ink-3">{note ?? t.englishOnly}</p>

          <div lang="en" dir="ltr" className="mt-12 space-y-10">
            <p className="text-pretty text-[1.0625rem] leading-[1.65] text-ink-2">{intro}</p>

            {toc ? (
              <nav
                aria-label="On this page"
                className="rounded-xl bg-surface p-4 shadow-[var(--w-shadow-sm)]"
              >
                <ol className="grid gap-x-6 gap-y-1.5 text-[0.9rem] sm:grid-cols-2">
                  {sections.map((section) => (
                    <li key={section.heading}>
                      <a
                        href={`#${section.id ?? slug(section.heading)}`}
                        className="rounded-xs text-ink-2 transition-colors hover:text-ink"
                      >
                        {section.heading}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            ) : null}

            {sections.map((section) => (
              <section
                key={section.heading}
                id={section.id ?? slug(section.heading)}
                className="scroll-mt-24"
              >
                <h2 className="text-[1.0625rem] font-semibold tracking-[-0.015em] text-ink">
                  {section.heading}
                </h2>
                <div className="mt-3 space-y-3">
                  {section.body.map((paragraph) => (
                    <p key={paragraph} className="text-[0.9375rem] leading-[1.65] text-ink-2">
                      {paragraph}
                    </p>
                  ))}
                  {section.links ? (
                    <ul className="space-y-1 text-[0.9375rem]">
                      {section.links.map((l) => (
                        <li key={l.href}>
                          <a
                            className="rounded-xs text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-accent"
                            href={l.href}
                          >
                            {l.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </section>
            ))}

            <p className="text-[0.9375rem] text-ink-2">
              Questions about any of this:{' '}
              <a
                className="rounded-xs text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-accent"
                href={`mailto:${site.supportEmail}`}
              >
                {site.supportEmail}
              </a>
            </p>
          </div>
        </Container>
      </main>
    </>
  );
}
