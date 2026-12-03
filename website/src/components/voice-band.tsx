import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/config';
import { Mic } from './icons';
import { Button, Kicker } from './ui';

type Example = Dictionary['voice']['examples'][number];

/** Right-to-left scripts, by BCP-47 language. Everything else reads left to right. */
const dirOf = (lang: string) => (lang === 'ar' ? 'rtl' : 'ltr');

/**
 * In-app voice cards. Every example sentence here is a command the agent's prompt
 * (supabase/functions/voice-agent/logic.ts) and the core parser
 * (packages/core/src/voice) are written for, and every result is the card the
 * app shows before saving. Amounts are in each currency's own symbol and sit in
 * `<bdi>` so an Arabic page keeps "$1,200" and "AED 90" reading correctly.
 */
function ExampleCard({ ex, t }: { ex: Example; t: Dictionary['voice'] }) {
  return (
    <li className="flex flex-col rounded-3xl bg-surface p-3.5 shadow-[var(--w-shadow-card)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.7rem] font-semibold tracking-[0.1em] rtl:tracking-normal text-ink-3 uppercase">
          {t.sayLabel}
        </span>
        <span
          lang={ex.lang}
          className="inline-flex h-6 items-center rounded-full bg-chip px-2.5 text-[0.7rem] font-medium text-ink-2"
        >
          {ex.tag}
        </span>
      </div>
      <p
        lang={ex.lang}
        dir={dirOf(ex.lang)}
        className="mt-2 flex items-start gap-2 text-start text-[0.96rem] leading-[1.45] font-medium text-ink"
      >
        <Mic className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <span>“{ex.say}”</span>
      </p>

      <div className="mt-3 rounded-2xl bg-accent-wash p-3">
        <p className="text-[0.7rem] font-semibold tracking-[0.1em] rtl:tracking-normal text-ink-3 uppercase">
          {t.doesLabel}
        </p>
        <div className="mt-1.5 flex items-baseline justify-between gap-3">
          <span className="text-[0.95rem] font-semibold text-ink">{ex.title}</span>
          <bdi className="text-[1.05rem] font-bold text-accent tabular-nums">{ex.amount}</bdi>
        </div>
        <ul className="mt-1.5 space-y-0.5">
          {ex.lines.map((line) => (
            <li key={line} className="text-[0.82rem] text-ink-2">
              <bdi>{line}</bdi>
            </li>
          ))}
        </ul>
        <div className="mt-2.5 flex gap-2" aria-hidden="true">
          <span className="inline-flex h-7 items-center rounded-full bg-accent px-3 text-[0.74rem] font-semibold text-accent-ink">
            {t.confirm}
          </span>
          <span className="inline-flex h-7 items-center rounded-full bg-surface px-3 text-[0.74rem] font-medium text-ink-2">
            {t.edit}
          </span>
        </div>
      </div>
    </li>
  );
}

type Ask = Dictionary['agents']['examples'][number];

/** What the assistant sends back: a balance list, or one line with a detail under it. */
function AskCard({ ex, a, t }: { ex: Ask; a: Dictionary['agents']; t: Dictionary['voice'] }) {
  return (
    <li className="flex flex-col rounded-3xl bg-surface p-3.5 shadow-[var(--w-shadow-card)]">
      <span className="text-[0.7rem] font-semibold tracking-[0.1em] rtl:tracking-normal text-ink-3 uppercase">
        {a.askLabel}
      </span>
      <p className="mt-2 text-start text-[0.96rem] leading-[1.45] font-medium text-ink">
        “{ex.ask}”
      </p>
      <div className="mt-3 flex-1 rounded-2xl bg-accent-wash p-3">
        <p className="text-[0.7rem] font-semibold tracking-[0.1em] rtl:tracking-normal text-ink-3 uppercase">
          {t.doesLabel}
        </p>
        {ex.rows.length > 0 ? (
          <ul className="mt-1.5 space-y-0.5">
            {ex.rows.map((row) => (
              <li key={row.k} className="flex justify-between gap-3 text-[0.9rem] text-ink">
                <bdi>{row.k}</bdi>
                <bdi className="font-semibold tabular-nums">{row.v}</bdi>
              </li>
            ))}
          </ul>
        ) : (
          <>
            <p className="mt-1.5 text-[0.95rem] font-semibold text-ink">
              <bdi>{ex.reply}</bdi>
            </p>
            <p className="mt-0.5 text-[0.82rem] text-ink-2">
              <bdi>{ex.replySub}</bdi>
            </p>
          </>
        )}
      </div>
    </li>
  );
}

const chip =
  'inline-flex h-8 items-center rounded-full bg-surface px-3 text-[0.8rem] font-medium text-ink shadow-[var(--w-shadow-sm)]';
const label =
  'text-[0.75rem] font-semibold tracking-[0.1em] rtl:tracking-normal text-ink-3 uppercase';

/** "AI voice and assistants": speak in the app, or ask your own AI assistant (details on /mcp). */
export function VoiceBand({
  t,
  a,
  locale,
}: {
  t: Dictionary['voice'];
  a: Dictionary['agents'];
  locale: Locale;
}) {
  const app = (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {t.examples.map((ex) => (
          <ExampleCard key={ex.say} ex={ex} t={t} />
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className={label}>{t.languagesLabel}</span>
        {t.languages.map((name) => (
          <span key={name} className={chip}>
            {name}
          </span>
        ))}
        <span className="ms-1 text-[0.84rem] font-medium text-accent">{t.planLine}</span>
      </div>
    </>
  );

  const assistant = (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {a.examples.map((ex) => (
          <AskCard key={ex.ask} ex={ex} a={a} t={t} />
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className={label}>{a.clientsLabel}</span>
        {a.clients.map((name) => (
          <span key={name} className={chip}>
            {name}
          </span>
        ))}
        <span className="ms-1 text-[0.84rem] font-medium text-accent">{a.note}</span>
        <Button href={`/${locale}/mcp`} className="sm:ms-auto">
          {a.cta}
        </Button>
      </div>
    </>
  );

  return (
    <section id="voice" aria-labelledby="voice-title" className="scroll-mt-20 py-6 lg:py-8">
      <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
        <Kicker>{t.eyebrow}</Kicker>
        <h2
          id="voice-title"
          className="display mt-1.5 text-balance text-[2rem] text-ink sm:text-[2.6rem]"
        >
          {t.title}
        </h2>
        <p className="mt-2.5 max-w-[40rem] text-[0.92rem] leading-[1.6] text-ink-2">{t.body}</p>
        <div className="mt-6 rounded-[1.75rem] bg-accent-wash p-5 sm:p-7">
          <h3 className="text-[1.05rem] font-bold text-ink">{t.tabApp}</h3>
          <div className="mt-3">{app}</div>
        </div>
        {/* on-dark swaps the tokens, so the assistant half reads as its own navy panel. */}
        <div className="on-dark mt-4 rounded-[1.75rem] bg-bg p-5 text-ink ring-1 ring-line ring-inset sm:p-7">
          <h3 id="agents" className="scroll-mt-20 text-[1.05rem] font-bold text-ink">
            {t.tabAssistant}
          </h3>
          <div className="mt-3">{assistant}</div>
        </div>
      </div>
    </section>
  );
}
