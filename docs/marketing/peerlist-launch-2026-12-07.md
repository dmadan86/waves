# Peerlist Launchpad: Mon 7 Dec 2026

Status: draft for owner review. Nothing has been submitted. Fields checked against Peerlist's help pages on 4 Dec 2026 (help.peerlist.io: "How do I launch a project on Peerlist Launchpad", "Launchpad Rules and Guidelines", FAQ, and "Projects" on the profile). The launch form itself is behind sign-in, so field names come from the project form the launch uses.

## Steps and rules that matter

1. Only a **verified individual profile** with a real name and a profile picture can launch. A company profile gets the launch removed. Launch from the owner's own profile.
2. Add the project on the profile first: Work tab, New project. It must reach **100% completion** or the launch fails.
3. Launchpad opens every Monday. On Mon 7 Dec: peerlist.io/launchpad, Launch, pick the project, Launch Project. It goes live at once. If Monday is missed, the project's Launch button has "Schedule Launch" for another day. The page showed Week 49 (30 Nov to 6 Dec); 7 Dec starts week 50.
4. Ranking uses upvotes, comments, views and link visits; the first two days are in random order. Do not message strangers or comment under other posts asking for upvotes (zero tolerance). Ask for feedback, not votes. Only the top 5 projects of the week get a backlink.
5. Do this on Sun 6 Dec: add the project, check it reads 100%, and verify the profile.

## Fields

| Field                  | Value                                                                                                                                                                                                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project name           | Waves                                                                                                                                                                                                                                                                                                                               |
| Tagline                | Shared money for friends, families and small teams. Just say it.                                                                                                                                                                                                                                                                    |
| Project URL            | https://wavs.co.in                                                                                                                                                                                                                                                                                                                  |
| Video URL              | None yet (no launch video exists). Leave empty rather than link an old loop.                                                                                                                                                                                                                                                        |
| Open source            | Yes (AGPL-3.0). Repo: https://github.com/dmadan86/waves                                                                                                                                                                                                                                                                             |
| Category               | Pick the closest of Peerlist's list: Mobile App (fallback: Productivity or Fintech if offered). Check the dropdown on the day.                                                                                                                                                                                                      |
| Tools and tech stack   | TypeScript, React Native, Expo, Next.js, Supabase, PostgreSQL, Deno, Swift, Kotlin (the last two are the watch apps; drop them if the field is short of space), Model Context Protocol                                                                                                                                              |
| Cover images (up to 4) | In this order: 1. `website/public/shots/app-01.webp` 2. `website/public/shots/app-02.webp` 3. `website/public/shots/app-03.webp` 4. `website/public/shots/app-04.webp`. If a square logo slot is offered: `website/public/brand/waves-mark.png` (512 x 512). The other two shots, `app-05.webp` and `app-06.webp`, stay in reserve. |
| Description            | See below                                                                                                                                                                                                                                                                                                                           |

The screenshots are 600 x 1200 WebP. If Peerlist rejects WebP, convert with `sips -s format png <file> --out <file>.png` (macOS) and upload the PNGs. Open each one before uploading to confirm it matches what you mean to show.

### Description

> Waves is a free, open-source app for money you share with other people: a trip, a flat, a couple's household bills, a family, or a small team that pays wages and advances.
>
> Say it instead of typing it. "Dinner 1,200 split with Ravi and Priya" in English, Hindi, Tamil or Arabic becomes a card you confirm before anything is saved. Two families on one trip can each count as one share. Waves works out the fewest payments to settle, then opens your own payment app (UPI in India) with the amount filled in. It never holds your money.
>
> It works offline and syncs when you are back. There is an Apple Watch app, home-screen widgets, and a company space for small teams. An AI assistant can keep the books too, over MCP: you approve each connection, and it can never move money.
>
> Free with no daily limit on expenses. Pro (Rs 79 a month or Rs 699 a year in India) adds more AI voice and receipt scans. The code is on GitHub under AGPL-3.0. Android, iPhone and web.

(about 1,090 characters; Peerlist did not publish a limit. If the box cuts it, keep the first two paragraphs.)

## Maker comment (post it right after launching)

Written for Peerlist's builder audience, not copied from Product Hunt.

> Hey Peerlist, I'm Madan and I built Waves.
>
> The itch: after a trip, someone sits down with a notebook to work out who owes whom, and with two families it gets silly, because every person is counted instead of every household. So I made the family one share.
>
> The part I enjoyed building most is saying an expense out loud. Hold the mic, say "Ravi ne 300 diye chai ke liye", and a card appears with the amount, who paid and who it is split with. You confirm it. Hindi, Tamil, English and Arabic work, even mixed.
>
> A few choices you may care about as builders:
>
> - Offline first. Every entry is saved on the phone first and synced in order later.
> - One TypeScript codebase for Android, iPhone and web, plus the watch apps.
> - Open source (AGPL-3.0), so you can read exactly what happens to your data.
> - It never moves money. It hands the amount to your own payment app.
>
> It is free to use. I would love to hear: what confused you in the first five minutes, and what did you expect to find that is not there? I will answer every comment today.
>
> Code: https://github.com/dmadan86/waves

## After launching

- Reply to every comment the same day. Share the project link once with friends who are on Peerlist; do not post it repeatedly on Scroll.
- Log the launch URL in `launch-log-2026-12.md`.
- Do not say Wear OS is available (it is coming); do not claim features that are not in the app.
