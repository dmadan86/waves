import type { Post } from './types';

export const post: Post = {
  slug: 'why-people-choose-waves',
  title: 'Why Waves is the expense tracker people stick with',
  seoTitle: 'Why people stick with Waves expense tracker',
  description:
    'Eight checkable reasons to try Waves, from voice entry and offline use to no daily cap on Free, plus an honest list of who it is not for yet.',
  date: '2026-12-19',
  updated: '2026-12-19',
  author: 'The Waves team',
  tags: ['waves', 'expense-tracking', 'comparison'],
  takeaways: [
    'Waves is built so that adding an expense takes seconds: say it, scan the receipt, or type it, even with no signal.',
    'People, expenses, currencies, splits and settling up are unlimited on the Free plan, and there is no daily cap on new expenses.',
    'It covers your own money, shared groups, households and small teams in one app, and the whole app is open source.',
    'It is newer and smaller than the big names and has no bank feed, so check the last section before you move.',
  ],
  faq: [
    {
      q: 'Is Waves free?',
      a: 'Yes. People, expenses, currencies, splits, offline use and settling up are unlimited on the free plan, and your first two groups are free. A few things cost credits, which you earn by watching a short ad. New accounts also get 15 days of Pro free, with no card needed.',
    },
    {
      q: 'Does Waves work offline?',
      a: 'Yes. Waves writes every expense to your phone first, so adding, editing and splitting keep working with no signal. When you reconnect it syncs in the background and reconciles anything that changed while you were away.',
    },
    {
      q: 'Can I use Waves with my family?',
      a: 'Yes. Make a Family space and choose Share it. The home has one pot, a monthly budget, upcoming bills and income, and nobody owes anybody. Entries marked Only me stay private to the person who added them.',
    },
    {
      q: 'How is Waves different from Splitwise?',
      a: 'Waves keeps people, expenses and currencies unlimited on Free, so there is no daily cap on new expenses. It also adds voice entry, offline-first use and payment hand-off. Splitwise is more widely used, has a longer track record and supports more app languages. The Waves vs Splitwise comparison page lists both sides.',
    },
    {
      q: 'Is my data private?',
      a: 'Waves never sells your data. The ledger on your device is encrypted at rest, and receipt photos in Personal stay on your device unless you back them up to your own cloud storage. The whole app is open source under the AGPL-3.0 license, so anyone can read how money, data and sync are handled.',
    },
  ],
  body: [
    'There is no shortage of expense apps, and most of them are fine for the first week. The test is whether you are still using one in the third month. Habits survive when the app gets out of the way: adding an expense is quick, the free plan does not stop you mid-month, and it works where you actually are.',
    'We make Waves, so we are not neutral, and we will not call it the best in the world. What we can do is list what it does that you can check for yourself, and be straight about what it does not do. Here are eight reasons people keep using it, and who it is not for yet.',

    { h: '1. You can say an expense instead of typing it' },
    'Say "Dinner 90, split with everyone" and Waves turns it into an expense for you to confirm. The same works from Apple Watch and Wear OS: say an expense or dial the amount, and it goes to your phone for review. Free includes 10 AI voice commands a month, and each one after that costs 1 credit. Pro includes 100 a month.',

    { h: '2. You can scan a receipt and check it before it is saved' },
    'Take a photo of the bill and Waves reads it. You look over the details before anything is saved, so a misread total never goes in unseen. Free includes 20 scans a month, then 2 credits each. Pro includes 300 a month.',

    { h: '3. The free plan has no daily cap on expenses' },
    'People, expenses, currencies and splits are unlimited on Free, and so is settling up. Your first two groups are free too. What costs credits is the extras: AI voice after the first 10 a month, receipt scans after the first 20, exports, and groups beyond the first two. You earn credits by watching a short ad, and you can hold up to 30.',

    { h: '4. It works with no signal' },
    'Every expense is written to your phone first, so nothing depends on the network. Add a dinner with no connection, and it shows as waiting to sync. When you are back online it syncs and everyone sees the new balances. If you use more than one phone, sign in with the same account and your ledger follows you.',

    { h: '5. It settles up in the payment app you already use' },
    'Waves works out who pays whom, and how much, using the fewest payments. Nine bills on a trip can end as just two. Then it hands the amount to the app you already use: Venmo, Zelle, Cash App or PayPal in the US, a bank transfer, cash, or UPI, Pix, SEPA and PayNow where you live. Your money never passes through Waves, and Waves is not a bank. Banner ads never appear on the settle-up screen.',

    { h: '6. A household can share a budget and keep some things private' },
    'Make a Family space and choose Share it. The home gets one pot, a monthly budget, upcoming bills and income, and nobody owes anybody. When someone wants an entry to stay theirs, they mark it Only me, and it is private to the person who added it. Your own spending also has a private Personal space, with categories, monthly budgets, loans and bills that repeat.',

    { h: '7. It handles groups, many currencies and small teams' },
    'You can split a bill equally, by exact amounts, by shares, by percentage or item by item. Every amount is stored in the currency it was spent in, and you can fix the exchange rate you actually got for one bill, one person or a whole trip. A family can count as one in a split. With Waves for business, staff add expenses with a photo and you approve in a tap, and it keeps advances, daily allowance, wages and attendance.',

    { h: '8. You can check it: the app is open source' },
    'The whole Waves app is open source under the AGPL-3.0 license, and the code is on GitHub. Anyone can read how money, data and sync are handled. We never sell your data, and Free is ad-supported: banner ads show on some screens, and Pro has none. Pro is $1.49 a month or $13.99 a year in the US, and other countries are priced in their app store.',

    { h: 'Who Waves is not for (yet)' },
    {
      list: [
        'You want a bank or card feed. Waves has none. In Personal you can paste a bank message to make an entry, and Pro can import a bank statement.',
        'Your whole group already lives in another app and nobody wants to move. Waves is newer and smaller, so expect a shorter track record.',
        'You need an app in a language other than English, Hindi, Tamil or Arabic.',
        'You want ad-free on Free. Free shows banner ads on some screens. Pro removes them.',
      ],
    },
    'If one of these is a deal breaker, a different app is the honest answer. The Waves vs Splitwise comparison page also lists where Splitwise comes out ahead.',

    { h: 'How to start' },
    'Create a free account with Google, Apple or an email address, and add your first expense by voice or by scanning a receipt. New accounts get 15 days of Pro free with no card, so you can try everything, and nothing is charged when it ends. Friends can join from a link or a QR code and see the group in a browser, with no download. If you are coming from another split app, you can import expenses from a CSV or Excel file.',
  ],
};
