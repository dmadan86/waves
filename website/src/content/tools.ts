import { common, type Calculator } from '@/content/calc-common';
import { formatMinor, settle, splitWeighted } from '@/lib/split-math';
import {
  convertMinor,
  coupleNet,
  debtNet,
  familyTrip,
  fuelCost,
  litresUsed,
  splitFixedAndUsage,
  travelBudget,
  tripWrapped,
} from '@/lib/tool-math';

/*
 * Copy for the pages under /tools. As in calculators.ts, every worked example is
 * computed with the function the tool itself uses.
 */

const usd = (m: number) => `$${formatMinor(m)}`;
const ABC = ['Ana', 'Ben', 'Cy'];
const lines = (names: string[], shares: number[]) => names.map((n, i) => `${n}: ${usd(shares[i])}`);
const pays = (names: string[], net: number[]) =>
  settle(net).map((p) => `${names[p.from]} pays ${names[p.to]} ${usd(p.amount)}`);

const FAMILIES = ['The Garcias', 'The Lees'];
const famHalf = familyTrip(
  [
    { adults: 2, kids: 2, paid: 120000 },
    { adults: 2, kids: 0, paid: 30000 },
  ],
  50,
)!;
const famFull = familyTrip(
  [
    { adults: 2, kids: 2, paid: 120000 },
    { adults: 2, kids: 0, paid: 30000 },
  ],
  100,
)!;

const nights = splitFixedAndUsage(90000, 15000, [300, 300, 100])!;
const rooms = splitFixedAndUsage(90000, 15000, [200, 100, 50])!;
const powerDays = splitFixedAndUsage(12000, 3000, [3000, 3000, 1500])!;
const powerUnits = splitFixedAndUsage(12000, 3000, [18000, 9000, 9000])!;

const usFuel = fuelCost(litresUsed(300 * 1.609344, 30, 'mpgus')!, 350, 'usgal');
const metricFuel = fuelCost(litresUsed(500, 7, 'l100km')!, 160, 'litre');

const halfNet = coupleNet([150000, 40000], [1, 1])!;
const incomeNet = coupleNet([150000, 40000], [400000, 300000])!;

const twoPay = splitWeighted(200000, [500000, 300000]);
const threePay = splitWeighted(240000, [600000, 400000, 200000]);

const chain = debtNet(3, [
  { from: 0, to: 1, amount: 5000 },
  { from: 1, to: 2, amount: 5000 },
  { from: 0, to: 2, amount: 2000 },
]);

const travel = travelBudget({
  travellers: 2,
  days: 7,
  nights: 6,
  getting: 40000,
  stay: 12000,
  food: 4000,
  local: 1000,
  fun: 2500,
  bufferBp: 1000,
});

const recap = tripWrapped(3, [
  { what: 'Beach house', kind: 'Stay', amount: 60000, paidBy: 0 },
  { what: 'Tacos', kind: 'Food', amount: 4500, paidBy: 1 },
  { what: 'Boat tour', kind: 'Fun', amount: 15000, paidBy: 1 },
])!;

const faqEnd = [common.data, common.free, common.waves];

export const tools: Calculator[] = [
  {
    slug: 'tools/family-trip',
    name: 'Family holiday calculator',
    title: 'Family holiday cost calculator: split by family | Waves',
    description:
      'Split a holiday between families fairly. Count children as part of an adult, enter what each family paid, and see who pays whom. Free, no sign-in.',
    h1: 'Family holiday calculator',
    intro:
      'Going away with another family? Count adults and children, enter what each family has paid, and see who pays whom.',
    examplesTitle: '2 ways to count children',
    examples: [
      {
        title: 'A child counts as half',
        body: 'The Garcias are 2 adults and 2 children and paid $1,200.00. The Lees are 2 adults and paid $300.00.',
        lines: [...lines(FAMILIES, famHalf.shares), ...pays(FAMILIES, famHalf.net)],
      },
      {
        title: 'Everyone counts the same',
        body: 'The same trip with a child counted as 100% of an adult. The bigger family carries more of the cost.',
        lines: [...lines(FAMILIES, famFull.shares), ...pays(FAMILIES, famFull.net)],
      },
    ],
    faq: [
      {
        q: 'How do you split holiday costs between families of different sizes?',
        a: 'Count people, not families. Give each adult a full share and each child part of one, add up the shares in each family, and split the total in that proportion. A family of 2 adults and 2 children at half a share each has 3 shares; a couple has 2.',
      },
      {
        q: 'How much should a child count?',
        a: 'That is for you to agree. Half an adult is a simple place to start. Small children who share a bed and eat little might count for less, and teenagers often count as adults. Set 0 if children should not count at all.',
      },
      {
        q: 'What if one family paid for almost everything?',
        a: 'Type what each family has paid so far. The calculator compares it with their fair share and shows who pays whom to make it even.',
      },
      common.leftover,
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/airbnb-split',
    name: 'Airbnb cost splitter',
    title: 'Airbnb cost splitter: by nights or by room | Waves',
    description:
      'Split an Airbnb or holiday rental by nights stayed, by room or equally. Cleaning and service fees are shared fairly. Free, any currency, no sign-in.',
    h1: 'Airbnb cost splitter',
    intro:
      'Split a holiday rental by nights stayed, by room or equally, with the cleaning and service fees shared by everyone.',
    examplesTitle: '2 fair ways to split a stay',
    examples: [
      {
        title: 'By nights stayed',
        body: 'A $900.00 stay with $150.00 of fees in it. Ana and Ben stay 3 nights, Cy stays 1. The fees are shared equally and the rest follows the nights.',
        lines: lines(ABC, nights),
      },
      {
        title: 'By room',
        body: 'The same stay, where Ana has a private room (2 shares), Ben a place in a shared room (1) and Cy the sofa (0.5).',
        lines: lines(ABC, rooms),
      },
    ],
    faq: [
      {
        q: 'How do you split an Airbnb when people stay different nights?',
        a: 'Take the fees out first and share those equally. Then split the rest by the number of nights each person stays, so someone there for 1 night pays a third of what someone there for 3 nights pays.',
      },
      {
        q: 'Should the cleaning fee be split equally?',
        a: 'Usually, yes. It is the same whether you stay one night or five, so everyone who uses the place shares it. If you would rather split everything by nights, set the fees to 0.',
      },
      {
        q: 'Should the person with the best room pay more?',
        a: 'Many groups think so. Choose By room and give better rooms more shares. Couples who share a room can be listed as two people with 1 share each.',
      },
      {
        q: 'Is this made by Airbnb?',
        a: 'No. Waves is not connected to Airbnb. It works for any rental, hotel or cabin: type the total you paid.',
      },
      common.leftover,
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/fuel-cost',
    name: 'Fuel cost calculator',
    title: 'Fuel cost calculator: split gas for a road trip | Waves',
    description:
      'Work out the fuel cost of a trip and split it between passengers. Miles or km, mpg, L/100 km or km/L, with tolls and parking. Free, no sign-in.',
    h1: 'Fuel cost calculator',
    intro:
      'Work out what the fuel for a drive costs and split it between everyone in the car. Works in miles or kilometres, gallons or litres.',
    examplesTitle: '2 worked examples',
    examples: [
      {
        title: 'Miles and gallons',
        body: 'A 300 mile drive in a car that does 30 miles per US gallon, with gas at $3.50 a gallon.',
        lines: [`Fuel: ${usd(usFuel)}`, `Between 4 people: ${usd(usFuel / 4)} each`],
      },
      {
        title: 'Kilometres and litres',
        body: 'A 500 km drive in a car that uses 7 litres per 100 km, with fuel at 1.60 a litre.',
        lines: [
          `Fuel: ${formatMinor(metricFuel)}`,
          `Between 4 people: ${formatMinor(metricFuel / 4)} each`,
        ],
      },
    ],
    faq: [
      {
        q: 'How do I work out the fuel cost of a trip?',
        a: 'Divide the distance by your fuel economy to get the gallons or litres you will use, then multiply by the price. For litres per 100 km, multiply the distance by that figure and divide by 100.',
      },
      {
        q: 'Should the driver pay a share of the fuel?',
        a: 'Groups do it both ways. Count the driver if everyone shares equally. Leave them out of the number of people if they get a free ride for driving or for the wear on their car.',
      },
      {
        q: 'Where do I find my fuel economy?',
        a: 'Many cars show an average on the dashboard. Official figures are often better than real driving, especially with a full car or a roof box, so your own average is the better number.',
      },
      {
        q: 'Are US and UK gallons different?',
        a: 'Yes. A UK gallon is about 4.55 litres and a US gallon about 3.79, so the same car has a higher mpg figure in the UK. Pick the right one for both economy and price.',
      },
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/electricity-split',
    name: 'Electricity bill splitter',
    title: 'Electricity bill splitter for roommates | Waves',
    description:
      'Split an electricity bill by days at home, by meter units or equally. Fixed charges are shared by everyone. Free, any currency, no sign-in.',
    h1: 'Electricity bill splitter',
    intro:
      'Split a power bill between roommates by days at home, by sub-meter units or equally, with the fixed charges shared by everyone.',
    examplesTitle: '2 fair ways to split a power bill',
    examples: [
      {
        title: 'By days at home',
        body: 'A $120.00 bill with $30.00 of fixed charges. Ana and Ben were home for 30 days, Cy for 15.',
        lines: lines(ABC, powerDays),
      },
      {
        title: 'By meter units',
        body: 'The same bill in a home with sub-meters: Ana used 180 kWh, Ben 90 and Cy 90.',
        lines: lines(ABC, powerUnits),
      },
    ],
    faq: [
      {
        q: 'How do you split an electricity bill fairly?',
        a: 'Share the fixed charges equally, because they are the same however much you use. Then split the rest by use: by sub-meter readings if you have them, or by the days each person was at home if you do not.',
      },
      {
        q: 'Should I pay when I was away?',
        a: 'Most people still share the fixed charges, and things like the fridge keep running. Choosing By days at home lowers your part of the usage without taking you off the bill.',
      },
      {
        q: 'What if one person uses the air conditioner or heater much more?',
        a: 'Without a sub-meter this has to be an agreement. One simple way is to add days for that person, for example 40 instead of 30, so they carry more of the usage.',
      },
      {
        q: 'Does it work for gas, water and internet?',
        a: 'Yes. Any bill with a fixed part and a part that depends on use works the same way. For internet, which rarely depends on use, choose Equally.',
      },
      common.leftover,
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/couple-split',
    name: 'Couple expense calculator',
    title: 'Couple expense calculator: 50/50 or by income | Waves',
    description:
      'Add the shared costs each of you paid and see who owes whom, split 50/50, by income or by your own percentage. Free, any currency, no sign-in.',
    h1: 'Couple expense calculator',
    intro:
      'List what each of you paid this month and see who owes whom, split 50/50, by income or by a percentage you choose.',
    examplesTitle: '2 ways to share the same month',
    examples: [
      {
        title: '50/50',
        body: 'Ana paid the $1,500.00 rent and Ben paid $400.00 for groceries.',
        lines: pays(ABC, [halfNet, -halfNet]),
      },
      {
        title: 'By income',
        body: 'The same costs, where Ana brings home $4,000.00 a month and Ben $3,000.00. Ana carries four sevenths of the total.',
        lines: pays(ABC, [incomeNet, -incomeNet]),
      },
    ],
    faq: [
      {
        q: 'Should couples split everything 50/50?',
        a: 'It is simple and works well when you earn about the same. When one of you earns much more, splitting by income leaves you both with a similar part of your pay for yourselves.',
      },
      {
        q: 'What counts as a shared cost?',
        a: 'Whatever you both agree on. Rent, bills, groceries and going out together are common. Personal things such as clothes, hobbies and gifts to each other are usually left out.',
      },
      {
        q: 'How often should we settle up?',
        a: 'Once a month suits most people, just after payday or when the rent goes out. One payment replaces lots of small ones.',
      },
      common.leftover,
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/income-split',
    name: 'Salary-based expense splitter',
    title: 'Split expenses by income calculator | Waves',
    description:
      'Split rent and bills in proportion to what each person earns, and see what everyone has left. Two people or more. Free, any currency, no sign-in.',
    h1: 'Salary-based expense splitter',
    intro:
      'Split shared costs in proportion to what each person earns, and see what everyone has left over.',
    examplesTitle: '2 worked examples',
    examples: [
      {
        title: 'Two people',
        body: '$2,000.00 of shared costs. Ana takes home $5,000.00 a month and Ben $3,000.00.',
        lines: lines(['Ana (62.5%)', 'Ben (37.5%)'], twoPay),
      },
      {
        title: 'Three roommates',
        body: '$2,400.00 of rent and bills. They take home $6,000.00, $4,000.00 and $2,000.00.',
        lines: lines(ABC, threePay),
      },
    ],
    faq: [
      {
        q: 'How do you split bills based on income?',
        a: 'Add up everyone’s income and divide each person’s income by the total. That percentage is their part of every shared cost. Someone who earns 60% of the money pays 60% of the bills.',
      },
      {
        q: 'Should I use pay before or after tax?',
        a: 'Take-home pay is usually fairer, because it is the money you can actually spend. What matters most is that everyone uses the same kind of figure and the same period.',
      },
      {
        q: 'What if somebody has no income right now?',
        a: 'Leave their pay at 0 and they pay nothing here. If you would like them to pay a little, type a small amount instead.',
      },
      {
        q: 'Is splitting by income fairer than splitting equally?',
        a: 'It depends on what you call fair. Equal means everyone pays the same amount. By income means everyone gives up the same part of their pay. Talk about it before you choose.',
      },
      common.leftover,
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/settle-up',
    name: 'Group debt settlement calculator',
    title: 'Settle up calculator: simplify group debts | Waves',
    description:
      'Enter who owes whom and get a short list of payments that settles the whole group. Debts that cancel out disappear. Free, any currency, no sign-in.',
    h1: 'Group debt settlement calculator',
    intro:
      'Type who owes whom, and get a short list of payments that settles everyone. Debts that cancel out disappear.',
    examplesTitle: '2 worked examples',
    examples: [
      {
        title: 'Three debts become one payment',
        body: 'Ana owes Ben $50.00, Ben owes Cy $50.00 and Ana owes Cy $20.00. Ben would only pass the money on, so Ben is left out.',
        lines: pays(ABC, chain),
      },
      {
        title: 'A circle disappears',
        body: 'Ana owes Ben $10.00, Ben owes Cy $10.00 and Cy owes Ana $10.00. Everyone owes as much as they are owed.',
        lines: ['Nobody pays anything'],
      },
    ],
    faq: [
      {
        q: 'How does simplifying debts work?',
        a: 'For each person, add up what they are owed and take away what they owe. That leaves one number each. Then the person who owes the most pays the person who is owed the most, and so on until everyone is at zero.',
      },
      {
        q: 'Does anyone pay more than before?',
        a: 'No. Everyone ends up with exactly the same amount of money as if every debt had been paid one by one. Only the number of payments changes.',
      },
      {
        q: 'Why am I paying somebody I never borrowed from?',
        a: 'Because the person you owed also owed them. Paying them directly saves a step. If that feels odd in your group, settle the original debts instead.',
      },
      {
        q: 'Is it always the fewest payments possible?',
        a: 'Not always. It never needs more payments than one fewer than the number of people, but in some groups an even shorter list exists.',
      },
      {
        q: 'I only know who paid for what. Can I still use it?',
        a: 'Use the trip expense calculator for that. It takes each expense, who paid and who shared it, and works out the debts for you.',
      },
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/currency',
    name: 'Currency converter',
    title: 'Currency converter with card fees | Waves',
    description:
      'Convert between currencies with European Central Bank reference rates, add your card fee, or use the rate your bank gave you. Free, no sign-in.',
    h1: 'Currency converter',
    intro:
      'Convert an amount with European Central Bank reference rates. Add your card fee, or type the rate your bank gave you.',
    examplesTitle: 'Why your card charges more',
    examples: [
      {
        title: 'The published rate',
        body: 'If 1 USD is 0.90 EUR, then 100 USD is worth:',
        lines: [`EUR ${formatMinor(convertMinor(10000, 0.9, 2, 2))}`],
      },
      {
        title: 'With a 3% card fee',
        body: 'You buy something for 90 EUR when 1 EUR is 1.10 USD. The fee is added on top.',
        lines: [
          `Without the fee: ${usd(convertMinor(9000, 1.1, 2, 2))}`,
          `With the fee: ${usd(convertMinor(9000, 1.1, 2, 2, 300))}`,
        ],
      },
    ],
    faq: [
      {
        q: 'Where do the rates come from?',
        a: 'They are the reference rates the European Central Bank publishes on working days. The date is shown under the result. They are for information and are not an offer to exchange money.',
      },
      {
        q: 'Why is my card statement different?',
        a: 'Banks and card networks set their own rates and may add a fee. For the exact figure, type the rate from your statement in Your own rate.',
      },
      {
        q: 'Which currencies can I convert?',
        a: 'Published rates cover the currencies the European Central Bank lists, about 30 of them. For any other currency, type its three-letter code and your own rate.',
      },
      {
        q: 'Should I pay in my own currency when a shop abroad offers it?',
        a: 'Usually not. The shop’s provider sets that rate and it often costs more. Paying in the local currency lets your own bank do the conversion.',
      },
      {
        q: 'Is the amount I type sent anywhere?',
        a: 'No. The page already contains the rates, and the sum is done in your browser.',
      },
      common.free,
      common.waves,
    ],
  },
  {
    slug: 'tools/wedding-budget',
    name: 'Wedding budget calculator',
    title: 'Wedding budget calculator and breakdown | Waves',
    description:
      'Turn one wedding budget into amounts for the venue, food, photos, clothes and more. Change any percentage and see the cost per guest. Free, no sign-in.',
    h1: 'Wedding budget calculator',
    intro:
      'Turn one total into an amount for the venue, food, photos, clothes and everything else. Change any line to suit your wedding.',
    examplesTitle: '2 worked examples',
    examples: [
      {
        title: 'From percent to money',
        body: 'With a $20,000.00 budget, a line set to 45% for the venue, food and drink gives:',
        lines: [usd(splitWeighted(2000000, [4500, 5500])[0])],
      },
      {
        title: 'What one more guest costs',
        body: 'The same $20,000.00 with 80 guests is $250.00 for each guest. Food, drink, chairs and invitations grow with the list, so a shorter list is often the biggest saving.',
        lines: [
          `80 guests: ${usd(2000000 / 80)} each`,
          `60 guests: ${usd(1500000 / 60)} each, for $15,000.00 in total`,
        ],
      },
    ],
    faq: [
      {
        q: 'How should I divide a wedding budget?',
        a: 'Start with what matters most to you two and give it more. The percentages here are only a starting point we chose, not an average of real weddings. Traditions and prices differ a lot between countries, so change them freely.',
      },
      {
        q: 'How much should I keep for surprises?',
        a: 'Keep something aside, because small costs add up late. The calculator starts with 10%. Lower it as you book things and know the real prices.',
      },
      {
        q: 'What if my percentages do not add up to 100%?',
        a: 'Below 100%, the rest is shown as not planned yet. Above 100%, the calculator asks you to bring it down.',
      },
      {
        q: 'Can two families share the cost?',
        a: 'Yes. Work out the budget here, then use the split bill calculator to share the total by percent. In Waves, both families can add what they pay to one group.',
      },
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/travel-budget',
    name: 'Travel budget planner',
    title: 'Travel budget planner: total and per person | Waves',
    description:
      'Plan what a trip will cost: flights, stay, food, transport and activities, with extra for surprises. See the total and per person. Free, no sign-in.',
    h1: 'Travel budget planner',
    intro:
      'Add up flights, a place to stay, food, transport and activities before you go, and see the total and the cost per person.',
    examplesTitle: 'A worked example',
    examples: [
      {
        title: 'Two people, seven days',
        body: 'Flights at $400.00 each, a $120.00 room for 6 nights, and per person per day $40.00 for food, $10.00 for transport and $25.00 for activities, with 10% extra.',
        lines: [
          `Getting there: ${usd(travel.getting)}`,
          `Place to stay: ${usd(travel.stay)}`,
          `Food, transport and activities: ${usd(travel.food + travel.local + travel.fun)}`,
          `Extra for surprises: ${usd(travel.buffer)}`,
          `Total: ${usd(travel.total)}, or ${usd(travel.perPerson)} each`,
        ],
      },
    ],
    faq: [
      {
        q: 'How do I plan a travel budget?',
        a: 'Split it into costs you pay once (flights, visas), costs per night (the room) and costs per day (food, transport, activities). Multiply each by people, nights or days, then add some extra.',
      },
      {
        q: 'Why are nights and days separate?',
        a: 'A trip usually has one more day than nights, and you may sleep on a plane or with friends. Count only the nights you pay for.',
      },
      {
        q: 'How much extra should I add?',
        a: 'The planner starts with 10%. Add more if prices are uncertain, if you travel in high season or if you have not booked much yet.',
      },
      {
        q: 'How do I keep to the budget once we are there?',
        a: 'Write down each expense as you pay it. In Waves, everyone on the trip can add what they paid, and the group sees the total and who owes whom.',
      },
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/trip-wrapped',
    name: 'Friendship expense recap',
    title: 'Trip wrapped: a recap of what your group spent | Waves',
    description:
      'Make a fun recap of a trip with friends: the total, the biggest expense and who always reached for the bill. Save it as a picture. Free, no sign-in.',
    h1: 'Friendship expense recap',
    intro:
      'Turn a trip with friends into a recap: what you spent, the biggest expense and who always reached for the bill. Save it as a picture to share.',
    examplesTitle: 'What a recap looks like',
    examples: [
      {
        title: 'A weekend by the sea',
        body: 'Ana paid $600.00 for the beach house. Ben paid $45.00 for tacos and $150.00 for a boat tour.',
        lines: [
          `We spent ${usd(recap.total)}`,
          `Biggest: ${recap.biggest.what}, ${usd(recap.biggest.amount)}`,
          `Paid the most: ${ABC[recap.topPayer]}, ${usd(recap.topPaid)}`,
          `First to reach for the bill: ${ABC[recap.mostOften]}, ${recap.mostTimes} times`,
        ],
      },
    ],
    faq: [
      {
        q: 'What is a trip recap?',
        a: 'A short, fun summary of what your group did with its money: the total, the cost per person, the biggest expense and who paid most often.',
      },
      {
        q: 'How do I share it?',
        a: 'Choose Save as picture to download a square image, or Copy as text to paste it into your group chat. The picture is made on your device.',
      },
      {
        q: 'Does it show who owes money?',
        a: 'No, on purpose. This one is for fun. Use the trip expense calculator to work out who pays whom.',
      },
      {
        q: 'What happens when two people tie?',
        a: 'The one listed first gets the title. Change the order of the names if you want to settle it another way.',
      },
      common.currency,
      ...faqEnd,
    ],
  },
  {
    slug: 'tools/splitwise-viewer',
    name: 'Splitwise CSV visualiser',
    title: 'Splitwise CSV viewer: charts from your export | Waves',
    description:
      'Open a Splitwise CSV export and see spending by category and month, balances and the biggest expenses. The file never leaves your device. No sign-in.',
    h1: 'Splitwise CSV visualiser',
    intro:
      'Open a Splitwise export and see spending by category and month, everyone’s balance and the biggest expenses. The file stays on your device.',
    examplesTitle: 'What you need',
    examples: [
      {
        title: 'A CSV export of one group',
        body: 'In Splitwise, open the group and look for the option to export it as a spreadsheet. The file starts with this line, followed by one column for each person:',
        lines: ['Date, Description, Category, Cost, Currency, Ana, Ben'],
      },
      {
        title: 'How the balance is worked out',
        body: 'Each person’s column holds what they paid minus what they owed. Adding up the column gives their balance.',
        lines: ['Ana: 15.00, then -5.00', 'Ana is owed 10.00'],
      },
    ],
    faq: [
      {
        q: 'Is my file uploaded?',
        a: 'No. Your browser opens and reads the file on your device. Nothing in it is sent to us or to anyone else, and it is gone when you close the page.',
      },
      {
        q: 'Why are payments not counted as spending?',
        a: 'A payment is one person paying another back, so counting it would count the same money twice. Payments still change the balances.',
      },
      {
        q: 'My group used several currencies. What happens?',
        a: 'Each currency is shown on its own, with its own totals and balances. They are never added together, because the file does not say which exchange rate you agreed.',
      },
      {
        q: 'Can I move the group to Waves?',
        a: 'Yes. In Waves, go to Settings, Your data, Import from Splitwise and choose the same file.',
      },
      {
        q: 'Is this made by Splitwise?',
        a: 'No. Waves is a separate app and is not affiliated with Splitwise. Splitwise is a trademark of its owner.',
      },
      common.free,
      common.waves,
    ],
  },
];
