---
id: data-and-ai
title: Data and AI
description: Exactly what leaves your phone when you use a Waves AI feature, field by field. Who gets it, when, whether it can identify you, and whose data it is.
sidebar_position: 2
---

Most of Waves works without any AI. A few features use it, so for those, some of
your data leaves your device. This page lists every field, feature by feature, so
you can decide what to switch on.

It was written from the code that makes these requests, and checked against the
[Privacy Policy](https://wavs.co.in/en/privacy) and the
[Security page](https://wavs.co.in/en/security) (also in the help center:
[Security](./security.md)). If this page and the Privacy Policy ever disagree, the
Privacy Policy is the binding one. Last checked against the code on 4 December 2026.

**The short version.**

- No request to an AI provider carries your email, phone number, name or account
  ID. Names that _you_ put in groups, notes and statements do go, because the AI
  needs them to do its job.
- The AI only proposes. You check the result before it is saved. Voice can save an
  expense by itself, after a few seconds with an Undo, when it is confident.
- Bank messages (SMS) are never sent to any AI. They are read on your phone.

## How to read the tables

| Column              | Meaning                                                                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Field / info**    | What is sent.                                                                                                                                                                    |
| **Sent when**       | The moment it leaves your phone.                                                                                                                                                 |
| **Identifies you?** | **No**: cannot point to a person. **Indirectly**: not a name, but could be tied to you with other information. **Yes, can**: can point to a person on its own (a voice, a name). |
| **Whose data**      | You, or someone else (a friend in your group, a shop or person on a statement).                                                                                                  |
| **Notes**           | What to know.                                                                                                                                                                    |

## Who receives it

| Provider                                                                                         | What it does                        | Used for                                                    |
| ------------------------------------------------------------------------------------------------ | ----------------------------------- | ----------------------------------------------------------- |
| **Deepgram**                                                                                     | Turns speech into text.             | Advanced voice (audio).                                     |
| **OpenRouter**, and the model providers behind it (currently Google Gemini and Anthropic Claude) | Reads text or images and answers.   | Voice (text step), Ask, receipt scanning, statement import. |
| **Google Gemini, DeepSeek or Anthropic, directly**                                               | Backup route if OpenRouter is down. | Voice (text step) only.                                     |

Your phone talks to Waves, and Waves talks to these providers. The providers never
get a key or a link into your account.

## Anonymization

**There is no step that strips names.** Waves does not attach your email, phone
number or account ID to any request it sends to a model. But the content itself
can contain names (your groups and the people in them, merchants and people on a
bank statement), and receipt photos and scanned statement pages are sent as they
are. The one scrubbing step is for bank statements read from text: the header
block (your name and address) is dropped and account and card numbers are masked
to their last four digits before anything is sent.

The only identifier that goes to a provider is for live voice: a short code made
from your account ID by a one-way hash (it starts with `vst-`), sent to Deepgram
so usage can be counted. It is not your account ID and not reversible.

## Model training

- **Deepgram**: every request asks Deepgram not to use the audio to improve its
  models.
- **OpenRouter route** (the normal route): every request tells OpenRouter to send
  it only to providers that neither store it nor train on it.
- **Direct backup route** (voice text step only): these calls carry **no**
  no-storage or no-training setting of their own. They are under Google's,
  DeepSeek's or Anthropic's own API terms, which this page does not restate.

## Retention

- **Waves keeps none of it**, except where noted below: no recording, no
  transcript, no spoken or typed text, no question, no answer, no statement. We
  keep counts (how many voice commands, scans, questions and imports you used this
  month) and technical logs without the content.
- **Receipt photos** are the exception. The photo stays in our storage, attached to
  the expense, until you delete it. We also keep the lines found on it, against a
  fingerprint of the photo, so the same photo is not read twice.
- **Providers**: on the OpenRouter route they are told not to store it. How long
  Deepgram holds audio on its own side, and what the backup providers do, is set
  by their terms and is not something we can state for them.

## Voice and typing to the assistant

You are asked once, per account on your phone, before the first time. If you say
**Not now**, nothing is sent. You can turn advanced voice off in **Settings,
Privacy** at any time, and voice then stays on the phone. A monthly allowance
applies.

There are two steps. Typing a command into the voice screen skips step 1 (there is
no audio) and goes straight to step 2. If the phone's own reader is already fully
confident about a sentence, it never leaves the phone.

### Step 1: audio to Deepgram

| Field / info                                               | Sent when                                                      | Identifies you? | Whose data                        | Notes                                                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------- | --------------- | --------------------------------- | ------------------------------------------------------------------------------------------------ |
| Your voice, streamed live                                  | From when you start recording until you stop or the time limit | Yes, can        | You, and anyone talking nearby    | Not stored by Waves. Passed through our server to Deepgram and dropped.                          |
| Group names and member names                               | With the audio                                                 | Yes, can        | You and the people in your groups | Up to about 100 words, so names are spelt right. Two filler words (`rupees`, `split`) are added. |
| Your language setting                                      | With the audio                                                 | No              | You                               | Picks the language model.                                                                        |
| A short usage code (`vst-` plus a hash of your account ID) | When the stream opens                                          | Indirectly      | You                               | Live voice only. For counting usage.                                                             |

Not sent: your email, phone number, account ID or any amounts.

If you use the watch app, the short clip is sent to your phone and handled the
same way ([Privacy Policy](https://wavs.co.in/en/privacy), Voice and AI). We did
not separately trace that path for this page.

### Step 2: text to a language model

The text is what Deepgram heard, what your phone heard, or what you typed
(at most 300 characters).

| Field / info                                                                                                                    | Sent when                                                   | Identifies you? | Whose data                 | Notes                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------- | -------------------------- | ----------------------------------------------------------------------------------------------- |
| The sentence (transcript or typed text)                                                                                         | After you finish speaking or typing                         | Indirectly      | You, and anyone you name   | Can identify you if you say your own name.                                                      |
| Your 30 newest active groups: ID, name, currency, type                                                                          | Each command                                                | Indirectly      | You and your group members | IDs are internal and meaningless outside Waves.                                                 |
| Members of those groups: ID, display name (or the name given to someone who is not on Waves), and a marker for which one is you | Each command                                                | Yes, can        | You and your group members | Friends' names go to the model. This is how "split with Ravi" works.                            |
| Each member's balance in each group, where it is not zero                                                                       | Each command                                                | Indirectly      | You and your group members | Amounts in the smallest currency unit, tied to a name. Needed to answer "who owes me the most". |
| Family names inside a group                                                                                                     | Each command, if the group has families                     | Indirectly      | You and your group members |                                                                                                 |
| The names of your businesses                                                                                                    | Each command                                                | Indirectly      | You                        | Names only. No people, entries or balances from a business are sent.                            |
| Today's date                                                                                                                    | Each command                                                | No              | n/a                        |                                                                                                 |
| Description (first 60 characters), date and who shared your recent expenses                                                     | Only when you say something like "same people as yesterday" | Indirectly      | You and your group members | Not loaded otherwise.                                                                           |
| Your earlier command and the assistant's question                                                                               | Only when you are answering a follow-up question            | Indirectly      | You                        |                                                                                                 |
| The ID of an expense you just saved                                                                                             | Only in a follow-up turn about it                           | No              | You                        |                                                                                                 |

Not sent: your email, phone number, account ID, or anything from your Personal
tab (the assistant is told it cannot see personal spending). Which provider
answers is decided when the request is made. Normally it is Google Gemini through
OpenRouter. If those fail, it can be Anthropic Claude, DeepSeek or Google Gemini
directly. The logs keep the model name, timing and the kind of action proposed,
never the audio, the text or any name.

## Ask about your spending (Pro)

You agree in the app before the first question. Nothing leaves the phone until
you do.

| Field / info                                                                              | Sent when         | Identifies you? | Whose data                        | Notes                                                                                                                                    |
| ----------------------------------------------------------------------------------------- | ----------------- | --------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Your question (up to 500 characters)                                                      | When you tap Ask  | Indirectly      | You                               |                                                                                                                                          |
| The date range and the currency code                                                      | With the question | No              | You                               |                                                                                                                                          |
| Totals: spent, income, the same for the period before, and the change                     | With the question | Indirectly      | You                               |                                                                                                                                          |
| Spending per category per month, and category changes                                     | With the question | Indirectly      | You                               |                                                                                                                                          |
| Top merchants (up to 10): a short name, the total and how many times                      | With the question | Indirectly      | You, and the shop or person named | The name is cut from your note (digits, emails and long references are removed). It can be a person if a bank message or note names one. |
| Repeating payments (up to 20): name, latest amount, how often, last date, number of times | With the question | Indirectly      | You, and the shop or person named |                                                                                                                                          |

Not sent: individual entries, full notes, places, account numbers, your email or
account ID. The spending summary is not stored. If you open Ask from a family or couple group, the
same digest is built from that **group's shared spending**, so it includes
expenses other members added.

Improving Ask: while **Help improve Ask** is on (Settings > Privacy), the questions
you ask and the answers Ask gives are kept with amounts, names, groups and shops
removed on the phone before sending, are not linked to your account, are used only
to improve the answers, and are deleted after 12 months. Turn it off there at any time.

## Receipt photo scanning

| Field / info                         | Sent when               | Identifies you? | Whose data                                | Notes                                                                                                                                                          |
| ------------------------------------ | ----------------------- | --------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The receipt photo                    | When you scan a receipt | Indirectly      | You, and the shop, and anyone named on it | Sent as an image, not as a link into our storage. Not blurred or redacted, so anything printed on it goes, such as items, a name or the last digits of a card. |
| The currency code                    | With the photo          | No              | You                                       |                                                                                                                                                                |
| A fixed instruction to transcribe it | With the photo          | No              | n/a                                       |                                                                                                                                                                |

Not sent: your email, account ID, the group or the expense it belongs to. The photo
is kept in our storage with the expense until you delete it, and the lines found
are kept, as described under Retention. A receipt you attach without scanning is
never sent to a model. The reader can also accept pasted bill text, but the current
app does not send any, because reading text off the photo on the phone is switched
off.

## Bank statement import (Pro)

You open the file on your phone, and the screen shows a consent line about what is sent.

| Field / info                                                                                                         | Sent when             | Identifies you? | Whose data                                                  | Notes                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------- | --------------------- | --------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The transaction text of a few pages at a time: dates, descriptions, amounts, running balances and payment references | While the import runs | Yes, can        | You, and the people and businesses you paid or were paid by | The names in the descriptions stay, because sorting them is the point. Account and card numbers are masked to their last four digits, and the header block (your name and address) is dropped. This is done on the phone and again on our server. |
| Page images, for a scanned or screenshot statement                                                                   | While the import runs | Yes, can        | You and the people on it                                    | Not masked. Sent as they are.                                                                                                                                                                                                                     |
| Hints: your default currency, today's date, language, country and date order                                         | With the pages        | Indirectly      | You                                                         | The bank name is not sent.                                                                                                                                                                                                                        |

The PDF password never leaves the phone. Not sent: the file name, your email or
account ID. Nothing is kept: not the file, the pages or the result. We keep only a
record that an import happened.

### When an import fails: sending us the file (optional)

If a bank statement or a group (Splitwise) file will not import, the error offers
**Send this file to help fix it**. Nothing is sent unless you tap it, and it is
asked again for every failure. No AI reads it: the file goes to our own private
storage so the team can see why the reader failed and fix it. What is sent is the
file, the error, the app version, your device platform (Android or iOS) and your
language, with your account ID so one file is not stored twice and so it goes if
you delete your account. Before a CSV, OFX/QFX or group file leaves the phone,
every run of six or more digits (account, card and customer numbers, UPI ids) is
masked to its last four, and so are email addresses and phone numbers; this is
done again on our server, and a spreadsheet is sent as its masked cells rather
than the original file. A PDF or a photo cannot be masked on the phone, so it is
sent as it is, and the button says so. Only the Waves team can open it, through a
download link that lasts five minutes, and it is deleted 30 days after you send
it (or sooner, once the problem is fixed).

## Bank messages (SMS)

No AI is used. Messages are read and sorted on your phone by fixed rules, and
nothing made from a bank message reaches our servers until you turn it into an
expense yourself, which then syncs like any expense you typed.

## AI assistants you connect (MCP)

This is a different kind of flow. Waves does not send your data to an AI provider
for this. You choose an assistant (such as ChatGPT or Claude) and sign in to Waves
on a consent screen. From then on the assistant acts as you, through the same
rules as the app, and can reach what you can reach: your groups, members,
expenses, balances and settlements. It never moves money.

- **Whatever the assistant reads is received by the assistant's provider** and is
  handled under that provider's own privacy policy, not ours. We cannot control or
  recall it. Connect only assistants you trust.
- You can make a connection **view-only**, and disconnect it any time in
  **Settings, Connected apps**, which cuts off access straight away.
- We keep a log of every write an assistant makes in your name, which you can see
  in the app. We do not see your conversation with the assistant.

## What this page does not cover

- **Provider internals.** Deepgram's own retention, and the terms of the backup
  model providers, are theirs.
- **Your phone's own speech recognition.** If you do not use advanced voice, your
  phone writes down what you say with its own recogniser, which on some phones is
  the phone maker's service. That is outside Waves.
- **Optional session replay.** If you turn it on in Settings, Microsoft Clarity
  records screens, and voice commands your phone could not understand are also
  sent to us as text. See the Privacy Policy.

Questions or something here looks wrong? Write to the support address in the
[Privacy Policy](https://wavs.co.in/en/privacy).
