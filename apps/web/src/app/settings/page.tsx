'use client';

/**
 * Settings: everything you can change, and the two things you can end.
 *
 * This used to be a page *and* an index — your name, your currency, your
 * payment handle and six notification switches in one column, with a loose list
 * of links underneath. It worked, and it bore no resemblance to the same screen
 * on the phone, which is the complaint that produced this file: somebody who
 * sets something up on their phone and then goes looking for it in a browser
 * should recognise where they are.
 *
 * So it is now what the phone's is: a list of rows in five named groups, in the
 * phone's order, with the same names — Account, Preferences, Data & privacy,
 * Security, Help — and then the two irreversible acts, each alone at the foot.
 * The grouping is the phone's argument, and it is worth restating because it
 * decides where every future row goes:
 *
 *   Account is what you edit about *yourself*. Preferences are how the app
 *   looks and speaks to you. Data & privacy is your records and who can reach
 *   them. Security is where this account is open. Help is not settings at all.
 *
 * Every row that carries state says it in the subtitle — the language in its
 * own script, the appearance as it currently resolves — so the list answers
 * "what is this set to" without being opened.
 *
 * Two rows moved rather than being dropped, both to where the phone keeps them
 * and for the phone's reason: a second door to the same screen is not a
 * shortcut, it is a fork, and the two halves fall out of step. Redeeming a code
 * is a thing that changes your plan, so it is on the Plan page. Discovery is a
 * privacy control, so it is on the Privacy page, which is also the only place
 * that explains what discovery is deciding.
 *
 * What stays here verbatim is the honest list of what a browser cannot do. It
 * is not an apology; it is the difference between a feature somebody cannot
 * find and a feature that is not here.
 */

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { AppFrame } from '@/components/AppFrame';
import { ENDONYM } from '@/components/LanguagePicker';
import { Section } from '@/components/Shell';
import { useStrings } from '@/i18n-context';
import { useTwoStepStatus } from '@/components/TwoStepGuard';
import { purposeStrings } from '@/i18n-purposes';
import { shellStrings } from '@/i18n-shell';
import { useAuth } from '@/lib/auth';
import { setShortcutsEnabled, useShortcutsEnabled } from '@/lib/shortcuts';
import { useFlagEnabled } from '@/lib/flags';
import { usePurposes } from '@/lib/purposes';
import { THEME_HIDDEN, useTheme } from '@/lib/theme';
import { webHidden } from '@/lib/webFeatures';

interface RowLink {
  href: string;
  title: string;
  hint?: string;
}

export default function SettingsPage() {
  return (
    <AppFrame current={Section.Settings}>
      {({ profileId }) => <Settings profileId={profileId} />}
    </AppFrame>
  );
}

/** Off switch for the single-key shortcuts (Cmd/Ctrl+K stays). */
function ShortcutsToggle() {
  const { language } = useStrings();
  const s = shellStrings(language);
  const on = useShortcutsEnabled();
  return (
    <section className="panel">
      <label className="item" style={{ cursor: 'pointer' }}>
        <span className="grow">
          <span className="title">{s.prefTitle}</span>
          <span className="meta">{s.prefBody}</span>
        </span>
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => setShortcutsEnabled(event.target.checked)}
        />
      </label>
    </section>
  );
}

function Settings({ profileId }: { profileId: string }) {
  const { t, language } = useStrings();
  const { isGuest, signOut, signInWithGoogle } = useAuth();
  const ps = purposeStrings(language);
  const { picks } = usePurposes(profileId);
  const { choice } = useTheme();
  const twoStepStatus = useTwoStepStatus();
  const showTwoStep = useFlagEnabled('company_two_step') || !!twoStepStatus?.requiring.length;

  const appearance =
    choice === 'dark' ? t.theme.dark : choice === 'light' ? t.theme.light : t.theme.system;

  const groups: { title: string; rows: RowLink[] }[] = [
    {
      title: t.settings.sectionAccount,
      rows: [
        {
          href: '/settings/account',
          title: t.account.yourAccount,
          hint: t.account.yourAccountHint,
        },
        {
          href: '/settings/paying',
          title: t.account.payingTitle,
          hint: t.account.howPeoplePayYou,
        },
        { href: '/settings/plan', title: t.billing.row, hint: t.billing.rowHint },
      ],
    },
    {
      // Language leads: it is the one setting somebody may have to reach
      // *before* they can read the rows below it, so it cannot sit under them.
      title: t.settings.sectionPreferences,
      rows: [
        { href: '/settings/language', title: t.settings.language, hint: ENDONYM[language] },
        {
          href: '/settings/purposes',
          title: ps.row,
          hint: picks.length ? picks.map((key) => ps.names[key]).join(' · ') : ps.hint,
        },
        // Appearance is hidden while THEME_HIDDEN stands — see lib/theme. The
        // page itself still answers on its own URL; it is simply not offered.
        ...(THEME_HIDDEN
          ? []
          : [{ href: '/settings/theme', title: t.theme.label, hint: appearance }]),
        {
          href: '/settings/notifications',
          title: t.notifications.title,
          hint: t.notifications.rowHint,
        },
      ],
    },
    {
      title: t.settings.sectionData,
      rows: [
        { href: '/settings/categories', title: t.tags.settingsRow, hint: t.tags.subtitle },
        { href: '/settings/export', title: t.exportData.row, hint: t.exportData.rowHint },
        { href: '/settings/privacy', title: t.privacy.row, hint: t.privacy.rowHint },
      ],
    },
    {
      title: t.settings.sectionSecurity,
      rows: [
        { href: '/settings/devices', title: t.devices.row, hint: t.devices.rowHint },
        ...(showTwoStep
          ? [
              {
                href: '/settings/two-step',
                title: t.company.twoStep.row,
                hint: t.company.twoStep.rowHint,
              },
            ]
          : []),
        {
          href: '/settings/connected-apps',
          title: t.connectedApps.row,
          hint: t.connectedApps.rowHint,
        },
      ],
    },
    {
      title: t.settings.sectionHelp,
      rows: [
        { href: '/settings/feedback', title: t.feedback.row, hint: t.feedback.rowHint },
        // No hint under this one: the row says what it is, and the page's own
        // first line is a paragraph rather than a caption.
        { href: '/settings/licenses', title: t.licenses.row },
      ],
    },
  ];

  for (const g of groups) g.rows = g.rows.filter((r) => !webHidden(r.href));

  return (
    <div className="app-body">
      <div className="app-main">
        <div className="page-head">
          <h1>{t.settings.title}</h1>
        </div>

        {isGuest ? (
          <section className="panel">
            <h2>{t.settings.guestTitle}</h2>
            <p className="faint">{t.settings.guestBody}</p>
            <button type="button" className="btn" onClick={() => void signInWithGoogle()}>
              {t.dash.guestCta}
            </button>
          </section>
        ) : null}

        {groups.map((group) => (
          <section key={group.title} className="panel">
            <div className="panel-head">
              <h2>{group.title}</h2>
            </div>
            <div className="list">
              {group.rows.map((row) => (
                <Link key={row.href} className="item" href={row.href}>
                  <span className="grow">
                    <span className="title">{row.title}</span>
                    {row.hint ? <span className="meta">{row.hint}</span> : null}
                  </span>
                  <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
                </Link>
              ))}
            </div>
          </section>
        ))}

        <ShortcutsToggle />

        <section className="panel">
          <div className="panel-head">
            <h2>{t.settings.onlyInApp}</h2>
          </div>
          <p className="faint">{t.settings.onlyInAppBody}</p>
        </section>

        {/* Ending the session, and ending the account. Each alone on its own
            card at the very bottom, split from every group and from each other,
            because burying an irreversible act in a list is how it gets clicked
            by reflex. Deletion is offered to guests on the same terms as
            anybody else: an automatically created account is still an account
            somebody may want gone. */}
        <section className="panel">
          <div className="list">
            <button type="button" className="item" onClick={() => void signOut()}>
              <span className="grow">
                <span className="title">{t.settings.signOut}</span>
              </span>
            </button>
            <Link className="item" href="/settings/delete-account">
              <span className="grow">
                <span className="title">{t.privacy.deleteRow}</span>
                <span className="meta">{t.privacy.deleteRowHint}</span>
              </span>
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
            </Link>
          </div>
        </section>
      </div>
      <aside className="detail" />
    </div>
  );
}
