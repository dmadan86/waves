import type { Post } from './types';

export const post: Post = {
  slug: 'pay-a-small-crew-wages-advances-bata',
  title: 'Paying a small crew: daily wages, advances and bata in one place',
  description:
    'How contractors and small businesses can track daily wages, advances and bata with Waves: days times rate, advances recovered from wages, and each worker seeing only their own entries.',
  date: '2026-12-04',
  author: 'The Waves team',
  tags: ['business', 'wages', 'company'],
  body: [
    'If you run a small crew, you probably already have a system for paying people. It is a notebook, a WhatsApp thread, or a set of numbers in your head. It works until a worker asks "how much did I take in advance last month?" and you both remember a different number.',
    'This post describes how to keep daily wages, advances and bata in one place, and what Waves does for it today. It is for contractors, shop owners, workshop and farm owners, and anyone who pays a handful of people by the day or the week.',
    { h: 'The four things you actually track' },
    {
      list: [
        'Wages: days worked times the daily rate, or a fixed weekly amount.',
        'Advances: cash you gave before payday, which should come off the next wage.',
        'Bata: the daily allowance for food or travel, usually a set amount per day.',
        'Expenses: fuel, travel and small purchases a worker paid for out of pocket, which you owe back.',
      ],
    },
    'The reason paper breaks down is that these four interact. An advance of ₹2,000 on the 3rd has to be remembered on the 7th. Bata has to be added. A fuel receipt has to be reimbursed. It is a small sum of money, but it is spread across several people and several days.',
    { h: 'How it works in Waves' },
    'In Waves you create a Business space (it is one of the options when you create a new group) and invite your people with a link. You are the admin. Each worker joins on their own phone.',
    'As admin you can record anything for anyone: an advance, wages, bata, a reimbursement. You can set a default daily rate for the business, and a different rate for a particular person. Workers can add their own expenses and bata, such as a fuel bill, and can edit or withdraw their own.',
    { h: 'Days times rate' },
    'For wages and bata you do not type the total. You enter the number of days and the daily rate, and Waves does the multiplication. Raju worked 6 days at ₹900 a day: that is ₹5,400. If his bata is ₹150 a day for the same 6 days, that is another ₹900. In Dubai the same logic works with AED: 6 days at AED 120 is AED 720.',
    'For people paid a fixed amount each week, you can choose that instead of days times rate.',
    { h: 'Advances come off the wage automatically' },
    "This is the part that saves the most arguments. When you pay wages, Waves works out each person's line like this: days times rate, plus the bata owed, less any advance still to recover. The result is what to pay.",
    'Continuing the example: Raju earned ₹5,400 in wages and ₹900 in bata, so ₹6,300. He took a ₹2,000 advance earlier. So you pay him ₹4,300, and the advance is cleared.',
    'What if the advance is bigger than the wage? Say Meena earned ₹5,400 this week but took a ₹7,000 advance. Waves never takes more than the wage: it recovers ₹5,400 now, and the remaining ₹1,600 carries over to the next time. She is not left with a negative wage, and you do not lose track of the ₹1,600.',
    'You pick the period (this week, last week, this month), tick who you are paying, and record it in one tap. Someone already paid for that period is shown as paid and cannot be ticked a second time, so you do not pay twice by accident.',
    { h: 'Each worker sees only their own entries' },
    "Money between a boss and a worker is private, and so is a worker's pay compared with another's. In a Business space, an employee sees only their own entries. They cannot see another worker's name, rate, advances or wages. This is enforced on the server, not just hidden in the app, so a phone only ever receives the rows it is allowed to read. As admin, you see everyone.",
    'Each worker gets a statement: an opening balance, every entry with a running balance, the totals by type, and what is owed either way. They can share it as plain text. So when someone asks "how much did I take in advance?", there is an answer they can read themselves.',
    { h: 'What it does not do' },
    'Waves does not move money. Paying a worker is a recorded entry, and you still pay them in cash, by bank transfer, or with a UPI app, whichever you use today. It does not file tax or produce payslips for statutory purposes, so keep doing that where the law requires it. And it is not a replacement for an accountant. It is the memory you were keeping in a notebook.',
    'Everything works offline, so a site with weak signal is fine: entries save on the phone and sync later.',
    { h: 'A simple weekly routine' },
    {
      list: [
        'During the week, record advances the moment you give them, and let workers add their own fuel or travel claims.',
        'On payday, open the wages screen, choose the period, and check each line.',
        'Tick the people you are paying and record it.',
        'Hand over the money the way you normally do.',
        'If anyone has a question, they open their statement.',
      ],
    },
    'The whole routine takes a few minutes, and you end the week with a record that both sides can read. That is what makes people comfortable with advances in the first place: when everyone can see the same numbers, nobody has to rely on a good memory.',
    'If you run a small crew and want to try it, create a Business space and add one worker first. A week of real entries will tell you more than any description.',
  ],
};
