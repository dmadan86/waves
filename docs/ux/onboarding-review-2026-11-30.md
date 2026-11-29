# First-run review, 2026-11-30

Walk for a brand-new user in the US, UK, UAE, Australia and India. Code read only (no device run). References: Splitwise (welcome shows a live-looking balance card, empty Friends tab with one "Add friends" button), Monzo (one question per screen, "what is the main reason", phone number as its own step, progress saved), both via Mobbin.

## The path today

Splash -> language globe + door (Apple/Google, Phone, Email, Skip=guest) -> `start.tsx` (3 steps on one screen: name, what brings you, say an expense) -> `new-group` / Personal / Home -> add people -> invite. Intro cards only for old accounts. Taps to a first group: about 7. Notification ask: soft card on Home only, never during first run. Mic ask: only when the user presses and holds the mic in step 3. Contacts ask: only inside the contact picker. Phone-link ask: queued prompt after sign-in, optional. All good and already follow "ask only when needed".

## Findings

### P1

1. **New accounts get rupees outside India.** The profile row is created with `country_code` NULL and `default_currency` `INR` (DB default). `useDefaultCurrency()` trusts the stored INR, so a US/UK/UAE/AU user sees INR in step 3, new groups, and expenses until they find Settings > Account. Reference: Monzo and Wise fix region first. **Fix (done):** `SeedRegion` writes the phone's country and its currency once, only for an account under 3 days old with no country, so nothing chosen is overwritten. Offline it retries next launch. Backend follow-up below.

### P2

2. **Voice sample is India-shaped.** Step 3 asks everyone to say "Dinner 1,200 with Ravi and Asha". 1,200 is wrong-scale in USD/GBP/AUD and bare of currency. **Fix (done):** `{amount}` in en/ta/hi/ar, sized to the currency (48 default, 150 AED, 1,200 INR), formatted in the locale.
3. **"+91" shown as the phone example to everyone** in the add-people-by-phone error (first-group invite step). **Fix (done):** `{code}` placeholder filled with the phone's dial code (`withDialCode`). `mergePeople.errorPhoneInvalid` still says +91; it is in the Friends agent's files (`friends/merge.tsx`), left alone.

### P3

4. Door chips show "Rent 320 / Trip 620 / Dinner 48" in the device currency; in INR the dinner reads as Rs 48. Scale per currency with `sampleDinnerAmount`-style table. Not done (image-bound layout, low harm).
5. Step 1 has no skip (name required for non-guests) while steps 2-3 skip everything remaining; label reads "Step 1 of 3" only on step 1 beside the dots, which is a second indicator. Keep the dots, drop the text. Not done.
6. No sign-in offline state beyond the generic connection error; add an inline "You are offline" note on the door. Not done.
7. Splitwise-style empty state with one "Add friends" button on a brand-new Home; Waves Home empty copy not reviewed in depth.
8. Date order: statement import reads day-first (known, deferred).
9. India-only words (UPI, bata, GST) are gated by country/company features and were not seen on the first-run path. Company/"bata" strings exist in the English table but only render inside Company, which is India-gated (`group.country_code='IN'`).

## Backend needs (not done, UI-only brief)

- `waves_handle_new_user()` should write `country_code`/`default_currency` from signup metadata, or the `profiles.default_currency` default should not be `'INR'` (schema.prisma line 156). Until then `SeedRegion` covers app sign-ups only after first profile load.
- Invite-link joiners skip `start.tsx`; `SeedRegion` runs app-wide so they are covered.
