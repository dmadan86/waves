import type { Dictionary } from '@/i18n/dictionaries';
import { InView } from './in-view';
import { LineIcon, type IconName } from './line-icon';
import { Kicker } from './ui';
import { WavesWatch } from './waves-watch';

type T = Dictionary['wearables'];

/**
 * "Do more, with your watch": one large drawn watch running the shipped watch
 * app (waves-watch.tsx, from apps/mobile/targets/watch/Views.swift) beside the
 * four things you can do, as short cards.
 */

const CARD_ICONS: IconName[] = ['mic', 'plusMinus', 'list', 'grid'];

export function WearablesBand({ t }: { t: T }) {
  return (
    <section
      id="wearables"
      aria-labelledby="wearables-title"
      className="on-light scroll-mt-20 py-8 lg:py-10"
    >
      <div className="mx-auto w-full max-w-[73rem] px-5 sm:px-8">
        <Kicker>{t.eyebrow}</Kicker>
        <h2
          id="wearables-title"
          className="display mt-2 text-balance text-[2rem] text-ink sm:text-[2.8rem]"
        >
          {t.title}
        </h2>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-[1.6] text-ink-2">{t.lead}</p>

        <div className="mt-8 grid items-center gap-8 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-12">
          <InView loop className="relative mx-auto w-[min(17rem,62vw)] lg:w-[17.5rem]">
            <span
              aria-hidden="true"
              className="absolute -inset-x-10 inset-y-10 rounded-[45%_55%_50%_50%/55%_45%_55%_45%] bg-accent-wash"
            />
            <WavesWatch className="relative w-full" />
          </InView>

          <ul className="grid gap-3 sm:grid-cols-2">
            {t.examples.map((ex, i) => (
              <li
                key={ex.title}
                className="flex gap-3.5 rounded-3xl bg-surface p-4 shadow-[var(--w-shadow-card)] sm:flex-col sm:p-5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent-wash text-accent">
                  <LineIcon name={CARD_ICONS[i] ?? 'list'} className="h-[1.15rem] w-[1.15rem]" />
                </span>
                <div>
                  <h3 className="text-[1.05rem] font-bold text-ink">{ex.title}</h3>
                  <p className="mt-1.5 text-[0.88rem] leading-[1.55] text-ink-2">
                    <bdi>{ex.body}</bdi>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <ul className="mt-4 grid divide-y divide-line rounded-3xl bg-surface p-2 shadow-[var(--w-shadow-card)] md:grid-cols-3 md:divide-x md:divide-y-0">
          {t.points.map((p) => (
            <li key={p.title} className="flex items-start gap-3 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent-wash text-accent">
                <LineIcon name="check" className="h-4 w-4" strokeWidth={2.4} />
              </span>
              <div>
                <h3 className="text-[0.95rem] font-bold text-ink">{p.title}</h3>
                <p className="mt-1 text-[0.84rem] leading-[1.5] text-ink-2">{p.body}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="mt-4 flex items-center gap-2 text-[0.88rem] font-medium text-accent">
          <span
            className="grid h-5 w-5 place-items-center rounded-full bg-accent text-[0.7rem] font-bold text-accent-ink"
            aria-hidden="true"
          >
            i
          </span>
          {t.soonNote}
        </p>
      </div>
    </section>
  );
}
