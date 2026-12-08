---
id: security
title: Security
description: How Waves keeps your shared money data safe — open source, encrypted in transit and at rest, never holding your money, and plain about what is not end-to-end encrypted.
sidebar_position: 1
---

Your shared money data is yours. Our job is to keep it safe, and to be plain
about where the limits are. This page is a summary; the
[Privacy Policy](https://wavs.co.in/en/privacy) and the
[Terms](https://wavs.co.in/en/terms) are the binding documents.

## Open source, so you do not have to take our word for it

Waves is open source under AGPL-3.0. The app and the server code are public, so
how money, data and sync are handled can be read, not just claimed:
[github.com/dmadan86/waves](https://github.com/dmadan86/waves).

## We never hold or move your money

Waves works out who owes whom and hands the amount to your payment app. The
payment itself happens between you and that provider. We never take custody of
your money.

Subscriptions are billed by Google Play or the App Store. We only receive your
subscription status, through RevenueCat, and never see your card or bank details.

## Your data is encrypted

Data is encrypted in transit. On your phone, the local copy is encrypted at rest
with a key held in the device keystore; the key never leaves the phone and is
destroyed when you sign out, which makes the local copy unreadable.

The server copy lives in a managed Postgres database (Supabase) with row-level
security, so a request can only reach rows belonging to a group you are in or,
for your private Personal tab, to you. It is encrypted at rest by our hosting
providers. Receipts and photos sit in Cloudflare R2 and are fetched through
short-lived signed links.

## Why not end-to-end encrypted?

Group and Personal data is not end-to-end encrypted, and we would rather say so
than imply otherwise. Our servers can read it. That is what lets several phones
agree on one shared ledger, lets you sign in on a new phone or the web app, and
powers features such as voice entry, receipt scanning and AI assistant
connectors.

The exception is couple and home rentals, which are end-to-end encrypted between
the partners' phones. Our servers hold only the encrypted message until the other
phone collects it.

We have not had an independent third-party security audit yet. We have reviewed
the database rules, server functions and storage ourselves, and the code is
public for anyone else to do the same.

## Sign-in and access

You sign in with an email one-time code, Google, Apple, or a phone number verified
with a one-time code (sent through Google Firebase or Twilio, by SMS or WhatsApp).
Under Settings you can see the phones signed in to your account and sign them out.

In a business space, the owner can turn on two-step verification, where available:
everyone in that business confirms a code from an authenticator app before its data
opens. The secret behind that code is stored encrypted.

## What we share, and what we do not

We do not sell your data, and we do not share it with data brokers. We never share
your expenses, groups or balances with advertisers.

Waves is not free of third parties, so here is what does leave your phone. On the
Free plan, ads are served by Google AdMob and are non-personalized; AdMob can read
your device's advertising ID and receives device and IP-level information to serve
the ad and prevent fraud. Pro has no ads. We count a few app steps, such as an
install or finishing onboarding, against a random install ID; the IP address on
those steps is hashed and the hash dropped within two days. Crash reports go to
Sentry with personal details scrubbed. Session replay by Microsoft Clarity is off
unless you turn it on under Privacy in Settings.

AI features send only what they need to a model provider. Advanced voice is
streamed for transcription only after you agree to it in the app, and we do not
store the recording. Model requests are normally routed only to providers that do
not store them or train on them, with a documented fallback that carries no such
setting. The [Privacy Policy](https://wavs.co.in/en/privacy) lists every provider
and what each receives.

## Do not store secrets in Waves

Waves is for shared money, not for passwords, card numbers, PINs or API keys.
Notes and comments are stored on our servers and are visible to the people you
share a group with, so keep out anything you would not want them to read.

## AI assistants and connectors

You can connect an assistant you choose, such as ChatGPT or Claude. Connecting is
always your decision: you sign in on a consent screen that names the assistant and
says what it will be able to do. It acts as you, through the same rules as the
app, and can reach only what you can.

You can disconnect it at any time under Connected apps in Settings, which cuts off
its access straight away, and you can make a connection view-only so it can only
look. If you pick a business on the consent screen, the assistant can work in that
one business only. Each connection has a request limit and caps on what it may
write, and it never moves money. Every write an assistant makes in your name is
logged and visible to you in the app. Whatever the assistant reads is then handled
by its provider under that provider's own terms, so connect only assistants you
trust. See [Connect an AI agent](https://wavs.co.in/en/mcp).

## Delete your account and data

In the app, go to Settings, scroll to the bottom and choose Delete my data. It
shows what you will lose, offers an export first and asks you to type DELETE. It
takes effect immediately and cannot be undone. If you cannot open the app, write to
hello@wavs.co.in from the address the account uses.

Deleting removes your profile, sign-in, devices and notification history. Expenses
and settlements you added inside shared groups stay, with your name detached, so
other people's balances do not silently change. A group you delete is permanently
erased about 30 days later. Crash reports are kept for 90 days. See
[Delete your account](./delete-your-account.md) for the full walkthrough, and
[Export your data](./export-your-data.md) to take your ledger out as CSV, JSON or
PDF first.

## Found a security issue?

Security reports are welcome. Write to hello@wavs.co.in with the subject "Security
report", tell us what you found and how to reproduce it, and please give us a
reasonable chance to fix it before you share it publicly.
