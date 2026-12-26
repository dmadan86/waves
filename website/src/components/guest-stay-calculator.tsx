'use client';

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { Basket, Bolt, Check, Copy, House, Lock, Share, Suitcase } from '@/components/icons';
import {
  ROOM_LABEL,
  STAY_DEFAULTS,
  STAY_EXAMPLES,
  STAY_MAX,
  computeStay,
  groupAmount,
  nightsText,
  parseCount,
  stayMessage,
  stayMoney,
  type StayInputs,
} from '@/lib/guest-stay';
import type { StayRoom } from '@/lib/home-math';
import { currencyDigits } from '@/lib/split-math';

/* Everything here runs in the browser. Nothing typed is sent, saved or tracked. */

type Stay = {
  o: StayInputs;
  /** Said before the result in the live region, after a reset or an example. */
  note: string;
  set: (patch: Partial<StayInputs>) => void;
  load: (o: StayInputs, note: string) => void;
};

const StayContext = createContext<Stay | null>(null);
const useStay = () => useContext(StayContext)!;

/** Holds the inputs, so the examples further down the page can fill in the form. */
export function GuestStayProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState({ o: STAY_DEFAULTS, note: '' });
  return (
    <StayContext.Provider
      value={{
        ...state,
        set: (patch) => setState((s) => ({ o: { ...s.o, ...patch }, note: '' })),
        load: (o, note) => setState({ o, note }),
      }}
    >
      {children}
    </StayContext.Provider>
  );
}

const field =
  'h-12 w-full min-w-0 rounded-[12px] border bg-paper px-3 text-[1.0625rem] tabular-nums text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent';
const labelText = 'text-[0.9rem] font-medium text-ink';
const hintText = 'text-[0.8rem] leading-snug text-ink-2';
const heading = 'flex items-center gap-2.5 text-[1.3rem] font-semibold tracking-[-0.02em] text-ink';

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p id={id} className="mt-1.5 text-[0.8rem] font-medium text-down">
      {text}
    </p>
  ) : null;
}

function Stepper({
  name,
  one,
  text,
  max,
  hint,
  error,
  onText,
}: {
  name: string;
  /** Singular noun for the buttons: "One more night". */
  one: string;
  text: string;
  max: number;
  hint?: string;
  error?: string;
  onText: (v: string) => void;
}) {
  const id = useId();
  const n = parseCount(text, max);
  const button =
    'grid h-12 w-11 shrink-0 place-items-center text-xl text-blue hover:bg-chip disabled:text-ink-3 disabled:opacity-50 disabled:hover:bg-transparent';
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={labelText}>
        {name}
      </label>
      <div
        className={`mt-1.5 flex overflow-hidden rounded-[12px] border bg-paper focus-within:ring-2 focus-within:ring-accent ${error ? 'border-down' : 'border-line'}`}
      >
        <button
          type="button"
          className={button}
          aria-label={`One fewer ${one}`}
          disabled={n === null || n <= 1}
          onClick={() => onText(String(n! - 1))}
        >
          <span aria-hidden="true">−</span>
        </button>
        <input
          id={id}
          className="h-12 w-full min-w-0 bg-transparent text-center text-[1.0625rem] font-semibold tabular-nums text-ink outline-none"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(e) => onText(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-h ${id}-e`}
        />
        <button
          type="button"
          className={button}
          aria-label={`One more ${one}`}
          disabled={n === null || n >= max}
          onClick={() => onText(String(n! + 1))}
        >
          <span aria-hidden="true">+</span>
        </button>
      </div>
      <FieldError id={`${id}-e`} text={error} />
      {hint ? (
        <p id={`${id}-h`} className={`${hintText} mt-1.5`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Amount({
  name,
  hint,
  text,
  digits,
  error,
  onText,
  className = '',
}: {
  name: string;
  hint: string;
  text: string;
  digits: number;
  error?: string;
  onText: (v: string) => void;
  className?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  // Dropping the separators on focus also drops the browser's selection. Put it back, or tabbing
  // in and typing would add to the old amount instead of replacing it.
  useLayoutEffect(() => {
    if (editing) input.current!.select();
  }, [editing]);
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={labelText}>
        {name}
      </label>
      <input
        id={id}
        ref={input}
        className={`${field} mt-1.5 scroll-mb-28 ${error ? 'border-down' : 'border-line'}`}
        inputMode="decimal"
        autoComplete="off"
        value={editing ? text : groupAmount(text, digits)}
        placeholder={digits ? `0.${'0'.repeat(digits)}` : '0'}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        onChange={(e) => onText(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-h ${id}-e`}
      />
      <FieldError id={`${id}-e`} text={error} />
      <p id={`${id}-h`} className={`${hintText} mt-1.5`}>
        {hint}
      </p>
    </div>
  );
}

/* The browser's own currency list, read after hydration: server and browser lists can differ. */
let currencyList: [code: string, name: string][] | null = null;
const noList: [string, string][] = [];
function readCurrencies() {
  if (!currencyList) {
    try {
      const names = new Intl.DisplayNames(['en'], { type: 'currency' });
      currencyList = Intl.supportedValuesOf('currency').map((c) => [c, names.of(c) ?? c]);
    } catch {
      currencyList = noList;
    }
  }
  return currencyList;
}
const never = () => () => {};

function CurrencyField() {
  const { o, set } = useStay();
  const id = useId();
  const list = useSyncExternalStore(never, readCurrencies, () => noList);
  const [draft, setDraft] = useState<string | null>(null);

  /** A code, a full name, or enough of a name to mean one currency. */
  const find = (text: string): string | null => {
    const s = text.trim().toLowerCase();
    if (/^[a-z]{3}$/.test(s)) return s.toUpperCase();
    if (!s) return null;
    const exact = list.find(([, name]) => name.toLowerCase() === s);
    if (exact) return exact[0];
    const some = list.filter(([, name]) => name.toLowerCase().includes(s));
    return some.length === 1 ? some[0][0] : null;
  };

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-[0.85rem] text-ink-2">
        Currency
      </label>
      <input
        id={id}
        className={`${field} !h-11 !w-28 border-line font-semibold`}
        list={`${id}-l`}
        autoComplete="off"
        spellCheck={false}
        value={draft ?? o.currency}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          const code = /^[A-Za-z]{3}$/.test(e.target.value.trim()) ? find(e.target.value) : null;
          if (code) set({ currency: code });
        }}
        onBlur={() => {
          const code = draft === null ? null : find(draft);
          if (code && code !== o.currency) set({ currency: code });
          setDraft(null);
        }}
        aria-describedby="gs-currency-hint"
      />
      <datalist id={`${id}-l`}>
        {list.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </datalist>
    </div>
  );
}

const ROOMS: [StayRoom, string, string][] = [
  ['own', 'Full rent share', '0%'],
  ['shared', '50% rent share', '50%'],
  ['sofa', '25% rent share', '100%'],
];

function Inputs() {
  const { o, set, load } = useStay();
  const digits = currencyDigits(o.currency);
  const { errors } = computeStay(o);
  return (
    <section aria-labelledby="gs-stay" className="gs-panel min-w-0 p-4 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h2 id="gs-stay" className={heading}>
          <Suitcase className="h-6 w-6 text-blue" /> Stay details
        </h2>
        <button
          type="button"
          className="-me-2 h-11 rounded-md px-2 text-sm font-medium text-blue hover:underline"
          onClick={() => load(STAY_DEFAULTS, 'Reset to the starting example.')}
        >
          Reset
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-5">
        <Stepper
          name="Residents"
          one="resident"
          max={STAY_MAX.residents}
          text={o.residents}
          onText={(residents) => set({ residents })}
          error={errors.residents}
          hint="People who live there. We add the guest for you."
        />
        <Stepper
          name="Nights stayed"
          one="night"
          max={STAY_MAX.nights}
          text={o.nights}
          onText={(nights) => set({ nights })}
          error={errors.nights}
        />
      </div>

      <fieldset className="mt-5 min-w-0">
        <legend className={labelText}>Where will the guest sleep?</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:gap-3">
          {ROOMS.map(([room, rule, x]) => (
            <label
              key={room}
              className="relative flex cursor-pointer flex-col items-center rounded-[14px] border border-line bg-paper px-1.5 py-3 text-center has-checked:border-accent has-checked:bg-accent-wash has-checked:shadow-[inset_0_0_0_1px_var(--w-accent)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input
                type="radio"
                name="gs-room"
                value={room}
                checked={o.room === room}
                onChange={() => set({ room })}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className="absolute end-2 top-2 hidden h-5 w-5 place-items-center rounded-full bg-accent text-accent-ink peer-checked:grid"
              >
                <Check className="h-3.5 w-3.5" />
              </span>
              <span
                aria-hidden="true"
                className="gs-room"
                style={{ backgroundPosition: `${x} 0` }}
              />
              <span className="mt-2 text-[0.9rem] font-semibold text-ink">{ROOM_LABEL[room]}</span>
              <span className="text-[0.78rem] leading-snug text-ink-2">{rule}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-5">
        <h2 className={heading}>
          <House className="h-6 w-6 text-blue" /> Household costs
        </h2>
        <CurrencyField />
      </div>
      <p id="gs-currency-hint" className={`${hintText} mt-1`}>
        Whole-home amounts. Search currencies by name or code; changing it does not convert amounts.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Amount
          name="Monthly rent"
          hint="For the whole home"
          digits={digits}
          text={o.rent}
          onText={(rent) => set({ rent })}
          error={errors.rent}
        />
        <Amount
          name="Monthly utilities"
          hint="Power, water, internet"
          digits={digits}
          text={o.utilities}
          onText={(utilities) => set({ utilities })}
          error={errors.utilities}
        />
        <Amount
          className="col-span-2 sm:col-span-1"
          name="Daily groceries"
          hint="Optional. For everyone, guest included"
          digits={digits}
          text={o.groceries}
          onText={(groceries) => set({ groceries })}
          error={errors.groceries}
        />
      </div>
    </section>
  );
}

/** Prints the message alone, from a throwaway frame, so the page around it stays out. */
function printText(text: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const pre = doc.createElement('pre');
  pre.style.cssText = 'font:16px/1.6 system-ui,sans-serif;white-space:pre-wrap';
  pre.textContent = text;
  doc.body.append(pre);
  frame.contentWindow!.addEventListener('afterprint', () => frame.remove());
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
}

function Result() {
  const { o, note } = useStay();
  const { result: r } = computeStay(o);
  const money = (x: number) => stayMoney(x, o.currency);
  const message = r ? stayMessage(o, r) : '';

  const total = useRef<HTMLParagraphElement>(null);
  const panel = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState('');
  const [canShare, setCanShare] = useState(false);
  const [below, setBelow] = useState(false);

  // The phone bar shows only while the total is still further down the page.
  useEffect(() => {
    const seen = new IntersectionObserver(
      ([e]) => setBelow(e.intersectionRatio < 1),
      // The top edge is far above the screen, so everything already scrolled past counts as seen
      // and a jump from the page end back to the top still fires.
      { threshold: 1, rootMargin: '1000000px 0px 0px 0px' },
    );
    seen.observe(total.current!);
    return () => seen.disconnect();
  }, []);

  const openPreview = (text = '') => {
    setCanShare(typeof navigator.share === 'function');
    setStatus(text);
    if (!dialog.current!.open) dialog.current!.showModal();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setStatus('Copied.');
    } catch {
      openPreview('Copying was blocked. The message is selected, so you can copy it yourself.');
      box.current!.focus();
      box.current!.select();
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text: message });
      setStatus('');
    } catch (e) {
      // Closing the share sheet is a choice, not a failure.
      if ((e as Error).name !== 'AbortError') setStatus('Sharing did not work. Try Copy.');
    }
  };

  const rows = [
    { name: 'Rent', value: r?.rent ?? 0, color: 'var(--gs-rent)', Icon: House },
    { name: 'Utilities', value: r?.utilities ?? 0, color: 'var(--gs-util)', Icon: Bolt },
    { name: 'Groceries', value: r?.groceries ?? 0, color: 'var(--gs-food)', Icon: Basket },
  ];
  const totalText = r ? money(r.total) : '—';
  const size =
    totalText.length > 16
      ? 'text-[1.4rem]'
      : totalText.length > 9
        ? 'text-[2.2rem]'
        : 'text-[3.5rem]';
  const button =
    'inline-flex h-12 items-center justify-center gap-2 rounded-[12px] px-4 text-[0.95rem] font-semibold disabled:opacity-45';
  const primary = `${button} bg-[var(--gs-action)] text-[var(--gs-action-ink)] hover:brightness-110`;
  const quiet = `${button} border border-line bg-paper text-ink hover:bg-chip`;

  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-labelledby="gs-share"
      className="gs-panel flex min-w-0 scroll-mt-4 flex-col p-4 outline-none sm:p-7"
    >
      <div className="rounded-[16px] bg-[var(--gs-summary)] px-4 py-4 sm:px-5">
        <h2 id="gs-share" className="text-[1rem] font-semibold text-ink">
          Guest’s share
        </h2>
        <p
          ref={total}
          className={`${size} mt-1 leading-[1.1] font-bold tracking-[-0.03em] break-words tabular-nums text-blue`}
        >
          <bdi>{totalText}</bdi>
        </p>
        <p className="mt-1.5 text-[0.9rem] text-ink-2">
          {r
            ? `${money(r.perNight)} per night · ${nightsText(r.nights)}`
            : 'Check the highlighted fields to see the amount.'}
        </p>
      </div>

      <h3 className="mt-5 text-[1rem] font-semibold text-ink">Cost breakdown</h3>
      <div
        aria-hidden="true"
        className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-chip"
      >
        {rows.map((x) =>
          x.value ? (
            <span key={x.name} style={{ flex: `${x.value} 1 0`, background: x.color }} />
          ) : null,
        )}
      </div>
      <dl className="mt-3 space-y-2.5">
        {rows.map(({ name, value, color, Icon }) => (
          <div key={name} className="flex items-center justify-between gap-3 text-[0.95rem]">
            <dt className="flex items-center gap-2.5 text-ink">
              <span style={{ color }}>
                <Icon className="h-5 w-5" />
              </span>
              {name}
            </dt>
            <dd className="min-w-0 font-semibold break-words tabular-nums text-ink">
              <bdi>{r ? money(value) : '—'}</bdi>
            </dd>
          </div>
        ))}
      </dl>

      <dl className="mt-4 border-t border-dashed border-line-strong pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-[1rem] font-semibold text-ink">Without rent</dt>
          <dd className="min-w-0 text-[1.2rem] font-bold break-words tabular-nums text-ink">
            <bdi>{r ? money(r.utilitiesOnly) : '—'}</bdi>
          </dd>
        </div>
      </dl>
      <p className={`${hintText} mt-1`}>
        If you waive rent: the guest’s utilities and any groceries.
      </p>

      <div className="mt-auto flex gap-2 pt-5">
        <button
          type="button"
          className={`${primary} flex-1`}
          disabled={!r}
          onClick={() => openPreview()}
        >
          <Share className="h-5 w-5" /> Share breakdown
        </button>
        <button type="button" className={quiet} disabled={!r} onClick={copy}>
          <Copy className="h-5 w-5" /> Copy
        </button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-center text-[0.8rem] text-ink-2">
        {status}
      </p>

      {/* The one place a changed result is read out. */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {note ? `${note} ` : ''}
        {r
          ? `Guest’s share ${totalText}. Without rent ${money(r.utilitiesOnly)}.`
          : 'No amount yet. Check the highlighted fields.'}
      </p>

      <dialog
        ref={dialog}
        aria-labelledby="gs-dialog"
        onClose={() => setStatus('')}
        className="gs-dialog m-auto w-[min(30rem,92vw)] rounded-[20px] border border-line bg-surface p-5 text-ink"
      >
        <h2 id="gs-dialog" className="text-[1.2rem] font-semibold">
          Message for your guest
        </h2>
        <p className={`${hintText} mt-1`}>
          It has the guest’s shares only, not your full bills. It leaves this device only if you
          send it.
        </p>
        <textarea
          ref={box}
          readOnly
          rows={12}
          aria-label="Message"
          value={message}
          className="mt-3 w-full resize-none rounded-[12px] border border-line bg-paper p-3 text-[0.9rem] leading-relaxed text-ink"
        />
        <p role="status" className="min-h-5 text-[0.85rem] text-ink-2">
          {status}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {canShare ? (
            <button type="button" className={primary} onClick={share}>
              <Share className="h-5 w-5" /> Share
            </button>
          ) : null}
          <button type="button" className={canShare ? quiet : primary} onClick={copy}>
            <Copy className="h-5 w-5" /> Copy
          </button>
          <button type="button" className={quiet} onClick={() => printText(message)}>
            Print
          </button>
          <button
            type="button"
            className={`${quiet} ms-auto`}
            onClick={() => dialog.current!.close()}
          >
            Close
          </button>
        </div>
      </dialog>

      {below ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgb(10_50_110/0.12)] min-[801px]:hidden">
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0">
              <span className="block text-[0.78rem] text-ink-2">Guest’s share</span>
              <span className="block truncate text-[1.25rem] leading-tight font-bold tabular-nums text-blue">
                <bdi>{totalText}</bdi>
              </span>
            </p>
            <button
              type="button"
              className={`${primary} !h-11 shrink-0`}
              onClick={() => {
                panel.current!.scrollIntoView({ block: 'start' });
                panel.current!.focus({ preventScroll: true });
              }}
            >
              View breakdown
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

export function GuestStayCalculator() {
  return (
    <div>
      <div className="grid gap-4 min-[801px]:grid-cols-[1.45fr_1fr] min-[801px]:gap-6">
        <Inputs />
        <Result />
      </div>
      <p className="mt-4 flex items-center justify-center gap-2 text-[0.85rem] text-ink-2">
        <Lock className="h-4 w-4" /> Your numbers stay on this device.
      </p>
    </div>
  );
}

/** Fills in the form from a row of the example table. */
export function UseExample({ index }: { index: number }) {
  const { load } = useStay();
  const e = STAY_EXAMPLES[index];
  return (
    <button
      type="button"
      className="h-11 rounded-md px-2 text-[0.85rem] font-semibold whitespace-nowrap text-blue underline underline-offset-4"
      aria-label={`Use the ${ROOM_LABEL[e.room].toLowerCase()} example`}
      onClick={() => {
        load(e, `${ROOM_LABEL[e.room]} example filled in.`);
        document.getElementById('calculator')!.scrollIntoView({ block: 'start' });
      }}
    >
      Use example
    </button>
  );
}
