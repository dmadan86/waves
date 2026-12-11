# Ask Waves: what the AI answers cost, and how to spend less

Date: 2026-12-11. Scope: the money chat ("Ask Waves") and its server function `spending-ask`, as they stand on `main` (fc5d2bdc9), plus the v2 plan (free users pay 1 credit per AI question, Pro gets 60 a month).

Labels used below:

- **[measured]**: computed from the real code on synthetic data. The script is described in Appendix A.
- **[price]**: a published price, with source and date.
- **[estimate]**: my judgement. Check it against real traffic once the dashboard exists.

## Short answer

1. **One AI question costs about $0.0002 to $0.0005 today** (Claude Haiku 5.5, a this-month digest). **With the v2 context** (records digest and a statement attached), it costs **$0.0007 to $0.001**. When Haiku fails and the Gemini 3.5 Flash fallback answers, that one question costs **$0.004 to $0.016**, and the failed Haiku call is billed too.
2. **1 credit is worth 1/6 of a rewarded ad.** In India that is about **$0.00013 to $0.00042**. In the US, on Android, it is about **$0.0017 to $0.0022**.
3. **In the US, 1 credit per question is comfortably profitable. In India it is not, once the v2 context ships**, because a question costs 2 to 5 credits' worth of ad money. Break-even rule: **charging 1 credit pays for itself when the rewarded eCPM is at least 6,000 × (cost per question)**. Today's question needs an eCPM of about $1.4. A v2 question needs about $4.2. A question answered by the Gemini fallback needs $25 to $95.
4. **Most AI traffic can be answered on the phone with no model** [estimate 55 to 75%]. The biggest wins are period comparison, subscriptions, "why did it go up", records lookups and statement totals. All of the data and the maths for these are already in `@waves/core`.
5. **The cheapest fixes are configuration and one-liners:**
   - Turn reasoning down on `spending-ask`. Every other LLM function already does.
   - Swap the expensive Gemini fallback for a Flash-Lite model.
   - Put the digest before the question so it can be prompt-cached.
   - Line up the timeouts so a slow answer is not paid for twice.

Together these bring a v2 question back to about **$0.0003**, which is profitable at 1 credit wherever the eCPM is at least about $1.8.

---

## 1. Cost model

### 1.1 What the phone answers and what goes to the model

- `routeAsk` reads every question on the phone first (`apps/mobile/src/lib/ask/route.ts:274-285`).
  - Question readers come first (`readQuestion`, `route.ts:143-183`), then command readers (`readAction`, `route.ts:192-267`).
  - Only text that nothing understood goes to the model, and only on Pro (`route.ts:284`). Free users get `no_match`.
  - A two-period comparison is recognised but sent to the model (Pro) or to the upsell (free) (`route.ts:173-176`, `279-280`).
  - In a household space, every question goes to the model (`apps/mobile/src/lib/ask/useAskChat.ts:333-343`).
- The phone answers these deterministically (`answer.ts:362`, `answerRequest`):
  - totals, category, merchant, person, group, biggest, count, budget left, breakdown ("where"), lists (20 rows, `answer.ts:83`), who owes whom, a group balance, upcoming bills
  - commands
- The model call (`useAskChat.ts:293-325`):
  - One question per call, with no chat history.
  - The range is always this month to date (`useAskChat.ts:301` calls `defaultAskRange(today, 'this')`, `spendingAsk/useSpendingAsk.ts:25-37`). The question's own period is ignored. "What did I spend on travel last year?" gets this month's digest, so the call is paid for and still cannot answer. That wastes money as well as getting the answer wrong.

### 1.2 What the server sends

`supabase/functions/spending-ask/handler.ts`:

- **Models:** `SPENDING_ASK_MODEL` env, or `DEFAULT_MODELS = ['anthropic/claude-haiku-5.5', 'google/gemini-3.5-flash']` (`handler.ts:316-320`, `import-screenshot/handler.ts:32`). They are tried in order. Each attempt is billed, so a Haiku reply that will not parse is paid for, and so is the Gemini call after it (`handler.ts:334-394`).
- **Request settings:** `max_tokens: 600`. `provider.data_collection: 'deny'`. Strict JSON schema output (`handler.ts:346-359`).
- **No reasoning setting.** `import-screenshot`, `parse-statement` and `receipt-parse` all send `reasoning: {effort: 'low'}` (`import-screenshot/handler.ts:401`, `parse-statement/handler.ts:576`, `receipt-parse/handler.ts:615`). `voice-agent` does too (`voice-agent/handler.ts:1133-1136`). Claude Haiku 5.5 thinks by default at medium effort (Anthropic model docs), so thinking tokens are billed as output. They also eat into the 600-token cap, which makes a truncated, unparseable reply, and with it the expensive fallback, more likely. [estimate: I have not measured the share of answers this truncates.]
- **System prompt:** 1,144 characters, about 290 to 380 tokens (`handler.ts:59-65`). It is "frozen on purpose so it can be prompt-cached". At that size it is **below the 512-token minimum that Claude Haiku 5.5 will cache**, so caching it alone does nothing.
- **User message:** `<question>` comes **first**, then `<digest>` (`handler.ts:321-328`). Because the question changes on every call and sits in front of the digest, the digest (the large part) can never be a cached prefix.
- **Digest:** `buildSpendingDigest` (`packages/core/src/personal/digest.ts:193`). It covers the personal ledger only. Caps:
  - 120 category-month rows, 10 merchants, 20 recurring charges (`digest.ts:83-85`)
  - 20 category changes (`digest.ts:254`)
  - It is sent together with `digestFacts`.
- **Shortcuts:**
  - With no spend in either period, the reply is written from the digest and no model is called (`handler.ts:311-314`). Good.
  - When the answer fails the grounding check, the user gets `fallbackAnswer`, but the call was already paid for (`handler.ts:398-416`).
- **Cost logging:** spend is only `console.info`'d as `inputTokens`/`outputTokens` (`handler.ts:403-414`). No `usage_events` row is written, and no cost is computed.
  - `voice-agent` does compute cost (`voice-agent/logic.ts:1299-1326`, `anthropicCostUsd`), but its price table lacks Haiku 5.5.
  - `usage_events.cost_minor` is bigint **US cents** (baseline migration `:8308-8318`), so a $0.0007 call rounds to 0.

### 1.3 Input tokens, measured [measured]

The data is a synthetic ledger:

- **Typical:** 6 months, 400 expenses over 14 categories, 40 merchant notes (UPI narrations and plain notes), 8 monthly subscriptions, monthly salary.
- **Heavy:** 12 months, 2,000 expenses, 24 categories.

The v2 records digest follows the spec for a fully used household:

- 2 vehicles × 4 renewals, 3 licences, 3 loans
- 15 bills and subscriptions, 10 budgets, 15 dates, 5 investments, 2 properties
- 2 children × 6 fee items
- 10 groups with your share and balance

The statement digest follows the spec too: 12 categories, 15 merchants, 10 largest rows, 1 month.

Characters are counted exactly as the handler builds the message (fenced JSON). Tokens are shown as chars/4 to chars/3, because JSON full of digits tokenises worse than prose.

| Scenario                                                      | Digest rows (category-month / changes / merchants / recurring) | Spend digest only          | + records                  | + records + statement      |
| ------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------- | -------------------------- | -------------------------- |
| A. Typical, range = this month (**what the app sends today**) | 13 / 14 / 10 / 7                                               | 4,136 chars, 1.0–1.4k tok  | 10,485 chars, 2.6–3.5k tok | 12,966 chars, 3.2–4.3k tok |
| B. Typical, range = 6 months                                  | 102 / 15 / 10 / 7                                              | 9,911 chars, 2.5–3.3k tok  | 16,260 chars, 4.1–5.4k tok | 18,741 chars, 4.7–6.2k tok |
| C. Heavy, range = 12 months                                   | 120 (cap) / 20 / 10 / 7                                        | 11,625 chars, 2.9–3.9k tok | 17,974 chars, 4.5–6.0k tok | 20,455 chars, 5.1–6.8k tok |

On their own, the records digest is 6.3k characters and the statement digest is 2.5k characters. Add the system prompt (about 0.3–0.4k tokens today, likely 0.6–0.8k in v2 once records and links rules are added) and the JSON schema (about 60 tokens).

Working figures used below:

- **Today:** about 1,600 input tokens.
- **v2, typical with everything attached:** about 6,000 input tokens.

### 1.4 Output tokens [estimate]

- The answer is 2 to 4 sentences inside `{"answer": …}`: **about 100 to 200 tokens**.
- With default thinking on Haiku 5.5, the call can use up to the 600 cap.
- In v2 the planned `links[]` adds about 30 to 60 tokens.

### 1.5 Prices [price, OpenRouter `/api/v1/models`, read 2026-12-11]

| Model                                                    | Input $/M | Output $/M | Cache read $/M | Cache write $/M (5 min) |
| -------------------------------------------------------- | --------- | ---------- | -------------- | ----------------------- |
| `anthropic/claude-haiku-5.5` (prompts up to 100k tokens) | 0.10      | 0.50       | 0.01           | 0.125                   |
| `google/gemini-3.5-flash`                                | 1.50      | 9.00       | 0.15           | 0.083                   |
| `google/gemini-3.1-flash-lite` (alternative fallback)    | 0.25      | 1.50       | 0.025          | 0.083                   |
| `google/gemini-2.5-flash-lite` (alternative fallback)    | 0.10      | 0.40       | 0.01           | 0.083                   |

Notes on the prices:

- The OpenRouter model _page_ for Gemini 3.5 Flash showed $0.75 / $4.50. That matches the API's `:batch` price, not the interactive one, so I used the API figures.
- The Haiku 5.5 prices match Anthropic's first-party price ($0.10 / $0.50), and so does the 512-token cache minimum (Anthropic model and prompt-caching docs, as cached 2026-11-03).
- **The configured fallback costs 15 times more per input token and 18 times more per output token than the primary.**

### 1.6 Cost per AI question

| Payload                         | Haiku 5.5, short answer (150 out) | Haiku 5.5, thinking to cap (600 out) | Gemini 3.5 Flash answers (Haiku failed: both billed) |
| ------------------------------- | --------------------------------- | ------------------------------------ | ---------------------------------------------------- |
| Today (1.6k in)                 | **$0.00024**                      | $0.00046                             | $0.0039 + Haiku ≈ **$0.004**                         |
| v2 typical, all context (6k in) | **$0.00068**                      | $0.0009                              | $0.011–0.014 + Haiku ≈ **$0.012–0.015**              |
| v2 heavy (7.5k in)              | $0.00083                          | $0.00105                             | ≈ $0.016                                             |

The blended v2 cost depends on how often Haiku fails. When a share _f_ of calls fall back to Gemini 3.5 Flash, the cost is $0.0007 + _f_ × $0.012:

- _f_ = 2% gives about $0.00092.
- _f_ = 10% gives about $0.0019.

**The fallback rate is the single biggest unknown in this model.** Nothing logs it in a queryable place today.

### 1.7 Cost per active user per month [estimate on the questions; measured and priced on the per-call cost]

| AI questions a month                                                                | Today ($0.00024) | v2 ($0.0007) | v2 with 10% fallback ($0.0019) |
| ----------------------------------------------------------------------------------- | ---------------- | ------------ | ------------------------------ |
| 5 (light free user)                                                                 | $0.0012          | $0.0035      | $0.0095                        |
| 20 (engaged)                                                                        | $0.005           | $0.014       | $0.038                         |
| 60 (Pro cap, `PRO_MONTHLY_SPENDING_ASKS`, `packages/core/src/billing/plans.ts:109`) | $0.014           | $0.042       | $0.11                          |

**Pro side.** Pro in India is ₹79 a month (`plans.ts:143-147`). That is about $0.80 after the store fee [estimate: 15% fee, ₹85 to the dollar].

- 60 v2 questions cost about $0.04, or 5% of that revenue. That is fine.
- If every one of them fell back to Gemini 3.5 Flash, they would cost about $0.80, which is all of the revenue.
- The fallback model, not Haiku, is what threatens Pro margins.

### 1.8 Revenue side: what a credit is worth

Credit economics (`packages/db/prisma/migrations/20261029120000_credits/migration.sql:18-28`):

- `credits_per_ad = 6`, `wallet_cap = 30`.
- Rewarded ads: 5 a day, 2 an hour. Voluntary ads: 3 a day, 10 a week.
- Not every credit is ad-backed: the `20261115090000_referral_credits` migration grants credits for referrals, which bring in no ad revenue.

Rewarded-video eCPM. These are vendor figures, they conflict, and AdMob's own country report for Waves is the source to trust:

| Region                   | Rewarded eCPM (publisher, USD)                          | Per ad         | **Per credit (÷6)**                                        | Source                                                                       |
| ------------------------ | ------------------------------------------------------- | -------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| India, Android           | $0.80–2.50                                              | $0.0008–0.0025 | **$0.00013–0.00042**                                       | cas.ai comparison (AdMob $0.80–1.50, InMobi $1.20–2.50)                      |
| US, Android              | $10–13                                                  | $0.010–0.013   | **$0.0017–0.0022**                                         | Playio rewarded benchmarks 2026                                              |
| US, iOS                  | $12–16                                                  | $0.012–0.016   | $0.002–0.0027                                              | Playio                                                                       |
| Saudi Arabia / UAE       | iOS SA $17.54 (Appodeal Q4 2024); Android not published | —              | [estimate] $0.0005–0.0017 at an assumed $3–10 Android eCPM | maf.ad summary of Appodeal Q4 2024; Revenueflex says the GCC "rivals Tier 1" |
| Global average, rewarded | $8–18                                                   | —              | —                                                          | Playwire                                                                     |

A real-world haircut applies [estimate]: fill rate below 100%, and some rewarded views abandoned before the reward. Expect 70–90% of the table value.

### 1.9 Is 1 credit per question profitable? Where is break-even?

Break-even credits per question = cost per question ÷ revenue per credit.

|                                         | India ($0.00013–0.00042 a credit)                   | Gulf, estimate ($0.0005–0.0017) | US Android ($0.0017–0.0022) |
| --------------------------------------- | --------------------------------------------------- | ------------------------------- | --------------------------- |
| Today's payload, $0.00024               | 0.6–1.8 credits: **break-even only at a good eCPM** | 0.15–0.5: profitable            | 0.1: very profitable        |
| v2 payload, $0.0007                     | **1.7–5.4 credits: loses money at 1 credit**        | 0.4–1.4: marginal               | 0.3–0.4: profitable         |
| v2 with 10% fallback, $0.0019           | 4.5–15 credits: loses heavily                       | 1.1–3.8: loses                  | 0.9–1.1: break-even         |
| v2 optimised (section 3), about $0.0003 | 0.7–2.3: profitable at eCPM ≥ $1.8                  | profitable                      | very profitable             |

Break-even eCPM at 1 credit = 6,000 × cost per question:

| Cost per question         | eCPM needed |
| ------------------------- | ----------- |
| $0.00024                  | $1.4        |
| $0.0003                   | $1.8        |
| $0.0007                   | $4.2        |
| $0.0019                   | $11.4       |
| $0.012 (Gemini 3.5 Flash) | $72         |

**Verdict.** 1 credit per question is right for the US and probably the Gulf. For India it only works if v2 keeps the per-question cost near $0.0003, through intent-specific context, low reasoning and a cheap fallback. The alternative is a higher `ask_cost` for the expensive case. A simple version: 2 credits when a statement is attached. `ad_reward_settings` is global, with no per-country cost. That is fine as long as the cost stays near $0.0003.

---

## 2. Where questions should be answered on the phone

Today, only questions that no phone reader understood reach the model. This table takes the v2 question space (the spec's "answer about everything the app knows") and sorts each kind of question by what it takes to answer it.

| Question kind                        | Example                                                           | Today                                                                                                 | Can become local with                                                                                                                                                    | Needs the model?                        |
| ------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Spend total for a period             | "how much this month"                                             | **Local** (`parseSpendQuery`, `packages/core/src/voice/spendQuery.ts:301`; `answerSpendQuery` `:625`) | —                                                                                                                                                                        | No                                      |
| Category / merchant / person / group | "food last month", "Swiggy", "with Ravi"                          | **Local** (same reader; `SpendQuery.category/merchant/person/group`)                                  | Synonym lists for categories and merchants missed by regex                                                                                                               | No                                      |
| Biggest / count / budget left        | "biggest expense", "budget left for food"                         | **Local** (`metric: max/count/budgetLeft`)                                                            | —                                                                                                                                                                        | No                                      |
| Breakdown / where did it go          | "where did my money go"                                           | **Local** (`where`, donut)                                                                            | —                                                                                                                                                                        | No                                      |
| List                                 | "show all expenses in Goa"                                        | **Local**, capped at 20 rows (`answer.ts:83`)                                                         | v2 `summaryList` + `/ask/results`                                                                                                                                        | No                                      |
| Balances / who owes                  | "who owes me", "do I owe Ravi"                                    | **Local** (`detectOwedDirection`, `detectBalanceQuery`)                                               | —                                                                                                                                                                        | No                                      |
| Upcoming dues / bills                | "what's due"                                                      | **Local** (`upcoming`, `billRows`)                                                                    | —                                                                                                                                                                        | No                                      |
| **Period compare**                   | "this month vs last month"                                        | **Model (Pro) / upsell (free)** (`route.ts:173-176`)                                                  | `answerSpendQuery` run twice. The query already carries `compare` (`spendQuery.ts:37`), and `percentChange` exists (`answer.ts:112`)                                     | No                                      |
| **Why did spending change**          | "why did I spend more this month"                                 | Model                                                                                                 | `buildSpendingDigest(...).categoryChanges` is deterministic (`digest.ts:240-260`) and runs on the phone's ledger. Template: "Up ₹X (Y%), mostly food +₹A and travel +₹B" | No (template). The model only adds tone |
| **Subscriptions / recurring**        | "what subscriptions do I have"                                    | Model (server digest `recurring`)                                                                     | Same core detector via `buildSpendingDigest` on the phone, plus recurring records                                                                                        | No                                      |
| Vehicles / licence / renewals        | "when is my car insurance due"                                    | Model (no reader)                                                                                     | v2 spec local readers on `PersonalVehicle.renewals`, `PersonalLicence.expiry`                                                                                            | No                                      |
| Loans / EMI                          | "how much is left on my home loan"                                | Model                                                                                                 | Loan records + `packages/core/src/personal` computations                                                                                                                 | No                                      |
| Kids / school fees                   | "next school fee"                                                 | Model                                                                                                 | `child` records if present, else kids/education category spend                                                                                                           | No                                      |
| Important dates                      | "whose birthday is next"                                          | Model                                                                                                 | `PersonalDate` sorted by next occurrence                                                                                                                                 | No                                      |
| Budgets                              | "am I over budget anywhere"                                       | Partly local (`budgetLeft` per category)                                                              | An "all budgets" reader (progress card exists, `types.ts:158`)                                                                                                           | No                                      |
| Statement Q&A, factual               | "total spent in this statement", "top merchants", "biggest debit" | — (v2)                                                                                                | `StatementDigest` fields directly: totalOut, topMerchants, largest                                                                                                       | No                                      |
| Statement Q&A, open                  | "anything unusual in this statement?"                             | —                                                                                                     | —                                                                                                                                                                        | **Yes**                                 |
| Can I afford / what-if               | "can I afford a ₹40k phone next month"                            | Model                                                                                                 | Partly: show income − committed (recurring + EMIs) − typical spend as a _number_ card. The judgement stays with the model or is left out                                 | Often (phrasing and judgement)          |
| Advice                               | "how can I save more"                                             | Model                                                                                                 | Template tips from category changes are possible, but weak                                                                                                               | **Yes**                                 |
| Export                               | "export my expenses"                                              | Command reader handles some actions                                                                   | An `export` action card linking to the export screen (export costs 6 credits already)                                                                                    | No                                      |
| Greetings, off-topic, nonsense       | "hi", "tell me a joke"                                            | Free: `no_match`. Pro: **model call**                                                                 | A tiny local classifier: no money word, no records word → nearest chips, no model                                                                                        | No                                      |

### 2.1 How much AI traffic is avoidable [estimate]

Waves has no measured mix yet. `ask_log` holds masked questions (`packages/db/prisma/migrations/20270325090000_ask_conversation_log/migration.sql`), and reading them should replace these guesses.

The guesses below are the share of _questions that today go to the model_, for a v2 world where everyone can reach it:

| Bucket                                                                          | Share of AI-bound questions | Avoidable                                     |
| ------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------- |
| Compare two periods                                                             | 10–15%                      | ~all                                          |
| Why up/down                                                                     | 8–12%                       | ~all (template)                               |
| Subscriptions / recurring                                                       | 5–10%                       | ~all                                          |
| Records (vehicle, loan, licence, kids, dates)                                   | 10–15%                      | ~all once the v2 readers ship                 |
| Paraphrases of supported intents the regex misses (word order, Hinglish, typos) | 15–25%                      | about half, with synonyms and a looser parser |
| Statement: factual                                                              | 5–10%                       | ~all                                          |
| Statement: open-ended                                                           | 3–5%                        | none                                          |
| Afford / what-if / advice / open                                                | 15–25%                      | small                                         |
| Off-topic / greetings                                                           | 3–8%                        | ~all                                          |

**Avoidable: about 55–75% of today's AI-bound questions.**

The phone already answers every chip and every recognised question, so counted over _all_ chat questions, the model should see **under 10–15%** once these readers exist [estimate].

---

## 3. Techniques, ranked by saving ÷ effort

"Saving" is the share of Ask LLM spend removed [estimate]. Effort sizes: XS = under an hour, S = a day, M = a few days, L = a week or more.

| #   | Technique                                                 | Saving                                                               | Effort        | Notes for this codebase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --- | --------------------------------------------------------- | -------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Turn reasoning down** on `spending-ask`                 | 20–50% of output tokens; fewer truncated replies, so fewer fallbacks | XS            | Add `reasoning: { effort: 'low' }` (or the lowest the model takes) to the body at `handler.ts:346-359`, as the other functions do. Lower `max_tokens` to about 300 once thinking is low. Verify on a sample that answers stay grounded.                                                                                                                                                                                                                                                                                                                                                                                |
| 2   | **Cheap fallback model**                                  | 80–95% on every fallback call                                        | XS (env only) | `SPENDING_ASK_MODEL=anthropic/claude-haiku-5.5,google/gemini-3.1-flash-lite` (or `gemini-2.5-flash-lite`). No deploy needed (`index.ts` reads it). Keep Gemini 3.5 Flash for vision imports, where quality matters more.                                                                                                                                                                                                                                                                                                                                                                                               |
| 3   | **Log cost per call**                                     | enables everything else                                              | S             | Compute `costUsd` from `completion.usage` (OpenRouter returns `usage.cost` when `usage: {include: true}` is sent, or use a price table like `voice-agent/logic.ts:1299`). Write a `usage_events` row with `kind='spending_ask'`, and put micro-USD and `cached_tokens`, `model`, `attempts`, `grounded` in `metadata`. `cost_minor` in cents rounds to 0.                                                                                                                                                                                                                                                              |
| 4   | **Local readers** (section 2)                             | 55–75% of AI calls disappear                                         | M             | Compare, why-changed, subscriptions, records, statement facts, off-topic. These are pure functions over data the phone already holds (`usePersonalLedger`, `buildSpendingDigest` from `@waves/core`). They plug into `readQuestion` before the `ai` fallthrough (`route.ts:278-284`), with tests next to `route.test.ts`.                                                                                                                                                                                                                                                                                              |
| 5   | **Intent-specific context**                               | 40–70% of input tokens per remaining call                            | S–M           | The phone already knows a coarse intent. Send a `context` hint (`spend` / `records` / `statement` / `general`). The server includes only those digest sections, and the records digest only on `records`/`general`. Use the question's _own_ period instead of always this month (`useAskChat.ts:301`), which also fixes wrong answers. When a statement is attached, include it only when the question is about it, or when the chat has no ledger data.                                                                                                                                                              |
| 6   | **Prompt caching** (digest before question)               | 50–90% of input cost on follow-ups within 5 minutes                  | S             | Reorder `handler.ts:321-328`: system, then `<digest>` (and records/statement) as one block with `cache_control: {type:'ephemeral'}`, then `<question>` last. The system prompt alone (about 300 tokens) is under Haiku 5.5's 512 minimum, but system + digest (1.6k–6k) caches. OpenRouter supports Anthropic `cache_control` and keeps the provider sticky for cache hits (docs, 2026-12-11). Cost per hit: a write at 1.25× once, then reads at 0.1×. Keep the digest JSON deterministic (it already is: sorted outputs). **Only helps chats with 2+ AI questions within 5 minutes** [estimate: 30–50% of AI calls]. |
| 7   | **Dedupe and idempotency**                                | removes double charges and double calls on retries                   | S             | v2 adds `eventId`. Store `(profile, eventId) → reply` for about 10 minutes and return it on a retry without a model call. Fix the timeout mismatch: the model chain can take 45 s + 45 s (`handler.ts:49`), but the client gives up at 60 s (`spendingAsk/client.ts:116`). The person then sees an error, asks again, and pays for 2 calls. Use 20 s per model and 40 s total.                                                                                                                                                                                                                                         |
| 8   | **Answer cache** keyed on normalised question + data hash | 5–15% of calls [estimate]                                            | S             | Do it on the phone: key = hash(normalised question, range, a hash of the digest the phone can compute, prompt version). The answer lives in the chat history, so no money data is stored server-side. Charge no credit on a hit. A server-side cache would hold answer text, which contains amounts. Avoid it, or encrypt it.                                                                                                                                                                                                                                                                                          |
| 9   | **Template answers, model only for phrasing**             | most of the "why" and "compare" spend                                | S             | `fallbackAnswer` (`digest.ts:345`) already writes a grounded answer with no model. Extend it into per-intent templates. Use the model only when the question is open-ended.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 10  | **Output caps per intent**                                | small, but bounds runaway cost                                       | XS            | About 250 tokens for factual intents and about 400 for open ones. Never above 600.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 11  | **Statement summarised once per chat**                    | 600–800 tokens per question                                          | — (by design) | The v2 `StatementDigest` is already the summary (≤ 16 KB, measured at 2.5k characters). Cache it with technique 6, and send it only for statement-related questions (technique 5). Never send rows.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 12  | **Abuse guards**                                          | caps the worst case                                                  | S             | Already in place: 10 per minute per profile (`_shared/rateLimit.ts:79`), the Pro monthly quota, 500 characters per question (`handler.ts:42`), and the ad caps that bound how many credits a free user can earn. Add: a per-user daily cap on AI questions (about 30) for both plan and credits, and a **daily spend breaker**. When today's `usage_events` spend for `spending_ask` passes a set budget, skip the fallback model and answer with templates. Refuse attachments over the 16 KB digest cap before any model call.                                                                                       |
| 13  | **On-device small model**                                 | up to 100% of phrasing cost, in theory                               | L             | Not now. Gemini Nano (Android AICore / ML Kit GenAI) runs only on recent flagship devices. Open models small enough for mid-range Android phones (1–2B parameters, int4) mean a 0.5–1.5 GB download and seconds per answer on 4–6 GB RAM phones, and they need a new native module (the v2 spec rules out new native deps). They are also weak at quoting exact grounded numbers [estimate; I did not benchmark]. The realistic on-device role later is _intent classification_, not answering.                                                                                                                        |

**Order of work:** 1, 2, 3 (this week, almost free), then 6 and 7, then 4 and 5 (bundled with v2), then 8 and 9, then 12. 13 is research only.

**Effect of 1 + 2 + 5 + 6** on a v2 question [estimate]:

- Input drops from about 6k to about 2.5k tokens, with about a third of calls read from the cache.
- Output drops to about 150 tokens.
- The fallback costs about a fifth as much.
- Result: **about $0.0003 per AI question**, down from about $0.0007–0.0019.

---

## 4. Metrics for the admin dashboard

`ask_log` has no cost columns, and by design no profile id (`20270325090000_ask_conversation_log`). Keep it anonymous. Add these per-row columns, written by the phone from the server's reply:

| New column                                       | From                                      |
| ------------------------------------------------ | ----------------------------------------- |
| `model`                                          | answeredBy                                |
| `input_tokens`, `cached_tokens`, `output_tokens` | `usage`                                   |
| `cost_micros` (micro-USD)                        | server-computed and returned in the reply |
| `attempts`                                       | 1 or 2 (fallback used)                    |
| `grounded`                                       | boolean                                   |
| `charge_source`                                  | `plan` / `credits` / `none`               |
| `latency_ms`                                     | server                                    |

Keep the per-profile cost in `usage_events` (technique 3) for abuse checks and per-plan totals.

| Metric                                        | Definition                                                                                                      | Target [estimate]                                            |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **% answered on the phone**                   | `source in ('chip','phone')` ÷ all rows                                                                         | ≥ 85% (v2); ≥ 90% after the readers                          |
| **AI share**                                  | `source='ai'` ÷ all                                                                                             | ≤ 10–15%                                                     |
| **Cost per AI answer**                        | avg `cost_micros` where `source='ai'`                                                                           | ≤ $0.0003 (300 µ$)                                           |
| **Fallback rate**                             | `attempts = 2` ÷ AI rows                                                                                        | ≤ 2%                                                         |
| **Grounding failures**                        | `grounded = false` ÷ AI rows (paid for, then answered by template)                                              | ≤ 5%                                                         |
| **Cache read share**                          | `cached_tokens` ÷ `input_tokens`                                                                                | ≥ 30%                                                        |
| **Top repeated AI questions**                 | masked `question`, normalised, grouped, count where `source='ai'`, last 7 days                                  | Reviewed weekly; each top-20 item becomes a reader or a chip |
| **Localizable share**                         | AI rows whose question a _newer_ reader now answers (replay the masked text through the current `readQuestion`) | Falls release over release                                   |
| **Margin per credit-paid answer, by country** | AdMob eCPM ÷ 6 ÷ `ask_cost` − cost per AI answer                                                                | > 0 in every top-5 country                                   |
| **Thumbs-down on AI answers**                 | `feedback='down'` ÷ AI rows with feedback                                                                       | Tracks quality while costs are cut                           |

**Alarm:** daily Ask LLM spend above 2× the 7-day average, or a fallback rate above 5%.

---

## 5. Phased plan

**Phase 0: now (config and one-liners, no product change)**

1. `reasoning: {effort:'low'}` and `max_tokens: 300` in `spending-ask`.
2. Set `SPENDING_ASK_MODEL` to Haiku 5.5 plus a Flash-Lite fallback.
3. Write the cost log: a `usage_events` row with micro-USD, model, attempts, grounded and cached tokens.
4. Reorder the message as system, then digest (`cache_control`), then question.
5. Timeouts: 20 s per model and 40 s total, below the client's 60 s.

**Phase 1: with Ask v2 (same PRs or right after)**

6. `eventId` idempotency (already in the v2 contract). Store the reply and replay it on a retry.
7. Local readers: compare, why-changed, subscriptions, records (already in the spec), statement facts, and an off-topic filter.
8. Intent-scoped context, and use the question's own period.
9. Decide `ask_cost` from the Phase 0 cost data. Keep 1 credit if the measured cost per AI answer is ≤ $0.0003. Otherwise charge 2 credits for statement-attached questions.

**Phase 2: measure and tune**

10. `ask_log` cost columns and the dashboard metrics above.
11. Answer cache on the phone. Per-intent templates.
12. Per-user daily AI cap and the daily spend breaker.

**Phase 3: later**

13. Multi-turn follow-ups ("and last month?"), which need history, so design them with caching from the start.
14. On-device intent classifier research.

---

## Appendix A: how the token sizes were measured

The script (not committed) imported the real `buildSpendingDigest` and `digestFacts` from `packages/core/src/personal/digest.ts` (Node 24 `--experimental-transform-types`, with a resolver for extensionless imports). It built a seeded synthetic ledger and assembled the user message exactly as `handler.ts:321-328` does: `<question>` + `<digest>` with `fenced()` JSON. Records and statement digests were added as extra fenced blocks shaped like the v2 spec. The question used was "Why did my spending go up this month and what can I cut?" (56 characters).

Caveats:

- chars/3 to chars/4 is an approximation. The real count comes from `usage.prompt_tokens`, which Phase 0 logs.
- The records shape is my reading of the spec, not shipped code.

## Appendix B: sources (read 2026-12-11)

- OpenRouter model pricing API: https://openrouter.ai/api/v1/models. The model pages are https://openrouter.ai/anthropic/claude-haiku-5.5 and https://openrouter.ai/google/gemini-3.5-flash.
- OpenRouter prompt caching: https://openrouter.ai/docs/features/prompt-caching. Anthropic needs `cache_control` (512–4,096 minimum depending on the model, 5 min TTL, write 1.25×, read 0.1×, sticky routing). Gemini caches implicitly.
- Anthropic model and caching facts (Haiku 5.5 at $0.10/$0.50, 512-token cache minimum, thinking on by default at medium effort): Anthropic API docs as bundled with Claude Code (cached 2026-11-03).
- Rewarded eCPM:
  - Playio rewarded benchmarks 2026: https://blog.playio.co/rewarded-ad-benchmarks-2026
  - Playio game eCPM 2026: https://blog.playio.co/mobile-game-ecpm-benchmarks-2026
  - cas.ai network comparison: https://cas.ai/?p=11066
  - Playwire AdMob benchmarks: https://www.playwire.com/blog/admob-ecpm-benchmarks-what-publishers-should-expect
  - Appodeal Q4 2024 eCPM report: https://appodeal.com/the-mobile-ecpm-report-updated-q4-2024-view
  - maf.ad summary (Saudi iOS $17.54): https://maf.ad/en/blog/mobile-ads-ecpm/
  - Revenueflex 2026: https://revenueflex.com/blog/app-ad-revenue-benchmarks-2026

  These are vendor benchmarks and they disagree. Replace them with Waves' own AdMob country report as soon as there is volume.
