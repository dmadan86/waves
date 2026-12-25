---
id: authentication
title: Authentication
description: Personal access tokens, OAuth 2.1 for apps, the scopes, and how to keep a token safe.
sidebar_position: 2
---

Every `/v1` request carries a token in the `Authorization` header:

```bash
curl {{apiBaseUrl}}/v1/groups \
  -H "Authorization: Bearer $WAVES_TOKEN"
```

There are two ways to get one.

| You are building                       | Use                                         | Token starts with |
| -------------------------------------- | ------------------------------------------- | ----------------- |
| A script for your own account          | A personal access token                     | `wavs_pat_`       |
| An app that other Waves users will use | OAuth 2.1 authorization code flow with PKCE | `wavs_at_`        |

Both work the same way once you have them.

## Personal access tokens

Create one in the [developer console]({{appUrl}}/developers). Choose a name, the
scopes and how long it should live. The token is shown **once**; Waves keeps only
a hash of it. If you lose it, revoke it and make another.

By default a token lives at most 365 days, and that is also what you get when you
do not choose. An account can hold 20 live personal tokens. Revoking one in the
console takes effect on its next request.

## OAuth for apps

Register the app in the developer console with its redirect addresses and the
scopes it may ask for. Redirects must be `https`, except `http` on `localhost`
while you develop. An account can register 10 apps.

A server app is **confidential** and gets a client secret, shown once. A mobile
or browser app cannot keep a secret, so register it as public and rely on PKCE.

### 1. Send the person to Waves

Make a random `code_verifier` of 43 to 128 characters. Send its SHA-256, encoded
as base64url without padding, as the challenge. `S256` is the only method
accepted.

```
{{apiBaseUrl}}/oauth/authorize
  ?response_type=code
  &client_id=wavs_app_...
  &redirect_uri=https://example.com/callback
  &scope=groups.read%20expenses.write%20offline_access
  &state=...
  &code_challenge=...
  &code_challenge_method=S256
```

The person signs in to Waves and approves. Waves sends them back to your
`redirect_uri` with `code` and your `state`. Check that `state` is the one you
sent.

### 2. Exchange the code

The code works once and expires after 5 minutes.

```bash
curl {{apiBaseUrl}}/oauth/token \
  -u "$CLIENT_ID:$CLIENT_SECRET" \
  -d grant_type=authorization_code \
  -d code="$CODE" \
  -d redirect_uri=https://example.com/callback \
  -d code_verifier="$CODE_VERIFIER"
```

A public app leaves out `-u` and sends `-d client_id="$CLIENT_ID"` instead.

```json
{
  "access_token": "wavs_at_...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "wavs_rt_...",
  "scope": "groups.read expenses.write offline_access"
}
```

### 3. Refresh

You get a `refresh_token` only if you asked for `offline_access`. It lasts 90
days and works **once**: every refresh returns a new one, so store it before you
use the new access token.

```bash
curl {{apiBaseUrl}}/oauth/token \
  -u "$CLIENT_ID:$CLIENT_SECRET" \
  -d grant_type=refresh_token \
  -d refresh_token="$REFRESH_TOKEN"
```

:::warning Never use a refresh token twice

Waves treats a refresh token that has already been used as stolen, and
disconnects the app from that person's account. If two workers share a token,
make them take turns to refresh it.

:::

### 4. Disconnect

`POST /oauth/revoke` with `token` ends an access or refresh token. It answers
`200` whether or not the token was live. The person can also disconnect the app
themselves in Waves.

Client libraries can read every address from
`{{apiBaseUrl}}/.well-known/oauth-authorization-server`. The lifetimes above are
the defaults; use `expires_in` from the response.

## Scopes

A scope narrows what a token may do. It never lets a token see more than its
person can. Ask only for what you need.

| Scope               | Allows                                                                         |
| ------------------- | ------------------------------------------------------------------------------ |
| `identity.read`     | Read your name, avatar, country, language, default currency and payment handle |
| `identity.write`    | Change your name, country, language and default currency                       |
| `groups.read`       | See your groups, who is in them and what each person is owed                   |
| `groups.write`      | Create, change, archive and delete groups; add and remove people               |
| `expenses.read`     | See the expenses in your groups                                                |
| `expenses.write`    | Add, edit, delete and restore expenses                                         |
| `settlements.read`  | See recorded payments                                                          |
| `settlements.write` | Record and confirm payments                                                    |
| `friends.read`      | See who you owe and who owes you, across every group                           |
| `categories.read`   | See your expense categories                                                    |
| `categories.write`  | Add, change and hide your expense categories                                   |
| `offline_access`    | Get a refresh token                                                            |

A write scope does not include the matching read scope. If you narrow an app's
scopes in the console, the change applies to its next request.

Scopes do not replace the rules of the app. For example, only a group admin can
delete the group, whatever the token's scopes.

## Keep tokens safe

- Send the token in the header, never in a URL. URLs end up in logs and browser
  history.
- Remove the `Authorization` header from your own request logs.
- Do not put a personal token or a client secret in a mobile app, a web page or
  a repository.

## Next

[Errors, limits and retries →](./errors-and-limits.md)
