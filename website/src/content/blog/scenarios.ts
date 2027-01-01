import type { Post } from './types';

const img = '/blog/scenarios';

export const post: Post = {
  slug: 'scenarios',
  title: 'Scenarios: who pays what when families share a trip',
  seoTitle: 'Splitting a trip between families: 5 worked scenarios',
  description:
    'Five trips with families, couples, kids and single friends, worked out to the cent: which split to choose, what each household owes and who pays whom.',
  date: '2026-12-30',
  updated: '2026-12-30',
  author: 'The Waves team',
  tags: ['trips', 'families', 'worked example'],
  image: {
    src: `${img}/hero.webp`,
    alt: 'Family balances in Waves for three trips: a ski cabin in euros, a beach villa in pounds and a family reunion in dollars.',
    width: 1520,
    height: 760,
  },
  takeaways: [
    'One bedroom each: split the stay the same per family. Food and transport: split by size.',
    'Count a child as half a share, if your group agrees, and leave a family out of any bill it had no part in.',
    'Someone arrives late: add the stay as two bills, one for the early nights and one for the rest.',
  ],
  faq: [
    {
      q: 'Should a family of four pay twice as much as a couple?',
      a: 'It depends on the bill. For groceries, by size is usually fair. For a house where each household gets one bedroom, many groups prefer the same amount per household. In Waves you choose on each bill.',
    },
    {
      q: 'How do you count children?',
      a: 'There is no single rule. In Waves an adult is one share and you can mark a person as a child, which makes them half a share in every split by size.',
    },
    {
      q: 'How do you split a stay when one family arrives late?',
      a: 'Divide the price by nights and add it as separate bills. Leave the late family out of the nights before they arrived.',
    },
  ],
  body: [
    'Every group trip with families has one awkward question in it. Is a bedroom worth the same to four people as to two? Does a six-year-old pay for wine country? Here are five trips, each with one of those questions, and what each household ends up paying.',
    'A “share” below is one adult. A child is half a share. Waves shows a family as one line with one balance, and one person settles for it.',
    {
      link: '/en/blog/families-in-a-group-trip',
      text: 'New to this? Start with how families in a group work',
    },

    { h: '1. Three bedrooms, two couples and a friend' },
    'Elena and Marco, Nina and Tom, and Sam rent a ski cabin with three bedrooms. Sam sleeps alone in a room just as good as the others.',
    'The question: does Sam pay one fifth of the cabin, or one third? By person, Sam would pay €180 and each couple €360. But the cabin was chosen for its three bedrooms, so the group splits it the same per household: €300 each.',
    {
      img: `${img}/ski-cabin-same.webp`,
      alt: 'Splitting €900 by family with Same chosen in Waves: Elena and Marco €300, Nina and Tom €300, and Sam on their own.',
      width: 880,
      height: 1477,
      phone: true,
      caption: 'Each family pays: Same. One tap, for this bill only.',
    },
    'Food is different, because two people eat more than one. Groceries and dinner go by size.',
    {
      table: {
        caption: 'Ski cabin',
        head: ['Bill', 'Elena and Marco', 'Nina and Tom', 'Sam'],
        rows: [
          ['Cabin €900, same each, Elena paid', '€300', '€300', '€300'],
          ['Groceries €150, by size, Sam paid', '€60', '€60', '€30'],
          ['Dinner €200, by size, Tom paid', '€80', '€80', '€40'],
          ['Balance', '+€460', '−€240', '−€220'],
        ],
      },
    },
    'To settle: Nina sends Elena €240 and Sam sends Elena €220. Tom paid for dinner, and it counted for him and Nina together.',

    { h: '2. A family of four and a couple' },
    'Meera and Raj Patel bring Asha and Rohan, both under ten, to a beach villa with Kate and Ben.',
    'The question: do the children count as people? If every head counts, the Patels pay two thirds of everything. The group agrees on half shares for the children, so the Patels are 3 shares and Kate and Ben are 2.',
    {
      table: {
        caption: 'Beach villa',
        head: ['Bill', 'Patel family', 'Kate and Ben'],
        rows: [
          ['Villa £1,000, Meera paid', '£600', '£400'],
          ['Car hire £250, Ben paid', '£150', '£100'],
          ['Balance', '+£250', '−£250'],
        ],
      },
    },
    {
      img: `${img}/beach-villa.webp`,
      alt: 'Waves balances: Patel family +£250, Kate and Ben −£250. Kate and Ben (Kate) pays you £250.',
      width: 880,
      height: 946,
      phone: true,
      caption: 'Six people, one payment.',
    },
    'Split person by person with every head equal, the same trip takes five payments, and two of the people making them are in primary school.',

    { h: '3. Three generations, and a dinner on us' },
    'Ada and Chidi Okafor come with Zoe and Eli. Lina and Omar Haddad come with Noor. Rose and George are the grandparents, and it is their anniversary.',
    'The question: how do you treat someone to dinner without breaking the sums? Leave them out of that bill. Tap the grandparents off, and the $550 goes between the other two families only.',
    {
      img: `${img}/family-reunion-left-out.webp`,
      alt: 'Splitting a $550 dinner in Waves with Grandparents switched off: Okafor family $300 and Haddad family $250.',
      width: 880,
      height: 1553,
      phone: true,
      caption: 'The grandparents are switched off for this one bill.',
    },
    {
      table: {
        caption: 'Family reunion',
        head: ['Bill', 'Okafor', 'Haddad', 'Grandparents'],
        rows: [
          ['House $1,500, Ada paid', '$600', '$500', '$400'],
          ['Anniversary dinner $550, Omar paid', '$300', '$250', 'left out'],
          ['Groceries $300, Rose paid', '$120', '$100', '$80'],
          ['Balance', '+$480', '−$300', '−$180'],
        ],
      },
    },
    {
      img: `${img}/family-reunion.webp`,
      alt: 'Waves balances: Okafor family +$480, Haddad family −$300, Grandparents −$180, settled in two payments to Ada.',
      width: 880,
      height: 1175,
      phone: true,
      caption: 'Nine people and two payments. Person by person, it would be eight.',
    },

    { h: '4. A parent with two kids, and two friends' },
    'Priya brings Ari and Leo to a cottage on the coast. Jordan and Sam come on their own.',
    'The question: is one adult with two children a family? Yes. Priya and the kids are 2 shares, and Jordan and Sam are 1 each. By head, Priya would pay $288 of the $480 cottage. By family, with children at half, it is $240.',
    {
      table: {
        caption: 'Cottage and coast',
        head: ['Bill', 'Priya and the kids', 'Jordan', 'Sam'],
        rows: [
          ['Cottage $480, Priya paid', '$240', '$120', '$120'],
          ['Fuel $80, Jordan paid', '$40', '$20', '$20'],
          ['Wine tasting $90, Sam paid', 'left out', '$45', '$45'],
          ['Balance', '+$200', '−$105', '−$95'],
        ],
      },
    },
    {
      img: `${img}/cottage-and-coast.webp`,
      alt: 'Waves balances: Priya and the kids +$200, Jordan −$105, Sam −$95. Jordan pays you $105 and Sam pays you $95.',
      width: 880,
      height: 1088,
      phone: true,
      caption: "Priya's screen. Two friends, two payments.",
    },

    { h: '5. One family arrives two days late' },
    'Linh and Minh Nguyen and their friend Lee book four nights in a city flat for $1,200. Paolo and Gia Rossi join for the last two nights. Lee paid for all of it.',
    'The question: what does a late arrival owe? Turn the stay into two bills of $600. The Rossis are left out of the first.',
    {
      table: {
        caption: 'Four nights in the city',
        head: ['Bill', 'Nguyen', 'Rossi', 'Lee'],
        rows: [
          ['Nights 1 and 2, $600', '$400', 'left out', '$200'],
          ['Nights 3 and 4, $600', '$240', '$240', '$120'],
          ['Balance', '−$640', '−$240', '+$880'],
        ],
      },
    },
    {
      img: `${img}/four-nights.webp`,
      alt: 'Waves balances: Nguyen family −$640, Rossi family −$240, Lee +$880. You pay Lee $640, and Rossi family (Paolo) pays Lee $240.',
      width: 880,
      height: 1264,
      phone: true,
      caption: "Linh's screen: one payment to make, for both of them.",
    },

    { h: 'All five side by side' },
    {
      table: {
        caption: 'Payments needed to settle: person by person with every head equal, and by family',
        head: ['Trip', 'People', 'By person', 'By family'],
        rows: [
          ['Ski cabin', '5', '4', '2'],
          ['Beach villa', '6', '5', '1'],
          ['Family reunion', '9', '8', '2'],
          ['Cottage and coast', '5', '4', '2'],
          ['Four nights in the city', '5', '4', '2'],
        ],
      },
    },
    { h: 'Which split should you pick?' },
    {
      list: [
        'One bedroom per household: by family, same each.',
        'Food, fuel and most shared things: by family, by size.',
        'Tickets, passes and drinks: by person, or only the people who had them.',
        'Someone was not there, or is being treated: leave them out of that bill.',
        'Different dates: one bill per block of nights.',
      ],
    },
    {
      link: '/en/tools/family-trip',
      text: 'Try your own numbers in the free family trip calculator',
    },
    'The people and prices here are made up. The screens are the Waves web app with each trip entered in it, and every figure comes from the app itself.',
  ],
};
