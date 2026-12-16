import Link from 'next/link';

export type Resource = { href: string; title: string; body: string; eyebrow?: string };

/** A headed list of linked cards with one-line summaries, for the hub and About pages. */
export function ResourceList({
  id,
  heading,
  intro,
  items,
}: {
  id: string;
  heading: string;
  intro?: string;
  items: Resource[];
}) {
  return (
    <section aria-labelledby={id} className="mt-12">
      <h2 id={id} className="text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">
        {heading}
      </h2>
      {intro ? <p className="mt-2 text-[0.95rem] leading-[1.6] text-ink-2">{intro}</p> : null}
      <ul className="mt-4 space-y-3">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="block rounded-xl border border-line bg-paper px-5 py-4 transition-colors hover:border-brand-300"
            >
              {item.eyebrow ? (
                <span className="block text-xs font-semibold tracking-[0.18em] text-blue uppercase">
                  {item.eyebrow}
                </span>
              ) : null}
              <span
                className={`block text-[0.95rem] font-semibold text-ink${item.eyebrow ? ' mt-1' : ''}`}
              >
                {item.title}
              </span>
              <span className="mt-1 block text-[0.9rem] leading-[1.6] text-ink-2">{item.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Plain reading paragraphs under a page's H1. */
export function Lede({ paragraphs }: { paragraphs: string[] }) {
  return (
    <div className="mt-4 space-y-4 text-base leading-relaxed text-ink-2">
      {paragraphs.map((p) => (
        <p key={p.slice(0, 40)}>{p}</p>
      ))}
    </div>
  );
}
