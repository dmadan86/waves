/**
 * Use-case landing pages (English only, like /compare). Every claim here maps
 * to something the app or the privacy policy really does; nothing is a
 * statistic, a testimonial or a rating.
 */
export type UseCase = {
  slug: string;
  title: string; // <title>, kept near 60 characters
  description: string;
  eyebrow: string;
  h1: string;
  intro: string;
  steps: { title: string; body: string }[];
  points: { title: string; body: string }[];
  faq: { q: string; a: string }[];
};

export const useCases: UseCase[] = [
  {
    slug: 'split-bills-with-roommates',
    title: 'Split bills with roommates: rent, utilities, wifi | Waves',
    description:
      'Split rent, utilities, groceries and wifi with roommates. Unlimited people and expenses on Free, works offline, settle up with Venmo, Zelle, Cash App or any app.',
    eyebrow: 'Roommates and flatmates',
    h1: 'Split bills with roommates without the awkward asking',
    intro:
      'One group for the apartment. Everyone adds what they paid, Waves keeps a running balance, and at the end of the month it tells each person who pays whom.',
    steps: [
      {
        title: 'Make a group for the apartment',
        body: 'Share a link or QR code. Roommates join in a browser or the app, with a free account made in a minute with Google, Apple or email.',
      },
      {
        title: 'Add bills as they happen',
        body: 'Type an expense, scan the receipt or say it out loud. Adding works with no signal and syncs when you reconnect.',
      },
      {
        title: 'Settle up when you like',
        body: 'Waves calculates simplified suggested payments, then hands the amount to your payment app. Settling up is unlimited and never has ads.',
      },
    ],
    points: [
      {
        title: 'Uneven shares are fine',
        body: 'Split equally, by exact amounts, shares, percentages, itemised or by family, so the person with the bigger room or the vegetarian can pay their fair part.',
      },
      {
        title: 'No limit on people or expenses',
        body: 'People, expenses, currencies and splits are unlimited on the Free plan, so an apartment of six is not a paid feature.',
      },
      {
        title: 'Everyone sees the same numbers',
        body: 'Each expense keeps its edit history and comments, so a disputed bill has an answer instead of an argument.',
      },
    ],
    faq: [
      {
        q: 'Does every roommate need to install Waves?',
        a: 'No. They can join from a link or QR code and see the group in a browser. Joining needs a free account.',
      },
      {
        q: 'Is it free for a whole flat?',
        a: 'Yes. People, expenses, splits and settling up are unlimited on Free. Free is ad-supported, with banner ads on some screens, never on the settle-up screen.',
      },
      {
        q: 'Does Waves collect the rent from my roommates?',
        a: 'No. Waves never holds money. It works out who owes whom and hands the amount to your payment app.',
      },
    ],
  },
  {
    slug: 'split-expenses-with-friends',
    title: 'Split expenses with friends: free group tracker | Waves',
    description:
      'Split expenses with friends and keep a group expense tracker everyone can see. Unlimited people and expenses on Free, offline entry, any currency, any payment app.',
    eyebrow: 'Friends and groups',
    h1: 'Split expenses with friends and keep everyone square',
    intro:
      'Dinners, weekends away, a shared gift. Put it in one group, let everyone add what they paid, and Waves keeps the running balance so nobody has to remember who covered what.',
    steps: [
      {
        title: 'Start a group and invite friends',
        body: 'Share a link or QR code. Friends join in a browser or the app with a free account.',
      },
      {
        title: 'Add what you paid',
        body: 'Type it, scan the receipt or say it. Choose who shared it and how it splits.',
      },
      {
        title: 'Settle up when it suits you',
        body: 'Waves suggests the fewest payments, then hands the amount to your payment app. Waves never holds your money.',
      },
    ],
    points: [
      {
        title: 'Unlimited on Free',
        body: 'People, expenses, currencies and splits are unlimited on the Free plan.',
      },
      {
        title: 'Splits that match real life',
        body: 'Equally, by exact amounts, shares, percentages or itemised, so a friend who skipped the starter does not pay for it.',
      },
      {
        title: 'Works with no signal',
        body: 'Expenses are saved on your phone first and sync when you are back online.',
      },
    ],
    faq: [
      {
        q: 'Is there a free app to split expenses with friends?',
        a: 'Yes. Waves is free to start, with no limit on people, expenses or currencies. Free is ad-supported; Pro removes ads.',
      },
      {
        q: 'Do my friends need to install Waves?',
        a: 'They can open the invite link in a browser. Joining needs a free account.',
      },
      {
        q: 'Can I move a group over from Splitwise?',
        a: 'Yes. Export the group as CSV from Splitwise and use Import from Splitwise under Settings, Your data.',
      },
    ],
  },
  {
    slug: 'couple-expense-tracker',
    title: 'Couple expense tracker: share bills and budgets | Waves',
    description:
      'A couple expense tracker for two: add shared bills, see who paid what and keep it fair. Free with no limit on expenses, works offline, private to the two of you.',
    eyebrow: 'Couples',
    h1: 'A couple expense tracker for sharing money without keeping score',
    intro:
      'Rent, groceries, trips, the gift for your parents. Make a group for the two of you, add costs as they happen, and see the balance whenever you want it.',
    steps: [
      {
        title: 'Make a couple group',
        body: 'Pick Couple when you create the group and invite your partner by link.',
      },
      {
        title: 'Add costs as they happen',
        body: 'Type, scan or speak each expense. Choose who paid and how it is shared.',
      },
      {
        title: 'Check in or settle',
        body: 'See who is ahead, and settle with any payment app when you like.',
      },
    ],
    points: [
      {
        title: 'Unlimited and free',
        body: 'People, expenses and currencies are unlimited on the Free plan.',
      },
      {
        title: 'Any split you agree on',
        body: 'Equally, by percentage or by exact amounts, chosen per expense.',
      },
      {
        title: 'Your own money stays yours',
        body: 'Personal spending, budgets and loans live in a separate area that other people in your groups cannot see.',
      },
    ],
    faq: [
      {
        q: 'Is Waves a good household budget app for two?',
        a: 'Waves tracks shared costs between you and keeps your own spending and budgets separately. It is not a bank and has no bank feed.',
      },
      {
        q: 'Does my partner need an account?',
        a: 'Yes, a free one, made with Google, Apple or email. They can join from your invite link.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. The Free plan never expires and has no limit on expenses. Free is ad-supported; Pro removes ads.',
      },
    ],
  },
  {
    slug: 'road-trip-expense-splitter',
    title: 'Road trip expense splitter: gas, hotels, food | Waves',
    description:
      'Split gas, tolls, hotels and food on a road trip. Add costs offline on the road, share by exact amount or shares, and settle up in any payment app.',
    eyebrow: 'Road trips',
    h1: 'A road trip expense splitter for gas, tolls and everything in between',
    intro:
      'One person fills the tank, another books the motel, someone buys the snacks. Put every cost in one group while you drive, and settle once at the end of the trip.',
    steps: [
      {
        title: 'Make a trip group before you leave',
        body: 'Pick Trip when you create the group and share the link or QR code with everyone in the car.',
      },
      {
        title: 'Log gas, tolls and food at the stop',
        body: 'Type it, scan the receipt or say it. Adding works with no signal, which matters in the stretches between towns, and syncs when you are back online.',
      },
      {
        title: 'Settle up at the end',
        body: 'Waves simplifies the balances into the fewest payments, then hands each one to a payment app such as Venmo, Zelle, Cash App or PayPal. Waves never holds the money.',
      },
    ],
    points: [
      {
        title: 'Fair when not everyone rode the whole way',
        body: 'Split a cost by exact amount, shares or percentage, or only among the people who were there, so someone who joined for one leg does not pay for the rest.',
      },
      {
        title: 'Crossing a border is fine',
        body: 'Amounts are stored in the currency they were spent in, and you can fix the exchange rate you actually got for a bill or the whole trip.',
      },
      {
        title: 'No limit on stops or people',
        body: 'People, expenses, currencies and splits are unlimited on the Free plan, so a long trip is not a paid feature.',
      },
    ],
    faq: [
      {
        q: 'Can I split gas fairly when the driver changes?',
        a: 'Yes. Add each fill-up as an expense, choose who paid and who shared it, and Waves keeps the running balance. Settle at the end or whenever you like.',
      },
      {
        q: 'Does it work in places with no cell signal?',
        a: 'Adding, editing and splitting keep working offline. Waves syncs in the background when you reconnect.',
      },
      {
        q: 'Do my friends need to install Waves?',
        a: 'They can open the invite link in a browser. Joining needs a free account.',
      },
    ],
  },
  {
    slug: 'trip-expense-splitter',
    title: 'Group trip expense app: split costs on any trip | Waves',
    description:
      'Split trip costs in any currency. Fix the exchange rate you actually got, add expenses offline, and settle up at the end. Unlimited people and expenses.',
    eyebrow: 'Trips and holidays',
    h1: 'A trip expense splitter that works abroad',
    intro:
      'Flights, stays, dinners and rideshares across a few currencies and patchy signal. Waves records each cost on your phone first, so the trip carries on even when the network does not.',
    steps: [
      {
        title: 'Start a group for the trip',
        body: 'Invite everyone by link or QR code, including people who will not install anything.',
      },
      {
        title: 'Log costs wherever you are',
        body: 'Every amount is stored in the currency it was spent in. Add expenses offline and they sync when you are back on a network.',
      },
      {
        title: 'Settle once, at the end',
        body: 'Waves simplifies the balances into suggested payments, then hands each one to a payment app: Venmo, Zelle, Cash App, PayPal, bank transfer or cash, or UPI, PayNow, Pix and SEPA elsewhere.',
      },
    ],
    points: [
      {
        title: 'Real exchange rates',
        body: 'Fix the rate you actually got for one bill, for one person or for the whole trip. Every ISO 4217 currency is supported.',
      },
      {
        title: 'Scan or speak it',
        body: 'Scan a receipt or add an expense by voice. On Free these cost credits you earn by watching a short ad; Pro includes a monthly allowance.',
      },
      {
        title: 'Fair splits for real groups',
        body: 'Not everyone ate the same. Split by exact amount, shares, percentage or itemised, or by family when one household travels together.',
      },
    ],
    faq: [
      {
        q: 'Can I split a trip in more than one currency?',
        a: 'Yes. Amounts are stored in the currency they were spent in as whole minor units, and you can set the exchange rate for one bill, one person or the whole trip.',
      },
      {
        q: 'Does it work without internet?',
        a: 'Adding, editing and splitting keep working offline. Waves syncs in the background when you reconnect.',
      },
      {
        q: 'Which languages does the app support?',
        a: 'English, Hindi, Tamil and Arabic, with Arabic laid out right to left.',
      },
    ],
  },
  {
    slug: 'bachelor-bachelorette-party-expenses',
    title: 'Bachelor and bachelorette party expense splitter | Waves',
    description:
      'Split the house, the dinners and the activities for a bachelor or bachelorette weekend. Cover the guest of honour, itemise who joined what, and settle up easily.',
    eyebrow: 'Bachelor and bachelorette trips',
    h1: 'Split a bachelor or bachelorette weekend without the group-chat math',
    intro:
      'One person books the house, another covers the dinner, and the guest of honour pays for nothing. Put it all in one group and let Waves work out who owes what.',
    steps: [
      {
        title: 'Create an event group',
        body: 'Pick Event or Trip, then invite the whole party by link or QR code. Guests join in a browser or the app with a free account.',
      },
      {
        title: 'Add each cost and who shared it',
        body: 'The rental, the dinner reservation, the boat day. Leave the guest of honour out of an expense and the others cover their share automatically.',
      },
      {
        title: 'Settle up after the weekend',
        body: 'Waves suggests the fewest payments and hands each one to a payment app such as Venmo, Zelle or Cash App. It never holds the money.',
      },
    ],
    points: [
      {
        title: 'Cover the guest of honour',
        body: 'Choose who shared each expense, so the groom, the bride or the whole wedding party can be left out of the split while everyone else pays evenly.',
      },
      {
        title: 'Not every activity is for everyone',
        body: 'Split by exact amount, shares, percentage or itemised, so people who skipped the golf day do not pay for it.',
      },
      {
        title: 'Everyone sees the same numbers',
        body: 'Each expense keeps its edit history and comments, so a disputed charge has an answer instead of an argument.',
      },
    ],
    faq: [
      {
        q: 'Can the guest of honour be left out of the costs?',
        a: 'Yes. For each expense you choose who shared it, so someone can be left out of one cost, several costs or the whole event.',
      },
      {
        q: 'Can one person pay for the house and be paid back?',
        a: 'Yes. Add the rental as an expense paid by that person and split it among everyone who stayed. Waves shows who owes them and how much.',
      },
      {
        q: 'Is it free for a big group?',
        a: 'Yes. People, expenses, splits and settling up are unlimited on Free. Free is ad-supported, with no ads on the settle-up screen.',
      },
    ],
  },
  {
    slug: 'split-restaurant-bill',
    title: 'Split the restaurant bill, drinks and the cab home | Waves',
    description:
      'Split a dinner bill by what each person ordered, with tax and tip shared fairly. Add the drinks and the ride home, keep one tab for your crew, settle when you like.',
    eyebrow: 'Going out',
    h1: 'Split the restaurant bill, the drinks and the ride home',
    intro:
      'Someone puts a card down for dinner, someone else gets the next round, and a third person books the cab. Add each one to a group for your crew and Waves keeps the tab, night after night.',
    steps: [
      {
        title: 'Make one group for the people you go out with',
        body: 'Share a link or QR code. Friends join in a browser or the app with a free account, and the same group carries every dinner after that.',
      },
      {
        title: 'Add the bill at the table',
        body: 'Scan the receipt and tick who had each dish, or type the total and split it evenly. Adding works with no signal and syncs later.',
      },
      {
        title: 'Settle up when it suits you',
        body: 'Waves keeps a running balance across every outing and suggests the fewest payments, then hands the amount to your payment app. It never holds the money.',
      },
    ],
    points: [
      {
        title: 'Pay for what you ordered',
        body: 'Itemise the bill line by line. Tax, service and tip are spread by what each person ordered, so the friend who had a salad does not cover the steak.',
      },
      {
        title: 'Not everyone drinks',
        body: 'Choose who shared each expense. Leave the non-drinkers out of the bar tab and out of the cab they did not take.',
      },
      {
        title: 'Two cards on one bill',
        body: 'When two people pay part of the same bill, record both payers and their amounts. Waves works out the rest.',
      },
    ],
    faq: [
      {
        q: 'How do I split a restaurant bill when people ordered different things?',
        a: 'Itemise it. Scan the receipt or type the lines, tick who had each one, and add tax and tip. Waves spreads tax and tip by what each person ordered, and a shared dish is split between the people who had it.',
      },
      {
        q: 'Do I need a new group for every night out?',
        a: 'No. Keep one group for the people you go out with. The balance carries over from one outing to the next, and you settle whenever you like.',
      },
      {
        q: 'Is it free?',
        a: 'Yes. People, expenses, splits and settling up are unlimited on Free. Free is ad-supported, with banner ads on some screens, never on the settle-up screen.',
      },
    ],
  },
  {
    slug: 'wedding-event-expense-tracker',
    title: 'Wedding and event expense tracker with budgets | Waves',
    description:
      'Track wedding, birthday and party costs by function. Tag each expense to the Mehendi, Sangeet or Reception, set a budget for each, and keep vendor balances in view.',
    eyebrow: 'Events and celebrations',
    h1: 'An expense tracker for weddings, birthdays and big celebrations',
    intro:
      'A wedding is several events, each with its own vendors and its own budget. Waves keeps every bill in one group, tagged to the function it was for, with what is still owed to each vendor in plain view.',
    steps: [
      {
        title: 'Start an Event group from a template',
        body: 'Pick Event and choose Wedding (Indian), Wedding (Western), Birthday party or Other. A wedding template lists its functions for you, from Engagement and Mehendi to the Reception.',
      },
      {
        title: 'Tag each expense to a function',
        body: 'The caterer goes under Sangeet, the florist under Reception. Mark a payment as a vendor deposit and note the balance due and its date.',
      },
      {
        title: 'Watch the plan and the balances',
        body: 'Set a planned amount for each function and see what is spent and what is left. The Vendors tab shows advances paid, balances still due and anything overdue.',
      },
    ],
    points: [
      {
        title: 'A budget for each function',
        body: 'The group admin sets a planned amount per function. Everyone in the group sees planned, spent and left, so the Sangeet does not quietly eat the Reception.',
      },
      {
        title: 'Deposits now, the rest by a date',
        body: 'Record a vendor deposit with the balance still due and when. Waves lists what is due soonest and flags what is overdue.',
      },
      {
        title: 'Both families in one ledger',
        body: 'Invite both sides to the group. An expense can have more than one payer, so it is clear which side paid the hall and which paid the caterer.',
      },
    ],
    faq: [
      {
        q: 'Can I track spending for each wedding function separately?',
        a: 'Yes. In an Event group made from a wedding template, tag each expense to a function such as Mehendi, Haldi, Sangeet or Reception, and set a budget for each one.',
      },
      {
        q: 'Does it work for birthdays, anniversaries and reunions?',
        a: 'Yes. The Birthday party template splits costs into venue and decor, catering and cake, entertainment, and favours and gifts. For an anniversary or reunion, pick Other and split costs as in any group.',
      },
      {
        q: 'Does Waves pay the vendors?',
        a: 'No. Waves never holds or moves money. It records what was paid and what is still due, and you pay the vendor the way you normally would.',
      },
    ],
  },
  {
    slug: 'club-team-expense-tracker',
    title: 'Club and sports team expense tracker for dues | Waves',
    description:
      'Track court bookings, kit, match fees and dues for a sports team, book club or hobby group. Split by who played, repeat the monthly booking, settle in any app.',
    eyebrow: 'Clubs and teams',
    h1: 'An expense tracker for clubs, sports teams and regular games',
    intro:
      'One person books the court, another buys the balls, and the dues come round every month. A Waves group keeps track of who paid and who played, so the organiser is not left out of pocket.',
    steps: [
      {
        title: 'Make one group for the club',
        body: 'Any group works. Share the join link or QR code in the club chat, and members join in a browser or the app with a free account.',
      },
      {
        title: 'Add costs and who they were for',
        body: 'Add the court, the referee or the snacks, and choose who shared it. Only the people who turned up that week pay for that game.',
      },
      {
        title: 'Settle when it suits the group',
        body: 'Waves keeps a running balance for every member and suggests the fewest payments, then hands the amount to a payment app. It never holds club money.',
      },
    ],
    points: [
      {
        title: 'Repeating bookings',
        body: 'In the Waves web app, set the court booking or the monthly dues to repeat weekly, monthly or on another schedule. Waves adds it on its date for everyone, and you can pause or stop it.',
      },
      {
        title: 'Fair to people who miss a week',
        body: 'Split by who was there, by shares or by exact amounts, so a member who missed the game or skipped the away trip pays only their part.',
      },
      {
        title: 'Answers instead of arguments',
        body: 'Each expense keeps its edit history and comments, so a question about the tournament fee has a record behind it.',
      },
    ],
    faq: [
      {
        q: 'Can a club or team use Waves as a normal group?',
        a: 'Yes. Make a group, invite members by link or QR code, and add expenses as they happen. People and expenses are unlimited on Free.',
      },
      {
        q: 'Can the treasurer keep a record?',
        a: 'Yes. Every expense shows who paid, who shared it and its history. You can export the group as CSV, JSON or PDF; on Free an export uses credits.',
      },
      {
        q: 'Does Waves collect dues from members?',
        a: 'No. Waves never holds money. It works out who owes whom and hands the amount to each member’s payment app.',
      },
    ],
  },
  {
    slug: 'college-student-expense-splitter',
    title: 'College student expense splitter for roommates | Waves',
    description:
      'Split rent, utilities, groceries and streaming with college roommates. Free with no daily limit, works offline, settle up with Venmo, Zelle or Cash App.',
    eyebrow: 'College students',
    h1: 'An expense splitter for college roommates and friends on a budget',
    intro:
      'Rent, internet, groceries, the streaming plan and the pizza on Friday. One free group keeps it all straight, so nobody is chasing a few dollars at the end of the semester.',
    steps: [
      {
        title: 'Make a group for the apartment or dorm suite',
        body: 'Share the link or QR code. Roommates join in a browser or the app with a free account made in a minute with Google, Apple or email.',
      },
      {
        title: 'Add shared costs as they happen',
        body: 'Type an expense, scan the receipt or say it. Add the rent or internet as a recurring shared bill so it is there every month.',
      },
      {
        title: 'Settle when money lands',
        body: 'Settling up never has a deadline. When you are ready, Waves hands the amount to a payment app such as Venmo, Zelle or Cash App.',
      },
    ],
    points: [
      {
        title: 'Free, with no daily cap',
        body: 'People, expenses, currencies and splits are unlimited on Free, so a house of eight is not a paid feature. Free is ad-supported.',
      },
      {
        title: 'Uneven shares are fine',
        body: 'Split by exact amount, shares or percentage, so the bigger bedroom pays more and the person who was away for the month pays less.',
      },
      {
        title: 'Works on a weak connection',
        body: 'Expenses are saved on your phone first and sync when you are back online, so the lecture hall or the bus is not a problem.',
      },
    ],
    faq: [
      {
        q: 'Is there a free app for splitting bills with college roommates?',
        a: 'Yes. Waves is free to start, with no limit on people or expenses. Free is ad-supported; Pro removes ads.',
      },
      {
        q: 'What happens when someone moves out mid-year?',
        a: 'Settle their balance to zero, then continue with the people who remain. Each expense keeps its history, so earlier months are unchanged.',
      },
      {
        q: 'Does Waves collect the rent?',
        a: 'No. Waves never holds money. It works out who owes whom and hands the amount to your payment app.',
      },
    ],
  },
  {
    slug: 'small-team-contractor-expenses',
    title: 'Small team and contractor expense tracker | Waves',
    description:
      'Track expenses for a small team, crew or contractors. Staff add costs with a photo, you approve in a tap, and wages and advances stay in one ledger. Free to start.',
    eyebrow: 'Small teams and contractors',
    h1: 'An expense tracker for small teams, crews and contractors',
    intro:
      'Fuel, materials, tools and day-rate work add up fast across a few people. Waves Business keeps the receipts, the approvals and what each person is owed in one place.',
    steps: [
      {
        title: 'Set up a business and add your people',
        body: 'Your first business is free. Invite staff or crew members, and each person adds their own expenses.',
      },
      {
        title: 'Collect expenses with a photo',
        body: 'A crew member snaps the receipt and enters the cost. The owner or a manager approves or rejects it in a tap.',
      },
      {
        title: 'Keep advances and wages straight',
        body: 'Record advances, daily rates and days worked, and Waves does the multiplication and shows what is left to pay.',
      },
    ],
    points: [
      {
        title: 'Proof on every expense',
        body: 'Each expense can carry a photo as proof, so approvals do not depend on someone remembering a receipt.',
      },
      {
        title: 'Advances and wages in one ledger',
        body: 'Advances, daily allowance, mileage, wages and attendance sit beside expenses, so you can see what each person has had and is owed.',
      },
      {
        title: 'Your own money stays separate',
        body: 'Business records live apart from your personal spending and from any friend or family groups.',
      },
    ],
    faq: [
      {
        q: 'Does Waves run payroll or file taxes?',
        a: 'No. Waves records wages, advances and expenses, but it does not file tax or produce payslips, and it does not move money.',
      },
      {
        q: 'Can I use it for 1099 contractors?',
        a: 'You can record what each contractor is owed and has been paid. Waves does not generate tax forms, so use your accountant or tax software for those.',
      },
      {
        q: 'What does it cost?',
        a: 'Your first business is free. Extra businesses are a separate monthly subscription in the app store, so check the price shown there before you add one.',
      },
    ],
  },
  {
    slug: 'split-rent-india',
    title: 'Split rent in India with UPI settle-up | Waves',
    description:
      'Split rent, electricity, wifi and groceries with flatmates in India. Free group expense tracker in Hindi and Tamil, with UPI settle-up and no daily limits.',
    eyebrow: 'Flatmates in India',
    h1: 'Split rent in India and settle up with UPI',
    intro:
      'Rent, maid, electricity, wifi, gas cylinder, groceries. Put it all in one group, see who is owed what, and hand the final amount to the UPI app you already use.',
    steps: [
      {
        title: 'Add each shared cost',
        body: 'Type it, scan the bill or say it. Choose who paid and how it splits. Amounts are in rupees, and other currencies are supported if you need them.',
      },
      {
        title: 'Watch the balances',
        body: 'Waves keeps a live balance for every flatmate and simplifies it into the fewest payments.',
      },
      {
        title: 'Pay through UPI',
        body: 'Waves hands the amount to your UPI app. The payment happens between you and that app; Waves is not a bank and never holds your money.',
      },
    ],
    points: [
      {
        title: 'In your language',
        body: 'The app speaks English, Hindi and Tamil, so the whole flat can follow the numbers.',
      },
      {
        title: 'Free with no daily cap',
        body: 'Unlimited people, expenses and settling up on the Free plan. Pro is Rs 79 a month or Rs 699 a year if you want no ads.',
      },
      {
        title: 'Your data is not for sale',
        body: 'We never sell your data and there are no tracking pixels or ad trackers on this site or in the ledger, only cookieless page counts. The privacy policy spells out every provider we use.',
      },
    ],
    faq: [
      {
        q: 'Does Waves collect rent through UPI?',
        a: 'No. It works out who pays whom and opens your payment app with the amount. The transfer is between you and your bank or UPI app.',
      },
      {
        q: 'Can I move my group over from Splitwise?',
        a: 'Yes. See the Splitwise alternative page for how the import works.',
      },
      {
        q: 'Is Waves free in India?',
        a: 'Yes. The Free plan never expires. Pro is Rs 79 a month or Rs 699 a year; new accounts get 15 days of Pro free with no card.',
      },
    ],
  },
  {
    slug: 'share-house-bills-australia',
    title: 'Split share house bills in Australia | Waves',
    description:
      'Split rent, bond, power, internet and groceries with housemates in Australia. Free plan with no daily limits; copy a PayID to settle up. Works offline.',
    eyebrow: 'Share houses in Australia',
    h1: 'Split share house bills in Australia, and settle up by PayID',
    intro:
      'Rent, bond, power, internet, the weekly shop. Keep them in one group for the house, see who owes what, and pay each other from your own bank app.',
    steps: [
      {
        title: 'Make a group for the house',
        body: 'Send housemates a link or show them the QR code. They join in a browser or the app with a free account.',
      },
      {
        title: 'Add bills as they land',
        body: 'Type the bill, scan the receipt or say it. Choose who paid and how it splits. Amounts can be in Australian dollars or any other currency.',
      },
      {
        title: 'Settle up by PayID',
        body: 'The phone app shows who pays whom, with the PayID and the amount to copy into your bank app. You make the payment there, then record it in Waves.',
      },
    ],
    points: [
      {
        title: 'Different rooms, different rent',
        body: 'Split by exact amounts, shares or percentages, so the housemate with the ensuite pays more and everyone can see why.',
      },
      {
        title: 'Keep the bond on record',
        body: 'Add the bond as an expense when it is paid, with who put in what. When someone moves out, the numbers are still there.',
      },
      {
        title: 'No daily cap on Free',
        body: 'People, expenses and settling up are unlimited on the Free plan, which has ads on some screens. Pro removes them; the app store shows the price in Australian dollars.',
      },
    ],
    faq: [
      {
        q: 'Does Waves send the money by PayID?',
        a: 'No. The phone app shows your housemate’s PayID and the exact amount to copy, and you pay in your own bank app. Waves is not a bank and never holds your money.',
      },
      {
        q: 'Rent is weekly but bills are quarterly. Does that work?',
        a: 'Yes. Add each one when it is due and split it your way. The balance covers all of them, so you can settle whenever suits the house.',
      },
      {
        q: 'Can a housemate use it without installing the app?',
        a: 'Yes. They can open the group in a browser. Joining needs a free account.',
      },
    ],
  },
  {
    slug: 'split-rent-dubai-uae',
    title: 'Split rent and bills in Dubai and the UAE | Waves',
    description:
      'Split rent, DEWA, chiller, internet and groceries with flatmates in Dubai, Abu Dhabi and Sharjah. In dirhams, in Arabic or English, with no daily limits.',
    eyebrow: 'Flatmates in the UAE',
    h1: 'Split rent and bills with flatmates in Dubai and across the UAE',
    intro:
      'Rent cheques, DEWA, chiller, internet, the cleaner, groceries. One group keeps them in dirhams and shows each flatmate what they owe.',
    steps: [
      {
        title: 'Add who paid the big bills',
        body: 'When one flatmate covers the rent cheque or the deposit, add it once and split it. Everyone sees their share straight away.',
      },
      {
        title: 'Add the monthly ones',
        body: 'Type it, scan the bill or say it in Arabic, English, Hindi or Tamil. You check every entry before it is saved.',
      },
      {
        title: 'Settle in the app you use',
        body: 'Waves shows who pays whom. Copy your flatmate’s Aani number or bank details from the phone app, pay in your own app, then record it. Cash works too.',
      },
    ],
    points: [
      {
        title: 'In Arabic, right to left',
        body: 'The whole app is available in Arabic, and each person picks their own language, so a mixed flat can share one group.',
      },
      {
        title: 'Dirhams, and home currencies too',
        body: 'Each expense keeps the currency it was spent in. Useful when a flatmate pays for a flight or sends money home in another currency.',
      },
      {
        title: 'Rooms of different sizes',
        body: 'Split by exact amounts, shares or percentages, so the master bedroom pays its part and a partition pays less.',
      },
    ],
    faq: [
      {
        q: 'Does Waves pay my flatmate through Aani?',
        a: 'No. The phone app shows the number registered with Aani and the amount to copy. You make the payment in your bank’s app or the Aani app. Waves never holds your money.',
      },
      {
        q: 'Is the app in Arabic?',
        a: 'Yes, laid out right to left, and voice entry understands Arabic.',
      },
      {
        q: 'What does it cost in the UAE?',
        a: 'The Free plan has no time limit and has ads on some screens. Pro has no ads; your app store shows the local price before you subscribe.',
      },
    ],
  },
  {
    slug: 'europe-trip-expense-splitter',
    title: 'Split costs on a Europe trip, in any currency | Waves',
    description:
      'Split hotels, trains and dinners on a trip around Europe. Euros, francs, pounds and koruna in one group, with the rate you choose. Works without signal.',
    eyebrow: 'Trips around Europe',
    h1: 'Split the costs of a Europe trip, whatever the currency',
    intro:
      'Euros in Berlin and Barcelona, francs in Zurich, koruna in Prague, pounds in London. Add each cost as you pay it and let one group keep the total.',
    steps: [
      {
        title: 'Start one group for the trip',
        body: 'Pick the currency you want to settle in and share the link. Everyone adds what they pay along the way.',
      },
      {
        title: 'Add costs in the local currency',
        body: 'Each expense keeps the currency it was spent in. Use the day’s market rate, the rate your card gave you, or one rate for the whole trip.',
      },
      {
        title: 'Settle once at the end',
        body: 'Waves works out a short list of payments. Pay by bank transfer, Wise, Revolut, PayPal or cash, then record it.',
      },
    ],
    points: [
      {
        title: 'Works on the train',
        body: 'Adding, editing and splitting work with no signal. Expenses are saved on your phone and sync when you reconnect.',
      },
      {
        title: 'Not everyone joins everything',
        body: 'Choose who was there for each cost, so the friend who skipped the museum does not pay for it.',
      },
      {
        title: 'No limit on currencies',
        body: 'Every ISO 4217 currency is included on the Free plan, with unlimited people and expenses.',
      },
    ],
    faq: [
      {
        q: 'Which exchange rate does Waves use?',
        a: 'You choose: the day’s market rate, the rate you actually got for one bill, or one rate for the whole trip. The rate is fixed when the expense is saved, so old totals do not move.',
      },
      {
        q: 'Can we settle with an IBAN?',
        a: 'Yes. The Waves phone app can show the other person’s IBAN and the amount to copy. You make the transfer in your own bank app, then record it.',
      },
      {
        q: 'Is the app in German, French or Spanish?',
        a: 'Not yet. The app is in English, Hindi, Tamil and Arabic.',
      },
    ],
  },
  {
    slug: 'bali-trip-expense-splitter',
    title: 'Split Bali trip costs in rupiah or your currency | Waves',
    description:
      'Split the villa, scooters, drivers and dinners on a Bali trip. Add costs in rupiah, settle in your own currency, and keep going without signal.',
    eyebrow: 'Trips to Bali and Indonesia',
    h1: 'Split the costs of a Bali trip without counting zeros',
    intro:
      'The villa was paid in dollars, the driver in cash, dinner in rupiah. Put it all in one group and settle in one currency when you get home.',
    steps: [
      {
        title: 'Set up the group before you fly',
        body: 'Add the villa and flights that are already paid, and choose the currency you want to settle in.',
      },
      {
        title: 'Add rupiah as you spend',
        body: 'Type or say “dinner 850,000 rupiah”, or scan the receipt. Waves shows the amount so you can check the zeros before saving.',
      },
      {
        title: 'Settle at home',
        body: 'Waves converts each cost at the rate you chose and shows who pays whom. Pay by bank transfer, PayID, Wise, PayPal or cash, then record it.',
      },
    ],
    points: [
      {
        title: 'Cash counts too',
        body: 'Scooters, warungs and drivers often take cash. Add it in a few seconds, before anyone forgets.',
      },
      {
        title: 'Your rate, not a guess',
        body: 'Use the rate from the ATM or money changer for the whole trip, so the numbers match what you really paid.',
      },
      {
        title: 'No signal needed',
        body: 'Add expenses on the boat or up the volcano. They are saved on your phone and sync later.',
      },
    ],
    faq: [
      {
        q: 'Can friends in different countries settle up?',
        a: 'Yes. Each person can pay in their own way, such as a bank transfer, Wise, Revolut or PayPal, and you record the payment in Waves.',
      },
      {
        q: 'Does Waves work with QRIS, GoPay or DANA?',
        a: 'Waves does not connect to them. Pay in the app you already use, then add the expense or record the payment in Waves.',
      },
      {
        q: 'Is it free?',
        a: 'Yes, with unlimited people, expenses and currencies. Free has ads on some screens; Pro has none.',
      },
    ],
  },
];

export const findUseCase = (slug: string) => useCases.find((u) => u.slug === slug);
