import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LegalPage, type LegalSection } from '@/components/legal-page';
import { isLocale, locales } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { pageMetadata, site } from '@/lib/site';

const UPDATED = '3 January 2027';

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getDictionary(locale);
  return pageMetadata({
    locale,
    path: '/privacy',
    title: t.legal.privacyTitle,
    description: t.legal.privacyDesc,
    // English-first: the other languages keep their translated short title for now.
    fullTitle:
      locale === 'en' ? 'Waves privacy policy: your data, providers and deletion' : undefined,
  });
}

const sections: LegalSection[] = [
  {
    heading: 'Who is responsible',
    body: [
      `Waves is run by Madan D, an individual, based in Bengaluru, Karnataka, India, who is responsible for your data as described here. Write to us at ${site.supportEmail}; that address is also our contact for privacy requests and complaints, including as grievance contact under India\u2019s Digital Personal Data Protection Act, 2023.`,
    ],
  },
  {
    heading: 'What we collect',
    body: [
      'An account needs an email address or a phone number, and a display name if you set one. Signing in with Google or Apple gives us the email address and name that provider returns; we ask for nothing else from them. A phone number is verified with a one-time code sent through Google Firebase or Twilio (by SMS or WhatsApp) and is stored with your account. It is also used so friends who already know it can find you; you can turn that off under Privacy in Settings.',
      'The ledger itself — groups, the people in them, expenses, amounts, currencies, splits, comments, settlements and any notes you write — is stored so it can be shared with the people you share a group with, and so it survives losing your phone.',
      'Optional things you choose to add: receipt images and expense photos, a payment handle such as a UPI ID — or, in some countries, a bank account number or IBAN — so a settlement can be handed to a payment app, and your voice. How voice and photos are handled is set out under Voice and AI below.',
      'Location. Once you have allowed location access, a new expense is stamped with where you are — the coordinates and a place name — when you open the form, so you can remember where you spent. You can move or remove the pin on each expense before saving, and you can withdraw the permission in your phone’s settings at any time. Location is never read in the background.',
      'Contacts. When you tap to pick someone from your contacts, the app reads your address book on the phone to show and match names. Only the person you tap — their name and, if you choose one, their phone number or email — is sent to us and stored in the group. The rest of your contacts never leave the phone.',
      'Business workspaces. If you use a business space, the records the business keeps are stored with it: the people in it and their roles, attendance, leave, wages and pay runs, joined dates, vendors and clients (including contact details and notes you type), projects, tasks, tickets, documents, files and receipts. Employees see their own entries, managers see their team\u2019s, and the owner sees the whole business. A business owner can turn on two-step verification, where available, so that everyone in that business confirms a code from an authenticator app before its data opens; the secret behind that code is stored encrypted. The business owner decides what goes into the business, and is responsible for having the right to record it about the people concerned.',
      'Your private Personal tab (transactions, repeating bills, loans and budgets) is not shared with your groups. It is saved to your account so it survives a lost phone, and only you can read it, but it is not end-to-end encrypted: our servers can process it to run the app. Rentals, vehicles, kids\u2019 records, loans, investments and goals kept in a Family space are different: they are end-to-end encrypted between the members\u2019 phones, and our servers hold only the encrypted message until the other phone collects it (or 30 days), plus who sent it to whom, when and its size.',
      'Your subscription status, which we receive from Google Play or the App Store through RevenueCat. We never see your card or bank details.',
      'Referral and device records: if you invite or are invited, we keep which code was used and the credits earned; and we keep a list of the phones signed in to your account (a random device ID, model and last-active time, shown for about the last three months) so you can sign them out.',
      'Notifications. Push notifications are sent through Google Firebase Cloud Messaging (Android) and Apple\u2019s push service (iOS), by way of Expo. Expense notifications can show the amount and who added it on your lock screen, except in couple and home spaces, where they are generic. You can turn each kind off.',
      'Technical data we cannot avoid: the device model, operating system and app version, a random device ID for the list of your signed-in devices, a push notification token if you turn notifications on, crash reports, and a few app steps (an install, a sign-up started, onboarding finished, the plans screen opened, and which voice-assistant steps were used — never what was said). On Free we also count which ad placements were shown, so the daily limits can be applied. These steps are always on — they are not a setting — and are counted against a random install ID that is not your advertising ID and, once you have an account, against that account. The IP address on those steps is hashed and the hash is dropped within two days. If you arrived through a referral or campaign link, we also keep which link it was. On this website, campaign tags in a link (such as utm_source) are kept in your browser session to measure which campaigns bring visitors, and are passed on to the app link you click; they are not shared with advertisers. We also keep a first-party, cookieless count of page views and taps on the app-store buttons: the page path, the site you came from, any campaign tags, your country (from the network edge), a coarse device type (phone, tablet or computer) and the page language. It never stores your IP address, user agent, a cookie or any ID, so it cannot single you out, and it is skipped when your browser sends Do Not Track or Global Privacy Control. These counts are deleted after 400 days.',
    ],
  },
  {
    heading: 'What we do not do',
    body: [
      'We do not sell your data, and we do not share it with data brokers. We never share your expenses, groups or balances with advertisers. The advertising in the app is described under Advertising below; it is only on Free, and there are no tracking pixels.',
      'We do not read your SMS, contacts, camera roll, location or microphone in the background. Contacts are opened only when you tap to pick someone, and only the person you pick is sent to us. The microphone is used only after you tap or hold the mic button, and recording stops when you stop it or when a time limit is reached. Location is read only while the app is open, as described above. Where the app offers to read a payment SMS, it happens on your device, when you ask for it, and only for the message in front of you.',
      'We never take custody of your money. Waves works out who owes whom and hands the amount to your payment app; the payment itself happens between you and that provider.',
    ],
  },
  {
    heading: 'Advertising',
    body: [
      'On the Free plan, small ads marked "Ad" show on some screens: Home, your groups, a group\u2019s expense list, Activity, Timeline, Friends, Voice and Settings. A full-screen ad can appear after you save a group expense, at most a few times a day and not in your first days. You can also choose to watch a short rewarded video ad for credits, which pay for AI voice commands, receipt scans, exports and extra groups; without enough credits, Free accounts are asked to watch one before an export or an extra group. Ads are non-personalized and only on Free. Pro, and the 15-day Pro trial, see none. We never show ads on the settle-up screen or while you are entering an expense.',
      'Ads are served by Google AdMob and are non-personalized only. The AdMob software in the app can read your device\u2019s advertising ID, which Google uses to serve the ad and prevent fraud. We do not use it to personalize ads, we do not ask to track you across other companies\u2019 apps and websites, and we never share your expenses, groups or balances with advertisers.',
      'To serve an ad and prevent fraud, AdMob receives device and IP-level information, as described in Google\u2019s policy. In the European Economic Area, the United Kingdom and Switzerland, Google\u2019s consent form is shown first, and you can change your choice later.',
      'When you finish an ad, Google confirms it to our server so the reward can be credited; credits are only ever added by our server. To match the reward to you, we give Google an internal account ID with the ad request. It is not your name or email address.',
    ],
  },
  {
    heading: 'Voice and AI',
    body: [
      'AI is used in four places: advanced voice, receipt scanning, bank statement import and, on Pro, asking questions about your spending. In each one the AI only proposes or phrases. Receipt and statement results are shown for you to check before anything is added. Voice can save an expense by itself, after a few seconds with an Undo, when it is confident; otherwise it asks you to check first. You can edit or delete anything later. AI can be wrong, so check the amounts, names and dates.',
      'Voice. Without advanced voice, your phone writes down what you say with its own speech recognition, which on some phones uses the phone maker\u2019s speech service. When advanced voice is on, and only after you agree to it in the app, the sound is streamed to our server and on to Deepgram to be turned into text, from when you start recording until you stop or the time limit is reached, along with the names of your groups and their members so they are spelt right. We do not store the recording, and Deepgram is told not to use it for training. A short code made from your account ID by a one-way hash (it cannot be turned back into your account) is sent with the live stream so your monthly usage can be counted; your account ID, email and phone number are not sent. If you use the watch app, the short clip you record on the watch is sent the same way while the voice assistant is enabled for your account. The text, along with the names of your groups and their members and the balances in them, is then sent to a language model (currently Google Gemini or Anthropic Claude) to work out the expense. It normally goes through OpenRouter, which is told to route it only to providers that do not store it or train on it. If OpenRouter is unavailable, it can instead go directly to Google (Gemini), DeepSeek or Anthropic under their own API terms; those direct calls carry no no-storage setting of their own. You can switch advanced voice off in Settings at any time, and voice then stays on the phone.',
      'Receipt scanning. A receipt you scan is uploaded to our object storage and read by an AI model through OpenRouter, under the same no-storage, no-training routing rule. The photo stays in our storage, attached to the expense, until you delete it, and we keep the lines it found against a fingerprint of the photo, so the same photo is not read twice.',
      'Bank statements (Pro). When you choose to import a bank statement, the file is opened on your phone. A PDF password stays on the phone and is never sent, stored or logged. For a statement whose text can be read on the phone, account and card numbers are masked to their last four digits and the header block (your name and address) is dropped before anything is sent. A scanned or image-only statement cannot be masked that way: its page images are sent as they are. The pages go to our AI provider, OpenRouter, which is told to route them only to model providers that do not store them or train on them, to read the transactions. We keep none of it: not the file, not the pages, not the result \u2014 only a record that an import happened. Bank messages (SMS) are different and stay on your phone: they are never sent from it.',
      'When an import fails (optional). If a bank statement or group file will not import, you can tap “Send this file to help fix it” on the error; nothing is sent unless you do, and you are asked again for every failure. The file, the error, the app version, your device platform and your language are sent, with your account ID, to our own private storage (no AI reads it) so the Waves team can fix the reader. Before a CSV, OFX/QFX or group file leaves your phone, account, card and other long numbers are masked to their last four digits and email addresses and phone numbers are masked, and this is done again on our server; a spreadsheet is sent as its masked cells. A PDF or a photo cannot be masked on the phone and is sent as it is, which the button tells you. Only the Waves team can open it, through a link that lasts five minutes, and it is deleted 30 days after you send it, or when you delete your account.',
      'Ask about your spending (Pro). After you agree in the app, your question and a summary of your spending are sent through OpenRouter, under the same no-storage, no-training routing rule, to write the answer. The summary is aggregates, not your entries: totals of spending and income for the period and the one before, totals by category per month and how they changed, your top merchants by total (a short name taken from your note, with digits, emails and references removed, which can be a person’s name if a note or bank message named one), and your repeating payments. Individual entries, full notes, places and account numbers are not sent. If you open Ask inside a couple or family group, the same summary is built from that shared group’s spending, which includes expenses other members added, data you can already see in that group. The spending summary is not stored.',
      'Improving Ask. While “Help improve Ask” is on under Privacy in Settings, the questions you ask in Ask and the answers it gives are kept with amounts, names, groups and shops removed on your phone before they are sent, are not linked to your account, are used only to improve the answers, and are deleted after 12 months; you can turn it off there at any time.',
      'We keep a count of how many voice commands and scans you have used this month, so the monthly limits can be applied. We keep no text of what you said or scanned for that.',
    ],
  },
  {
    heading: 'AI assistants you connect',
    body: [
      'You can connect an AI assistant that you choose, such as ChatGPT, Claude, Grok, Perplexity or Gemini, so it can work with your Waves. Connecting is always your decision: you sign in to Waves on a consent screen that names the assistant and says what it will be able to do, and you can disconnect it at any time under Connected apps in Settings, which cuts off its access straight away. Waves has not verified the assistants; the screen says so.',
      'What it can reach. The assistant acts as you, through the same rules as the app, and can reach exactly what you can and nothing else: your groups, members, expenses, balances and settlements, and the people you split with. It can add, edit and delete expenses, create groups, add people, get an invite link and record a settlement. If you pick a business on the consent screen, it can also work in that one business (for example attendance, entries, clients and tasks), and the business owner can switch that off. It never moves money: a settlement is only recorded, and paying stays something you do yourself in your payment app.',
      'What stays in our hands. Each connection has a request limit; a view-only switch that you can turn on per assistant under Connected apps, so it can only look; and caps on what it may write for each currency, per expense and per day. We keep a log of every write an assistant makes in your name (which assistant, what it did, the group, the amount and currency, and when), which you can see in the app, and we keep your view-only choice for each assistant. We do not see your conversation with the assistant. The log is kept while your account exists and goes when you delete it.',
      'What leaves Waves. Whatever the assistant reads from your Waves is received by that assistant\u2019s provider, so it is handled under that provider\u2019s own privacy policy and terms, not this one, and we cannot control or recall it. Connect only assistants you trust with that information, and use view-only if you only want it to look. Some assistants show interactive cards (balances, a settle-up plan, an expense to confirm) inside the chat. These cards show data the assistant already has, make no network requests of their own and move no money.',
    ],
  },
  {
    heading: 'Apple Watch, widgets and your lock screen',
    body: [
      'Apple Watch app. The watch shows your recent entries (the note, the group name, the amount and how long ago) and lets you add an expense with the digital crown or by voice. This goes between your watch and your phone over Apple\u2019s own link, not through our servers; the phone does the work and sends the result back. A short voice clip recorded on the watch is sent to the phone, which deletes it once it has been handled, and it is handled like any other voice command (see Voice and AI above). The recent list stays on the watch to be shown until it is refreshed or you remove the app.',
      'Widgets. The home-screen Speak widget on iPhone and Android is a shortcut: tap it and speak an expense. It holds no ledger data: no names, amounts or balances. The iOS scan control on the lock screen or in Control Center opens the app, and from the lock screen iOS asks you to unlock first.',
    ],
  },
  {
    heading: 'Where it is stored',
    body: [
      'The copy on your phone is encrypted at rest. The key lives in the device keystore, never leaves it and is destroyed when you sign out, which makes the local copy unreadable.',
      'The server copy lives in a managed Postgres database with row-level security, so a request can only ever reach rows belonging to a group you are in (or, for your Personal tab, to you). Data is encrypted in transit, and encrypted at rest by our hosting providers. This is not end-to-end encryption, except for the Family records listed above: our servers can process synced data to run the app.',
      'Receipt and expense photos, proofs of payment, group covers, profile photos and trip photos are stored in our object storage (Cloudflare R2) and fetched through short-lived signed links. Your private Personal tab is saved to your account as described above. If you also turn on backup, an encrypted copy of it, and of those Family records, goes to your own iCloud on iPhone or a private app folder in your own Google Drive. For Google Drive we read only your Google account’s email and name to connect it. No other cloud drive is supported.',
    ],
  },
  {
    heading: 'Who processes it for us',
    body: [
      'We use a small number of providers, each for one job: Supabase for the managed database, sign-in and server functions; Cloudflare R2 for object storage of images and receipts; Resend for email (invitations, settlement receipts, sign-in codes and digests); Google Firebase and Twilio for phone verification, to send sign-in codes by SMS or WhatsApp, and Firebase App Check to confirm a request comes from the real app; Google and Apple for sign-in; Expo for push notifications and app updates, delivered through Google Firebase Cloud Messaging and Apple\u2019s push service; RevenueCat, Google Play and the Apple App Store for subscriptions; Sentry for crash reports and performance traces, with your account ID attached and personal details scrubbed; Google AdMob for the ads on Free; Google Maps, Apple Maps and OpenStreetMap for the map behind a place on an expense; Google Drive, only if you turn on backup; Vercel, which hosts this website and the web app and processes standard web request logs, and also runs Vercel Web Analytics on this website, which counts page views in aggregate without cookies, builds no personal profile and does not track you across other sites; and the AI assistants you choose to connect, described next. The AI providers — Deepgram, OpenRouter and the model providers behind it — are named under Voice and AI above.',
      'Optional session recordings. If you turn on the session-replay switch under Privacy in Settings, Microsoft Clarity records how you use the app screens to help us fix problems. It is off unless you turn it on, and with it on, voice commands the phone could not understand are also sent to us as text so we can improve them.',
      'These providers process data on our instructions and are not permitted to use it for their own purposes, except that Google AdMob acts as described under Advertising, and Microsoft Clarity acts under its own terms when you turn session replay on.',
      'Exchange rates for bills in a foreign currency come from public rate services: the European Central Bank reference rates (through Frankfurter), the open-source currency-api, and ExchangeRate-API (Rates By Exchange Rate API, exchangerate-api.com). A rate lookup is made by our server and sends only the two currency codes and, for a past bill, its date — never your name, your amounts or anything else about you or your groups. We keep the rates we fetch, by day, so the same lookup does not have to be made again.',
    ],
  },
  {
    heading: 'How long we keep it',
    body: [
      'Ledger data is kept while your account exists, because the other people in a group depend on it being there. Deleting your account removes your rows and your sign-in identity. What you added inside a shared group stays rather than being deleted, so the group balance does not silently change for everyone else: the expenses and settlements, the notes and comments on them, and the images you added — receipts, proofs of payment, trip photos — are kept as they are, with your name detached from them. Notifications and activity entries already delivered to other people can still carry the name you had when they were written, and if you give a reason when you delete, that text is kept with the link back to you removed. Nothing is retained for advertising, and nothing is retained because a law obliges us to. A group you delete is permanently erased about 30 days later, with its expenses, settlements, activity and files; business groups are not erased automatically, because they hold business records. Assistant write logs and settings go with your account.',
      'App-step counts are kept as long as they are useful for measuring the app, and are not tied to what you spent; when you delete your account they are detached from it. Ask questions kept to improve Ask (with amounts and names removed, not linked to your account) are deleted after 12 months. Crash reports are kept for 90 days. Email delivery logs are kept for as long as the provider retains them, and no longer than a year.',
    ],
  },
  {
    heading: 'Your choices',
    body: [
      'You can export your data at any time from inside the app, delete your account from inside the app, turn notification categories on and off individually, and unsubscribe from any email with one click. Under Privacy in Settings you can also switch off advanced voice, session replay and “Help improve Ask”, and change the ad privacy choices where they apply. Location, contacts, camera and microphone access can each be withdrawn in your phone’s settings. A cancelled or deleted account does not cancel a store subscription; do that in Google Play or the App Store (see the refund page).',
      'If you are in a jurisdiction with a statutory right to access, correction, portability or erasure, those requests are honoured — write to us and we will action them.',
      'Your rights by region. In the European Economic Area and the United Kingdom (GDPR and UK GDPR) you can ask for access, correction, erasure, restriction, portability and to object, and you can complain to your data protection authority. In India (Digital Personal Data Protection Act, 2023) you can ask for access, correction and erasure, name someone to act for you, and use our grievance contact below. In the United Arab Emirates (PDPL) and Australia (Privacy Act 1988 and the Australian Privacy Principles) you can ask for access and correction, and complain to the regulator (in Australia, the OAIC). In California (CCPA/CPRA) you can ask to know, delete and correct your personal information; we do not sell it, and we do not share it for cross-context behavioural advertising. We will not treat you differently for using these rights. Write to ' +
        site.supportEmail +
        ' to use any of them; we will reply within the time your law sets. We may need to confirm it is you first.',
      'Where you are a member of a business or group, the owner or the other members may also see the records you added there, as set out above; ask them first for anything they control.',
    ],
  },
  {
    heading: 'Where your data is processed',
    body: [
      'Our providers run servers in several countries, so your data can be processed outside the country you live in, including outside India, the EEA and the UK. Where the law requires a safeguard for that, we rely on the one it provides, such as standard contractual clauses in the provider\u2019s terms.',
    ],
  },
  {
    heading: 'Children',
    body: [
      'Waves is for people aged 18 and over, and we do not knowingly collect data from anyone younger. If you believe someone under 18 has created an account, write to us and we will remove it.',
    ],
  },
  {
    heading: 'Governing law',
    body: [
      'This policy is governed by the laws of India, and the courts at Bengaluru, Karnataka have jurisdiction, as set out in the Terms.',
    ],
  },
  {
    heading: 'Changes',
    body: [
      'If this policy changes materially we will say so in the app before the change takes effect, not only by editing this page.',
    ],
  },
];

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getDictionary(locale);

  return (
    <LegalPage
      locale={locale}
      path="/privacy"
      t={t.legal}
      title={t.legal.privacyTitle}
      updated={UPDATED}
      intro={`${site.name} is an expense ledger. It only works if it holds a record of what people spent, so this page says plainly what is held, where it sits, who else touches it and how to get rid of it.`}
      sections={sections}
    />
  );
}
