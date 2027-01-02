import type { Post } from './types';

export const post: Post = {
  slug: 'how-waves-works-offline-and-protects-your-data',
  title: 'How Waves works offline, encrypts your data and syncs your family',
  seoTitle: 'How Waves works offline, encrypts and syncs data',
  description:
    'What happens when you add an expense with no signal, how entries are encrypted on your phone, how backup works, and which family records are end-to-end encrypted. With three short films.',
  date: '2027-01-03',
  updated: '2027-01-03',
  author: 'The Waves team',
  tags: ['privacy', 'offline', 'family', 'how-to'],
  takeaways: [
    'Offline: on iPhone and Android, an expense is saved on your phone first and sent in order when the signal returns.',
    'On your phone: the entries Waves saves are encrypted, with the key kept in the phone’s secure key storage.',
    'Backup: it is encrypted before it goes to your own iCloud or Google Drive. You turn it on yourself.',
    'Family: shared rentals, vehicles, kids’ records, loans, investments and goals are end-to-end encrypted between your phones.',
    'Not end-to-end encrypted: group expenses, family expenses and budgets, and your Personal entries. Our server holds a copy it can read.',
  ],
  faq: [
    {
      q: 'Does Waves work without internet?',
      a: 'Yes, on iPhone and Android. You can add, edit and split expenses and record payments with no signal, and they are sent when you reconnect. The web app needs a connection.',
    },
    {
      q: 'Is Waves end-to-end encrypted?',
      a: 'Partly. Rentals, vehicles, kids’ records, loans, investments and goals kept in a Family space are end-to-end encrypted. Group expenses, family expenses and budgets, and Personal entries are not, so our server can read those.',
    },
    {
      q: 'Can people in my groups or family see my Personal entries?',
      a: 'No. Personal is visible only to your own account. Nothing in it is shared with a group or a family.',
    },
    {
      q: 'What happens if I lose my phone?',
      a: 'Sign in on a new phone and your groups and Personal entries come back from your account. Photos and documents that were only on the old phone come back only if you had a backup.',
    },
    {
      q: 'Can Waves open my backup?',
      a: 'No. It is stored in your own iCloud or Google Drive, not with us. With the standard setting, someone who gets into that cloud account could open it. Extra protection adds a 64-character key that only you hold.',
    },
    {
      q: 'What happens to family records when someone leaves?',
      a: 'They stop receiving new changes and keep a read-only copy of what they already had.',
    },
  ],
  body: [
    'You add a taxi fare on a plane. Your partner adds the school fee at home. An hour later both phones agree. This post explains what happens in between: where your data is saved, when it is sent, and who can read it.',

    { h: 'How does Waves work offline?' },
    'On iPhone and Android, Waves saves every change on your phone before it tries to send it. With no signal, the change joins a waiting list. You see it straight away and your balances already include it.',
    {
      film: 'blog-offline',
      name: 'How Waves works offline',
      seconds: 11,
      caption:
        'Maya adds three expenses with no signal. They wait on the phone, go out in order when the signal returns, and Sam sees the same balance.',
    },
    'Each change carries its own unique id. If the connection drops halfway and the phone sends it again, it still counts once.',
    'Some things do need a connection: joining a group from a link, live exchange rates, scanning a receipt, asking the AI and importing a file. On the free plan, so does creating a group after your first two. The web app has no offline mode.',

    { h: 'When does Waves sync?' },
    'You do not need to press anything. The phone app syncs:',
    {
      list: [
        'when you open it or come back to it',
        'when the connection returns while it is open',
        'every few minutes while it stays open',
        'as changes happen, in a group you have on screen',
      ],
    },
    'Syncing pauses while the app is in the background. If you added something offline and closed Waves, open it once when you have signal.',

    { h: 'What if two people edit the same expense?' },
    'The edit that reaches the server last becomes the current one. The earlier edit is not hidden: the group’s activity shows that it was replaced. Two edits to one expense are not blended together, so if something looks wrong, check the activity and fix it once.',

    { h: 'How is my personal data saved on my phone?' },
    'Entries saved by the phone app are encrypted one by one with XChaCha20-Poly1305. The key is random, made on your phone, and kept in the iPhone Keychain or the Android Keystore. Someone who copied the app’s database would see scrambled contents.',
    {
      film: 'blog-backup',
      name: 'How Waves encrypts entries on your phone and backs them up',
      seconds: 11,
      caption:
        'Entries are scrambled in the phone’s storage and the key stays in its secure vault. A sealed backup goes to your own cloud, and a new phone can restore it.',
    },
    'There are limits worth knowing:',
    {
      list: [
        'Receipt photos and documents you keep in Personal stay on the phone, in the app’s private folder. Waves does not add its own encryption to those files.',
        'The copy in a web browser is not encrypted by Waves.',
        'App lock asks for your face, fingerprint or passcode. It is off until you turn it on.',
        'Your Personal entries also sync to your Waves account, which is how they reach your second phone. Only your account can open them, but they are not end-to-end encrypted.',
        'If you ask the AI about your spending, a summary of your Personal entries is sent to an AI service to answer you.',
      ],
    },

    { h: 'How does backup work?' },
    'Backup covers what you keep for yourself and your family: Personal entries, the end-to-end encrypted family records, and the photos and documents stored with them. Group expenses are not in it, because they come back when you sign in.',
    'The backup is encrypted on your phone, then saved to your own iCloud on iPhone or Google Drive on either phone. We do not keep a copy.',
    {
      table: {
        caption: 'The two backup settings',
        head: ['', 'Standard', 'Extra protection'],
        rows: [
          ['Where the key is', 'Beside the backup', 'Only with you'],
          ['To restore', 'Sign in', 'Enter your key'],
          ['If you lose the key', 'Not a concern', 'Cannot be opened'],
        ],
      },
    },
    'With the standard setting, anyone who gets into your iCloud or Google account could open the backup, so protect that account with two-step verification. With extra protection, write the 64-character key down. We cannot recover it for you.',
    'Automatic backup is off at first. Turn it on and choose daily, weekly or monthly. It runs when you open the app, on Wi-Fi unless you change that. Restoring adds what is missing and does not overwrite what is already there.',

    { h: 'How does a family sync?' },
    'A Family space is for a couple, parents, or parents and older kids with their own phones. Everyone joins with their own account and sees the same shared records. There is no limited child account, so invite a child only if they should see all of it.',
    'Shared rentals, vehicles, kids’ records, loans, investments and goals are end-to-end encrypted. Each phone has its own key. When you add a record, your phone seals a separate copy for every other phone in the family, and only that phone can open it.',
    {
      film: 'blog-family',
      name: 'How end-to-end encrypted family sync works in Waves',
      seconds: 11,
      caption:
        'Mom adds a school fee. Her phone seals one copy for each family phone. The server passes them on without being able to open them, then deletes them.',
    },
    'The server works like a mailbox. It holds the sealed copies until the other phones collect them, then deletes them. Copies nobody collects are removed after 30 days.',
    {
      list: [
        'When it arrives: a few seconds to about a minute while Waves is open on the other phone, or the next time it is opened.',
        'Two people editing one record: changes to different fields are both kept. If you both change the same field, the later change wins.',
        'A new phone: it asks the family’s other phones for the history, and one of them has to open Waves to send it.',
        'Someone leaves: they get nothing new and keep a read-only copy of what they had.',
      ],
    },
    'The server still sees some facts about those messages: who is in the family, which phone sent one to which, when, and how big it was. It does not see what is inside.',

    { h: 'What can Waves read, and what can it not?' },
    {
      table: {
        caption:
          'What our server holds, and what is end-to-end encrypted. Sealed copies are deleted once collected.',
        head: ['', 'On our server', 'End-to-end'],
        rows: [
          ['Group expenses and balances', 'Yes', 'No'],
          ['Family expenses, budgets, bills', 'Yes', 'No'],
          ['Family rentals, vehicles, kids’ records', 'Sealed copy', 'Yes'],
          ['Family loans, investments, goals', 'Sealed copy', 'Yes'],
          ['Personal entries', 'Yes', 'No'],
          ['Personal receipt photos', 'Not kept', 'No'],
          ['Backup', 'No', 'Encrypted'],
        ],
      },
    },
    'Group and family expenses are on our server so that everyone’s phone and the web app can work out the same balance. Access rules in the database limit each group to its members. We would rather say that plainly than call the whole app end-to-end encrypted.',
    'You do not have to take our word for it. Waves is open source, so anyone can read how it saves, sends and encrypts data.',
  ],
  links: [
    {
      href: '/en/security',
      title: 'Security at Waves',
      body: 'How accounts, sync and receipts are protected.',
    },
    {
      href: '/en/privacy',
      title: 'Privacy policy',
      body: 'What is collected, why, and how to delete it.',
    },
    {
      href: '/en/family',
      title: 'Waves for families',
      body: 'Shared costs, bills, kids and rentals in one place.',
    },
  ],
};
