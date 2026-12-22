---
id: examples
title: A worked example
description: Create a group, add people and an expense, read the balances, edit the expense and record the payment.
sidebar_position: 4
---

This follows one dinner from start to settled. It needs a token with
`identity.read`, `groups.read`, `groups.write`, `expenses.read`, `expenses.write`,
`settlements.read` and `settlements.write`. The ids are made up and the responses
are shortened.

## 1. Create a group

```bash
curl {{apiBaseUrl}}/v1/groups \
  -H "Authorization: Bearer $WAVES_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: goa-trip-2026-09" \
  -d '{"name": "Goa", "type": "trip", "default_currency": "INR"}'
```

`201` returns the group with its `id`. You are its first member and an admin.
`type` is `trip`, `home`, `event`, `friends` or `other`.

## 2. Add somebody

```bash
curl {{apiBaseUrl}}/v1/groups/$GROUP_ID/members \
  -H "Authorization: Bearer $WAVES_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: goa-add-ravi" \
  -d '{"name": "Ravi"}'
```

This adds a name, not an account. Ravi can claim it later from an invite in the
app. If you send a `phone`, start it with `+` and the country code. If the group
already has somebody with that phone or email, you get that member back.

## 3. Find your own member id

```bash
curl {{apiBaseUrl}}/v1/groups/$GROUP_ID/members \
  -H "Authorization: Bearer $WAVES_TOKEN"
```

Expenses and payments use member ids, not account ids. Yours is the member whose
`user_id` equals the `id` from `GET /v1/me`.

## 4. Add an expense

You paid ₹3,600 for both of you:

```bash
curl {{apiBaseUrl}}/v1/expenses \
  -H "Authorization: Bearer $WAVES_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: goa-dinner-1" \
  -d '{
    "group_id": "8c1f2d6e-4a3b-4c5d-9e7f-1a2b3c4d5e6f",
    "description": "Dinner",
    "currency": "INR",
    "expense_date": "2026-09-12",
    "amount": "360000",
    "payers": { "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed": "360000" },
    "participants": [
      "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
      "2c8e7fad-3b1c-4a9e-8d6f-7b5a4c3d2e10"
    ],
    "category": "food"
  }'
```

`201` returns the expense with the shares the server worked out, and
`version_no: 1`. `payers` must add up to `amount`.

### Other ways to split

Leave `split` out for equal shares, or send one of these. Keys are member ids.

| Split              | `split`                                                                            |
| ------------------ | ---------------------------------------------------------------------------------- |
| Exact amounts      | `{"kind": "exact", "amounts": {"<id>": "240000", "<id>": "120000"}}`               |
| Percentages        | `{"kind": "percent", "basisPoints": {"<id>": 6000, "<id>": 4000}}` (10000 is 100%) |
| Weights            | `{"kind": "shares", "weights": {"<id>": 2, "<id>": 1}}`                            |
| Equal, plus extras | `{"kind": "adjustment", "adjustments": {"<id>": "12000"}}`                         |
| By item            | `{"kind": "itemized", "items": [{"total": "360000"}], "claims": {"0": ["<id>"]}}`  |
| By family          | `{"kind": "units", "units": {"sharma": ["<id>", "<id>"], "iyer": ["<id>"]}}`       |

The names inside `split` are not `snake_case`; send them as shown. The
[reference](./reference-intro.md) lists every field.

## 5. Read the balances

```bash
curl {{apiBaseUrl}}/v1/groups/$GROUP_ID/balances \
  -H "Authorization: Bearer $WAVES_TOKEN"
```

There is one row for each member and currency. A positive number means they are
owed; a negative one means they owe. Here you are at `"180000"` and Ravi at
`"-180000"`.

## 6. Edit the expense

An edit sends the **whole expense** again, without `group_id`:

```bash
curl -X PATCH {{apiBaseUrl}}/v1/expenses/$EXPENSE_ID \
  -H "Authorization: Bearer $WAVES_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: goa-dinner-1-edit-1" \
  -d '{
    "description": "Dinner and drinks",
    "currency": "INR",
    "expense_date": "2026-09-12",
    "amount": "420000",
    "payers": { "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed": "420000" },
    "participants": [
      "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
      "2c8e7fad-3b1c-4a9e-8d6f-7b5a4c3d2e10"
    ],
    "category": "food",
    "base_version_no": 1
  }'
```

:::warning What you leave out is cleared

An omitted `category`, `notes` or `split` goes back to its default. Responses do
not include `notes`, so keep your own copy. A location, payment method or receipt
link added in the app is also cleared by an edit through the API.

:::

A deleted expense can be brought back for 30 days with
`POST /v1/expenses/{expenseId}/restore`.

## 7. Record the payment

Ravi paid you back:

```bash
curl {{apiBaseUrl}}/v1/settlements \
  -H "Authorization: Bearer $WAVES_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: goa-ravi-paid-1" \
  -d '{
    "group_id": "8c1f2d6e-4a3b-4c5d-9e7f-1a2b3c4d5e6f",
    "from_member_id": "2c8e7fad-3b1c-4a9e-8d6f-7b5a4c3d2e10",
    "to_member_id": "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed",
    "amount": "210000",
    "rail": "upi"
  }'
```

You can only record a payment you are part of. Because you are the one who was
paid, it is `confirmed` at once. If you record one you **made**, it is
`initiated` until the other person confirms it, and confirms itself after 7 days
without an answer. Confirm a payment made to you with
`POST /v1/settlements/{settlementId}/confirm`.

This only records the payment. Waves does not check the amount against what is
owed, and it does not move the money.

## Shortcut: an expense with one person

For something between you and one friend, name them and skip the group:

```bash
curl {{apiBaseUrl}}/v1/friends/expenses \
  -H "Authorization: Bearer $WAVES_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: taxi-ravi-1" \
  -d '{"name": "Ravi", "description": "Taxi", "amount": "50000", "expense_date": "2026-09-13"}'
```

It goes in your one-to-one group with them, which is created if there is none
(that needs `groups.write`). If more than one person matches the name you get
`409`, with the choices in `error.details.candidates`.

## Next

[Reference →](./reference-intro.md)
