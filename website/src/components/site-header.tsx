'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { languageNames, locales, type Locale } from '@/i18n/config';
import { site } from '@/lib/site';
import { AttributedLink } from './attributed-link';
import { Check, Chevron, Github, Globe } from './icons';
import { Wordmark } from './logo';
import { ThemeToggle } from './theme-toggle';

type Nav = {
  features: string;
  how: string;
  security: string;
  offline: string;
  voice: string;
  wearables: string;
  companies: string;
  personal: string;
  home: string;
  agents: string;
  pricing: string;
  faq: string;
  openApp: string;
  signIn: string;
  dashboard: string;
  download: string;
  menu: string;
  close: string;
  language: string;
  theme: string;
  github: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  skip: string;
};

const noSubscribe = () => () => {};

// From sm up the menu is a floating card: no dim, no scroll lock, and the header is left alone.
const wideQuery = '(min-width: 640px)';
const subscribeWide = (cb: () => void) => {
  const mq = window.matchMedia(wideQuery);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

export function SiteHeader({
  locale,
  nav,
  appUrl,
  anchorBase = '',
  onDark = false,
  followSections = false,
}: {
  locale: Locale;
  nav: Nav;
  appUrl: string;
  /** Prefix for the in-page links, so a secondary page can point them at the home page. */
  anchorBase?: string;
  /** The page opens on a dark hero: use the dark tokens until the bar detaches on scroll. */
  onDark?: boolean;
  /** A full-width bar that takes the colour of the section under it (say/motion.tsx, say.css). */
  followSections?: boolean;
}) {
  const pathname = usePathname();
  const [pastTop, setPastTop] = useState(false);
  const scrolled = pastTop && !followSections; // detached into the floating pill
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const [langOpenOn, setLangOpenOn] = useState<string | null>(null);
  const menuOpen = menuOpenOn === pathname;
  const wide = useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(wideQuery).matches,
    () => false,
  );
  const sheetOpen = menuOpen && !wide;
  const langOpen = langOpenOn === pathname;

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onScroll = () => setPastTop(window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The native dialog gives the focus trap and Esc. `data-shown` drives the CSS transition:
  // it is set a frame after showModal() and cleared before close(), which waits for the exit.
  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    if (menuOpen) {
      if (!node.open) node.showModal();
      const frame = requestAnimationFrame(() => node.setAttribute('data-shown', ''));
      return () => cancelAnimationFrame(frame);
    }
    if (!node.open) return;
    node.removeAttribute('data-shown');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(
      () => {
        node.close();
        menuButtonRef.current?.focus();
      },
      reduced ? 0 : 160,
    );
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  // Scroll lock while the menu is open.
  useEffect(() => {
    if (!sheetOpen) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = before;
    };
  }, [sheetOpen]);

  useEffect(() => {
    if (!langOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLangOpenOn(null);
        langRef.current?.querySelector('button')?.focus();
      }
    };
    const onDown = (event: PointerEvent) => {
      if (!langRef.current?.contains(event.target as Node)) setLangOpenOn(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [langOpen]);

  // The web app leaves a token-free marker on the parent domain (openwaves.ai) when someone is signed in there.
  const signedIn = useSyncExternalStore(
    noSubscribe,
    () => /(?:^|;\s*)waves_signed_in=1(?:;|$)/.test(document.cookie),
    () => false,
  );

  // The bar is capped at 73rem, so only the five primary links fit beside the buttons (from xl).
  // The rest live in the menu, which therefore stays available at every width. Tamil's labels
  // need more room than the bar ever has, so Tamil always uses the menu button.
  const inlineNav = locale === 'ta' ? '' : 'xl:flex';
  const menuOnly = '';
  const links = [
    { href: `${anchorBase}#features`, label: nav.features },
    { href: `${anchorBase}#how`, label: nav.how, mobileOnly: true },
    { href: `${anchorBase}#offline`, label: nav.offline, mobileOnly: true },
    { href: `${anchorBase}#voice`, label: nav.voice, mobileOnly: true },
    { href: `${anchorBase}#wearables`, label: nav.wearables, mobileOnly: true },
    { href: `${anchorBase}#agents`, label: nav.agents },
    { href: `/${locale}/personal`, label: nav.personal, mobileOnly: true },
    { href: `/${locale}/family`, label: nav.home, mobileOnly: true },
    { href: `/${locale}/business`, label: nav.companies },
    // English has a full pricing page; the other languages keep the home-page section.
    { href: locale === 'en' ? '/en/pricing' : `${anchorBase}#pricing`, label: nav.pricing },
    { href: `${anchorBase}#security`, label: nav.security, mobileOnly: true },
    { href: `${anchorBase}#faq`, label: nav.faq },
  ];

  const localeHref = (next: Locale) => {
    const rest = pathname.split('/').slice(2).join('/');
    const hash = typeof window === 'undefined' ? '' : window.location.hash;
    return `/${next}${rest ? `/${rest}` : ''}${hash}`;
  };

  // Just under the bar, which sits lower once it detaches on scroll.
  const panelTop = scrolled
    ? 'top-[4.25rem] sm:top-[5.25rem]'
    : `top-14 ${followSections ? 'sm:top-[5rem]' : 'sm:top-[4.5rem]'}`;
  // From sm up the panel is a card under the button; the bar's side padding is 2rem (3.25rem detached).
  const cardEnd = scrolled
    ? 'sm:end-[max(3.25rem,calc((100vw-73rem)/2+2rem))]'
    : followSections
      ? 'sm:end-[max(2rem,calc((100vw-77.5rem)/2+2rem))]'
      : 'sm:end-[max(2rem,calc((100vw-73rem)/2+2rem))]';
  const closeMenu = () => setMenuOpenOn(null);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:start-4 focus-visible:top-4 focus-visible:z-[60] focus-visible:inline-flex focus-visible:h-11 focus-visible:items-center focus-visible:rounded-md focus-visible:bg-ink focus-visible:px-4 focus-visible:text-sm focus-visible:font-medium focus-visible:text-bg"
      >
        {nav.skip}
      </a>

      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-200 ${
          scrolled ? 'px-3 pt-3 sm:px-5 bg-transparent' : 'px-0 pt-0'
        } ${onDark && !scrolled && !sheetOpen ? 'on-dark' : ''} ${followSections ? 'say-header' : ''}`}
      >
        <div
          className={`mx-auto flex h-14 max-w-[73rem] items-center gap-3 px-5 transition-all sm:h-16 sm:px-8 ${
            scrolled
              ? 'rounded-2xl border border-white/12 bg-[color:var(--w-paper)]/88 shadow-[var(--w-shadow-md)] backdrop-blur-xl'
              : sheetOpen && !followSections
                ? 'bg-bg'
                : 'bg-transparent'
          }`}
        >
          <Link href={`/${locale}`} aria-label={site.name} className="shrink-0 rounded-sm">
            <Wordmark />
          </Link>

          <nav className={`ms-5 hidden items-center gap-0.5 ${inlineNav}`} aria-label="Primary">
            {links
              .filter((link) => !link.mobileOnly)
              .map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  aria-current={link.href === pathname ? 'page' : undefined}
                  className="inline-flex h-10 items-center rounded-lg px-2 text-[0.86rem] whitespace-nowrap text-ink-2 transition-colors hover:bg-chip hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"
                >
                  {link.label}
                </a>
              ))}
          </nav>

          <div className="ms-auto flex items-center gap-1">
            {/* That page has one fixed palette, so there is no theme to switch. */}
            {followSections ? null : (
              <ThemeToggle
                label={nav.theme}
                names={{ system: nav.themeSystem, light: nav.themeLight, dark: nav.themeDark }}
              />
            )}

            <a
              href={site.githubUrl}
              rel="noopener"
              aria-label={nav.github}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-2 transition-colors hover:bg-chip hover:text-ink"
            >
              <Github className="h-[1.15rem] w-[1.15rem]" />
            </a>

            <div className="relative hidden sm:block" ref={langRef}>
              <button
                type="button"
                onClick={() => setLangOpenOn(langOpen ? null : pathname)}
                aria-expanded={langOpen}
                aria-label={`${locale.toUpperCase()}, ${nav.language}: ${languageNames[locale].english}`}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm text-ink-2 transition-colors hover:bg-chip hover:text-ink"
              >
                <Globe className="h-[1.05rem] w-[1.05rem]" />
                <span className="font-mono text-xs tracking-[0.04em] uppercase">{locale}</span>
                <Chevron
                  className={`h-3.5 w-3.5 transition-transform ${langOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {langOpen ? (
                <ul
                  aria-label={nav.language}
                  className="panel absolute end-0 z-10 mt-2 w-60 overflow-hidden p-1.5 shadow-[var(--w-shadow-lg)]"
                >
                  {locales.map((l) => (
                    <li key={l}>
                      <Link
                        href={localeHref(l)}
                        hrefLang={l}
                        aria-current={l === locale ? 'page' : undefined}
                        onClick={() => setLangOpenOn(null)}
                        className={`flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 transition-colors ${
                          l === locale
                            ? 'bg-accent-wash text-ink-2'
                            : 'text-ink-2 hover:bg-chip hover:text-ink'
                        }`}
                      >
                        <span lang={l}>{languageNames[l].endonym}</span>
                        <span className="flex items-center gap-2">
                          <span
                            lang="en"
                            className={`font-mono text-[0.6875rem] ${l === locale ? 'text-ink-2' : 'text-ink-3'}`}
                          >
                            {languageNames[l].english}
                          </span>
                          {l === locale ? (
                            <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          ) : (
                            <span className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <AttributedLink
              href={appUrl}
              kind="web"
              placement="header"
              className="ms-1 hidden h-10 items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap text-ink-2 transition-colors hover:bg-chip hover:text-ink sm:inline-flex"
            >
              {signedIn ? nav.dashboard : nav.signIn}
            </AttributedLink>

            <a
              href="#download"
              className="ms-1 hidden h-10 shrink-0 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold whitespace-nowrap text-accent-ink shadow-[0_8px_20px_rgb(255_122_89_/_0.28)] transition-[filter,transform] hover:brightness-110 active:translate-y-px sm:inline-flex"
            >
              {nav.download}
            </a>

            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => (menuOpen ? closeMenu() : setMenuOpenOn(pathname))}
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
              aria-label={menuOpen ? nav.close : nav.menu}
              className={`relative inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-chip ${menuOnly}`}
            >
              {[-1, 1].map((side) => (
                <span
                  key={side}
                  aria-hidden="true"
                  className={`absolute h-0.5 w-5 rounded-full bg-current transition-transform duration-200 ease-out motion-reduce:transition-none ${
                    menuOpen
                      ? side < 0
                        ? 'rotate-45'
                        : '-rotate-45'
                      : side < 0
                        ? '-translate-y-[3px]'
                        : 'translate-y-[3px]'
                  }`}
                />
              ))}
            </button>
          </div>
        </div>
      </header>

      <dialog
        ref={dialogRef}
        aria-label={nav.menu}
        onCancel={(event) => {
          event.preventDefault();
          closeMenu();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) closeMenu();
        }}
        className={`group m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-ink backdrop:bg-transparent ${menuOnly}`}
      >
        {/* Full-screen and transparent, so the real header button stays visible and a tap on it lands here. */}
        <div
          onClick={closeMenu}
          className={`absolute inset-x-0 bottom-0 sm:hidden bg-[#0a0712]/40 opacity-0 backdrop-blur-sm transition-opacity duration-160 ease-in group-data-shown:opacity-100 group-data-shown:duration-220 group-data-shown:ease-out motion-reduce:transition-none ${panelTop}`}
        />
        <div
          className={`absolute inset-x-0 flex max-h-[calc(100dvh-4.25rem)] -translate-y-2 flex-col overflow-hidden rounded-b-[24px] sm:inset-x-auto sm:max-h-[calc(100dvh-7rem)] sm:w-[22.5rem] sm:rounded-t-2xl sm:rounded-b-2xl sm:border sm:border-line ${cardEnd} bg-bg opacity-0 shadow-[var(--w-shadow-lg)] transition-[opacity,translate] duration-160 ease-in group-data-shown:translate-y-0 group-data-shown:opacity-100 group-data-shown:duration-220 group-data-shown:ease-out motion-reduce:translate-y-0 motion-reduce:transition-none ${panelTop}`}
        >
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto max-w-[73rem] px-5 pt-1 pb-2 sm:px-2">
              <nav aria-label="Mobile">
                {links.map((link, i) => (
                  <div
                    key={link.href}
                    style={{ '--i': Math.min(i, 5) } as React.CSSProperties}
                    className="border-b border-line/50 last:border-0 translate-y-1.5 opacity-0 transition-[opacity,translate] duration-160 group-data-shown:translate-y-0 group-data-shown:opacity-100 group-data-shown:delay-[calc(var(--i)*30ms)] group-data-shown:duration-220 group-data-shown:ease-out motion-reduce:translate-y-0 motion-reduce:transition-none"
                  >
                    <a
                      href={link.href}
                      onClick={closeMenu}
                      className="flex min-h-[46px] items-center justify-between rounded-xl px-3 text-base font-medium text-ink transition-colors hover:bg-chip active:bg-chip"
                    >
                      {link.label}
                      <Chevron className="h-4 w-4 -rotate-90 text-ink-3 rtl:rotate-90" />
                    </a>
                  </div>
                ))}
              </nav>
            </div>
          </div>
          <div className="shrink-0 border-t border-line bg-bg">
            <div className="mx-auto max-w-[73rem] px-5 pt-3 pb-3 sm:px-5">
              <p className="px-3 font-mono sm:px-0 text-[0.6875rem] tracking-[0.14em] text-ink-3 uppercase">
                {nav.language}
              </p>
              <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-8 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
                {locales.map((l) => (
                  <Link
                    key={l}
                    href={localeHref(l)}
                    lang={l}
                    hrefLang={l}
                    aria-current={l === locale ? 'page' : undefined}
                    className={`inline-flex h-9 shrink-0 items-center rounded-full px-4 text-sm whitespace-nowrap ${l === locale ? 'bg-accent-wash text-ink' : 'bg-chip text-ink-2'}`}
                  >
                    {languageNames[l].endonym}
                  </Link>
                ))}
              </div>
              <a
                href="#download"
                onClick={closeMenu}
                className="mt-3 flex h-12 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-ink transition-[filter] hover:brightness-110"
              >
                {nav.download}
              </a>
              <AttributedLink
                href={appUrl}
                kind="web"
                placement="header-menu"
                className="mt-1 flex h-11 items-center justify-center rounded-lg text-sm font-medium text-ink-2 underline-offset-4 hover:text-ink hover:underline"
              >
                {nav.openApp}
              </AttributedLink>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
