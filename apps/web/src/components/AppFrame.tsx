'use client';

/**
 * The frame every signed-in page shares.
 *
 * One place decides the three states — loading, no session, in — so the
 * dashboard and a group page cannot disagree about who is looking or draw the
 * shell two different ways. A page renders its body through the child function,
 * which is handed the reader's profile id and the current search text.
 */

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';

import { useAccount, useAuth } from '@/lib/auth';
import { useStrings } from '@/i18n-context';
import { Shell, type Section } from '@/components/Shell';
import { SignIn } from '@/components/SignIn';
import { currentFlash, dismissFlash, useFlash, type Flash } from '@/lib/flash';

export function AppFrame({
  current,
  children,
}: {
  current: Section;
  children: (ctx: { profileId: string; query: string }) => ReactNode;
}) {
  const { t } = useStrings();
  const { session, profileId, isGuest, loading, signOut } = useAuth();
  const { userName, avatarUrl } = useAccount(t.dash.guestLabel);
  const [query, setQuery] = useState('');

  if (loading) {
    return (
      <div className="spinner-page">
        <p>{t.dash.loading}</p>
      </div>
    );
  }

  if (!session || !profileId) {
    return <SignIn />;
  }

  return (
    <Shell
      current={current}
      query={query}
      onQuery={setQuery}
      userName={userName}
      avatarUrl={avatarUrl}
      isGuest={isGuest}
      onSignOut={signOut}
    >
      {isGuest ? <GuestBanner /> : null}
      <FlashToast />
      {children({ profileId, query })}
    </Shell>
  );
}

function GuestBanner() {
  const { t } = useStrings();
  const { signInWithGoogle } = useAuth();
  return (
    <div className="guest-banner">
      <div className="banner">
        <span className="tile-emoji" aria-hidden>
          <Sparkles size={18} strokeWidth={1.75} />
        </span>
        <span className="grow">
          <span className="b-title">{t.dash.guestTitle}</span>
          <span className="b-body"> {t.dash.guestBody}</span>
        </span>
        <button type="button" className="btn" onClick={() => void signInWithGoogle()}>
          {t.dash.guestCta}
        </button>
      </div>
    </div>
  );
}

/** The message a page left behind before navigating (see lib/flash). */
function FlashToast() {
  const flash = useFlash();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [leavingFlash, setLeavingFlash] = useState<Flash | null>(null);
  const paused = hovered || focused;
  const leaving = leavingFlash !== null && leavingFlash === flash;

  // Leave with the exit animation (140ms); drop it only if it is still the
  // message on screen (a newer one may have replaced it meanwhile).
  const leave = useCallback((target: Flash) => {
    setLeavingFlash(target);
    setTimeout(() => {
      if (currentFlash() === target) dismissFlash();
      setLeavingFlash((now) => (now === target ? null : now));
    }, 140);
  }, []);

  // Hovering or focusing the toast holds it, so Undo can be reached.
  useEffect(() => {
    if (!flash || paused) return;
    const timer = setTimeout(() => leave(flash), 8000);
    return () => clearTimeout(timer);
  }, [flash, paused, leave]);

  if (!flash) return null;
  return (
    <div
      className="toast"
      role="status"
      data-leaving={leaving ? '' : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span>{flash.message}</span>
      {flash.undo ? (
        <button
          type="button"
          className="btn soft"
          onClick={() => {
            if (leaving) return;
            leave(flash);
            void flash.undo?.run();
          }}
        >
          {flash.undo.label}
        </button>
      ) : null}
    </div>
  );
}
