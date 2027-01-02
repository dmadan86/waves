# Changelog

Newest first. Each release is a `## vX.Y.Z (YYYY-MM-DD)` section, and each section is a short summary of that release (the full store notes live in `docs/release/`). New work goes under `## Unreleased` until the release is cut. Write it for the people using the app: what changed for them, short, no em dashes.

## Unreleased

- Fixed: in dark mode the name and balance at the top of a group were too dark to read.
- Fixed: in dark mode the top of an expense, and some buttons and icons, were too dark to read.
- Fixed: Settings could show "Something went wrong" instead of opening.
- The app is now in German and Indonesian too. Pick them in Settings, or Waves follows the phone's language. Hindi no longer falls back to English on newer screens.
- Families inside a group are now called subgroups: put a family, a couple or a room together under any name, and they split and settle as one. Groups of four or more get a small reminder that they can.
- Offline voice on Android: download Tamil, Hindi or Arabic once in Settings, and Waves can hear it on the phone with no connection.
- Fixed: on iPhone the amount box could hide the first digit while you typed, so 1200 looked like 200.
- Invite links on app.openwaves.ai open the app (and the iPhone App Clip) straight away. Old links keep working.
- Home: family spaces have their own Family part and no longer sit in the Groups list.
- A deleted business is now erased for good after 30 days, like any other group. Complaints about it and the moderation record are kept.
- An owner can delete a business even after paying back a claim that has a photo.
- Vendor orders: when a vendor does not use the app, the business can mark the order received.
- Fixed: "Add a site" in a business did nothing.
- Fixed: on Android the keyboard no longer covers the Save button in a sheet, and Save works on the first tap.
- Fixed: buttons no longer cover the total on vendor orders and payments, or clip their labels on bills.
- Signing in with an email that has many digits offers a code by email, not by text.
- "Paid this month" in a business now counts what was paid to vendors, not only wages and claims.
- Estimates and bills can carry one tax line, such as GST 18%, worked out after the discount.

**Phone-only Personal and Family, in progress (nothing visible yet)**

- Every slice ships dark behind a flag: signed, end-to-end encrypted sync between phones, the Family money store, local recurring expenses and reminders, a local Personal store, and a fuller Personal backup. Design in `docs/specs/local-only-personal-couple.md`.

## v1.4.1 (2026-12-14)

- Sign-in fixes and layout fixes.
- Fixed the "Something went wrong" screen that some signed-out people saw on the welcome screen.
- The weekly digest email shows how much you spent.

## v1.4.0 (2026-12-12)

- Family replaces Couple: one space for two or more people. Existing Couple spaces become Family.
- Family reminders (preview, not in every build yet): give a reminder to anyone in the family, who can accept it and mark it done.
- People join a Family with a verified phone number.
- Ask Waves keeps one chat for each space: Personal, Family and Company.
- Newer, smoother app foundations (Expo SDK 58).

## v1.3.9 (2026-12-07)

- A member who was removed from a group no longer gets new shared expenses.

## v1.3.8 (2026-12-05)

- Pop-up and watch-nudge improvements.

## v1.3.7 (2026-12-04)

- Add income and add a bill by voice.
- Company fixes and package upgrades.

## v1.3.6 (2026-12-02)

- Smoother OTA updates from this version onward.

## v1.3.5

- iOS App Clip.

## v1.3.4 (2026-11-30)

- Wear OS release, with the watch icon and voice fixes.
- Faster fixes: small updates can now reach the app without a new store release.
