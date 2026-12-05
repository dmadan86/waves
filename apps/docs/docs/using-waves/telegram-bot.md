---
id: telegram-bot
title: Split expenses in a Telegram group
description: Add the Waves bot to a Telegram group, type what you paid, and see who owes whom. Nobody needs the app.
sidebar_position: 6
---

Add the Waves bot to your Telegram group and write your expenses in the chat, the
way you would tell a friend. The bot keeps count and works out who owes whom.
Your friends do not need to install anything.

## Add the bot to your group

1. Open your Telegram group and tap the group name at the top.
2. Tap **Add members** and search for the Waves bot. Add it.
3. The bot says hello. That is all the setup there is.

## Join the split

Everyone who should share costs types **/join** once. The bot replies "Added
(your name)". Your name in the group is your Telegram name.

Anyone who writes an expense or a command is added automatically. Someone who
only chats is not added, and is never charged.

## Record an expense

Just write it in the chat:

- `I paid 300 for Airbnb`
- `dinner 1200 split with Sam and Priya`
- `Sam paid 50 pounds for taxi`
- `I paid $40 for fuel`

The bot replies with what it recorded, who paid, how many ways it was split, and
the current balances. If you do not say who shares it, it is split equally
between everyone who has joined. If you write a currency (`$`, `pounds`, `eur`,
`rupees`) the bot uses it. If you do not, it uses the group's currency, which is
the one from the first expense in the chat.

The bot stays quiet about everything else you write. "See you at 5" or "lunch?"
is just chat.

## When the bot asks a question

The bot only asks when it cannot be sure. Then it records nothing and tells you
why, so you can send the message again:

- **"I don't know Zed yet."** Zed has not joined. Ask Zed to type **/join**, then
  send your message again.
- **"I saw more than one amount."** Send one expense per message.
- **"In chat I only split equally."** For uneven splits (exact amounts,
  percentages) use the Waves app.
- **"Nobody else has joined yet, so nothing is owed."** The expense is saved, but
  you are the only one in it. Ask friends to type **/join**, type **/undo**, and
  send the expense again.

## Change or remove an expense

Type **/undo** to remove the last expense **you** added. It is removed for
everyone and balances update. You cannot remove other people's expenses. To
change an amount, `/undo` and send it again correctly.

## See who owes whom

Type **/balances**. The bot lists who is owed and who owes, for example:

```
Madan is owed 30 USD
Sam owes 30 USD
```

## Settle up and pay links

Type **/settle**. The bot lists who should pay whom, with the fewest payments:

```
Sam pays Madan 45 USD
  Cash App: $madan https://cash.app/%24madan/45
```

To be paid, each person types **/payme** once with their payment id, for example
`/payme upi name@bank` or `/payme cashapp $name`. If the payment app has a web
link, the bot shows it with the amount filled in. Otherwise it shows the id to
copy into your own payment app.

If someone has not shared how to be paid, the bot says so and suggests they type
**/payme**.

## What the bot does not do

- **It never moves money.** It only tells you who owes whom. You pay in your own
  app, then tell each other.
- **It does not record that a payment was made.** After paying, do it the way
  you normally would among friends.
- **No bank details in the chat.** `/payme` takes a payment id such as a UPI id
  or a Cash App tag. Account numbers are refused.
- **It does not read your chat.** Ordinary messages are not saved. Only
  expenses and commands to the bot are.
- **It only splits equally** among people who joined, or the people you name.

## Commands

| Command     | What it does                                      |
| ----------- | ------------------------------------------------- |
| `/join`     | Add yourself so you are included in splits        |
| `/balances` | Who is owed and who owes                          |
| `/settle`   | Who should pay whom, with pay links               |
| `/undo`     | Remove the last expense you added                 |
| `/payme`    | Share how to be paid, e.g. `/payme upi name@bank` |
| `/help`     | Show the short list                               |
