# Capturing expenses fast: feature gap report (December 2026)

Area: add-expense form, quick-add sheet, voice and the voice agent, receipt scan, the Review queue, SMS reading, Apple Watch and Wear OS, widgets, Control Center, App Intents / Siri / Shortcuts, App Clip, share-sheet import, smart defaults and duplicate detection.

Read-only research against `main` at `e324442dd`. No code was changed and nothing was run on a device.

**How to read the evidence marks**

- **[V]** I read the code and confirmed it myself.
- **[A]** Reported by a read-only sub-agent that read the files; I did not re-check the line.
- **[W]** From web research. The web pass was shallow (search results, no full page reads), so several competitor details are marked unverified.
- **[K]** General product knowledge, not re-verified this month.

## 1. The five things that matter most

1. **"Scan a bill" from outside a group reads nothing.** Every OS shortcut to scanning (Control Center, the Android Quick Settings tile, the app-icon shortcut, the Home long-press, the share sheet) lands on `capture.tsx`, which still calls the on-device recogniser that was switched off. The photo is attached and the amount stays empty, with no message. [V]
2. **Review needs about two taps per row and has no Undo on most writes.** Ten mixed rows take about twenty taps. The suggested group chip cannot be tapped. [A]
3. **The SMS and paste parsers are never told the user's country.** Outside India a pasted message with no currency word becomes rupees, and dates are read day-first. The typed forms never pass the market to the category guesser either, so US words such as "gas" and "costco" do not categorise. [V]
4. **iPhone users outside India have no automatic capture at all.** The Siri intents take no amount or merchant, so the Apple Pay "Transaction" Shortcut cannot hand a payment to Waves. [A, V]
5. **Saving an expense has no physical feedback.** The quick sheet, the full form, the capture screen and Review use no haptics and no success motion; only voice does. [V]

## 2. What Waves has today

Paths are under `apps/mobile/` unless they start with `packages/` or `supabase/`.

### Typed entry

| Feature                         | What it does                                                                                                                                                                                                                         | File                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Quick expense sheet             | Home's add button. Amount (system number pad opens with the sheet), currency, five recent destination chips, optional category, note with dictation, one receipt photo, Save. Saves an equal split with you as payer. Works offline. | `src/components/QuickExpenseSheet.tsx`                                                                     |
| Quick amount row                | Amount and currency on one line, plus "+5 / +10 / +50 / +100" chips that scale with the amount.                                                                                                                                      | `src/components/QuickAmountRow.tsx`, `src/lib/amountStep.ts`                                               |
| Recent destinations             | The five chips are the last places you filed to, stored on the device.                                                                                                                                                               | `src/lib/recentDestinations.ts`                                                                            |
| Long-press quick-add menu       | Long-press the add icon: type, scan or speak.                                                                                                                                                                                        | `src/components/QuickAddSheet.tsx`                                                                         |
| Capture screen ("decide later") | A group-less draft: amount, note, category, date, payment method, photo, place. Lands in Review.                                                                                                                                     | `src/app/capture.tsx`                                                                                      |
| Full add-expense form           | Amount header with stepper and quick amounts, payer(s), split kinds, families, currency and rate, repeat, payee, receipt scan, crash-recovery draft.                                                                                 | `src/app/group/[id]/add-expense.tsx`, `src/components/expense/AmountHeader.tsx`, `src/lib/expenseDraft.ts` |
| Personal entry form             | One form for expense or income, once or repeating.                                                                                                                                                                                   | `src/app/personal/entry.tsx`                                                                               |
| Double-tap guard                | One save per intent; a retry reuses the same id.                                                                                                                                                                                     | `src/lib/submitGuard.ts`                                                                                   |
| Category guess from the note    | Follows the description until a chip is tapped.                                                                                                                                                                                      | `packages/core/src/category/categories.ts` (`guessCategory`), `markets.ts`, `merchant.ts`                  |
| Payee suggestions               | Past "paid to" names in a group, most used first.                                                                                                                                                                                    | `src/lib/payeeSuggestions.ts`                                                                              |

### Voice

| Feature                      | What it does                                                                                                       | File                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Voice screen                 | Tap or hold; sentence ends after 3.5 s silence, 20 s cap. Review card or auto-add with Undo.                       | `src/app/voice.tsx`, `src/lib/voiceEnginePure.ts`                           |
| Hold the tab-bar mic         | Compact pill above the bar on any screen; lift to send, slide to cancel; a clear expense is added with a 6 s Undo. | `src/components/voice/HoldVoiceHost.tsx`, `src/lib/holdMic.ts`              |
| On-device parser (free)      | Amount, currency, date, category, payer, sharers, group; settle, remind, add member, create group.                 | `src/lib/voiceExpense.ts`, `packages/core/src/voice/intent.ts`              |
| Pro streaming speech-to-text | Deepgram Nova-3 through a relay, with group and member names as key terms.                                         | `supabase/functions/voice-stream/`                                          |
| Voice agent (Pro)            | One model call with ten tools; the app writes, the server never does.                                              | `supabase/functions/voice-agent/`                                           |
| Fast path                    | Skips the agent when the phone parser is confident.                                                                | `src/lib/voiceFastPath.ts`                                                  |
| Follow-up questions          | Up to two smart questions after a save, including "same bill as Ravi's?". Learns from skips.                       | `packages/core/src/voice/followUps.ts`, `src/components/VoiceFollowUps.tsx` |
| Dictation into a text field  | Mic button on note fields.                                                                                         | `src/components/DictateButton.tsx`, `src/lib/dictation.ts`                  |

The full capability matrix is already in `docs/voice-capability-review-2026-12.md`; this report does not repeat it.

### Receipts

| Feature                      | What it does                                                                                                                                                                                               | File                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Document scanner             | The platform scanner finds the page edges and flattens the photo.                                                                                                                                          | `src/lib/scanner.ts`                                           |
| Receipt parse (in a group)   | Photo goes to `receipt-parse` (Claude Haiku, then Gemini Flash, through OpenRouter). The result is checked against the bill's own arithmetic. Cached by image hash. Quota: 20 scans a month free, 300 Pro. | `supabase/functions/receipt-parse/handler.ts`                  |
| Itemise and claim            | Split a bill by line item.                                                                                                                                                                                 | `src/app/group/[id]/itemize.tsx`, `packages/core/src/receipt/` |
| Durable receipt upload queue | A picked photo is written to disk before upload and survives an app kill.                                                                                                                                  | `src/lib/receiptQueue.ts`                                      |
| In-app receipt camera        | Shutter, flash, gallery button, for the quick sheet.                                                                                                                                                       | `src/components/ReceiptCamera.tsx`, `src/lib/quickReceipt.ts`  |
| On-device OCR                | **Switched off** to save 30 to 45 MB; always returns null.                                                                                                                                                 | `src/lib/ocr.ts`                                               |

`src/app/scan.tsx` is the invite QR scanner, not a receipt scanner.

### Review queue and automatic capture [A]

| Feature              | What it does                                                                                                                                                                                                 | File                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Review tab           | Two tabs, "Added" (typed, voice, photo, watch) and "SMS". Tap ticks a row; the three-dot menu files it; a bottom bar handles the ticked pile.                                                                | `src/app/(tabs)/captures.tsx`                                                                                  |
| Group suggestion     | Picks a destination from a running trip, merchant history and category history, and stays quiet when unsure.                                                                                                 | `src/lib/groupSuggestion.ts`                                                                                   |
| Bulk assign          | Writes equal-split expenses for a ticked pile.                                                                                                                                                               | `src/lib/captureBulkAssign.ts`                                                                                 |
| Voice batches        | Several spoken expenses fold into one card.                                                                                                                                                                  | `src/lib/captureBatch.ts`                                                                                      |
| Daily nudge          | One local reminder about drafts a day old.                                                                                                                                                                   | `src/lib/captureNudge/`                                                                                        |
| SMS inbox read       | Android only, India only, behind a build flag (`WAVES_SMS_READER=1`), a feature flag and a disclosure screen. 90-day backfill, a read on foreground and an hourly background job. Drafts stay on the device. | `src/lib/smsFeature.ts`, `src/lib/smsAutoRead.ts`, `plugins/withSmsReader.js`, `src/app/captures/messages.tsx` |
| Bank messages screen | Spent, Received and Neither piles.                                                                                                                                                                           | `src/app/captures/sms/index.tsx`, `src/app/captures/sms/[key].tsx`                                             |
| Paste a bank message | Clipboard button. This is the whole SMS feature on iPhone.                                                                                                                                                   | `src/app/captures/paste.tsx`                                                                                   |
| Statement import     | CSV, XLSX, OFX, PDF. Scanned PDFs go to `parse-statement` (Pro). Merges with SMS drafts by bank reference.                                                                                                   | `src/app/captures/statement.tsx`, `packages/core/src/statement/`                                               |
| SMS parser           | 61 hand-written test messages in 15 languages; none came from a real device.                                                                                                                                 | `packages/core/src/sms/`, `docs/sms-parser-corpus.md`                                                          |

### Watch, widgets, shortcuts, share [A]

| Feature                     | What it does                                                                                                                                                                                                                                | File                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Apple Watch app             | Quick add (repeat a recent expense, or category then amount on the Digital Crown with presets), Speak (dictation on Free, a recorded clip on Pro), Recent. Queued delivery with an id for dedupe, local day and a GPS fix. No complication. | `targets/watch/`, `src/lib/watch/`, `modules/waves-watch/ios/`, `packages/core/src/watch/relay.ts`  |
| Wear OS app                 | Speak (system recogniser), Quick add, Recent. No tile, no complication.                                                                                                                                                                     | `plugins/withWavesWear.js`, `modules/waves-watch/android/`                                          |
| iOS home widget             | One medium widget. Every region is a link: add, speak, or add with Food, Travel or Shopping preset. Not interactive, no live data.                                                                                                          | `targets/widgets/index.swift`                                                                       |
| iOS Control Center control  | "Scan a bill", also usable from the lock screen and the Action button.                                                                                                                                                                      | `targets/widgets/index.swift` (`WavesScanControl`)                                                  |
| Android home widget         | 4x2: search pill, mic and three category chips. The mic runs the system recogniser and opens the voice screen with the words.                                                                                                               | `plugins/withWavesWidgets.js`                                                                       |
| Android Quick Settings tile | "Scan a bill".                                                                                                                                                                                                                              | `plugins/withWavesWidgets.js` (`ScanTileService`)                                                   |
| Siri and Shortcuts          | Three intents with no parameters: add an expense, show what I owe, settle up. Each opens the app. English, Hindi, Tamil, Arabic.                                                                                                            | `targets/assistant/index.swift`                                                                     |
| App-icon shortcuts          | Add, Scan, Speak on both platforms; "What I owe" and "Settle up" on Android.                                                                                                                                                                | `src/lib/quickActions.ts`, `src/components/QuickShortcuts.tsx`, `plugins/withAssistantShortcuts.js` |
| Share sheet                 | Accepts one image and opens the capture screen. No text, links or PDFs.                                                                                                                                                                     | `targets/share/ShareViewController.swift`, `modules/waves-share/`, `src/lib/sharedReceipt.ts`       |
| App Clip                    | Joins a group from an invite, shows what you owe, records a settlement. It is not a capture surface.                                                                                                                                        | `targets/clip/`                                                                                     |

### Duplicate detection

| Where                                          | Rule                                                                       | File                                                                        | Wired in?                       |
| ---------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------- |
| Voice                                          | Same group, someone else, last day, same currency, amount within 5%        | `packages/core/src/voice/followUps.ts` (`findDuplicate`)                    | Yes, voice only [V]             |
| Receipts                                       | Same merchant, date, total and currency                                    | `packages/core/src/receipt/dedupe.ts` (`findDuplicateReceipt`)              | **No caller in the app** [V]    |
| Statement import                               | Same day, amount and merchant against the personal ledger or one household | `packages/core/src/import/dedupe.ts`, `packages/core/src/statement/plan.ts` | Yes [A]                         |
| SMS and paste                                  | Stable id from bank reference, or amount plus day plus merchant            | `src/lib/smsCaptureId.ts`                                                   | Yes, against other SMS only [A] |
| Company entries                                | `findDuplicateEntry`                                                       | `packages/core/src/company/index.ts`                                        | Yes [V]                         |
| Typed add-expense, quick sheet, personal entry | None                                                                       |                                                                             | No [V]                          |

## 3. How the market does it

The web pass could not confirm micro-interactions for any app, and several feature claims are unverified. Treat this section as direction, not as fact for marketing copy.

| App                                                                                   | Fastest path                                                                                                                                                                                                   | What is faster or simpler than Waves                                                            | What users complain about                                                                                           |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Splitwise                                                                             | Add expense, pick people, amount, description, Save. Receipt itemising on Pro. [W]                                                                                                                             | Nothing in raw speed. Its strength is familiarity.                                              | Free tier capped at about 3 to 5 expenses a day, a roughly 10-second wait on adds, and constant upsell pop-ups. [W] |
| Copilot Money                                                                         | Bank feed fills a "To Review" list; an interactive iOS widget reviews transactions from the home screen. [W]                                                                                                   | Review from the home screen without opening the app. Auto-categorisation that learns. [W, K]    | Price, about $13 a month. [W]                                                                                       |
| Money Manager (Realbyte)                                                              | Keypad-first add with bookmarks for repeated entries. [K, not confirmed by the web pass]                                                                                                                       | One-tap repeat of a saved entry.                                                                | Reviews call it clunky; ads; sync is paid. [W]                                                                      |
| Expensify SmartScan                                                                   | Snap a photo and leave; forward email to a receipts address; text a photo (US). Multi-receipt upload. [W]                                                                                                      | The scan finishes in the background and the user never waits on a form. Duplicate flagging. [K] | Not gathered.                                                                                                       |
| Ramp                                                                                  | Text a receipt photo and the SMS caption becomes the memo; email forwarding; the phone suggests camera-roll photos that match a card payment. [W]                                                              | The receipt finds its transaction by itself (amount, and date within a day).                    | Image-only emails can take minutes. [W]                                                                             |
| Walnut / axio                                                                         | Reads bank SMS on Android with no manual entry. [W]                                                                                                                                                            | Zero taps for card and UPI spend in India.                                                      | Reads every SMS; breaks when a bank changes its format; trust damaged by a 2019 data controversy. [W]               |
| Cleo                                                                                  | Chat first; reads bank transactions and categorises them. [W]                                                                                                                                                  | Tone and conversation.                                                                          | Not about capture. [W]                                                                                              |
| Apple Wallet and Shortcuts                                                            | A Shortcuts automation fires on an Apple Pay tap and exposes merchant and amount to any app intent that accepts them. iOS 18 opened Control Center, the lock screen and the Action button to app controls. [W] | The iPhone answer to SMS reading, with no special permission.                                   | Flaky firing, blank or zero amounts, physical taps only. [W]                                                        |
| Google Pay (India)                                                                    | "Split an expense" inside a group, started from a payment. [W]                                                                                                                                                 | The split starts from the payment that already happened.                                        | Not gathered.                                                                                                       |
| Revolut, Monzo                                                                        | Open a card payment, tap Split, pick people. Equal by default. [W]                                                                                                                                             | No amount to type at all.                                                                       | Not gathered.                                                                                                       |
| 2026 voice-first trackers on Product Hunt (SmartWalt, Savvie, ChatExpense and others) | "Say it and it is logged". [W, quality unknown]                                                                                                                                                                | Waves already matches this with hold-to-talk and Undo.                                          | Unknown.                                                                                                            |

**Where Waves is already ahead:** hold-to-talk on every screen with auto-add and Undo; offline saves everywhere; no daily cap; a watch app on both platforms; a group suggestion engine; a Control Center control and a Quick Settings tile.

**Where Waves is behind:** scanning without choosing a group first (broken today), clearing a review queue quickly, automatic capture on iPhone and outside India, learning from the user's habits, and the feel of a save.

## 4. Ranked improvements

Impact H / M / L. Effort S (under 2 days), M (under 2 weeks), L (more). "OTA" means JavaScript only.

| #    | Improvement                                                                                                                       | Impact | Effort   | Delivery                                                           |
| ---- | --------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- | ------------------------------------------------------------------ |
| C-01 | Make "Scan a bill" read the bill when no group is chosen                                                                          | H      | M        | Edge function deploy plus OTA; a migration is possible (see below) |
| C-02 | Review: one tap to file a row, "File all suggested", Undo on every write                                                          | H      | M        | OTA                                                                |
| C-03 | Tell the parsers the user's country (SMS, paste, category guess)                                                                  | H      | S        | OTA                                                                |
| C-04 | "Log expense" with amount and merchant from outside the app (Apple Pay automation)                                                | H      | S then M | Step 1 OTA, step 2 iOS store build                                 |
| C-05 | A success moment on every save: haptic and a tick                                                                                 | M      | S        | OTA                                                                |
| C-06 | Smarter defaults: remember payment method, stop defaulting to Food, repeat chips                                                  | M      | S to M   | OTA                                                                |
| C-07 | Duplicate warning on typed adds and on SMS versus manual                                                                          | M      | S to M   | OTA                                                                |
| C-08 | Wear OS: never lose an expense when the phone app is closed                                                                       | M      | M        | Store build (phone and Wear)                                       |
| C-09 | Quick sheet receipt goes through the durable queue                                                                                | M      | S        | OTA                                                                |
| C-10 | Free voice listens in the app language; accent choice for US, UK, Australia                                                       | M      | S to M   | OTA plus edge deploy                                               |
| C-11 | Share sheet accepts text, PDFs and more than one image                                                                            | M      | M        | Store build                                                        |
| C-12 | More glanceable entry points: small and lock-screen widgets, more controls, watch complication, Wear tile, translated native text | M      | M to L   | Store build                                                        |
| C-13 | Learned filing: apply a destination automatically once a shop has gone to the same place three times                              | M      | M        | OTA (device-local, no migration)                                   |
| C-14 | Live SMS and notification capture, and SMS reading outside India                                                                  | M      | L        | Store build plus Play policy review                                |
| C-15 | Small fixes and polish (list in section 5)                                                                                        | L to M | S each   | Mostly OTA                                                         |

### C-01. "Scan a bill" reads nothing outside a group

- **Problem.** A person taps "Scan a bill" in Control Center, photographs the receipt, and gets a form with an empty amount. `decodePhoto` in `src/app/capture.tsx:611-634` calls `recogniseReceipt`, which `src/lib/ocr.ts` hard-wires to `null`. With no text, `parsed` is set to `null`, so even the "could not read" note (`capture.tsx:326`) never shows. The same path serves the Quick Settings tile, the app-icon "Scan" shortcut, Home's long-press "Scan" (`QuickAddSheet.tsx:50`) and a photo shared from another app. The comment in `sharedReceipt.ts` says Pro reads a shared bill on arrival; on this screen it cannot. Scanning inside a group works, because `add-expense.tsx:1994` falls back to sending the image. [V]
- **Market.** Expensify and Ramp: snap, leave, the amount is there when you come back.
- **Change.** Send the photo to `receipt-parse` from the capture screen. The function requires `groupId` today (`handler.ts:296`, membership check and a per-group quota call), so it needs a group-less mode that checks only the caller and the caller's monthly scan quota. Check whether the quota RPC accepts a null group before promising "no migration".
- **UX.** Camera opens at once (already true). After the shot, show the form immediately with the photo and a quiet "Reading the bill…" line by the amount; the amount and shop fill in when the answer arrives, and the person can type over it at any time. If it fails, say so in one line. Never block Save on the scan.
- **Motion.** While reading, a soft shimmer on the amount line only. When the amount arrives, a 180 ms crossfade (`useCrossfade` in `src/lib/anim.tsx`), and a light haptic. No count-up (the animation audit rejected counting money). Reduced motion: a plain swap.
- **Interim, OTA, one line:** until the server mode ships, show "Add the amount; the photo is attached" under the photo, so the screen stops looking broken.

### C-02. Review: fewer taps and an Undo

- **Problem.** Filing one SMS row takes Review, SMS tab, three dots, "File to X". Ten rows with different destinations take about twenty taps. Tapping a row ticks it instead of opening it. The suggested group chip is not tappable. The bulk bar ignores each row's suggestion. Bulk dismiss has no Undo, and the trash button sits beside "Just me". Filing to a group writes an equal split with no confirm and no Undo. [A; the backlog already lists parts of this as B-469 to B-481]
- **Market.** Copilot's "To Review" list: one tap confirms a row, and it can be done from a widget.
- **Change.**
  1. Make the destination chip the button: tap "Goa trip" on the row and it is filed there.
  2. One button at the top when at least two rows have a suggestion: "File 7 as suggested".
  3. Every write (file, Just me, dismiss, bulk) gets the same 5-second Undo toast the single SMS dismiss already has (`captures.tsx:1522`).
  4. Move the trash away from "Just me".
  5. Say why a group was suggested ("Last time: Goa"), as B-478 asks.
- **UX.** A row becomes: amount, shop, day, and one coloured chip. One tap files it. The three-dot menu keeps the rare actions.
- **Motion.** The filed row fades and the list closes the gap with `FadeOut` plus `LinearTransition`, the pattern already in `src/app/personal/upcoming.tsx`. A selection tick haptic on file, a success buzz on "File all". Reduced motion: rows are removed with no slide.

### C-03. Tell the parsers where the user is

- **Problem.** Three calls ignore the country they could pass. [V]
  - `classifySms(batch, { alreadySeen })` in `src/lib/smsScan.ts:194` and `proposeFromSms(...)` in `src/app/captures/paste.tsx:571` pass no region, locale or default currency, although `parseSms` accepts a context. With none, a message that names no currency falls through to INR (`packages/core/src/sms/locale.ts:493`) and dates are read day-first. Paste is offered in every country, and it is the only path on iPhone.
  - `guessCategory(description)` in `add-expense.tsx:1053`, `capture.tsx:556`, `voice.tsx` (five places), `HoldVoiceHost.tsx:315` and others passes no country, so the market keyword lists in `packages/core/src/category/markets.ts` are skipped. The voice agent path does pass it (`voiceAgentPlan.ts:386`). `personal/entry.tsx` does not guess a category from the note at all.
- **Market.** Every bank-feed app categorises by the user's region.
- **Change.** Pass `{ region: profile.country_code, defaultCurrency }` to the SMS and paste parsers, the way `statement.tsx` already does, and pass `marketForCurrency(currency)` or the profile country to `guessCategory` on the typed forms. Add the guess to the personal entry form.
- **Motion.** None needed.

### C-04. "Log expense" with an amount, from outside the app

- **Problem.** On iPhone, and on Android outside India, nothing captures a card payment. The three Siri intents take no parameters and only open a screen. No link from outside carries an amount or a shop into the app. [A] The capture screen already accepts `amount`, `desc` and `cur` in its address (`capture.tsx:397-417`), but `amount` must be whole minor units (digits only), which a Shortcut does not produce. [V]
- **Market.** Apple's Shortcuts "Transaction" automation hands merchant and amount to any app that takes them. It is flaky (blank amounts, physical taps only), so the receiving screen must cope with a missing amount.
- **Change, in two steps.**
  1. **OTA.** Accept a plain amount such as `12.50` on the capture link (convert to minor units with the link's currency or the default), validate the fields in `+native-intent.ts`, and add a short "Set up Apple Pay capture" guide in Settings with a ready-made Shortcut that opens `https://app.wavs.co.in/capture?amount=…&desc=…`. Confirm on a device that the universal link keeps its query before announcing it.
  2. **iOS store build.** A real "Log expense" App Intent with amount, shop and currency parameters, so the Shortcut picks Waves directly and Siri can ask "how much?". It should still open the capture screen filled in. Writing in the background without opening the app needs a shared login and a write path in the extension; do not build that until step 2 shows people use it.
- **UX.** The person taps their card, the phone shows "Add 12.50 at Starbucks to Waves?", one tap opens the capture screen with the amount in place and the five destination chips. One more tap saves.
- **Motion.** The standard save moment from C-05.

### C-05. A success moment on every save

- **Problem.** `expo-haptics` is used only by the tab bar, the assistant, voice and rentals. The quick sheet, the full form, the capture screen, Review and the itemise screen have no haptic and no success motion. A save is a toast and a closing sheet. `add-expense.tsx`, `capture.tsx` and `itemize.tsx` never read the reduced-motion setting because they have no motion to reduce. [V]
- **Market.** Payment apps mark the moment money is recorded with a tick and a buzz; it is why they feel trustworthy.
- **Change.** One shared helper, built on `src/lib/assistantHaptics.ts` (rename it; it already loads the module safely): a success buzz when a save is accepted, a selection tick on chips, a warning buzz on a refused save. On the Save button, swap the label for a tick for about 400 ms before the sheet closes. The rentals "rent received" moment (`docs/animation-plans/04-rent-recorded-moment.md`) is the model.
- **UX.** No new screen, no added delay beyond 400 ms, and the toast stays as the written confirmation.
- **Motion.** Details in section 6.

### C-06. Smarter defaults

- **Problem.** [V]
  - Payment method always starts as cash (`add-expense.tsx:571`). In the US, UK, UAE and Australia most spending is by card. Nothing remembers the last choice.
  - Category starts as Food and stays Food when the description matches nothing (`add-expense.tsx:598`, `:1050-1059`). "Plumber" is saved as Food and drink.
  - The quick sheet's chips fall back to newest-created groups on a fresh install; the file says `suggestGroup` should be used and is not yet (`QuickExpenseSheet.tsx:24-30`).
  - The phone has no one-tap repeat. The watch does (it lists recent expenses to repeat).
  - Voice from Home ignores the saved default space (`docs/voice-capability-review-2026-12.md`, gap 8).
- **Market.** Money Manager bookmarks; Copilot learns categories; every wallet app remembers the last card.
- **Change.**
  1. Remember the last payment method per device and start there.
  2. Start the category empty ("Choose") or as the last one used in that group, and let the guess fill it. Never save a default nobody chose as if it were a choice.
  3. Use `suggestGroup` for the quick sheet's first chips.
  4. Add up to three "Again" chips on the quick sheet: the most repeated recent amount and note pairs for the top destination ("Chai 20", "Lunch 180"). One tap fills amount, note and category.
  5. Apply the saved default space in voice.
- **UX.** No new settings. Everything is a pre-filled answer that one tap can change.
- **Motion.** Tapping an "Again" chip: the amount crossfades in, the chip dips (`pressedScale`), a selection tick.

### C-07. Duplicate warning on typed adds

- **Problem.** Two people at the same table both add the dinner. Only voice asks "same bill as Ravi's?". The typed form and the quick sheet do not, an SMS draft is never compared with a manual entry, and the receipt duplicate checker in `packages/core/src/receipt/dedupe.ts` is tested and exported but has no caller in the app. Statement import checks only the personal ledger or one household, so a row already filed in an ordinary group can be added twice. [V, A]
- **Market.** Expensify flags likely duplicates [K]. Splitwise does not, and duplicate group entries are a known annoyance.
- **Change.** Reuse `findDuplicate` from the voice follow-ups. In the full form, show one line above Save when a match exists: "Ravi added 1,200 for Dinner 5 minutes ago. Same bill?" with "Open it" and "Add anyway". After a quick-sheet save, put the same question in the toast with Undo. Wire `findDuplicateReceipt` into the scan result. Widen the statement check to the user's groups.
- **UX.** It proposes; the person decides. It never blocks a save and never removes anything by itself.
- **Motion.** The line slides down 8 px and fades in over 180 ms; a warning haptic once. Reduced motion: it simply appears.

### C-08. Wear OS can lose an expense

- **Problem.** The phone's listener hands a watch message to the live app module and nothing else: "If the app process is not running there is no live module, and the message is dropped" (`modules/waves-watch/android/.../WavesWatchListenerService.kt`). The Wear app removes an expense from its waiting list as soon as the send call succeeds (`flush` in `plugins/withWavesWear.js:366-386`), and its `ack` handler only changes a status line. So an expense added on the watch while Waves is closed on the phone is delivered, dropped and forgotten, and the watch shows nothing wrong. The iOS side stores pending messages until the app reads them. The remote branch `wear-fixes-pending` does not fix this (it changes two lines). [V]
- **Change.** In the listener service, write the message to storage when no live module exists, and replay it when the module starts. On the watch, keep an item until an `ack` carrying its id arrives. The phone already dedupes on the id, so resending is safe.
- **Delivery.** Phone and Wear store builds. It should ride with the next native build, alongside `wear-fixes-pending`.
- **Related, lower priority [A]:** on iOS, recorded voice clips waiting for the app (`pendingFiles`) are held in memory only, unlike messages; a clip that arrives during a short background wake can be lost.

### C-09. Quick sheet receipt can be lost

- **Problem.** The quick sheet uploads its photo directly after the save, with no retry. The code says so: "a failure here is a real, permanent loss" (`QuickExpenseSheet.tsx:918-934`). Offline, the expense saves and the photo is gone, with one toast. [V]
- **Change.** Hand the photo to `src/lib/receiptQueue.ts`, which already writes to disk first and retries. Delete the direct upload.
- **Motion.** None.

### C-10. Voice hears only English on the free tier

- **Problem.** Free and offline listening is always English, whatever the app language, and Pro uses an Indian English model for everyone. Both are in the voice review (gaps 2 and 4, and the open decision in its section 9). For the US, UK and Australia the accent choice matters.
- **Change.** Follow the roadmap already written there: recognise in the app language on the phone, with English as the fallback, and choose the Pro accent model from the profile country, not from the phone language.
- **Motion.** See the mic in section 6.

### C-11. Share sheet takes only one image

- **Problem.** The share target accepts a single image. A bank message, an order confirmation, a PDF invoice or three photos cannot be shared in. On iPhone, getting one bank SMS into Waves is about nine steps (copy, switch app, Review, paste icon, Paste, Add, back, place). On Android only the first of several shared images is used. A second share before the first is handled overwrites it (`targets/share/ShareViewController.swift`). [A]
- **Market.** Ramp and Expensify take receipts by text and email.
- **Change.** Accept plain text and send it to the paste parser; accept a PDF and send it to statement import or attach it as a receipt; accept several images as several drafts; name incoming files uniquely.
- **UX.** In Messages: long-press the bank SMS, Share, Waves. Waves opens on a filled draft with the destination chips. Three taps and one decision.
- **Delivery.** Store build (share extension rule and Android intent filters), plus JS.

### C-12. More glanceable entry points

- **Problem.** [A]
  - iOS has one medium widget and one control. There is no small widget, no lock-screen widget, no "Add" or "Speak" control, and nothing is interactive.
  - The Apple Watch has no complication and Wear OS has no tile, so the watch app is two taps deeper than it needs to be.
  - The watch apps, both widgets and the control show English only. The app itself ships in English, Hindi, Tamil and Arabic.
  - The watch and widget category lists are fixed (four and three).
- **Change, in order of value for effort.**
  1. "Add expense" and "Speak" controls next to "Scan a bill" (the pattern already exists in `targets/widgets/index.swift`).
  2. A lock-screen circular widget and a small home widget that open the quick sheet.
  3. A watch complication and a Wear tile that open Quick add.
  4. Translate the native strings.
- **Push back.** Do not build an interactive keypad widget or a Live Activity. A widget that needs a signed-in session and a write path in the extension is weeks of work for a few saved taps, and the quick sheet already opens on the number pad.
- **Delivery.** Store builds.

### C-13. Learned filing

- **Problem.** The suggestion engine suggests and never acts. A person who files Swiggy to "Flat" every time is asked every time. A full rules feature is in the backlog (B-638) with a new table and a Rules screen.
- **Change.** Skip the table for now. When the same shop has been filed to the same place three times in a row, pre-file the next one there and show it in Review under "Filed for you" with Undo for a day. Store the counts on the device beside `recentDestinations`.
- **Push back.** Build the server-side rules table only if people ask to edit rules. Most will never open a Rules screen.

### C-14. Live capture and other countries

- **Problem.** SMS drafts appear on the next app open or the hourly job, not when the message arrives. There is no listener for bank or UPI app notifications. SMS reading is limited to India. [A]
- **Push back.** This is the largest item and the riskiest: Play restricts SMS permissions, the parser has only been tested on messages somebody wrote (backlog B-446), and the top complaint about Walnut is that it reads everything. Fix C-03 and collect real messages first. For iPhone and for other countries, C-04 gives most of the value with no special permission.

## 5. Bugs and small fixes

| #    | Issue                                                                                                                                                                                                                                                      | Evidence                                                             | Delivery                         |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------- |
| P-1  | Review reads `BigInt(capture.amount)` unguarded while drawing; a malformed amount would crash the screen. `captureBulkAssign` guards the same value.                                                                                                       | `captures.tsx:559`, `:2758` [A]                                      | OTA                              |
| P-2  | Creating a group from several people in Review can leave a half-built group if adding a person fails midway.                                                                                                                                               | `captures.tsx:1894-1901` [A]                                         | OTA                              |
| P-3  | Comments in `captures.tsx` still describe swipe actions that were removed.                                                                                                                                                                                 | `captures.tsx:43-52`, `:3006` [A]                                    | OTA                              |
| P-4  | The Wear app shows "USD" until the phone answers.                                                                                                                                                                                                          | `plugins/withWavesWear.js` (`_currency`) [A]                         | Store build                      |
| P-5  | The Wear app sends no location and uses the watch's own time zone for the day.                                                                                                                                                                             | `plugins/withWavesWear.js` [A]                                       | Store build                      |
| P-6  | The Android widget's voice step sets no language, so it listens in the system language only.                                                                                                                                                               | `plugins/withWavesWidgets.js` (`VoiceCaptureActivity`) [A]           | Store build                      |
| P-7  | The `?gallery=` link rewrite serves a widget "Photo" tile that no longer exists.                                                                                                                                                                           | `src/app/+native-intent.ts:135-140` [A]                              | OTA                              |
| P-8  | Native widget, watch and clip asset folders are untracked, so a clean clone cannot build them (backlog B-673).                                                                                                                                             | `git status` [V]                                                     | Commit                           |
| P-9  | Several native files still carry "UNVERIFIED: written on Windows" headers although they have shipped.                                                                                                                                                      | `modules/waves-watch/android/.../WavesWatchModule.kt` and others [V] | Tidy                             |
| P-10 | The quick sheet's save has no visible error path if the write throws; the button just stops spinning. Not confirmed that the write can throw, since saves are queued.                                                                                      | `QuickExpenseSheet.tsx:884-940` [V, behaviour unverified]            | OTA                              |
| P-11 | Free users see a full-screen ad after a synced group expense. Ads after adds, and delays, are the top Splitwise complaint. This is a business choice; watch the numbers and consider never showing it after a save that came from a quick-capture surface. | `src/lib/adGates.ts:168` [V]                                         | OTA                              |
| P-12 | The emailed-receipt parser in `packages/core/src/import/email.ts` has no caller.                                                                                                                                                                           | [A]                                                                  | Decide: wire into C-11 or delete |

## 6. Animation and motion

House rules to keep: Reanimated only, tokens from `src/lib/anim.tsx` (`EASE_OUT`, `SPRING_SETTLE`, `SPRING_POP`, `pressedScale`), every animation off under `useReducedMotion` from `src/lib/reducedMotion`, and no counting-up money. All of these are OTA.

| #   | Where                                              | Motion                                                                                                                                                       | Values                                                                           | Reduced motion                                |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | --------------------------------------------- |
| M-1 | Save on the quick sheet, full form, capture screen | The button label crossfades to a tick that pops in, a success haptic fires, then the sheet closes.                                                           | Tick: `SPRING_POP`, scale 0.6 to 1. Hold 400 ms. Crossfade 180 ms.               | Tick appears with no scale; haptic kept.      |
| M-2 | Review rows on file or dismiss                     | The row fades out and the list closes the gap; the Undo toast rises.                                                                                         | `FadeOut` 150 ms plus `LinearTransition` with `SPRING_SETTLE`. Selection haptic. | Row removed instantly.                        |
| M-3 | Voice mic                                          | The halo breathes with the loudness of the voice, so the person sees they are being heard. Today only a turning arc shows while working (`VoiceMicOrb.tsx`). | Halo scale 1 to 1.25 driven by level, smoothed over 80 ms.                       | Static halo; a small "Listening" dot instead. |
| M-4 | Amount figure                                      | Each change settles with a tiny dip, so chips and the stepper feel connected to the number. No count-up.                                                     | Scale 1.04 to 1, 120 ms, `EASE_OUT`.                                             | None.                                         |
| M-5 | Quick-add chips and "Again" chips                  | Press dip and a selection tick.                                                                                                                              | `pressedScale` 0.96.                                                             | Opacity change only.                          |
| M-6 | Scan result arriving (C-01)                        | Shimmer on the amount line while reading, then crossfade to the figure with a light haptic.                                                                  | `useCrossfade`, 180 ms.                                                          | Plain swap.                                   |
| M-7 | Duplicate line (C-07)                              | Slides down and fades in above Save.                                                                                                                         | 8 px, 180 ms, `EASE_OUT`, warning haptic once.                                   | Appears.                                      |
| M-8 | Hold-to-talk pill                                  | A light haptic on start, a firmer one on send, a double tick on slide-to-cancel. Check what `HoldVoiceHost` already fires before adding.                     | Haptics only.                                                                    | Same.                                         |
| M-9 | Watch and Wear save                                | A success haptic and a tick on the wrist; the wrist is where a buzz matters most.                                                                            | Native haptic on confirm.                                                        | Same. Store build.                            |

Rejected on purpose: confetti, counting-up totals, animated category icons, and any animation on the number pad itself (it is the system keyboard).

## 7. What I would not build now

- A background-writing widget or intent (C-12, C-04 step 2 beyond opening the app).
- A Live Activity for "expense being added".
- Email forwarding or Gmail connect. It needs a mail pipeline and broad consent; the share sheet covers the same need.
- Bringing on-device OCR back. It cost 30 to 45 MB; the server path is good enough once C-01 is fixed.
- A server-side rules table before the device-local version (C-13) proves the need.
- A phone-independent watch app.

## 8. Not checked

- Nothing was run on a phone, watch or emulator. Tap counts in Review come from reading the code.
- `voice.tsx` (4,130 lines) and `captures.tsx` (3,040 lines) were read in part; the voice findings lean on `docs/voice-capability-review-2026-12.md`.
- Whether the scan quota RPC accepts a missing group (decides if C-01 needs a migration).
- Whether a universal link to `/capture` keeps its query through `+native-intent.ts` on both platforms (decides if C-04 step 1 is pure OTA).
- Competitor details marked [W] or [K]: no store reviews or Reddit threads were read, and no competitor app was opened.
