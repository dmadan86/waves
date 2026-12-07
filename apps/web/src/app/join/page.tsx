'use client';

/**
 * `/join#<token>` — the link the app itself hands out (A47).
 *
 * This route existed nowhere and every durable group invite pointed at it: the
 * phone builds `https://app.wavs.co.in/join#<token>`, and the only join route
 * the web had was `/join/<token>`, so every QR and every shared link answered
 * 404. The whole growth loop ran into a missing page.
 *
 * The token is in the fragment on purpose. A fragment is not sent to the
 * server — not to Vercel's logs, not to a proxy, not in a `Referer` header when
 * the page later loads an image — so a link forwarded through three chats does
 * not leave the key to a group in somebody's access log. That is also why it
 * can only be read here, in the browser, after hydration.
 *
 * A bare `/join` with no fragment is not an error worth explaining: somebody
 * typed the address, or a chat app trimmed the link. It says the link does not
 * work, which is true and is all they can act on.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { JoinFlow } from '@/components/JoinFlow';
import { useStrings } from '@/i18n-context';
import { extractJoinToken } from '@/lib/joinToken';

export default function JoinHashPage() {
  const { t } = useStrings();
  const router = useRouter();
  const [pasted, setPasted] = useState('');
  const [invalid, setInvalid] = useState(false);
  // `undefined` while the fragment has not been read yet — which is a different
  // thing from "there is no token", and must not flash the broken-link page at
  // somebody whose link is fine.
  const [token, setToken] = useState<string | undefined>(undefined);
  // Set by `AfterSignIn` when this page is the far side of a sign-in: the
  // person already said they want to join, so the join happens by itself.
  const [resume, setResume] = useState(false);

  useEffect(() => {
    const read = () => {
      // Everything after the first '#'. Decoded, because a chat client may
      // percent-encode what it forwards.
      const raw = window.location.hash.replace(/^#/, '');
      let decoded = raw;
      try {
        decoded = decodeURIComponent(raw);
      } catch {
        // A malformed escape is not a token; keep the raw text and let the
        // preview call refuse it.
      }
      setToken(decoded.trim());
      setResume(new URLSearchParams(window.location.search).get('resume') === '1');
    };
    read();
    // If somebody pastes a second link into the same tab, the fragment changes
    // without a navigation, and nothing else would notice.
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  if (token === undefined) {
    return (
      <main className="guest">
        <div className="card">
          <p className="muted">{t.join.opening}</p>
        </div>
      </main>
    );
  }

  if (token === '') {
    return (
      <main className="guest">
        <div className="card">
          <h1>{t.groupsIo.invitePaste}</h1>
          <p className="faint">{t.groupsIo.invitePasteHint}</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const extracted = extractJoinToken(pasted);
              if (extracted) router.push(`/join/${encodeURIComponent(extracted)}`);
              else setInvalid(true);
            }}
          >
            <label className="field">
              <span>{t.groupsIo.invitePaste}</span>
              <input
                autoComplete="url"
                value={pasted}
                onChange={(event) => {
                  setPasted(event.target.value);
                  setInvalid(false);
                }}
              />
            </label>
            {invalid ? (
              <p className="error" role="alert">
                {t.groupsIo.invalidToken}
              </p>
            ) : null}
            <button className="btn" type="submit">
              {t.groupsIo.continue}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // Keyed by the token, not merely passed it. The fragment can change while
  // this page stays mounted (a second link opened in the same tab), and without
  // the key the previous invite's group name, claim and pending state would
  // stay on screen over a token that has already been swapped underneath —
  // showing group A while the join button accepts B.
  return <JoinFlow key={token} token={token} resume={resume} />;
}
