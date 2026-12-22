---
id: overview
title: API overview
description: What the Waves developer API is for, its base URL, how money is written, and where to start.
sidebar_position: 1
---

The Waves API lets a program act for a Waves user: read the groups they are in,
add and edit expenses, record payments, and read what everybody is owed. Every
request runs as that person, so a program can never reach a group its user
cannot open in the app.

It is not a payments API. Waves does not move money, and neither does this.

## Base URL

```
{{apiBaseUrl}}
```

Every path in the reference is relative to that. If you run your own Waves (see
[MIGRATION.md]({{repoUrl}}/blob/main/MIGRATION.md)), use the address of your own
API.

:::note Check that the API is up

The hosted API is not open yet. When it is, `GET {{apiBaseUrl}}/health` answers
`"status": "ok"`. The same call tells you whether your own deployment is ready.

:::

## Your first call

1. Create a personal access token in the
   [developer console]({{appUrl}}/developers).
2. Ask whose account it is:

```bash
curl {{apiBaseUrl}}/v1/me \
  -H "Authorization: Bearer $WAVES_TOKEN"
```

[Authentication](./authentication.md) covers tokens, OAuth and scopes.
[A worked example](./examples.md) takes one dinner from group to settled.

## What is in it

| Area        | What you can do                                                            |
| ----------- | -------------------------------------------------------------------------- |
| Account     | Read and change the profile the token acts for                             |
| Groups      | List, create, change, archive and delete groups; manage members; balances  |
| Expenses    | List, add, edit, delete and restore                                        |
| Settlements | List and record payments; confirm one that was paid to you                 |
| Friends     | What you owe each person and what they owe you; an expense with one person |
| Categories  | Your own expense categories                                                |

There are no webhooks: read again when you need fresh data. Receipts, comments,
notifications, the personal ledger and business spaces are not in the API.

## Money

An amount is a **string of minor units**, always beside a currency code:

```json
{ "amount": "125000", "currency": "INR" }
```

That is ₹1,250.00. There are no decimal amounts and no JSON numbers for money,
in either direction. An expense amount has at most 15 digits.

The server does the arithmetic. You send the total, who paid and how to split
it; the server works out each share to the last minor unit. The shares always
add up to the total, and across a group the balances in each currency add up to
zero.

## Formats

- Field names are `snake_case`.
- Ids are UUIDs. A `member_id` identifies a person **in one group**; the same
  person has a different one in another group.
- Dates are `YYYY-MM-DD`. Times are ISO 8601 with a time zone.
- Request bodies are JSON with `Content-Type: application/json`, except the
  OAuth token endpoints, which take form fields.
- A yes or no in a query string is `true`, `1`, `yes` or `on`, or the opposite:
  `false`, `0`, `no` or `off`.

## Groups you cannot see

Asking for a group, expense or payment you cannot see answers `404`, the same as
one that does not exist. The lists of a group's members and balances answer an
empty list instead.

## Next

[Authentication →](./authentication.md)
