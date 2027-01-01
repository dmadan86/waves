/**
 * Waves Business sends through the same builders as Waves. These tests hold the two apart: the Business mail and push
 * name the Business app and never link to the Waves site, and the Waves output does not change by a byte.
 */

import { describe, expect, it } from 'vitest';

import { renderCampaignEmail } from '../src/notifications/campaign';
import { COPY, copyFor, NotificationKind } from '../src/notifications/copy';
import { buildEmail, TEMPLATE_FOR_KIND, unsubscribePageFor } from '../src/notifications/email';
import { buildPushBatch } from '../src/notifications/push';

const LOCALES = ['en', 'hi', 'ta', 'ar'] as const;
const MAILED = Object.keys(TEMPLATE_FOR_KIND);
const GROUP = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2027-05-01T09:30:00Z');
const UNSUBSCRIBE = 'https://fn.example/email-unsubscribe?address=a%40b.com&sig=deadbeef';
const FACTS = {
  amount: '42000',
  owed: '90000',
  currency: 'INR',
  counterparty: 'Asha',
  group: 'Lead Builders',
  description: 'Cement',
  count: '3',
  spent: '125000',
  name: 'Ravi',
  note: 'Thanks',
  device: 'Pixel 9 · android',
};

const row = (kind: string, locale: string, groupName: string | null = 'Lead Builders') => ({
  id: '11111111-1111-4111-8111-111111111111',
  kind,
  title: 'Stored title',
  body: 'Stored body',
  deepLink: `waves://group/${GROUP}/company-team`,
  facts: FACTS,
  locale,
  to: 'a@b.com',
  groupName,
});

const push = (kind: string, locale: string, isPrivate: boolean) => ({
  ...row(kind, locale),
  private: isPrivate,
  tokens: ['ExponentPushToken[x]'],
});

describe('Waves', () => {
  /**
   * Every mail and push of the personal app, hashed before Business had wording of its own. If this fails and you meant
   * to change what Waves says, put the new hash here; if you were working on Business, the change leaked.
   */
  it('says exactly what it said before', async () => {
    const out: unknown[] = [];
    for (const locale of LOCALES) {
      // The date is written by the ICU of this Node, so it is taken out.
      const date = new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(NOW);
      for (const kind of MAILED)
        for (const webUrl of ['https://waves.example', '', null])
          for (const group of ['Lead Builders', null])
            out.push(
              JSON.stringify(
                buildEmail(row(kind, locale, group), {
                  webUrl,
                  unsubscribeUrl: UNSUBSCRIBE,
                  now: NOW,
                }),
              ).replaceAll(date, '<date>'),
            );
      for (const kind of Object.values(NotificationKind))
        for (const isPrivate of [false, true])
          out.push(buildPushBatch([push(kind, locale, isPrivate)]).messages);
      out.push(
        renderCampaignEmail(
          {
            sendId: 's',
            title: 'T',
            body: 'B',
            ctaLabel: 'Go',
            promoCode: 'P',
            locale,
            to: 'a@b.com',
          },
          { webUrl: 'https://waves.example', unsubscribeUrl: UNSUBSCRIBE },
        ),
      );
    }
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify(out)),
    );
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    expect(hash).toBe('db38f5123f08c332a05af8e27e7e82feb6abcdfd5e9eafbd604fe7f488d84438');
  });
});

/** "Waves" where the app is meant, so not in "Waves Business", nor in the two lines about the shared login. */
const saysWaves = (text: string, locale: string): boolean => {
  const { securityLead, securityReason } = COPY[locale as keyof typeof COPY].email;
  return text
    .replaceAll(securityLead, '')
    .replaceAll(securityReason, '')
    .replaceAll('Waves Business', '')
    .includes('Waves');
};

describe('Waves Business', () => {
  const WEB = 'https://business.example/';
  const mail = (kind: string, locale: string, webUrl: string | null, group: string | null = 'G') =>
    buildEmail(row(kind, locale, group), {
      app: 'business',
      webUrl,
      unsubscribeUrl: UNSUBSCRIBE,
      unsubscribePage: unsubscribePageFor(webUrl, 'a@b.com', 'deadbeef'),
      now: NOW,
    })!;
  const all = (webUrl: string | null) =>
    LOCALES.flatMap((locale) =>
      MAILED.flatMap((kind) =>
        ['G', null].map((group) => ({ kind, locale, built: mail(kind, locale, webUrl, group) })),
      ),
    );

  it('names the Business app in every mail, in every language', () => {
    for (const webUrl of [WEB, null])
      for (const { kind, locale, built } of all(webUrl))
        for (const text of [built.subject, built.html, built.text])
          expect(saysWaves(text, locale), `${kind} ${locale}`).toBe(false);
  });

  it('keeps "Waves account": the login is shared', () => {
    expect(mail('new_device_login', 'en', WEB).html).toContain('your Waves account.');
  });

  it('links to the business on its own site', () => {
    for (const { kind, built } of all(WEB)) {
      expect(built.html, kind).toContain(`href="https://business.example/g/${GROUP}"`);
      expect(built.text).toContain(`https://business.example/g/${GROUP}`);
    }
  });

  it('without a site has no button, never opens Waves, and says where to look', () => {
    // A setting that is not a web address counts as none.
    for (const webUrl of [null, '', 'business.example', 'waves://x'])
      for (const { kind, locale, built } of all(webUrl)) {
        const links = [...built.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
        expect(links.length, kind).toBe(kind === 'new_device_login' ? 0 : 1);
        for (const link of links) expect(link).toContain('https://fn.example/email-unsubscribe?');
        for (const text of [built.html, built.text]) {
          expect(text).not.toContain('waves://');
          expect(text).toContain(
            kind === 'new_device_login'
              ? copyFor(locale, 'business').email.securityManage
              : copyFor(locale, 'business').email.openInApp,
          );
        }
        // There is nothing to tap in it.
        if (kind === 'group_added')
          expect(built.text).not.toContain(copyFor(locale).notifications.group_added.body);
      }
  });

  it('offers three ways to stop, except on a security notice', () => {
    for (const { kind, locale, built } of all(WEB)) {
      if (kind === 'new_device_login') {
        expect(built.headers).toEqual({});
        continue;
      }
      // The mail client's button posts to the function; a person gets a page.
      expect(built.headers['List-Unsubscribe']).toBe(`<${UNSUBSCRIBE}>`);
      expect(built.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
      expect(built.text).toContain(
        'https://business.example/unsubscribe?address=a%40b.com&sig=deadbeef',
      );
      expect(built.text).toContain(copyFor(locale, 'business').email.stopInApp);
    }
  });

  it('names the Business app in every push, private ones too', () => {
    for (const locale of LOCALES)
      for (const kind of Object.values(NotificationKind))
        for (const isPrivate of [false, true]) {
          const [message] = buildPushBatch([push(kind, locale, isPrivate)], 'business').messages;
          expect(saysWaves(`${message!.title} ${message!.body}`, locale), kind).toBe(false);
        }
  });

  it("leaves a person's own words alone", () => {
    const named = { ...row('group_added', 'en'), facts: { ...FACTS, group: 'Waves Cafe' } };
    const built = buildEmail(named, { app: 'business', webUrl: WEB, unsubscribeUrl: UNSUBSCRIBE })!;
    expect(built.subject).toBe('Asha added you to Waves Cafe');
  });
});
