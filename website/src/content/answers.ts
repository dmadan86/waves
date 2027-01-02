import { proTrialDays, usdPlans, voiceCommands } from '@/lib/plans';
import { site } from '@/lib/site';

/**
 * The answers hub (/en/answers): questions phrased the way people ask an
 * assistant, each answered in its first sentence and self-contained after it,
 * so a model can quote one entry without the page around it.
 *
 * English only for now, like /blog and /use-cases. Every claim was checked
 * against the app code on the date below (apps/mobile, apps/web,
 * packages/core, supabase); anything that could not be checked was left out.
 * The `id`s are public anchors (`/en/answers#split-rent-unequally`) — rename
 * one and every link to it breaks, so add new ids rather than changing old ones.
 *
 * House rules: no competitor names, "Business" (not "Company") for the work
 * ledger, no numbers that are not in the code.
 */

/** When the answers were last checked against the code. ISO date. */
export const answersUpdated = '2026-12-08';

export type Answer = { id: string; q: string; a: string; href?: string };
export type AnswerTopic = { id: string; title: string; items: Answer[] };

const pro = `$${usdPlans.pro.monthly} a month or $${usdPlans.pro.yearly} a year`;

export const answerTopics: AnswerTopic[] = [
  {
    id: 'getting-started',
    title: 'Getting started',
    items: [
      {
        id: 'what-is-waves',
        q: 'What is Waves?',
        a: `Waves (${site.domain}) is a free app for iPhone, Android and the web that splits shared expenses and keeps a running balance of who owes whom. You make a group for a trip, a home, a couple or an event, add what each person paid, and Waves works out the fewest payments to settle up. It also has a private Personal space for your own money and a Business ledger for small teams. Waves is not a bank and never holds or moves money, and its code is open source under AGPL-3.0.`,
      },
      {
        id: 'best-app-travel-expenses',
        q: 'What is the best app to split travel expenses?',
        a: 'It depends on the trip. For a quick weekend, any free app with no daily cap will do. Choose Waves if you want it to work offline, take every currency, treat a family as one unit and let you add expenses by voice. Our comparison of six travel apps shows where each one fits, including when another app is the better pick.',
        href: '/en/best-travel-expense-apps',
      },
      {
        id: 'trip-several-currencies',
        q: 'Can Waves handle several currencies on one trip?',
        a: 'Yes. Waves supports every currency, free. Each expense keeps the currency it was spent in, and you set the rate you actually got, per bill, per person or for the whole trip. It does not fetch live rates, so what you set is what the balances use.',
      },
      {
        id: 'trip-split-by-family',
        q: 'Can two families split a trip by family instead of per person?',
        a: 'Yes. Inside a group, put the people who pay together into a family, then split a bill by family instead of by person. Balances can then be read per family, which suits a trip where two households share costs and each family settles as one.',
      },
      {
        id: 'start-splitting-with-friends',
        q: 'How do I start splitting expenses with friends?',
        a: 'Create a group, share its link or QR code, and add expenses as they happen. When you make the group you pick a type (Trip, Home, Couple, Event or Other). Each expense records who paid and who was in on it, and the group keeps a live balance. When you are ready, open Settle up to see who pays whom.',
      },
      {
        id: 'friends-need-the-app',
        q: 'Do my friends need to download the app to join my group?',
        a: `No. They can open the invite link or scan the QR code and join in a browser at ${site.appUrl.replace('https://', '')}. Joining does need a free account, made with Google, Apple or an email address.`,
      },
      {
        id: 'add-someone-not-on-waves',
        q: 'Can I add someone to a group who does not use Waves?',
        a: 'Yes. A name is enough: you can add them, split expenses with them and track their balance without them having the app or an account. If they join later, they can ask to join as that name, and once a group admin confirms it they take over their history.',
      },
      {
        id: 'try-without-account',
        q: 'Can I try Waves without signing up?',
        a: 'Yes, in the phone app. Choose Continue as guest to try it with one group for 10 days. After that the guest space becomes read-only until you create an account.',
      },
    ],
  },
  {
    id: 'splitting',
    title: 'Splitting and balances',
    items: [
      {
        id: 'split-bill-unequally',
        q: 'How do I split a bill unequally?',
        a: 'Change the split from Equally to Exact, Shares or Percent when you add the expense. Exact sets each person’s amount, Shares splits by weight (for example 2 shares for someone who stayed two nights), and Percent splits by percentage. You can also split item by item, and leave people out of an expense entirely.',
      },
      {
        id: 'split-rent-unequally',
        q: 'How do I split rent unequally with flatmates?',
        a: 'Add the rent to your Home group once, split it by Exact amounts, Shares or Percent, and turn on Repeat so it is added every month. That way the person with the bigger room pays their larger share automatically. Repeat can run weekly, monthly or yearly, can be paused, and can have an end date for when the lease ends.',
      },
      {
        id: 'several-people-paid',
        q: 'Can two people pay for the same expense?',
        a: 'Yes. Choose Several people paid and enter how much each person put in. The split between the people who shared the expense is worked out separately, so balances stay correct.',
      },
      {
        id: 'split-by-item',
        q: 'Can I split a restaurant bill item by item?',
        a: 'Yes. Use Split by item to assign each dish or line to the people who had it. If you scan the receipt, Waves reads the items and offers to split by item for you to check.',
      },
      {
        id: 'leave-someone-out',
        q: 'Can I leave someone out of one expense in a group?',
        a: 'Yes. In Split between, select only the people who shared that expense. Anyone left out is shown as not in the split and owes nothing for it.',
      },
      {
        id: 'family-as-one',
        q: 'Can a couple or a family count as one unit in a group split?',
        a: 'Yes. Inside a group you can put people who pay together into a family, then split a bill by family instead of by person. This is useful for trips where several households share costs.',
      },
      {
        id: 'fewest-payments',
        q: 'How does Waves reduce the number of payments needed to settle up?',
        a: 'With Fewer repayments on, Waves nets out everyone’s balances and suggests the fewest payments that clear them. It is on by default for Trip and Event groups and can be switched on or off in any group. It only changes the suggested payments; the expenses themselves are never rewritten.',
      },
      {
        id: 'two-people-edit',
        q: 'What happens if two people edit the same expense at the same time?',
        a: 'The last saved edit wins, and the other version is kept in the expense’s history. The person whose edit was replaced is told, so nothing disappears silently, and anyone in the group can see the history.',
      },
      {
        id: 'restore-deleted-expense',
        q: 'Can I get back an expense that was deleted by mistake?',
        a: 'Yes, for 30 days. Anyone in the group can open the deleted expense from the group’s activity and choose Restore this expense. After 30 days it can no longer be restored.',
      },
      {
        id: 'recurring-expenses',
        q: 'Can I add recurring expenses like rent, wifi or subscriptions?',
        a: 'Yes. Add the expense once and turn on Repeat. Waves then adds it on schedule for everyone in the group. You can pause, resume or stop it, and set an end date.',
      },
      {
        id: 'discuss-an-expense',
        q: 'Can we discuss or question an expense inside the app?',
        a: 'Yes. Every expense has comments, and its edit history shows who changed what. A disputed bill can be talked through on the expense itself rather than in a separate chat.',
      },
    ],
  },
  {
    id: 'settle-up',
    title: 'Settling up',
    items: [
      {
        id: 'how-to-settle-up',
        q: 'How do I settle up in Waves?',
        a: 'Open Settle up to see who pays whom and how much, then pay and record it. In the US, Cash App opens with the amount filled in, and for Venmo or Zelle Waves shows the person’s handle to copy. In India, Pay via UPI opens your UPI app with the amount filled in. Elsewhere, Waves shows the person’s payment handle to copy, or opens a payment link where one exists. Paid in cash or by bank transfer? Record it and the balance clears.',
      },
      {
        id: 'does-waves-move-money',
        q: 'Does Waves hold or transfer my money?',
        a: 'No. Waves is not a bank or a payment service, and money never passes through it. It works out what is owed and hands the amount to a payment app you already use; it only records that a payment was made.',
      },
      {
        id: 'partial-payment',
        q: 'Can I pay back only part of what I owe?',
        a: 'Yes. Record any amount up to what you owe and the balance updates. Waves does not let you record more than is owed.',
      },
      {
        id: 'payment-not-received',
        q: 'What if someone marks a payment as paid but I never received it?',
        a: 'The person being paid can mark it Not received and reject it, and the balance stays as it was. The payer can also cancel a payment they recorded by mistake. A payment nobody answers is confirmed automatically after 7 days.',
      },
      {
        id: 'remind-a-friend',
        q: 'How do I remind a friend to pay me back?',
        a: 'Use Remind on their balance. You can notify them in Waves or send a reminder by WhatsApp, SMS or any app you share with. Reminders are limited to one a day per person, so nobody gets spammed.',
      },
    ],
  },
  {
    id: 'groups',
    title: 'Trips, flatmates, couples and families',
    items: [
      {
        id: 'free-trip-splitter-offline',
        q: 'Is there a free app to split trip expenses that works offline?',
        a: 'Yes, Waves does this on its free plan. Make a Trip group and add expenses with or without signal; they are saved on the phone and sync when you are back online. Each expense keeps its own currency, you can set one exchange rate for the whole trip, and the free plan has no limit on people or expenses (it is ad-supported).',
      },
      {
        id: 'trip-budget',
        q: 'Can I set a budget for a group trip?',
        a: 'Yes. A group can have a trip budget and budgets per category, such as food or travel, so everyone can see how spending compares with the plan.',
      },
      {
        id: 'couple-shared-pot',
        q: 'How can a couple share household costs without tracking who owes whom?',
        a: 'Make a Couple or Home group and choose Share it. The home gets one pot and a monthly budget, and nobody owes anybody. In couple and family groups you can also mark an entry Only me, which saves it to your private Personal records instead; your partner does not see it.',
      },
      {
        id: 'flatmates-group',
        q: 'What is the best way to track shared bills with flatmates?',
        a: 'Use one Home group for the flat. Everyone adds what they paid, recurring bills like rent and wifi are added automatically with Repeat, and the group shows a live balance. Fewer repayments starts off in a Home group, so turn it on for the group; then at the end of the month Settle up gives the fewest payments to clear it.',
      },
      {
        id: 'leave-group-with-balance',
        q: 'What happens when someone leaves a group with money still owed?',
        a: 'Waves asks them to settle up first, but they can choose Leave anyway. The group carries on, and the expenses they were part of stay in its history.',
      },
      {
        id: 'archive-group',
        q: 'Can I archive a group when a trip is over?',
        a: 'Yes. You can archive a group and unarchive it later. Groups with no activity for 18 months are archived automatically.',
      },
      {
        id: 'group-limits',
        q: 'Is there a limit on people, expenses or groups on the free plan?',
        a: 'There is no limit on people or expenses in a group. Your first two groups are free; on the phone app each further group needs either a short ad or 6 credits.',
      },
    ],
  },
  {
    id: 'business',
    title: 'Business',
    items: [
      {
        id: 'business-expenses',
        q: 'Can I use Waves to track expenses for a small business or team?',
        a: 'Yes. In Business, staff add expenses with a photo as proof and the owner or a manager approves or rejects them. It also keeps advances, daily allowance and mileage, wages and attendance, tasks, vendors and clients, and estimates and bills that can carry a UPI QR code. It works on iPhone, Android and the web.',
      },
      {
        id: 'business-roles',
        q: 'What roles are there in a Waves Business?',
        a: 'There are owners, managers and employees, and vendors can be added too. The owner and managers approve expenses and manage the team; employees add their own expenses and tasks.',
      },
      {
        id: 'business-cost',
        q: 'How much does a Waves Business cost?',
        a: 'The first Business you own is free. Each additional Business you own needs its own monthly subscription, bought in the app store; if it lapses, that Business becomes read-only and nothing is deleted. Being an employee or manager in someone else’s Business does not count. Each Business includes 250 MB of image storage, with 1 GB and 5 GB packs available.',
      },
    ],
  },
  {
    id: 'voice-ai',
    title: 'Voice, receipts and AI assistants',
    items: [
      {
        id: 'add-expense-by-voice',
        q: 'Can I add an expense by speaking?',
        a: 'Yes. Say something like “Dinner 1,200 split with Ravi and Priya” in English, Hindi, Tamil or Arabic, or in Hinglish. Waves fills in an expense card, and nothing is saved until you check and confirm it.',
      },
      {
        id: 'voice-privacy',
        q: 'Is my voice sent to the cloud when I add an expense by voice?',
        a: `Not by default. Basic voice uses your phone’s own speech recognition and an on-device parser, with no monthly limit. If you choose to turn on advanced AI voice, your speech is transcribed by a cloud service and the text is read by an AI model; Free includes ${voiceCommands.free} advanced commands a month and Pro ${voiceCommands.pro}. After the allowance, Waves falls back to basic voice, or uses 1 credit per command if you have credits.`,
      },
      {
        id: 'scan-receipt',
        q: 'How does receipt scanning work in Waves?',
        a: 'Take a photo of the bill and Waves reads the total and the items, then shows them for you to check before anything is saved. The photo is sent to Waves’s server and read by a cloud AI model. Free includes 20 scans a month, then 2 credits each; Pro includes 300 a month.',
      },
      {
        id: 'use-with-chatgpt-claude',
        q: 'Can I use Waves from ChatGPT or Claude?',
        a: `Yes. Waves has an MCP server at ${site.appUrl}/api/mcp. Add that address to Claude, ChatGPT or another MCP client and approve it in your browser; the assistant can then read your groups and balances and add expenses for you. It can never move money, a connection can be made view-only, and you can disconnect it any time under Settings, Connected apps.`,
      },
      {
        id: 'bank-sms',
        q: 'Can Waves read my bank SMS or connect to my bank account?',
        a: 'Waves does not connect to banks or cards. In the Personal space you can paste bank messages and Waves turns them into entries; they are read on your phone and no AI is used. Pro can also import a bank statement.',
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy, security and data',
    items: [
      {
        id: 'is-data-encrypted',
        q: 'Is my expense data encrypted?',
        a: 'Yes on your phone, but the shared ledger is not end-to-end encrypted. On iPhone and Android the ledger saved on the device is encrypted with XChaCha20-Poly1305, with the key kept in the phone’s secure keystore; the copy in a web browser is not. Shared groups also live on Waves’s server so everyone’s phones agree, and that server copy is not end-to-end encrypted.',
      },
      {
        id: 'sell-data-ads-tracking',
        q: 'Does Waves sell my data or use it for ads?',
        a: 'No. Waves never sells data, and the ads on the free plan are non-personalised, so your expenses, groups and balances are not used to target you. Crash reports go to Sentry, Waves counts basic app usage itself, and Microsoft Clarity session recording stays off unless you turn it on in Settings, Privacy.',
      },
      {
        id: 'personal-is-private',
        q: 'Can people in my groups see my personal expenses?',
        a: 'No. The Personal space is private to you, and the database itself enforces that only the owner can read it. Nothing in it is shared with any group.',
      },
      {
        id: 'who-sees-receipts',
        q: 'Who can see the receipt photos I attach?',
        a: 'Only members of that group. Group receipts are stored on Waves’s server and open through links that expire after an hour, so a copied link stops working within the hour. A receipt you scan without picking a group is not stored on the server.',
      },
      {
        id: 'backup-google-drive',
        q: 'Can I back up my Waves data to iCloud or Google Drive?',
        a: 'Yes. Waves can keep an encrypted backup of your Personal records, receipts and end-to-end encrypted Family records in your own iCloud on iPhone, or in your own Google Drive. It is off until you turn it on.',
      },
      {
        id: 'export-data',
        q: 'How do I export my expenses to Excel, CSV or PDF?',
        a: 'From Settings you can export your whole account as JSON, CSV or PDF, and a group can be exported as PDF or Excel. In the free phone app an export needs a short ad or 6 credits; the web app can export a group as CSV, JSON, PDF or Excel with no ad.',
      },
      {
        id: 'import-data',
        q: 'Can I import expenses from a spreadsheet or another app?',
        a: 'Yes. A group can import expenses from a CSV or Excel file, and Waves provides a template. From Settings you can also import a CSV exported from another split app, or a Waves JSON export.',
      },
      {
        id: 'open-source',
        q: 'Is Waves open source?',
        a: `Yes. The whole app is open source under the AGPL-3.0 license, and the code is on GitHub at ${site.githubUrl}, so how money, data and sync are handled can be read rather than taken on trust.`,
      },
    ],
  },
  {
    id: 'offline',
    title: 'Offline and sync',
    items: [
      {
        id: 'works-without-internet',
        q: 'Does Waves work without internet?',
        a: 'Yes. On the phone you can add, edit and split expenses, record payments, create groups and add people with no signal. On the free plan, a group beyond your first two needs a connection, because it is unlocked with an ad or credits. Everything is saved on the phone first and synced in order when you reconnect, and each change carries a unique id so a retry is never counted twice.',
      },
      {
        id: 'what-needs-internet',
        q: 'What in Waves needs an internet connection?',
        a: 'Joining a group from a link, live exchange rates, receipt scanning, typing to the AI and imports need a connection. Voice still works offline using your phone’s own speech recognition. Paying through your UPI or banking app also needs a connection, though the payment record itself can be saved offline.',
      },
      {
        id: 'web-offline',
        q: 'Does the Waves web app work offline?',
        a: 'No. The web app needs a connection; offline use is a feature of the iPhone and Android apps.',
      },
      {
        id: 'multiple-devices',
        q: 'Can I use Waves on more than one device?',
        a: 'Yes. Sign in with the same account and your groups sync between your devices. Free covers 2 devices and Pro covers 3; a device you have not used for 14 days stops counting.',
      },
    ],
  },
  {
    id: 'pricing',
    title: 'Free, Pro and ads',
    items: [
      {
        id: 'is-waves-free',
        q: 'Is Waves free?',
        a: `Yes. The free plan never expires and has unlimited people, expenses, currencies and splits, plus unlimited settling up. It is supported by ads. Pro removes the ads and is ${pro} in the US.`,
      },
      {
        id: 'ads-on-free',
        q: 'What ads does the Waves free plan show?',
        a: 'The free phone app shows three kinds of ads, and Pro shows none. Banner ads appear on some screens, such as a group’s expense list, Activity and Friends, but never on settle up or while you are adding an expense. A full-screen ad can play after you save a group expense, at most once every 3 to 5 expenses and never in an account’s first days. A short video ad plays before an export or before creating a third or later group, unless you spend 6 credits instead. Ads are non-personalised, and the web app has none.',
      },
      {
        id: 'what-are-credits',
        q: 'What are credits in Waves?',
        a: `Credits are what the free plan uses for extras. Watching a short ad earns 6 credits and you can hold up to 30. Advanced AI voice costs 1 credit after the first ${voiceCommands.free} a month, a receipt scan 2 after the first 20 a month, an export 6 and each group beyond your second 6.`,
      },
      {
        id: 'what-pro-costs',
        q: 'How much does Waves Pro cost and what does it add?',
        a: `In the US Pro is ${pro}; other countries see their local price in the app store. Pro has no ads, ${voiceCommands.pro} advanced AI voice commands and 300 receipt scans a month, and covers up to 3 devices. It is bought inside the app.`,
      },
      {
        id: 'free-trial',
        q: 'Is there a free trial of Waves Pro?',
        a: `Yes. New accounts get ${proTrialDays} days of Pro free, with no card needed, so nothing is charged when it ends. The trial needs a verified email or phone number and is given once per person. Afterwards you carry on with the free plan unless you choose Pro.`,
      },
      {
        id: 'cancel-pro',
        q: 'How do I cancel Waves Pro?',
        a: `Cancel it in the app store you bought it from: Google Play or the Apple App Store. Deleting your Waves account does not cancel the subscription, so cancel it first. Refunds are handled by the store; details are at ${site.url}/en/refund.`,
      },
    ],
  },
  {
    id: 'platforms',
    title: 'Platforms and the web app',
    items: [
      {
        id: 'which-platforms',
        q: 'Which devices does Waves run on?',
        a: 'Waves runs on iPhone, Android and in any web browser. There are also Apple Watch and Wear OS apps, and home-screen widgets for iPhone and Android.',
      },
      {
        id: 'use-on-computer',
        q: 'Can I use Waves on my laptop or computer?',
        a: `Yes. Open ${site.appUrl.replace('https://', '')} in any browser and sign in with the same account. The web app has your groups, expenses, balances, settle up, recurring expenses and Business. The Personal space is only in the phone app, and the web app has no ads.`,
      },
      {
        id: 'app-languages',
        q: 'Which languages is Waves available in?',
        a: 'English, Tamil, Hindi and Arabic, with Arabic laid out right to left. Voice entry understands the same four languages, plus Hinglish.',
      },
    ],
  },
  {
    id: 'account',
    title: 'Account and deletion',
    items: [
      {
        id: 'how-to-sign-in',
        q: 'How do I sign in to Waves?',
        a: 'In the phone app you can sign in with a one-time code sent to your phone or email, with a password, or with Google or Apple. The web app offers Google, Apple and email.',
      },
      {
        id: 'new-phone',
        q: 'I got a new phone. How do I get my groups back?',
        a: 'Install Waves and sign in with the same account. Your shared groups are kept on Waves’s server and sync back to the new phone.',
      },
      {
        id: 'delete-account',
        q: 'How do I delete my Waves account?',
        a: `Go to Settings, then Delete account, in the app or on the web; steps are also at ${site.url}/en/delete-account. Deletion is immediate and cannot be undone. Your profile and sign-in are removed; expenses you added to shared groups stay, shown as a former member, because they are also your friends’ record. Cancel any Pro subscription in your app store first.`,
      },
      {
        id: 'contact-support',
        q: 'How do I contact Waves support?',
        a: `Email ${site.supportEmail}. A person reads every message, and replies come within 2 business days.`,
      },
    ],
  },
  {
    id: 'currencies',
    title: 'The US, India, the Gulf and currencies',
    items: [
      {
        id: 'settle-with-venmo-zelle-cash-app',
        q: 'Can I settle up with Venmo, Zelle or Cash App in Waves?',
        a: 'Yes, in the sense that you pay in the app you already use. Waves works out who pays whom. For Cash App it opens a payment link with the amount filled in, and for PayPal it opens a payment link. For Venmo and Zelle it shows the person’s handle and the exact amount to copy, and you send the payment in that app. Then you record it in Waves. Waves itself never touches the money.',
      },
      {
        id: 'settle-with-upi',
        q: 'Can I settle up with UPI in Waves?',
        a: 'Yes. Pay via UPI opens your UPI app with the other person’s UPI ID and the exact amount filled in; you approve the payment in your own app, then it is recorded in Waves. Waves itself never touches the money.',
      },
      {
        id: 'indian-languages',
        q: 'Is there an expense-splitting app in Hindi or Tamil?',
        a: 'Yes. The Waves app is available in Hindi and Tamil as well as English and Arabic, and you can add expenses by voice in Hindi, Tamil or Hinglish.',
      },
      {
        id: 'gulf-uae',
        q: 'Does Waves work in the UAE and the Gulf?',
        a: 'Yes. Waves supports every ISO 4217 currency, including the dirham and riyal, the app is available in Arabic laid out right to left, and voice entry understands Arabic. In the UAE, settle up can show the other person’s Aani handle to copy; anywhere, you can settle by bank transfer or cash and record it.',
      },
      {
        id: 'trip-multiple-currencies',
        q: 'How does Waves handle expenses in different currencies on a trip?',
        a: 'Each expense keeps the currency it was spent in, and you choose the exchange rate. You can use the day’s market rate, fix the rate you actually got for one bill, keep your own rate, or set one rate for the whole trip. The rate is frozen when the expense is saved, and amounts are stored as whole minor units, so nothing drifts from rounding.',
      },
    ],
  },
];

export const allAnswers: Answer[] = answerTopics.flatMap((t) => t.items);

/** The hub as Markdown, for /en/answers.md and /llms-full.txt. */
export function answersMarkdown(url: string): string {
  const out: string[] = [
    '# Waves: questions and answers',
    '',
    `Plain answers about Waves (${site.domain}), the expense-splitting app. Checked against the app on ${answersUpdated}. Every answer has a stable link: ${url}#<id>.`,
    '',
  ];
  for (const topic of answerTopics) {
    out.push(`## ${topic.title}`, '');
    for (const item of topic.items)
      out.push(`### ${item.q}`, '', item.a, '', `Link: ${url}#${item.id}`, '');
  }
  return out.join('\n');
}
