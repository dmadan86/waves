---
id: errors-and-limits
title: Errors, limits and retries
description: The error format and codes, rate limits, pagination, and how to retry a write safely.
sidebar_position: 3
---

## Errors

Every error under `/v1` has the same shape:

```json
{
  "error": {
    "code": "invalid_request",
    "message": "currency is a three-letter ISO 4217 code, upper case.",
    "request_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "details": { "field": "currency" }
  }
}
```

Use `code` in your program. `message` is written for a person and may change.
`details` is there only when it helps. Quote `request_id` when you
[ask for help](mailto:{{supportEmail}}); it is also in the `X-Request-Id` header
of every response.

| Status | `code`               | Meaning                                                            |
| ------ | -------------------- | ------------------------------------------------------------------ |
| 400    | `invalid_request`    | A field, parameter or header is missing or wrong                   |
| 401    | `unauthorized`       | No token was sent                                                  |
| 401    | `invalid_token`      | The token is malformed, expired or revoked                         |
| 403    | `insufficient_scope` | The token lacks the scope this call needs                          |
| 403    | `forbidden`          | The person may not do this, for example they are not a group admin |
| 404    | `not_found`          | It does not exist, or you cannot see it                            |
| 409    | `conflict`           | It changed since you read it, or the shares do not add up          |
| 422    | `unprocessable`      | A rule says no, such as removing a group's last admin              |
| 429    | `rate_limited`       | Too many requests; wait and retry                                  |
| 500    | `internal`           | A failure on our side, with one known exception below              |
| 500    | `misconfigured`      | This deployment is missing a setting; see `GET /health`            |

The `/oauth` endpoints use the standard OAuth shape instead, with `error` as a
plain string:

```json
{ "error": "invalid_grant", "error_description": "..." }
```

### Known deviations

Version 1.0.0 answers some refusals with a less precise code than the table.
Nothing is written in any of these cases.

- **`403 forbidden` can mean the token itself.** A revoked or expired token, or
  one without the scope, is answered `403 forbidden`. The header
  `WWW-Authenticate: Bearer realm="waves", error="invalid_token"` tells it apart
  from a refusal about the group. Check the token's expiry and scopes.
- **`500 internal` can mean your request broke a rule.** Payers that do not add
  up to the amount, a malformed id in the path, or a change only an admin may
  make are answered `500` today. If the same request keeps failing, check your
  input before you retry again.
- **`/oauth/token` can answer `500 server_error`** for a code that has expired or
  was already used, or an unknown client id. Start the sign-in again.

## Rate limits

| Limit                                    | Default        |
| ---------------------------------------- | -------------- |
| Requests per token                       | 300 per minute |
| Requests per person, all tokens together | 900 per minute |
| Expense writes per person                | 60 per minute  |

The first two are reported on every call that passed the token check:

| Header                | Meaning                               |
| --------------------- | ------------------------------------- |
| `RateLimit-Limit`     | Requests allowed in this window       |
| `RateLimit-Remaining` | Requests left                         |
| `RateLimit-Reset`     | Seconds until the window starts again |

Over the limit you get `429` with `Retry-After`, in seconds. Wait that long. The
expense limit is shared with the person's own app; go slowly when you import a
lot of expenses.

## Pages

Groups, expenses and settlements come in pages.

```bash
curl "{{apiBaseUrl}}/v1/expenses?limit=100" \
  -H "Authorization: Bearer $WAVES_TOKEN"
```

```json
{ "data": [], "next_cursor": "MjAyNi0wOS0wOFQx..." }
```

`limit` is 25 unless you say otherwise, and at most 100. Send `next_cursor` back
as `cursor` until it is `null`.

:::warning Stop only when `next_cursor` is `null`

A page can hold fewer rows than `limit`, or none, and still have a next page.

:::

Members, balances, friends and categories come as one complete list in `data`,
with no cursor.

## Retrying a write

Send an `Idempotency-Key` header, 8 to 200 characters of your choice, on every
create and edit:

```bash
curl {{apiBaseUrl}}/v1/groups \
  -H "Authorization: Bearer $WAVES_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: goa-trip-2026-09" \
  -d '{"name": "Goa", "type": "trip", "default_currency": "INR"}'
```

If the connection drops, send the same request with the same key. You get the
first result back, not a second group.

- A key belongs to one token and one endpoint. Use a new key for each new write,
  and never reuse one with a different body.
- `POST /v1/settlements` **requires** the header, because a payment recorded
  twice would be wrong by the whole amount.
- `POST /v1/categories` is refused on a retry instead of returning the first
  result. Read `GET /v1/categories` to see the category you made. No duplicate is
  created.

## Two people editing at once

- **Groups**: send `if_revision` with the `revision` you read. If the group has
  changed since, you get `409 conflict`. Read it again and decide.
- **Expenses**: the later edit wins, and the group's activity keeps both. Send
  `base_version_no` with the `version_no` you read, so the activity shows when
  your edit replaced one you had not seen.

## Next

[A worked example →](./examples.md)
