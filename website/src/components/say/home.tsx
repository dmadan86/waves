import Image from 'next/image';
import Link from 'next/link';
import { Nunito } from 'next/font/google';
import type { CSSProperties, ReactNode } from 'react';

import type { Dictionary } from '@/i18n/dictionaries';
import { site } from '@/lib/site';
import { AttributedLink } from '../attributed-link';
import { Check } from '../icons';
import { WaveMark } from '../logo';
import { StoreBadges } from '../store-badges';
import { TearingBill } from './bill';
import { SayFilm } from './film';
import { SayMotion } from './motion';
import { SayPricing } from './pricing';
import './say.css';

/*
 * The English home page, built around things people say out loud. Each section opens with a spoken
 * line and shows what Waves does with it. The other languages keep the previous home page until
 * this copy is translated, so its strings live here rather than half-filled in four dictionaries.
 */

// The headings' face wherever the device has no rounded system face. Latin only, which is all the
// English page draws. Everything else is set in the device's own text face, so nothing else loads.
const nunito = Nunito({
  subsets: ['latin'],
  weight: 'variable',
  variable: '--font-say',
  display: 'swap',
});

const icons = {
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3',
  watch:
    'M9.500 6h5a3.500 3.500 0 0 1 3.500 3.500v5a3.500 3.500 0 0 1-3.500 3.500h-5A3.500 3.500 0 0 1 6 14.500v-5A3.500 3.500 0 0 1 9.500 6M8.500 6l.8-4h5.400l.8 4M8.500 18l.8 4h5.400l.8-4',
  offline: 'M7 18a4 4 0 0 1-.6-7.950A6 6 0 0 1 17.800 9.600 4.200 4.200 0 0 1 17.500 18M4 3l16 18',
  scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 9h8M8 12h8M8 15h5',
  chat: 'M4 5h16v11H11l-5 4v-4H4z',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4zM4 7V5a1 1 0 0 1 1-1h11v3M16 13.500h.01',
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="say-icon">
      <path d={icons[name]} />
    </svg>
  );
}

const order = (i: number) => ({ '--i': i }) as CSSProperties;

/** A spoken line. Each word is its own span so motion.tsx can bring them in as if being heard. */
function Quote({
  who,
  icon,
  children,
  id,
}: {
  who: string;
  icon: keyof typeof icons;
  children: string;
  id?: string;
}) {
  const words = children.split(' ');
  return (
    <>
      <p className="say-who">
        <Icon name={icon} />
        {who}
      </p>
      <h2 id={id} className="say-quote">
        <span className="say-mark" style={order(0)}>
          “
        </span>
        {words.map((word, i) => (
          <span key={i}>
            <span className="say-word" style={order(i)}>
              {word}
            </span>
            {i < words.length - 1 ? ' ' : null}
          </span>
        ))}
        <span className="say-mark" style={order(words.length)}>
          ”
        </span>
      </h2>
    </>
  );
}

function Phone({
  screen,
  alt,
  className = '',
}: {
  screen: string;
  alt: string;
  className?: string;
}) {
  return (
    <div className={`say-phone ${className}`}>
      <Image
        src={`/home/screens/${screen}.webp`}
        alt={alt}
        width={540}
        height={1168}
        sizes="330px"
      />
    </div>
  );
}

function Watch({ listens = false }: { listens?: boolean }) {
  return (
    <div
      className={`say-watch ${listens ? 'say-wrist' : ''}`}
      role="img"
      aria-label="A watch showing: Added, Taxi 18"
    >
      <Image src="/home/watch-trail.webp" alt="" width={411} height={675} sizes="16rem" />
      <div className="say-watch-face">
        {listens ? (
          <span className="say-listening">
            <span>
              {[0, 1, 2, 3, 4].map((i) => (
                <i key={i} />
              ))}
            </span>
            Listening
          </span>
        ) : null}
        <span className="say-added">
          <Check />
          Added
          <b>Taxi 18</b>
        </span>
      </div>
    </div>
  );
}

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="say-chips">
      {items.map((item, i) => (
        <li key={item} style={order(i)}>
          {item}
        </li>
      ))}
    </ul>
  );
}

function Places({ items }: { items: [string, string][] }) {
  return (
    <dl>
      {items.map(([name, text]) => (
        <div key={name} className="say-place">
          <dt>{name}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A torn corner of a bill, drifting at a section's edge. */
function Scrap({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 230 250" className={`say-scrap ${className}`}>
      <path
        d="M28 22H200V186l-15 15-14-19-17 23-16-17-15 21-18-24-14 17-17-20-15 24-16-15-15 12z"
        fill="#fff"
      />
      <path d="M50 56h84M50 84h120M50 112h66" stroke="#b9bbcb" strokeWidth="7" />
      <path d="M142 112h28" stroke="#f2923a" strokeWidth="7" />
      <g fill="#fff">
        <circle cx="38" cy="238" r="4" />
        <circle cx="92" cy="244" r="3" />
        <circle cx="160" cy="232" r="5" />
      </g>
    </svg>
  );
}

const facts: [keyof typeof icons, string, string][] = [
  ['lock', 'Home stays home', 'Family files live on your phone'],
  ['watch', 'On your wrist', 'Apple Watch and Wear OS'],
  ['offline', 'No signal needed', 'Saved now, synced later'],
  ['chat', 'Ask your own AI', 'Claude or ChatGPT'],
];

const requests: { text: string; lang?: string }[] = [
  { text: 'Dinner 84 dollars, split four ways' },
  { text: 'Groceries 54' },
  { text: 'डिनर 84 डॉलर', lang: 'hi' },
  { text: 'Who owes me in Lisbon Trip?' },
  { text: 'Fuel 40' },
  { text: 'Remind Sam' },
  { text: 'டாக்சி 18', lang: 'ta' },
  { text: 'Undo' },
  { text: 'Taxi to Alfama, 26' },
  { text: 'العشاء 84 دولار', lang: 'ar' },
  { text: 'I paid Omar back' },
];

function Space({
  tone,
  who,
  icon,
  quote,
  text,
  points,
  screen,
  alt,
  href,
  link,
}: {
  tone: string;
  who: string;
  icon: keyof typeof icons;
  quote: string;
  text: string;
  points: string[];
  screen: string;
  alt: string;
  href: string;
  link: string;
}) {
  return (
    <article className={`say-card say-space say-${tone}`}>
      <Quote who={who} icon={icon}>
        {quote}
      </Quote>
      <p>{text}</p>
      <ul className="say-ticks">
        {points.map((point) => (
          <li key={point}>
            <Check aria-hidden="true" />
            {point}
          </li>
        ))}
      </ul>
      <Link href={href} className="say-link">
        {link}
      </Link>
      <div className="say-peek">
        <Phone screen={screen} alt={alt} />
      </div>
    </article>
  );
}

function WebAppLink({ className, placement }: { className: string; placement: string }) {
  return (
    <AttributedLink href={site.appUrl} kind="web" placement={placement} className={className}>
      Open the web app
    </AttributedLink>
  );
}

export function SayHome({ t }: { t: Dictionary }) {
  return (
    <div className={`say ${nunito.variable}`}>
      <SayMotion />

      <section data-band="dark" className="say-hero" aria-labelledby="say-title">
        <div className="say-wrap">
          <div className="say-hero-grid">
            <div>
              <h1 id="say-title">
                Split the bill <span>out loud</span>
              </h1>
              <p className="say-lead">
                Say “dinner 84 dollars, Lisbon trip, split four ways.” Everyone’s balance is up to
                date, and nobody did the math.
              </p>
              <div className="say-actions">
                <StoreBadges t={t.stores} />
                <WebAppLink className="say-link" placement="hero" />
              </div>
              <p className="say-team">
                Running a team? <Link href="/en/business">See Waves for business</Link>
              </p>
            </div>
            <div className="say-stage">
              <div className="say-side">
                <ul aria-hidden="true" className="say-talk">
                  {['“Dinner 84 dollars”', '“Split four ways”', '“Taxi 18”'].map((line) => (
                    <li key={line}>
                      <svg aria-hidden="true" viewBox="0 0 24 24">
                        <rect x="8.5" y="2" width="7" height="12.5" rx="3.5" />
                        <path d="M5 11.500a7 7 0 0 0 14 0M12 18.500V22" />
                      </svg>
                      {line}
                    </li>
                  ))}
                </ul>
                <Watch />
              </div>
              <div className="say-phone say-hero-phone">
                <Image
                  src="/home/screens/speak-expense.webp"
                  alt="Waves turning a spoken sentence into a dinner expense of 84 dollars, split between four people"
                  width={810}
                  height={1749}
                  sizes="19rem"
                  preload
                />
              </div>
            </div>
          </div>
          <ul className="say-facts">
            {facts.map(([icon, name, text]) => (
              <li key={name}>
                <Icon name={icon} />
                <div>
                  <b>{name}</b>
                  {text}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how" data-band="light" className="say-plain say-centre">
        <div id="voice" className="say-wrap say-pad">
          <h2 className="say-h2">Like telling a friend who paid.</h2>
          <p className="say-text">
            Say it, type it or scan it. It lands in one shared ledger, so the taxi you add from your
            watch is on Maya’s phone before you’re out of the car.
          </p>
          <ul className="say-cloud">
            {requests.map(({ text, lang }) => (
              <li key={text} lang={lang} dir={lang === 'ar' ? 'rtl' : undefined}>
                {text}
              </li>
            ))}
          </ul>
          <SayFilm />
        </div>
      </section>

      <section id="features" data-band="dark" className="say-rust">
        <Scrap className="say-scrap-end" />
        <div className="say-wrap say-two say-foot-phone">
          <div>
            <Quote who="You, across the table" icon="scan">
              I had the pizza and the salad.
            </Quote>
            <p className="say-text">
              Photograph the bill and tap what was yours. Tax and tip are shared out in proportion,
              so nobody pays for the other end of the table.
            </p>
            <h3 className="say-small">Or split it another way</h3>
            <Chips items={['Equally', 'Exact amounts', 'Shares', 'Percent', 'Item by item']} />
          </div>
          <div className="say-window">
            <Phone
              className="say-rise"
              screen="iphone-scan-items"
              alt="A scanned bill from Luigi’s Kitchen with pizza, salad and a shared garlic bread ticked. Your share is 38 dollars 50."
            />
          </div>
        </div>
      </section>

      <section id="agents" data-band="dark" className="say-navy">
        <div className="say-wrap say-two say-pad">
          <div className="say-chat">
            <p className="say-ask">Who owes me in Lisbon Trip?</p>
            <p className="say-from">
              <WaveMark className="h-7 w-7" />
              From your Waves ledger
              <span aria-hidden="true" className="say-dots">
                <i />
                <i />
                <i />
              </span>
            </p>
            <dl>
              <div>
                <dt>Sam</dt>
                <dd>$60</dd>
              </div>
              <div>
                <dt>Maya</dt>
                <dd>$40</dd>
              </div>
            </dl>
            <p className="say-ask">Settle up with Omar.</p>
            <p>
              You owe Omar <b>$65</b>. Recorded as pending. You pay in your payment app.
            </p>
          </div>
          <div>
            <Quote who="You, to your own AI" icon="chat">
              Who owes me in Lisbon Trip?
            </Quote>
            <p className="say-text">
              Connect Waves to Claude or ChatGPT and ask in plain words. It can read the ledger and
              add to it. It can never move money on its own.
            </p>
            <Link href="/en/mcp" className="say-link">
              Connect your assistant
            </Link>
          </div>
        </div>
      </section>

      <section data-band="light" className="say-plain">
        <div className="say-wrap say-pad say-pair">
          <article className="say-card say-plum">
            <Quote who="You, a week later" icon="chat">
              Remind Sam.
            </Quote>
            <p className="say-text">
              Waves writes the friendly message, so you don’t have to. Sam opens a link and sees the
              split. No app needed.
            </p>
            <div className="say-peek">
              <Phone
                screen="iphone-friends-remind"
                alt="The Friends screen: 142 dollars 50 still to collect, with a Remind button beside each person"
              />
            </div>
          </article>
          <article className="say-card say-blue">
            <Quote who="You, squaring up" icon="wallet">
              I paid Omar back.
            </Quote>
            <p className="say-text">
              Pay in the app you already use. Waves works out who pays whom, then writes it down.
            </p>
            <Chips
              items={[
                'Venmo',
                'Zelle',
                'Cash App',
                'PayPal',
                'Bank transfer',
                'Cash',
                'UPI',
                'Pix',
                'SEPA',
                'PayNow',
              ]}
            />
            <p className="say-note">Your money never passes through Waves. It isn’t a bank.</p>
          </article>
        </div>
      </section>

      <section id="offline" data-band="dark" className="say-teal">
        <Scrap className="say-scrap-start" />
        <div className="say-wrap say-two say-foot-phone">
          <div className="say-window say-second">
            <Phone
              className="say-rise"
              screen="iphone-offline-saved"
              alt="The Lisbon trip group with a taxi expense saved while offline"
            />
          </div>
          <div>
            <Quote who="You, with no bars" icon="offline">
              Taxi to Alfama, 26.
            </Quote>
            <p className="say-text">
              Every expense is saved on your phone first. When the signal’s back it syncs by itself,
              and a retry never counts twice.
            </p>
            <Places
              items={[
                ['On a flight', 'Split the snacks and the cab before you land.'],
                ['At a mountain homestay', 'Log dinner and firewood where the signal ends.'],
                [
                  'In a basement café',
                  'Add the bill at the table. On many phones voice works offline too, once you’ve downloaded a language.',
                ],
              ]}
            />
          </div>
        </div>
      </section>

      <section id="wearables" data-band="light" className="say-sun">
        <Scrap className="say-scrap-end" />
        <div className="say-wrap say-two say-pad">
          <div>
            <Quote who="You, to your wrist" icon="watch">
              Taxi 18.
            </Quote>
            <p className="say-text">
              Say it to your Apple Watch or Wear OS watch, and it lands on your phone. No time to
              talk? Dial in the amount and tap Add.
            </p>
            <Chips
              items={[
                'Speak',
                'Dial it in',
                'See what’s recent',
                'iPhone widget',
                'Android widget',
              ]}
            />
          </div>
          <div className="say-wrist-pair">
            <Watch listens />
            <div className="say-widget" role="img" aria-label="The Speak an expense widget">
              <span>
                <WaveMark className="h-9 w-9" />
                <Icon name="mic" />
              </span>
              <b>Speak an expense</b>
              Try “Lunch 12”
            </div>
          </div>
        </div>
      </section>

      <section data-band="light" className="say-sky say-centre">
        <div className="say-wrap say-pad">
          <h2 className="say-h2">Every payment tears a piece off the bill.</h2>
          <p className="say-text">
            You paid for dinner. Tap a friend when they settle up, in whichever payment app you both
            use.
          </p>
          <TearingBill />
        </div>
      </section>

      <section data-band="light" className="say-plain">
        <div className="say-wrap say-pad">
          <h2 className="say-h2">Then there’s the money you don’t split.</h2>
          <p className="say-text">
            Waves keeps your own spending, your home and your team in separate spaces, so nobody
            sees what isn’t theirs.
          </p>
          <div className="say-spaces">
            <Space
              tone="violet"
              who="You, on your own"
              icon="wallet"
              quote="Where did November go?"
              text="Your spending, seen only by you."
              points={[
                'Budgets, overall or by category',
                'Loans, EMIs and repeating bills',
                'Bank messages and statements turned into entries',
              ]}
              screen="iphone-money-transactions"
              alt="Transactions for November: income 4,250 dollars, expenses 1,862"
              href="/en/personal"
              link="See your own money"
            />
            <Space
              tone="green"
              who="You two, at home"
              icon="chat"
              quote="Groceries, 54."
              text="One pot for the whole home, with no IOUs unless you want them."
              points={[
                'A household budget and what’s left',
                'Upcoming bills, with who pays',
                'Mark an entry “Only me” to keep it private',
              ]}
              screen="iphone-home-space"
              alt="A shared home space: 54 dollars spent this week"
              href="/en/family"
              link="See Waves for your home"
            />
            <Space
              tone="brick"
              who="Sam, from the site"
              icon="scan"
              quote="Diesel, 85. Photo attached."
              text="Your team adds expenses with a photo. You approve in a tap."
              points={[
                'Claims, advances and daily allowance',
                'Attendance, tasks and wages',
                'Vendors, clients and bills',
              ]}
              screen="iphone-work-home"
              alt="The company home for Harbor Vans, with payments due and quick actions"
              href="/en/business"
              link="See Waves for business"
            />
          </div>
        </div>
      </section>

      <section id="pricing" data-band="light" className="say-paper" aria-labelledby="pricing-title">
        <div className="say-wrap say-pad">
          <SayPricing t={t.pricing} />
          <p className="say-note">
            The free plan shows banner ads on some screens, never on settle up.{' '}
            {t.pricing.priceNote} <Link href="/en/pricing">Full pricing and how credits work</Link>
          </p>
        </div>
      </section>

      <section id="security" data-band="dark" className="say-navy">
        <div className="say-wrap say-two say-pad say-top">
          <div>
            <Quote who="You, being sensible" icon="lock">
              So who can see this?
            </Quote>
            <p className="say-text">
              The people in the group, and that’s it. We never sell your data, and you can delete
              your account whenever you like.
            </p>
            <Link href="/en/privacy" className="say-link">
              Read our privacy promise
            </Link>
          </div>
          <div>
            <Places
              items={[
                [
                  'Private by default',
                  'Your phone’s copy is encrypted. Receipt photos can stay on your phone or in your own cloud.',
                ],
                [
                  'Honest about the server',
                  'The shared ledger lives on our server so everyone’s phone agrees. It is not end-to-end encrypted.',
                ],
                [
                  'Open source, so you can check',
                  'The whole app is AGPL-3.0. Read how money, data and sync are handled, in the code itself.',
                ],
              ]}
            />
            <a href={site.githubUrl} rel="noopener" className="say-btn">
              View the code on GitHub
            </a>
          </div>
        </div>
      </section>

      <section id="faq" data-band="light" className="say-plain">
        <div className="say-wrap say-two say-pad say-top">
          <div>
            <h2 className="say-h2">Fair questions</h2>
            <p className="say-text">
              {t.faq.helpBefore} <a href={`mailto:${t.faq.helpEmail}`}>{t.faq.helpEmail}</a>
            </p>
            <div className="say-switch">
              <h3>Coming from Splitwise?</h3>
              <p>See how the two compare, feature by feature.</p>
              <Link href="/en/alternatives/splitwise-alternative" className="say-link">
                See Waves as a free Splitwise alternative
              </Link>
            </div>
          </div>
          <div className="say-faq">
            {t.faq.items.slice(0, 8).map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
            {/* The rest stay on the page: the FAQ structured data lists them all. */}
            <details className="say-more">
              <summary>{`See the other ${t.faq.items.length - 8} questions`}</summary>
              {t.faq.items.slice(8).map((item) => (
                <details key={item.q}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </details>
          </div>
        </div>
      </section>

      <section id="download" data-band="dark" className="say-close" aria-labelledby="say-close">
        <div className="say-wrap">
          <h2 id="say-close">So, who paid?</h2>
          <div className="say-actions">
            <StoreBadges t={t.stores} />
            <WebAppLink className="say-btn" placement="closing" />
          </div>
          <p>Free to start. 15 days of Pro on us. No card at sign-up.</p>
        </div>
      </section>
    </div>
  );
}
