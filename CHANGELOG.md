# Changelog

All notable changes to Waves. Newest first. Versions are store releases; "native-N" is the OTA runtime a build belongs to (JS-only fixes ship as OTA inside a runtime without a new version number).

Format follows [Keep a Changelog](https://keepachangelog.com/). Add new entries under **Unreleased** in the PR that makes the change.

## Unreleased

### Added
- Phone-only Personal and Family spaces with end-to-end encrypted sync (work in progress, every slice ships dark behind a flag): v3 signed envelopes and safety numbers (`e2ee_kv3`), Family money store (`shared_e2ee_money`), local recurring and reminders, local Personal store (`personal_local_store`), Personal backup body (`personal_local_backup`). See `docs/specs/local-only-personal-couple.md`.

## 1.4.1 (Android versionCode 33, runtime native-7)
- Sign-in fixes and layout fixes for testers.
- Welcome screen crash fix (router back-stack handling after the expo-router 58 upgrade).
- Weekly digest shows total spent.
- Calm screens behind a tester-only flag.

## 1.4.0 (versionCode 32, runtime native-7)
- Expo SDK 58 upgrade.
- Family spaces replace Couple spaces (2 or more people; Couple converts to Family).
- Family reminders: assign to any member, accept, mark done.
- Members join Family with a verified phone number.
- Ask Waves keeps one chat per space (Personal, Family, Company).

## 1.3.9 (versionCode 31, runtime native-6)
- Removed members no longer receive shared expenses.
- Release made mandatory (minimum supported version 1.3.9).

## 1.3.8 (versionCode 30, runtime native-5)
- Pop-up and watch-nudge changes.
- Wear OS companion sign-in instructions for Play review.

## 1.3.7 (versionCode 28, runtime native-4)
- Company post-deploy fixes.
- Expo Doctor and package upgrades.

## 1.3.6 (versionCode 27, runtime native-3)
- Voice: add income and add bill by voice.
- OTA updates from main resume for native-3 onward.

## 1.3.5
- iOS App Clip.

## 1.3.4 (versionCode 25, runtime native-2)
- Wear OS release (target SDK 35, icon, voice guard) and iOS assistant extension fix.
- OTA infrastructure.
