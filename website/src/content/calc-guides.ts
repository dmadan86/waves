import { answer, brief, type ToolSlug, type ToolState } from '@/lib/calc-results';

/*
 * What each calculator page says around its tool: the question it answers, how the sum is done, and
 * worked examples. The example answers come from lib/calc-results.ts, the same code the tool runs.
 */

export interface Example {
  title: string;
  body: string;
  lines: string[];
  /** Fills in the calculator. Left out where there is nothing to fill in. */
  seed?: object;
}

export interface Source {
  label: string;
  href: string;
  /** What it backs up, and when it was read. */
  note: string;
}

export interface Guide {
  /** One sentence: what somebody leaves with. Under the heading, and on the index page. */
  intro: string;
  question: string;
  answer: string;
  how: [name: string, rule: string][];
  examplesTitle: string;
  examples: Example[];
  /** Rounding, what is left out, and what is our own estimate. */
  limits: string;
  sources?: Source[];
  related: [slug: string, why: string][];
}

function ex<K extends ToolSlug>(
  slug: K,
  title: string,
  body: string,
  seed: Partial<ToolState<K>>,
): Example {
  return { title, body, seed, lines: brief(answer(slug, seed)) };
}

const people = ['Ana', 'Ben', 'Cy'];
const two = ['Ana', 'Ben'];
const all = [true, true, true];

const CENTS =
  'Amounts are worked out in whole cents, or the smallest unit of your currency. Leftover cents go one each to people in list order, so the parts always add up to the total.';
const EITHER =
  'Amounts are worked out in whole cents, or the smallest unit of your currency. In an equal split, leftover cents go one each to people in list order. In any other split, a leftover cent goes to whoever lost the most to rounding. The parts always add up to the total.';
const WEIGHTED =
  'Amounts are worked out in whole cents, or the smallest unit of your currency. A leftover cent goes to whoever lost the most to rounding, so the parts always add up to the total.';

const units: Source = {
  label: 'NIST Guide to the SI, Appendix B.9',
  href: 'https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9',
  note: 'The mile (1.609344 km), the US gallon (3.785412 litres) and the UK gallon (4.54609 litres). Read 26 December 2026.',
};
const ecb: Source = {
  label: 'European Central Bank, euro reference exchange rates',
  href: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
  note: 'Usually updated around 16:00 CET on working days, except TARGET closing days. Read 26 December 2026.',
};

export const guides: Record<string, Guide> = {
  'restaurant-bill-calculator': {
    intro: 'Add tax and tip, then see what each person at the table owes.',
    question: 'How do you split a restaurant bill with tax and tip?',
    answer:
      'Add the tax and the tip to the food and drink, then divide the total between everyone at the table. If people ordered very different amounts, give each person their own food plus the same proportion of the tax and tip.',
    how: [
      ['Tax', 'food and drink × tax percent, or the tax amount printed on the receipt'],
      ['Tip', 'tip percent × food and drink, or × food, drink and tax if you tip on the total'],
      ['Equally', '(food and drink + tax + tip) ÷ people'],
      ['By what each ordered', 'own food + (tax + tip) × own food ÷ everyone’s food'],
    ],
    examplesTitle: 'What does a $100 dinner cost each person?',
    examples: [
      ex(
        'restaurant-bill-calculator',
        'Three people, split equally',
        'A $100.00 bill with 8% tax and an 18% tip on the pre-tax amount.',
        { people, food: '100', foods: ['', '', ''] },
      ),
      ex(
        'restaurant-bill-calculator',
        'By what each person ordered',
        'The same bill, where Ana ordered $20.00, Ben $30.00 and Cy $50.00.',
        { people, food: '100', mode: 'food', foods: ['20', '30', '50'] },
      ),
      ex(
        'restaurant-bill-calculator',
        'Tip on the total',
        'The same bill with the 18% tip worked out after tax. Each person pays a little more.',
        { people, food: '100', tipOn: 'post', foods: ['', '', ''] },
      ),
    ],
    limits: `Tax and tip are each rounded to the nearest cent, half a cent up. ${EITHER} Tipping customs differ by country, so the 18% here is only a starting number.`,
    related: [
      ['split-bill-calculator', 'Split a bill that has no tax or tip to add.'],
      ['tools/settle-up', 'Several people paid? Work out who pays whom.'],
      ['trip-expense-calculator', 'Share the costs of a whole trip.'],
    ],
  },
  'split-bill-calculator': {
    intro: 'Split any bill equally, by amounts, shares or percent, or item by item.',
    question: 'How do you split a bill when people owe different amounts?',
    answer:
      'Give each person an amount, a number of shares or a percentage, and check that the parts add up to the bill. This calculator shows what is still unassigned, and never leaves a cent over.',
    how: [
      ['Equally', 'bill ÷ people'],
      ['By amounts', 'each person’s own amount; together they must equal the bill'],
      ['By shares', 'bill × own shares ÷ all shares'],
      ['By percent', 'bill × own percent; the percentages must make exactly 100%'],
      ['Item by item', 'each item ÷ the people ticked for it, then added up per person'],
    ],
    examplesTitle: 'What do three ways to split look like?',
    examples: [
      ex(
        'split-bill-calculator',
        'Equally',
        '$100.00 between 3 people. It does not divide evenly, so one person pays the extra cent.',
        { people, total: '100' },
      ),
      ex(
        'split-bill-calculator',
        'By shares',
        '$90.00, where Ana has 2 shares and Ben and Cy have 1 each. Good for a couple sharing with friends.',
        { people, total: '90', mode: 'shares', shares: ['2', '1', '1'] },
      ),
      ex(
        'split-bill-calculator',
        'By percent',
        '$100.00, where Ana pays 50%, Ben 30% and Cy 20%.',
        { people, total: '100', mode: 'percent', percent: ['50', '30', '20'] },
      ),
    ],
    limits: `${EITHER} It splits one bill at a time and does not add tax or a tip.`,
    related: [
      ['restaurant-bill-calculator', 'Add tax and a tip before you split.'],
      ['rent-split-calculator', 'Split rent by room size.'],
      ['tools/income-split', 'Split costs by what each person earns.'],
    ],
  },
  'tools/settle-up': {
    intro: 'Turn a tangle of who owes whom into a short list of payments.',
    question: 'How do you simplify debts in a group?',
    answer:
      'For each person, add up what they are owed and take away what they owe. Then let the person who owes most pay the person who is owed most, and repeat until everyone is at zero.',
    how: [
      ['Balance', 'everything a person is owed − everything they owe'],
      ['Payment', 'the smaller of the largest debt and the largest credit, then repeat'],
    ],
    examplesTitle: 'What happens to three debts?',
    examples: [
      ex(
        'tools/settle-up',
        'Three debts become one payment',
        'Ana owes Ben $50.00, Ben owes Cy $50.00 and Ana owes Cy $20.00. Ben would only pass the money on.',
        { people },
      ),
      ex(
        'tools/settle-up',
        'A circle disappears',
        'Ana owes Ben $10.00, Ben owes Cy $10.00 and Cy owes Ana $10.00. Nobody has to pay anything.',
        {
          people,
          debts: [
            { from: 0, to: 1, amount: '10' },
            { from: 1, to: 2, amount: '10' },
            { from: 2, to: 0, amount: '10' },
          ],
        },
      ),
    ],
    limits:
      'The list never needs more payments than one fewer than the number of people. In some groups an even shorter list exists, so we do not claim it is always the fewest. Nobody ends up paying more in total than they owed.',
    related: [
      ['trip-expense-calculator', 'Start from expenses instead of debts.'],
      ['split-bill-calculator', 'Work out the shares of one bill first.'],
      ['tools/splitwise-viewer', 'Look at balances in a Splitwise export.'],
    ],
  },
  'tools/splitwise-viewer': {
    intro: 'Open a Splitwise CSV export and see spending, balances and the biggest expenses.',
    question: 'How do you open a Splitwise CSV export?',
    answer:
      'Export one group from Splitwise as a spreadsheet, then choose that file here. Your browser reads it on your device and shows spending by category and month, each person’s balance and the biggest expenses. The file is never uploaded.',
    how: [
      ['Total spent', 'the Cost column added up, without payments between people'],
      ['Balance', 'a person’s own column added up; above zero means they are owed money'],
      ['Currencies', 'each currency has its own totals and is never added to another'],
    ],
    examplesTitle: 'What does the file look like?',
    examples: [
      {
        title: 'The first line',
        body: 'The file starts with these columns, followed by one for each person:',
        lines: ['Date, Description, Category, Cost, Currency, Ana, Ben'],
      },
      {
        title: 'One person’s column',
        body: 'It holds what they paid minus what they owed on each row. Ana has 15.00 on one row and -5.00 on the next.',
        lines: ['Ana is owed 10.00'],
      },
    ],
    limits:
      'It reads exports in English, up to 5 MB. Rows with a date it cannot read are counted and left out. Waves is not affiliated with Splitwise.',
    related: [
      ['tools/settle-up', 'Turn balances into payments.'],
      ['trip-expense-calculator', 'Work out a new trip from scratch.'],
      ['tools/trip-wrapped', 'Make a fun recap of a trip.'],
    ],
  },
  'trip-expense-calculator': {
    intro: 'Enter who paid for what on a trip and see who pays whom.',
    question: 'How do you split expenses on a group trip?',
    answer:
      'List every expense with who paid and who shared it. Each person’s balance is what they paid minus their share. People below zero pay people above zero, and that settles the whole trip.',
    how: [
      ['Share', 'each expense ÷ the people ticked for it'],
      ['Balance', 'everything a person paid − all of their shares'],
      ['Payments', 'whoever owes most pays whoever is owed most, until everyone is even'],
    ],
    examplesTitle: 'Who pays whom after a trip?',
    examples: [
      ex(
        'trip-expense-calculator',
        'Everyone pays for something',
        'Ana paid $300.00, Ben $120.00 and Cy $60.00, all shared by three.',
        {
          people,
          spends: [
            { what: 'Stay', amount: '300', paidBy: 0, among: all },
            { what: 'Car', amount: '120', paidBy: 1, among: all },
            { what: 'Food', amount: '60', paidBy: 2, among: all },
          ],
        },
      ),
      ex(
        'trip-expense-calculator',
        'Only some people share an expense',
        'Ana paid $300.00 for all three. Ben paid $90.00 for a dinner that Cy skipped.',
        { people },
      ),
      ex(
        'trip-expense-calculator',
        'One person pays for everything',
        'Ana books the $300.00 stay and all three share it.',
        { people, spends: [{ what: 'Stay', amount: '300', paidBy: 0, among: all }] },
      ),
    ],
    limits: `${CENTS} Everything is in one currency, so convert foreign spending first. The list of payments is short but not promised to be the shortest possible.`,
    related: [
      ['tools/family-trip', 'Count children as part of an adult.'],
      ['tools/currency', 'Convert foreign spending before you add it.'],
      ['tools/trip-wrapped', 'Turn the trip into a recap to share.'],
    ],
  },
  'tools/family-trip': {
    intro: 'Split a holiday between families of different sizes and see who pays whom.',
    question: 'How do you split holiday costs between families?',
    answer:
      'Count people, not families. Give each adult one full share and each child an agreed part of one, then split the total by those shares. What a family has already paid comes off its share.',
    how: [
      ['Family shares', 'adults + children × the child percent'],
      ['Fair share', 'total paid × family shares ÷ all shares'],
      ['To settle', 'paid so far − fair share'],
    ],
    examplesTitle: 'What changes when a child counts as half?',
    examples: [
      ex(
        'tools/family-trip',
        'A child counts as half',
        'The Garcias are 2 adults and 2 children and paid $1,200.00. The Lees are 2 adults and paid $300.00.',
        {
          families: [
            { name: 'The Garcias', adults: '2', kids: '2', paid: '1200' },
            { name: 'The Lees', adults: '2', kids: '0', paid: '300' },
          ],
        },
      ),
      ex(
        'tools/family-trip',
        'Everyone counts the same',
        'The same trip with a child counted as 100% of an adult. The bigger family carries more.',
        {
          kid: '100',
          families: [
            { name: 'The Garcias', adults: '2', kids: '2', paid: '1200' },
            { name: 'The Lees', adults: '2', kids: '0', paid: '300' },
          ],
        },
      ),
    ],
    limits: `The child percent is for you to agree; 50% is only where the calculator starts. ${WEIGHTED}`,
    related: [
      ['trip-expense-calculator', 'Split by expense when not everyone joined in.'],
      ['tools/airbnb-split', 'Share the rental by nights or rooms.'],
      ['tools/travel-budget', 'Plan the cost before you book.'],
    ],
  },
  'tools/airbnb-split': {
    intro: 'Split a holiday rental by nights or rooms, with the fees shared by everyone.',
    question: 'How do you split an Airbnb when people stay different nights?',
    answer:
      'Take the cleaning and service fees out first and share those equally, because they cost the same however long you stay. Then split the rest by the nights each person stays.',
    how: [
      ['Fees', 'cleaning and service fees ÷ people'],
      ['By nights', '(total − fees) × own nights ÷ everyone’s nights'],
      ['By room', '(total − fees) × own room shares ÷ all room shares'],
    ],
    examplesTitle: 'What would a $900 stay cost each guest?',
    examples: [
      ex(
        'tools/airbnb-split',
        'By nights stayed',
        '$900.00 with $150.00 of fees in it. Ana and Ben stay 3 nights and Cy stays 1.',
        { people },
      ),
      ex(
        'tools/airbnb-split',
        'By room',
        'The same stay, where Ana has a private room (2 shares), Ben a place in a shared room (1) and Cy the sofa (0.5).',
        { people, mode: 'b' },
      ),
    ],
    limits: `The room shares are a suggestion, not a rule. ${WEIGHTED} Fees are counted once, as part of the total you type.`,
    related: [
      ['tools/family-trip', 'Split between families with children.'],
      ['guest-stay-cost-calculator', 'Somebody staying at your home instead?'],
      ['trip-expense-calculator', 'Share the rest of the trip.'],
    ],
  },
  'tools/fuel-cost': {
    intro: 'Work out what a drive costs in fuel and what each passenger owes.',
    question: 'How do you work out the fuel cost of a trip?',
    answer:
      'Divide the distance by your fuel economy to get the fuel used, then multiply by the price. For litres per 100 km, multiply the distance by that figure and divide by 100. Add tolls and parking, then divide by the people sharing.',
    how: [
      ['Fuel used', 'distance ÷ mpg or km per litre, or distance × litres per 100 km ÷ 100'],
      ['Fuel cost', 'fuel used × price, rounded once at the end'],
      ['Round trip', 'the one-way distance × 2; tolls and parking are not doubled'],
      ['Each person', '(fuel cost + tolls and parking) ÷ people'],
    ],
    examplesTitle: 'What does a 300 mile drive cost?',
    examples: [
      ex(
        'tools/fuel-cost',
        'Miles and gallons',
        '300 miles at 30 miles per US gallon, with gas at $3.50 a gallon, between 4 people.',
        {},
      ),
      ex(
        'tools/fuel-cost',
        'Kilometres and litres',
        '500 km at 7 litres per 100 km, with fuel at €1.60 a litre, between 4 people.',
        {
          currency: 'EUR',
          distance: '500',
          unit: 'km',
          economy: '7',
          economyUnit: 'l100km',
          price: '1.60',
          per: 'litre',
        },
      ),
    ],
    limits:
      'It covers fuel, tolls and parking, not wear, insurance or charging an electric car. Real driving often uses more than the official figure, so your own average is the better number.',
    sources: [units],
    related: [
      ['tools/travel-budget', 'Plan the rest of the trip.'],
      ['trip-expense-calculator', 'Share more than the fuel.'],
      ['tools/currency', 'Buying fuel in another currency.'],
    ],
  },
  'tools/travel-budget': {
    intro: 'Add up a trip before you go and see the total and the cost per person.',
    question: 'How do you plan a travel budget?',
    answer:
      'Separate what you pay once, such as flights, from what you pay per night and per day. Multiply each by people, nights or days, add them up, and keep some extra for surprises.',
    how: [
      ['Getting there', 'cost per person × travellers'],
      ['Place to stay', 'cost per night × nights'],
      ['Food, transport, activities', 'cost per person per day × travellers × days'],
      ['Extra', 'the subtotal × your extra percent'],
      ['Per person', 'total ÷ travellers, rounded up'],
    ],
    examplesTitle: 'What would a week for two cost?',
    examples: [
      ex(
        'tools/travel-budget',
        'Two people, seven days',
        'Flights at $400.00 each, a $120.00 room for 6 nights, and per person per day $40.00 for food, $10.00 for transport and $25.00 for activities, with 10% extra.',
        {},
      ),
      ex(
        'tools/travel-budget',
        'The same trip, sleeping with friends',
        'No nights to pay for. Everything else stays the same.',
        { nights: '0' },
      ),
    ],
    limits:
      'The prices are the ones you type; the calculator does not look any up. The 10% extra is a starting number. The per-person figure is rounded up, so that everyone saving it covers the trip.',
    related: [
      ['tools/currency', 'Convert prices into your own currency.'],
      ['tools/fuel-cost', 'Driving there? Work out the fuel.'],
      ['trip-expense-calculator', 'Settle up once you are back.'],
    ],
  },
  'tools/currency': {
    intro: 'Convert an amount, add your card fee, or use the rate your bank gave you.',
    question: 'How do you work out what a foreign purchase really costs?',
    answer:
      'Multiply the price by the exchange rate, then add your card’s foreign transaction fee. Published rates are a guide. Your bank sets its own rate, so for the exact figure use the one on your statement.',
    how: [
      ['Converted amount', 'amount × rate'],
      ['Cost with the fee', 'amount × rate × (1 + fee percent)'],
      ['Between two currencies', 'the euro reference rate of one ÷ the rate of the other'],
    ],
    examplesTitle: 'Why does a card charge more than the rate?',
    examples: [
      ex(
        'tools/currency',
        'At a rate of 0.90',
        '100 US dollars, if 1 USD were 0.90 EUR. This is an example rate, not today’s.',
        { own: '0.9' },
      ),
      ex(
        'tools/currency',
        'With a 3% card fee',
        'Something priced at 90 euros, if 1 EUR were 1.10 USD. This is an example rate, not today’s.',
        { amount: '90', from: 'EUR', to: 'USD', own: '1.1', fee: '3' },
      ),
    ],
    limits:
      'Rates are for information and are not an offer to exchange money. They cover about 30 currencies and are dated under the result. Any other currency works with a rate you type. The page asks for the whole public rate list, never your amount.',
    sources: [ecb],
    related: [
      ['tools/travel-budget', 'Plan a trip in your own currency.'],
      ['trip-expense-calculator', 'Share what you spent abroad.'],
      ['tools/fuel-cost', 'Work out fuel at foreign prices.'],
    ],
  },
  'tools/trip-wrapped': {
    intro: 'Turn a trip with friends into a recap you can save as a picture.',
    question: 'What goes into a trip recap?',
    answer:
      'The total, the cost per person, the biggest expense, what most of the money went on, who paid the most and who paid most often. It leaves out who owes money, on purpose.',
    how: [
      ['Per person', 'total ÷ people, rounded'],
      ['Paid the most', 'the largest sum paid by one person'],
      ['First to reach for the bill', 'whoever paid for the most things'],
      ['Ties', 'the person listed first gets the title'],
    ],
    examplesTitle: 'What does a recap look like?',
    examples: [
      ex(
        'tools/trip-wrapped',
        'A weekend by the sea',
        'Ana paid $600.00 for the beach house. Ben paid $45.00 for tacos and $150.00 for a boat tour.',
        { people, title: 'A weekend by the sea' },
      ),
    ],
    limits:
      'The picture is made on your device and shows only what you see in the preview: the trip’s name, the totals and the names in the recap. It does not work out debts.',
    related: [
      ['trip-expense-calculator', 'Work out who pays whom.'],
      ['tools/splitwise-viewer', 'See charts from a Splitwise export.'],
      ['tools/travel-budget', 'Plan the next one.'],
    ],
  },
  'rent-split-calculator': {
    intro: 'Split the rent between roommates, equally or by room size.',
    question: 'How do you split rent fairly between roommates?',
    answer:
      'Split it equally when the rooms are about the same. When one room is much bigger, split it by size: each person pays their room’s part of all the bedroom space.',
    how: [
      ['Equally', 'rent ÷ roommates'],
      ['By room size', 'rent × own room size ÷ all room sizes added together'],
    ],
    examplesTitle: 'What does each room pay on a $2,400 rent?',
    examples: [
      ex(
        'rent-split-calculator',
        'By room size',
        '$2,400.00 for rooms of 120, 100 and 80 square feet.',
        { people, mode: 'size', sizes: ['120', '100', '80'] },
      ),
      ex('rent-split-calculator', 'Equally', 'The same rent when the rooms are about the same.', {
        people,
      }),
    ],
    limits: `Only the bedrooms count: shared space such as the kitchen is left out, because everyone uses it. Use one unit for every room. ${WEIGHTED}`,
    related: [
      ['tools/income-split', 'Split by what each person earns instead.'],
      ['tools/electricity-split', 'Split the power bill too.'],
      ['guest-stay-cost-calculator', 'Work out a guest’s share.'],
    ],
  },
  'tools/electricity-split': {
    intro: 'Split a power bill by days at home or meter units, with fixed charges shared.',
    question: 'How do you split an electricity bill between roommates?',
    answer:
      'Share the fixed charges equally, because they are the same however much you use. Split the rest by use: by sub-meter units if you have them, or by the days each person was at home.',
    how: [
      ['Fixed charges', 'standing charge and meter rent ÷ people'],
      ['By days at home', '(bill − fixed charges) × own days ÷ everyone’s days'],
      ['By meter units', '(bill − fixed charges) × own units ÷ all units'],
      ['Units from a meter', 'this reading − the last reading'],
    ],
    examplesTitle: 'What if one roommate was away?',
    examples: [
      ex(
        'tools/electricity-split',
        'By days at home',
        'A $120.00 bill with $30.00 of fixed charges. Ana and Ben were home for 30 days, Cy for 15.',
        { people },
      ),
      ex(
        'tools/electricity-split',
        'By meter units',
        'The same bill in a home with sub-meters: Ana used 180 kWh, Ben 90 and Cy 90.',
        { people, mode: 'b', b: ['180', '90', '90'] },
      ),
    ],
    limits: `Days at home are a stand-in for use, not a measurement. Everyone’s units together may be less than the bill’s, because shared rooms use power too; that part is shared in the same proportion. ${WEIGHTED}`,
    related: [
      ['rent-split-calculator', 'Split the rent by room size.'],
      ['guest-stay-cost-calculator', 'Work out a guest’s share of the bills.'],
      ['split-bill-calculator', 'Split any other bill.'],
    ],
  },
  'tools/couple-split': {
    intro: 'List what each of you paid and see who owes whom, 50/50 or by income.',
    question: 'How should a couple split shared costs?',
    answer:
      'Agree a rule first: half each, in proportion to income, or a percentage of your own. Add up what each of you actually paid, compare it with that rule, and one payment makes you even.',
    how: [
      ['Fair share', 'shared costs × your part: half, your income ÷ both incomes, or your percent'],
      ['To be even', 'what you paid − your fair share'],
    ],
    examplesTitle: 'What does the same month look like both ways?',
    examples: [
      ex(
        'tools/couple-split',
        '50/50',
        'Ana paid the $1,500.00 rent and Ben paid $400.00 for groceries.',
        { names: two },
      ),
      ex(
        'tools/couple-split',
        'By income',
        'The same costs, where Ana brings home $4,000.00 a month and Ben $3,000.00.',
        { names: two, mode: 'income' },
      ),
    ],
    limits:
      'It does not say which rule is fair; that is for the two of you. Incomes are used for the sum only and are left out of the message you copy.',
    related: [
      ['tools/income-split', 'See what each of you has left over.'],
      ['tools/wedding-budget', 'Planning a wedding together?'],
      ['rent-split-calculator', 'Split rent with roommates.'],
    ],
  },
  'tools/income-split': {
    intro: 'Split shared costs by what each person earns and see what everyone has left.',
    question: 'How do you split bills based on income?',
    answer:
      'Add up everyone’s income and work out each person’s percentage of it. That percentage is their part of every shared cost, so everyone gives up the same part of their pay.',
    how: [
      ['Percentage', 'own pay ÷ everyone’s pay'],
      ['Own part', 'shared costs × own percentage'],
      ['Left over', 'own pay − own part'],
    ],
    examplesTitle: 'What does each person pay?',
    examples: [
      ex(
        'tools/income-split',
        'Two people',
        '$2,000.00 of shared costs. Ana takes home $5,000.00 a month and Ben $3,000.00.',
        { people: two },
      ),
      ex(
        'tools/income-split',
        'Three roommates',
        '$2,400.00 of rent and bills. They take home $6,000.00, $4,000.00 and $2,000.00.',
        { people, cost: '2400', pay: ['6000', '4000', '2000'] },
      ),
    ],
    limits: `Use the same kind of figure for everyone, either all before tax or all after. ${WEIGHTED} Pay, percentages and what is left are kept out of the message you copy.`,
    related: [
      ['tools/couple-split', 'Include what each of you already paid.'],
      ['rent-split-calculator', 'Split by room size instead.'],
      ['split-bill-calculator', 'Use percentages you have agreed.'],
    ],
  },
  'tools/wedding-budget': {
    intro: 'Turn one total into amounts for the venue, food, photos and the rest.',
    question: 'How do you divide a wedding budget?',
    answer:
      'Start with the total, give the most to what matters most to you, and keep something aside for surprises. Set each part as a percentage, and what is not planned yet stays visible.',
    how: [
      ['Each line', 'budget × its percent'],
      ['Not planned yet', 'budget − all the lines'],
      ['For each guest', 'budget ÷ guests, rounded'],
    ],
    examplesTitle: 'What does the guest list do to the budget?',
    examples: [
      ex(
        'tools/wedding-budget',
        '$20,000 and 80 guests',
        'The starting percentages, with 45% for the venue, food and drink.',
        {},
      ),
      ex(
        'tools/wedding-budget',
        '$15,000 and 60 guests',
        'Twenty fewer guests at the same cost for each guest saves $5,000.00.',
        { budget: '15000', guests: '60' },
      ),
    ],
    limits:
      'The starting percentages are our own suggestion, not an average of real weddings. Prices and traditions differ between countries, so change every line that does not fit.',
    related: [
      ['split-bill-calculator', 'Share the total between two families.'],
      ['tools/couple-split', 'Track what each of you has paid.'],
      ['tools/travel-budget', 'Plan the honeymoon.'],
    ],
  },
  'guest-stay-cost-calculator': {
    intro: 'See how much a guest could chip in for rent, utilities and groceries.',
    question: 'How much should a house guest contribute?',
    answer:
      'A guest can contribute their share of utilities and groceries for the nights they stay. If you include rent, Waves suggests a full per-person rent share for a private room, half for a shared room and a quarter for a sofa. The host and guest can agree on a different amount.',
    how: [
      [
        'Rent',
        'monthly rent ÷ 30 nights ÷ everyone in the home × nights stayed × the room’s weight (full, half or a quarter)',
      ],
      ['Utilities', 'monthly utilities ÷ 30 nights ÷ everyone in the home × nights stayed'],
      ['Groceries', 'daily groceries for the home ÷ everyone in the home × nights stayed'],
    ],
    // This page shows a table of lib/guest-stay.ts STAY_EXAMPLES in place of these.
    examplesTitle: 'What would a five-night stay cost?',
    examples: [],
    limits:
      'Waves counts a month as 30 nights, counts the guest once, and divides household costs across everyone in the home. The room weights are Waves’ own estimates. They are not a legal requirement or a rule of etiquette.',
    related: [
      ['rent-split-calculator', 'Split a regular rent between roommates, equally or by room size.'],
      ['split-bill-calculator', 'Split any one bill equally, by shares or by percent.'],
      ['trip-expense-calculator', 'Share the costs of a trip and see who owes whom.'],
    ],
  },
  'used-furniture-price-calculator': {
    intro: 'Estimate a fair price for used furniture from its age and condition.',
    question: 'How much is used furniture worth?',
    answer:
      'A simple estimate takes the price when new, lowers it for each year of the item’s usual life, then lowers it again for its condition. The result is a starting point for a talk, not a valuation.',
    how: [
      ['Life left', '1 − age ÷ usual life of that kind of item'],
      ['Condition', 'like new × 1, good × 0.85, fair × 0.65, worn × 0.45'],
      ['Fair price', 'price when new × life left × condition, and never below 10%'],
      ['Range', '10% either side of the fair price'],
    ],
    examplesTitle: 'What is a three year old sofa worth?',
    examples: [
      ex(
        'used-furniture-price-calculator',
        'A three year old sofa in good shape',
        'It cost $800.00 new. A sofa is given 10 years here, so 70% of its life is left.',
        {},
      ),
      ex(
        'used-furniture-price-calculator',
        'A mattress in fair condition',
        'It cost $600.00 new and is 4 years old, halfway through 8 years.',
        { price: '600', age: '4', type: 'bed', condition: 'fair' },
      ),
      ex(
        'used-furniture-price-calculator',
        'A very old table that still works',
        'It cost $400.00 new, 20 years ago. The estimate stops at 10% of the new price.',
        { price: '400', age: '20', type: 'table', condition: 'worn' },
      ),
    ],
    limits:
      'The lifespans and condition factors are Waves’ own everyday figures, not market data. Brand, demand and local prices can move the real number a long way. Antiques do not follow this at all.',
    related: [
      ['split-bill-calculator', 'Share the price between flatmates.'],
      ['contents-insurance-calculator', 'Add up what your things are worth.'],
      ['rent-split-calculator', 'Someone moving out? Split the rent again.'],
    ],
  },
  'noisy-neighbour-cost-calculator': {
    intro: 'Add up the hours of sleep a noisy neighbour takes from you.',
    question: 'How much sleep does a noisy neighbour cost you?',
    answer:
      'Multiply the disturbed nights a week by the weeks, then by the hours lost each night. If you like, put a value on an hour to see it as money. That figure is for perspective, not something you can claim.',
    how: [
      ['Disturbed nights', 'nights a week × months × 52 ÷ 12'],
      ['Sleep lost', 'disturbed nights × hours lost each night'],
      ['Value of your time', 'sleep lost × what an hour is worth to you, if you add it'],
    ],
    examplesTitle: 'How fast does it add up?',
    examples: [
      ex(
        'noisy-neighbour-cost-calculator',
        'Three bad nights a week for a month',
        'Two hours of sleep lost each time, with an hour valued at $15.00.',
        { months: '1', rate: '15' },
      ),
      ex(
        'noisy-neighbour-cost-calculator',
        'Three months of mild disturbance',
        'One hour lost on five nights a week.',
        { nights: '5', hours: '1', months: '3' },
      ),
    ],
    limits:
      'A month is counted as 52 ÷ 12 weeks. This is an estimate, not a medical or legal assessment, and it does not mean anyone owes you money. If noise is a regular problem, talk to your neighbour first, then your landlord or local council.',
    related: [
      ['rent-split-calculator', 'Noisier room? Agree a fairer rent.'],
      ['guest-stay-cost-calculator', 'Work out a guest’s share.'],
      ['contents-insurance-calculator', 'Check what cover you need at home.'],
    ],
  },
  'contents-insurance-calculator': {
    intro:
      'Add up what you own to see how much renters insurance to look for, and what a policy might return.',
    question: 'How much renters insurance do you need?',
    answer:
      'Start with what it would cost to replace everything you own, and look for contents cover of about that much. Whether the premium pays for itself is a separate question, and it depends mostly on how likely a claim is.',
    how: [
      ['Cover to look for', 'the cost of replacing each group of belongings, added up'],
      ['One claim', '25% of what you own, which is our assumption, minus the deductible'],
      ['Expected payout', 'one claim, after the deductible × the chance of a claim in a year'],
      ['Break-even chance', 'premium ÷ one claim, after the deductible'],
    ],
    examplesTitle: 'Is a $150 policy worth it?',
    examples: [
      ex(
        'contents-insurance-calculator',
        'Medium chance of a claim',
        'Belongings worth $8,000.00, a $150.00 premium, a $250.00 deductible and a 5% chance.',
        {},
      ),
      ex(
        'contents-insurance-calculator',
        'Lots of belongings, higher risk',
        'Belongings worth $30,000.00 and a 10% chance make the same policy look much better.',
        { value: '30000', chance: 'high' },
      ),
    ],
    limits:
      'The 2%, 5% and 10% chances are simple settings to choose from, not statistics for your area. The model leaves out liability cover, temporary housing, limits and exclusions. It is an estimate, not financial advice, so check what a real policy covers.',
    related: [
      ['used-furniture-price-calculator', 'Estimate what your furniture is worth now.'],
      ['rent-split-calculator', 'Split the rent with roommates.'],
      ['split-bill-calculator', 'Share a policy between flatmates.'],
    ],
  },
};
