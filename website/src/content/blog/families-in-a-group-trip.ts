import type { Post } from './types';

const img = '/blog/families-in-a-group-trip';

export const post: Post = {
  slug: 'families-in-a-group-trip',
  title: 'Two families and a friend, one trip: why splitting by person goes wrong',
  seoTitle: 'Split a trip by family, not by person: a worked example',
  description:
    'Six people, four bills, $1,705. Split by person it takes five payments and a nine-year-old owes her mum. Split by family it takes two. Here is how.',
  date: '2026-12-30',
  updated: '2026-12-30',
  author: 'The Waves team',
  tags: ['trips', 'families', 'worked example'],
  image: {
    src: `${img}/hero.webp`,
    alt: 'The same trip in Waves twice. By person: six separate balances. By family: Garcia family +$380, Kim family −$400, Dev +$20, and two payments.',
    width: 1520,
    height: 1000,
  },
  takeaways: [
    'Most bill-splitting apps count people. On a trip with families, that makes partners owe each other and children owe their parents.',
    'In Waves you can put families inside a group. Each family shares one balance and one person settles for it.',
    'In our example, the same four bills need five payments split by person and two split by family.',
  ],
  faq: [
    {
      q: 'Can families and single people be in the same group?',
      a: 'Yes. Anyone you do not put in a family stays on their own and counts as a unit of one. You can mix families, couples and single people in one group.',
    },
    {
      q: 'Does everyone in the family need the app?',
      a: 'No. A person can be just a name you typed in, which suits children. Anyone who wants to add or check bills can join with the invite link, and what they pay counts for their family.',
    },
    {
      q: 'Can one bill still be split by person?',
      a: 'Yes. The choice between people and families is made on each bill, so lift passes can go by person while the house goes by family.',
    },
    {
      q: 'What happens to old bills if I change a family later?',
      a: 'They keep the split they were saved with. A change to a family only affects the bills you add afterwards.',
    },
  ],
  body: [
    'Two families and a friend rent a lake house for a long weekend. Ana and Luis Garcia bring their daughter Mia, who is nine. Jin and Sora Kim come as a couple. Dev comes alone. Six people, three households, one shared kitchen.',
    'Four bills are shared. Different people pay them, because that is how weekends go.',
    {
      table: {
        caption: 'The four shared bills',
        head: ['Bill', 'Paid by', 'Amount'],
        rows: [
          ['Lake house', 'Ana', '$1,100'],
          ['Groceries', 'Jin', '$220'],
          ['Boat hire', 'Dev', '$330'],
          ['Gas', 'Luis', '$55'],
          ['Total', '', '$1,705'],
        ],
      },
    },
    { h: 'What happens when you split by person' },
    'Put six names in an app, split everything equally, and each person owes $284.17. Then the app works out who should pay whom.',
    {
      table: {
        caption: 'Settling up, split equally between six people',
        head: ['From', 'To', 'Amount'],
        rows: [
          ['Sora', 'Ana', '$284.17'],
          ['Mia, aged nine', 'Ana, her mum', '$284.16'],
          ['Luis', 'Ana, his wife', '$229.17'],
          ['Jin', 'Dev', '$45.84'],
          ['Jin (again)', 'Ana', '$18.33'],
        ],
      },
    },
    'The arithmetic is right and the answer is useless. A child owes her mother $284.16. Luis owes his own wife. The Kims, who share a bank account, have three payments to make from two phones. And a nine-year-old has paid the same as an adult for a boat she slept through.',
    'Nothing is broken here. The app was told there are six people, so it settled six people. It was never told there are three households.',
    { h: 'The usual workaround, and why it wears you out' },
    'You can fix this by hand. Splitwise, for example, has a help page for couples who share costs. Its advice is to split by shares: give the person who pays 2 shares and their partner 0. It works, and we could not find a built-in family or couple setting in the pages we read.',
    {
      link: 'https://kb.splitwise.com/groups/how-do-i-split-an-expense-for-a-couple-that-is-sharing-costs',
      text: 'Splitwise help: splitting an expense for a couple that is sharing costs',
    },
    'The trouble is that shares live on the bill, not on the family. With two families, a child at half and one friend, you would be typing 2.5, 0, 0, 2, 0 and 1, and whoever adds the next bill has to know the same recipe. Miss it once and the balances are quietly wrong.',
    'The other workaround is to add only one person per family. Then the sums are simple, but Luis and Sora cannot see the group, cannot add the gas they paid for, and have to report every receipt to the one person who can.',
    { h: 'What Waves does: families inside the group' },
    'In Waves, a group can hold families. Everyone is still in the group as themselves. You just say who belongs together, once, in the group settings.',
    {
      img: `${img}/set-up-families.webp`,
      alt: 'The Families section of group settings: Garcia family with Ana as head, Luis and Mia; Kim family with Jin as head and Sora; Dev on their own.',
      width: 1120,
      height: 1400,
      caption:
        'Setting up the families, in Waves on the web. Dev is on their own and counts as a unit of one.',
    },
    'Each family has one person who settles for it. Here that is Ana for the Garcias and Jin for the Kims. In the phone app you can also mark Mia as a child, so she counts as half a share. That is the whole setup.',
    { h: 'Adding a bill' },
    'Now add the lake house: $1,100, split by family, by size. The Garcias are two adults and a child, so 2.5 shares. The Kims are 2. Dev is 1. That makes 5.5 shares of $200.',
    {
      img: `${img}/split-by-family.webp`,
      alt: 'Splitting $1,100 by family and by size in Waves: Garcia family $500 with Mia at one half, Kim family $400, and Dev on their own.',
      width: 880,
      height: 1477,
      phone: true,
      caption: 'The $1,100 lake house. The ½ next to Mia is remembered for every bill.',
    },
    'The other three go in the same way: type the amount, choose Families, then By size. Nobody works out shares.',
    {
      table: {
        caption: 'Each bill, split by family and by size',
        head: ['Bill', 'Garcia', 'Kim', 'Dev'],
        rows: [
          ['Lake house', '$500', '$400', '$200'],
          ['Groceries', '$100', '$80', '$40'],
          ['Boat hire', '$150', '$120', '$60'],
          ['Gas', '$25', '$20', '$10'],
          ['Share of the trip', '$775', '$620', '$310'],
          ['Already paid', '$1,155', '$220', '$330'],
          ['Balance', '+$380', '−$400', '+$20'],
        ],
      },
    },
    'Look at the “already paid” row. Ana paid for the house and Luis paid for the gas, and both count for the Garcias. Nobody has to route every purchase through one card.',
    { h: 'Settling up' },
    {
      img: `${img}/who-pays-whom.webp`,
      alt: 'Balances by family in Waves: Garcia family +$380, Kim family −$400, Dev +$20. Kim family (Jin) pays you $380, and Kim family (Jin) pays Dev $20.',
      width: 880,
      height: 1264,
      phone: true,
      caption: "The same weekend on Ana's screen. Two payments, both from Jin.",
    },
    'Two payments, and both come from Jin, who settles for the Kims. Mia owes nobody. Luis does not owe Ana. What happens between two people who share a home stays there.',
    'If someone wants the detail, one tap switches the same screen to “By person”. The family view is a way of reading the bills. It does not hide anything.',
    { h: 'When splitting by person is still right' },
    'Families are not always the fair unit. Lift passes, concert tickets and a round of drinks are things each person had or did not have. Split those by person, in the same group, on that one bill.',
    'It is also right for a group of friends who happen to include a couple with separate money. Ask them. Some couples want one balance and some want two.',
    { h: 'More situations' },
    'Real trips are messier than one lake house. One family gets a single bedroom but has four people. Grandparents skip a dinner. A couple arrives two days late. We worked through five of those, with every figure.',
    {
      link: '/en/blog/scenarios',
      text: 'Read the scenarios: who pays what when families share a trip',
    },
    {
      link: '/en/blog/split-group-trip-with-families',
      text: 'Or start with the ground rules to agree before you leave',
    },
    'The people and prices in this post are made up. The screens are the Waves web app with this trip entered in it, and the figures come from the app itself.',
  ],
};
