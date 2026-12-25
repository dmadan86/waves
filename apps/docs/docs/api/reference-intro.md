---
id: reference-intro
title: Reference
description: Every endpoint, generated from the OpenAPI document the API is described by.
sidebar_position: 5
---

These pages are generated from
[`apps/api/openapi.yaml`]({{repoUrl}}/blob/main/apps/api/openapi.yaml), the
OpenAPI 3.1 description of the API. You can use the same file to generate a
client or import it into an API tool.

Each page lists the endpoint's parameters, body and responses. The scope a call
needs is under its authorization details; [Scopes](./authentication.md#scopes)
explains them.

Two groups need no API token:

- **OAuth**: the sign-in flow for apps. See
  [OAuth for apps](./authentication.md#oauth-for-apps).
- **Developer console**: used by the console page in Waves, with the person's own
  sign-in. An API token does not work there, and these endpoints may change
  without notice.

If you run your own Waves, set `WAVES_API_URL` when you build these docs and the
reference shows your address.
