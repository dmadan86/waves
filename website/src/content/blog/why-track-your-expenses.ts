import type { Post } from './types';

const img = (name: string, alt: string) => ({
  img: `/blog/why-track-your-expenses/${name}.svg`,
  alt,
  width: 1200,
  height: 560,
});

export const post: Post = {
  slug: 'why-track-your-expenses',
  title: '10 reasons to start tracking your expenses (and how to keep it up)',
  seoTitle: '10 reasons to start tracking your expenses',
  description:
    'Why tracking your spending pays off: find the money you did not know you spent, cut forgotten subscriptions, build a real budget and an emergency fund, and split shared costs fairly. Plus a two-minute daily habit that sticks.',
  date: '2026-12-19',
  updated: '2026-12-19',
  author: 'The Waves team',
  tags: ['personal-finance', 'budgeting', 'how-to'],
  image: {
    src: '/blog/why-track-your-expenses/hero.svg',
    alt: 'Receipts and coins flowing into a phone that sorts a month of spending by category',
    width: 1200,
    height: 630,
  },
  takeaways: [
    'Tracking your expenses means writing down every amount you spend, so you can see where your money really goes each month.',
    'Most people underestimate their spending. A month of tracking usually shows a gap made of small things: coffee, delivery, rides and subscriptions.',
    'Once you can see it, you can budget from real numbers, cut what you do not value, and save for goals and emergencies on purpose.',
    'The habit only lasts if adding an expense takes seconds. Say it, snap the receipt, or set it to repeat, then review once a week.',
  ],
  faq: [
    {
      q: 'What is the easiest way to track expenses?',
      a: 'Use whatever you will actually keep doing. For most people that is an app on the phone they already carry, where one expense takes a few seconds: say it out loud, scan the receipt, or set regular bills to repeat. A notebook or spreadsheet works too if you open it every day.',
    },
    {
      q: 'How long should I track my spending before making a budget?',
      a: 'One full month gives you a real picture, because it catches rent, bills and subscriptions that only come once a month. Three months is better, because it smooths out one-off costs like a birthday or a car repair.',
    },
    {
      q: 'Should I track cash spending too?',
      a: 'Yes. Cash is the spending most people forget, and it never shows up on a bank statement. Add it the moment you pay, or it will be gone from memory by the evening.',
    },
    {
      q: 'Is it worth tracking small purchases?',
      a: 'Yes, especially at the start. Small purchases are where the gap between what you think you spend and what you spend usually hides. Five dollars a day is about $150 a month.',
    },
    {
      q: 'How do I track shared expenses with a partner, roommates or friends?',
      a: 'Keep shared costs in one place everyone can see, record who paid and who shares each one, and settle up on a regular date. Shared spending apps like Waves do the maths and show each person what they owe, so nobody keeps a list in their head.',
    },
  ],
  body: [
    'Ask most people how much they spent last month and they will give you a round number. Ask them to check, and the real number is almost always higher. That gap is not a character flaw. Memory is simply bad at small, frequent amounts, and modern spending is made of exactly those: a tap of a card, a ride, a subscription that renews while you sleep.',
    'Tracking your expenses closes the gap. It does not have to mean spreadsheets or a strict budget. It means writing down what you spend, as you spend it, so the picture is real. Here are ten reasons it is worth the habit, wherever you live and whatever you earn, and a simple way to make it stick.',

    { h: '1. You find out where your money really goes' },
    'The first month of tracking is usually a surprise. Rent and bills look the way you expected. Everything else does not. A coffee before work, lunch delivery twice a week, a ride home when it rains: none of these feel like spending, but together they are often the second biggest line after housing.',
    img(
      'guess-vs-real',
      'A bar chart: a guessed monthly spend of $1,800 compared with a tracked spend of $2,418, where the extra is coffee, delivery and subscriptions',
    ),
    'You cannot change a number you have never seen. Tracking turns "I am not sure where it goes" into a list you can read.',

    { h: '2. You spot the leaks' },
    'Once spending is grouped by category, the problem areas stand out on their own. Maybe food delivery is twice what you would have guessed, or weekend taxis cost more than your phone and internet together. You do not need to judge every line. Look for the one or two categories that make you wince, and start there.',

    { h: '3. You cancel subscriptions you forgot about' },
    'Subscriptions are designed to be forgotten. A free trial becomes a monthly charge, a price goes up by a dollar, an app you used once keeps billing you. Each one is small, which is exactly why it survives.',
    img(
      'subscriptions',
      'A leaking jar of coins with subscription charges dripping out: music $10.99, streaming $15.49, gym $39 and cloud storage $2.99, which add up to $68.47 a month or $821.64 a year',
    ),
    'Four modest subscriptions at $68.47 a month cost $821.64 a year. When you track, each renewal shows up as an expense, and you get a monthly moment to ask: do I still use this?',

    { h: '4. Your budget is built on real numbers' },
    'Most budgets fail because they are built on hope. You decide to spend $300 a month on food, but you have never spent less than $500, so the budget breaks in week two and you give up.',
    'After a month of tracking you know what you actually spend in each category. Set your first budget a little below that, not far below it. A budget you can keep beats an ideal one you abandon. The Waves Personal space shows your spending by category and lets you set a monthly budget, so you can see how much is left as you go.',

    { h: '5. You spend more on what matters to you' },
    'Tracking is not only about cutting. It shows you the trade-offs you are already making. If you love travelling but spend more on takeaway than on trips, that is useful to know. Seeing the numbers side by side makes it easier to move money from things you barely notice to things you care about.',

    { h: '6. You pause before impulse buys' },
    'Something small changes when you know you will have to write a purchase down. It adds a moment of friction, just enough to ask "do I want this, or do I want the feeling of buying it?" Many people find their impulse spending drops in the first few weeks of tracking, without any rule at all.',

    { h: '7. You can measure progress toward a goal' },
    'Saving for a holiday, a deposit or a new laptop is easier when you can see the number move. If you know you spend $2,400 a month and earn $2,900, you know you can save about $500 a month, and that a $3,000 trip is six months away. Without tracking, the goal is a wish. With it, it is a date.',

    { h: '8. You build a cushion for emergencies' },
    'A common rule of thumb is to keep three to six months of essential costs saved for emergencies: a job loss, a medical bill, a broken car. You cannot set that target until you know what your essential costs are. Tracking tells you.',
    img(
      'cushion',
      'A bar chart of an emergency fund growing each month from January to July until it nearly reaches a goal of three months of essential costs',
    ),
    'If your essentials are $1,600 a month, a three-month cushion is $4,800. Put a fixed amount aside each month and watch it grow. It is the single best thing for sleeping well.',

    { h: '9. Shared costs stay fair' },
    'Money between people is where tracking matters most. Couples, roommates, families and friends on a trip all share costs, and someone always ends up paying more and feeling awkward about asking. Whether it is $2,400 rent split three ways in Chicago, a £90 dinner in London or a AED 1,200 weekend in Dubai, the fix is the same: record each shared cost once, with who paid and who shares it.',
    img(
      'shared',
      'Three friends at a table share a $90 dinner bill, and each owes $30',
    ),
    'Waves was built for exactly this. Add an expense to a group and it works out what everyone owes, so nobody keeps a list in their head. When it is time to settle up, it suggests the fewest payments. Your own spending stays in the private Personal space, separate from the groups.',

    { h: '10. You worry less about money' },
    'Money stress often comes from not knowing. Is there enough for rent? Did that bill go out? Can I afford this weekend? Tracking replaces that vague worry with a clear answer you can check in seconds. Even when the answer is not what you hoped, knowing is calmer than guessing, and it is the first step to changing it.',

    { h: 'How to make the habit stick' },
    'The reason most people stop tracking is not motivation. It is friction. If adding an expense takes a minute, you will skip it, and after a week of skipping, the record is useless. Make it as fast as possible.',
    {
      list: [
        'Add it the moment you pay. Waiting until the evening means forgetting half of it.',
        'Say it instead of typing it. In Waves you can say "coffee 4.50" or "groceries 62, split with Alex" and it fills in the expense for you to check.',
        'Snap the receipt for anything long. Waves reads the bill, and you check the details before it is saved.',
        'Set regular bills to repeat. Rent, phone, internet and subscriptions are added on their date automatically.',
        'Review once a week. Five minutes on a Sunday to look at the categories is enough to notice a leak early.',
        'Do not aim for perfect. A record that is 90% complete is far more useful than a perfect one you abandon.',
      ],
    },
    'Start today with the next thing you buy. One month from now you will know more about your money than most people ever do.',
  ],
};
