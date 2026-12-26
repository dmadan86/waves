import Image from 'next/image';

import { UseExample } from '@/components/calc-ui';
import { ROOM_LABEL, STAY_EXAMPLES, computeStay, stayMoney } from '@/lib/guest-stay';

/* The two parts of the guest stay page that no other calculator has: the coast and the table. */

const usd = (minor: number) => stayMoney(minor, 'USD');
/** "$1,800" for a typed whole amount in the fixed examples. */
const typed = (text: string) => `$${Number(text || 0).toLocaleString('en-US')}`;

// The table and its sentence come from the calculator's own code, so they cannot drift from it.
const examples = STAY_EXAMPLES.map((o) => ({ o, r: computeStay(o).result! }));
const first = examples[0];

export function GuestStayCoast() {
  return (
    <Image
      src="/calculators/guest-stay-coast.webp"
      alt=""
      width={2172}
      height={724}
      sizes="(max-width: 800px) 520px, 940px"
      loading="eager"
      fetchPriority="high"
      className="calc-coast"
    />
  );
}

export function GuestStayExamples() {
  return (
    <>
      <p className="mt-3 text-[1rem] leading-[1.65] text-ink-2">
        With {Number(first.o.residents) + 1} people in the home, five nights of rent cost the guest{' '}
        {typed(first.o.rent)} × {first.o.nights} ÷ 30 ÷ {Number(first.o.residents) + 1} ={' '}
        {usd(first.r.rent)}. Utilities add {usd(first.r.utilities)}, bringing the total to{' '}
        {usd(first.r.total)}.
      </p>
      <div
        role="region"
        aria-labelledby="stay-table"
        tabIndex={0}
        className="mt-4 overflow-x-auto rounded-[16px] border border-line bg-surface"
      >
        <table className="w-full min-w-[46rem] text-[0.9rem] tabular-nums">
          <caption
            id="stay-table"
            className="px-4 pt-3 pb-2 text-start text-[0.85rem] leading-snug text-ink-2"
          >
            Two residents and one guest, {typed(first.o.rent)} monthly rent,{' '}
            {typed(first.o.utilities)} monthly utilities, five nights, in US dollars.
          </caption>
          <thead>
            <tr className="border-y border-line text-[0.8rem] text-ink-2">
              <th scope="col" className="px-4 py-2.5 text-start font-medium">
                Sleeping arrangement
              </th>
              {[
                'Groceries per day',
                'Guest rent',
                'Guest utilities',
                'Guest groceries',
                'With rent',
                'Without rent',
              ].map((c) => (
                <th key={c} scope="col" className="px-2 py-2.5 text-end font-medium">
                  {c}
                </th>
              ))}
              <th scope="col" className="px-2 py-2.5">
                <span className="sr-only">Try it</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {examples.map(({ o, r }) => (
              <tr key={o.room} className="border-b border-line text-ink last:border-0">
                <th scope="row" className="px-4 py-2 text-start font-semibold">
                  {ROOM_LABEL[o.room]}
                </th>
                <td className="px-2 text-end">{typed(o.groceries)}</td>
                <td className="px-2 text-end">{usd(r.rent)}</td>
                <td className="px-2 text-end">{usd(r.utilities)}</td>
                <td className="px-2 text-end">{usd(r.groceries)}</td>
                <td className="px-2 text-end font-semibold">{usd(r.total)}</td>
                <td className="px-2 text-end font-semibold">{usd(r.utilitiesOnly)}</td>
                <td className="px-2 text-end">
                  <UseExample state={o} title={ROOM_LABEL[o.room]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
