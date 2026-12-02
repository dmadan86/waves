# Voice capability review (December 2026)

What "Speak an expense" and the voice agent can and cannot do today, across Personal, Company, groups, Family/Couple and questions, in English, Tamil, Hindi, Arabic and mixed speech. Written with a PR that fixes the safest high-impact gaps; the rest is a ranked roadmap.

**How the results were obtained.** Rows marked **L** were produced by running the phone's own parsers (`parseVoiceExpenses`, `parseVoiceIntent`, `parseSpendQuery`, `detectBalanceQuery`, `detectMoneyIntent`) on the sentence in a scratch vitest run, before and after the changes. Rows marked **R** were read from the agent's prompt, tools and validator; the live model was **not** called (no provider keys here), so those rows say what the code permits, not what a model was observed to do. Nothing was tested on a device, and no speech was recognised: every row starts from text.

## 1. The pipeline

| Step                             | What happens                                                                                                                                                          | Where                                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Mic                              | Tap or hold; a sentence ends after 3.5 s of silence, 20 s at most                                                                                                     | `apps/mobile/src/lib/voiceEnginePure.ts:33-39`                                                                          |
| Speech to text, Pro and trial    | Live stream to Deepgram Nova-3 through the `voice-stream` relay; group and member names are sent as keyterms                                                          | `supabase/functions/voice-stream/handler.ts`, `supabase/functions/voice-agent/logic.ts:1146` (`deepgramStreamUrl`)      |
| Speech to text, Free and offline | The phone's own recogniser, **always in English** (`en-<device region>`), whatever the app language                                                                   | `apps/mobile/src/components/VoiceCapture.tsx:1024`, `apps/mobile/src/lib/dictation.ts:53`                               |
| Routing                          | Company ask, then spend question, then balance question (all on the phone, free); then `fast` (phone parser confident), `agent` or `basic`                            | `apps/mobile/src/app/voice.tsx:1512` (`handleTranscript`), `apps/mobile/src/lib/assistantComposerPure.ts:38`            |
| Phone parser                     | Amounts, currency, date, category, payer, sharers, group; settle, remind, add member, create group                                                                    | `apps/mobile/src/lib/voiceExpense.ts`, `packages/core/src/voice/intent.ts`, `packages/core/src/voice/amounts.ts`        |
| Agent                            | `voice-agent` edge function: the caller's groups, members and balances as context, one model call with tools, every id and amount validated before it reaches the app | `supabase/functions/voice-agent/handler.ts:211`, `supabase/functions/voice-agent/logic.ts:325` (prompt), `:419` (tools) |
| Confirm and write                | Review card or auto-add with Undo; the app writes through its ordinary offline-first mutations. The server never writes                                               | `apps/mobile/src/components/VoiceAgentPanel.tsx`, `apps/mobile/src/app/voice.tsx` (save)                                |
| Answers                          | Spend questions from the personal ledger plus the viewer's share of group expenses; balances from the local mirror                                                    | `packages/core/src/voice/spendQuery.ts`, `apps/mobile/src/lib/assistantAnswers.ts`, `voice.tsx:1370`, `:1439`           |

**How the space is chosen.** The space the mic was opened from wins (`?group=` or `?scope=personal`); a group named in the sentence overrides it; "just for me" goes to Personal; otherwise the agent takes the current group, then the most recently used one (`logic.ts` prompt rules, `apps/mobile/src/lib/voiceSpace.ts:20`). The saved "default space" is read but not applied (`voice.tsx` passes `defaultId: null`).

**What the agent can do.** Ten tools: `add_expense`, `add_personal`, `record_settlement`, `nudge`, `create_group`, `add_member`, `update_expense` and `delete_expense` (follow-up turns only), `answer_question`, `ask_clarification` (`logic.ts:421-575`). There is no tool for income, bills, recurring items, rentals, vehicles, dates, or anything in a company.

## 2. Capability matrix

Supported = works end to end. Partial = works with a limit named in the cell. Missing = nothing handles it.

| Utterance type                                       | Personal                                                                                             | Groups and friends                                                                                  | Family / Couple                                                   | Company                                                                                                        |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Add an expense                                       | Supported (phone parser and `add_personal`)                                                          | Supported                                                                                           | Supported as an ordinary group expense, split equally unless said | Partial: the speaker's own expense entry only (`voice.tsx:2297-2340`)                                          |
| Several expenses in one sentence                     | Supported                                                                                            | Supported                                                                                           | Supported                                                         | Supported (own entries)                                                                                        |
| Split by people, exact, percent, family              | n/a                                                                                                  | Supported; "between me Ravi and Priya, Ravi paid" was misread by the phone parser, fixed in this PR | Supported                                                         | n/a (no splits)                                                                                                |
| Someone else paid                                    | n/a                                                                                                  | Supported                                                                                           | Supported                                                         | Missing                                                                                                        |
| Income                                               | Missing (no tool; the phone parser writes an expense)                                                | n/a                                                                                                 | Missing                                                           | n/a                                                                                                            |
| Bill due later, recurring, reminder                  | Missing: "electricity bill 2400 due on the 10th" is saved as an expense dated the 10th of last month | n/a                                                                                                 | Missing                                                           | Missing (vendor bills)                                                                                         |
| Rentals, vehicles, dates                             | Missing                                                                                              | n/a                                                                                                 | Missing                                                           | n/a                                                                                                            |
| Settle up, remind                                    | n/a                                                                                                  | Supported (1:1 contacts on the phone; any group through the agent)                                  | Supported                                                         | n/a                                                                                                            |
| Create group, add member                             | n/a                                                                                                  | Supported                                                                                           | Supported                                                         | Partial: "add employee Ravi" adds a member                                                                     |
| Advance, wages, bata/allowance                       | n/a                                                                                                  | n/a                                                                                                 | n/a                                                               | Missing. Before this PR these were saved as the **speaker's own expense**; now they are stopped with a message |
| Attendance                                           | n/a                                                                                                  | n/a                                                                                                 | n/a                                                               | Missing                                                                                                        |
| Approvals                                            | n/a                                                                                                  | n/a                                                                                                 | n/a                                                               | Partial after this PR: "what is pending for approval" is answered; approving by voice is missing               |
| Question: spend by category, period, group, merchant | Supported offline; "last N days/weeks/months" and "X vs Y" added in this PR                          | Supported (viewer's share)                                                                          | Supported (viewer's share)                                        | Missing: company entries are not in the answer                                                                 |
| Question: who owes whom                              | n/a                                                                                                  | Supported; "who owes me the most across groups" now answered on the phone                           | Supported                                                         | n/a                                                                                                            |
| Question: upcoming bills, budgets left               | Partial: budget left is supported; "what bills are due this week" is missing                         | n/a                                                                                                 | Missing                                                           | Missing                                                                                                        |
| Correct or undo the last add                         | Supported for Pro and trial (3 turns per expense, `handler.ts:682`)                                  | Supported                                                                                           | Supported                                                         | Missing by voice (Undo button only)                                                                            |

## 3. Utterances and what happens

"Before" is the code on `main`; "After" is this PR. Blank "After" means unchanged.

### Personal

| #   | Sentence                                  | Before                                                          | After                                                                                       | Src  |
| --- | ----------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---- |
| 1   | petrol 500                                | 500, "petrol", category travel                                  |                                                                                             | L    |
| 2   | coffee two fifty                          | 250, "coffee", food                                             |                                                                                             | L    |
| 3   | spent 2.5k on groceries                   | 2,500, groceries                                                |                                                                                             | L    |
| 4   | paid 1.5 lakh rent                        | 150,000, "rent", home                                           |                                                                                             | L    |
| 5   | half a lakh for furniture                 | 50,000                                                          |                                                                                             | L    |
| 6   | one fifty for parking                     | 150                                                             |                                                                                             | L    |
| 7   | AED 300 taxi                              | 300 AED, travel                                                 |                                                                                             | L    |
| 8   | lunch 12 dollars 50                       | 12.50 USD                                                       |                                                                                             | L    |
| 9   | twenty five pounds for uber yesterday     | 25 GBP, dated yesterday                                         |                                                                                             | L    |
| 10  | fifty bucks for gas                       | 50 USD, category **home** (US "gas" is fuel)                    |                                                                                             | L    |
| 11  | 600 lunch just for me                     | 600 to Personal, note reads "lunch just"                        |                                                                                             | L    |
| 12  | electricity bill 2400 due on the 10th     | Saved as an **expense dated 10 Nov** (a past date), not a bill  | Agent path: `add_bill` card with the next 10th as due date; the phone hands it to the agent | L, R |
| 13  | add rent 15000 from tenant Kumar          | Saved as an **expense** "rent from tenant Kumar" (it is income) | Agent path: told where rentals are added. Phone path unchanged                              | L, R |
| 14  | car service 4500 for the Swift            | Expense "car service Swift"; not linked to a vehicle            |                                                                                             | L    |
| 15  | remind me insurance renewal on 15 January | No amount: "didn't catch that"                                  | Agent path: told to use Recurring / Your dates                                              | L, R |
| 16  | what bills are due this week              | Not a spend question; agent cannot see bills                    | Agent says the Personal tab has it, with no invented figure                                 | L, R |

### Questions

| #   | Sentence                                                 | Before                                                                                     | After                                                                   | Src |
| --- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | --- |
| 17  | how much did I spend on food this month                  | Answered on the phone                                                                      |                                                                         | L   |
| 18  | what did I spend on groceries last week                  | Answered                                                                                   |                                                                         | L   |
| 19  | biggest expense last month                               | Answered                                                                                   |                                                                         | L   |
| 20  | how much food budget is left                             | Answered                                                                                   |                                                                         | L   |
| 21  | how much did I spend last three months                   | Answered **for this month** (the period was not understood)                                | Answered for the three full months before this one, with the dates said | L   |
| 22  | how much did I spend on fuel last 3 months vs this month | Not understood (the "3" made it look like an expense); the agent cannot see personal spend | Two sentences, one per period                                           | L   |
| 23  | who owes me                                              | Owed card                                                                                  |                                                                         | L   |
| 24  | who owes me the most across groups                       | Missed on the phone, went to the agent (a command spent, online only)                      | Owed card on the phone                                                  | L   |
| 25  | how much does Ravi owe me                                | Answered (1:1 contacts)                                                                    |                                                                         | L   |
| 26  | what is my balance in Goa                                | Group balance card                                                                         |                                                                         | L   |
| 27  | approve Ravi fuel expense                                | **Answered as a spend question** ("You spent ... on travel this month")                    | Not a spend question; inside a company, the "not by voice yet" message  | L   |

### Groups and friends

| #   | Sentence                                        | Before                                                                                             | After                                       | Src  |
| --- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---- |
| 28  | dinner 3000 split with Ravi and Priya           | 3,000 split three ways                                                                             |                                             | L    |
| 29  | split 2400 between me Ravi and Priya, Ravi paid | Phone parser: payer "ravi and priya and ravi", sharers **only me**. The agent, when on, rescued it | Payer Ravi, three sharers, on the phone too | L    |
| 30  | Ravi paid 900 for cab                           | Payer Ravi                                                                                         |                                             | L    |
| 31  | 1200 for Renny                                  | Phone: expense with note "Renny". Agent: Renny owes all of it                                      |                                             | L, R |
| 32  | settle up with Ravi                             | Settlement for the whole balance                                                                   |                                             | L    |
| 33  | remind Priya                                    | Nudge                                                                                              |                                             | L    |
| 34  | groceries 80 dirhams split with Ahmed           | 80 AED; Ahmed asked about if not a member                                                          |                                             | L    |

### Company (mic opened inside the company)

| #   | Sentence                                         | Before                                                                                 | After                                                                                                                 | Src |
| --- | ------------------------------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --- |
| 35  | diesel 2200                                      | The speaker's own expense entry                                                        |                                                                                                                       | L   |
| 36  | advance 5000 to Ravi                             | Saved as the **speaker's own 5,000 expense** "advance Ravi"                            | Stopped: "Voice adds your own expenses here. Add advances, wages, allowances and attendance from the company screen." | L   |
| 37  | pay wages 12000 to Suresh                        | Own expense "wages Suresh"                                                             | Stopped, same message                                                                                                 | L   |
| 38  | bata 300 for Kumar                               | Own expense "bata Kumar"                                                               | Stopped, same message                                                                                                 | L   |
| 39  | gave Ravi 2000 advance                           | Nothing read                                                                           | Stopped, same message                                                                                                 | L   |
| 40  | mark Ravi present today                          | No amount: "didn't catch that"                                                         | Stopped, same message                                                                                                 | L   |
| 41  | Ravi worked 3 days this week                     | Would be saved as a **3-rupee expense**                                                | Stopped, same message                                                                                                 | L   |
| 42  | vendor bill 18000 from Sri Traders               | Own expense "vendor bill from Sri Traders"                                             | Unchanged (still the wrong record)                                                                                    | L   |
| 43  | what is pending for approval this week           | Nothing on the phone; the agent has no company data                                    | "Waiting for your approval: 3 · ₹4,200" for an owner or manager; the speaker's own waiting entries otherwise          | L   |
| 44  | (Pro) any sentence the phone parser is unsure of | Sent to the agent, which could propose a **split expense among the company's members** | Never sent to the agent; the server also refuses and hides company members                                            | R   |

### Tamil, Hindi, Arabic and mixed

| #   | Sentence                       | Before                                              | After                                       | Src  |
| --- | ------------------------------ | --------------------------------------------------- | ------------------------------------------- | ---- |
| 45  | petrol ku 500 rupees           | 500 INR, note "petrol ku" (particle kept)           | Phone unchanged; agent told "ku" is grammar | L, R |
| 46  | saapadu 250                    | 250, no category                                    |                                             | L    |
| 47  | பெட்ரோல் 500 ரூபாய்               | 500 INR, note in Tamil, no category                 |                                             | L    |
| 48  | indha maasam evlo selavu       | This month's total                                  |                                             | L    |
| 49  | pona maasam petrol evlo selavu | Answered for **this** month ("pona maasam" unknown) | Last month                                  | L    |
| 50  | இந்த மாதம் எவ்வளவு செலவு          | This month's total                                  |                                             | L    |
| 51  | போன மாதம் எவ்வளவு செலவு          | This month (period unknown)                         | Last month                                  | L    |
| 52  | chai pe 50 kharch hua          | 50, note "chai pe kharch hua"                       |                                             | L    |
| 53  | do sau pachas ka petrol        | 250, "petrol"                                       |                                             | L    |
| 54  | kal khane pe kitna kharch hua  | Yesterday, food                                     |                                             | L    |
| 55  | पेट्रोल 500 रुपये                  | 500 INR, no category                                |                                             | L    |
| 56  | पिछले हफ्ते कितना खर्च हुआ          | This month (period unknown)                         | Last week                                   | L    |
| 57  | Ravi ko 500 dene hain          | Saved as an expense "Ravi dene hain" (it is a debt) | Unchanged on the phone                      | L    |
| 58  | بنزين 50 درهم                  | 50 AED, note in Arabic                              |                                             | L    |
| 59  | ٣٠٠ درهم تاكسي                 | 300 AED                                             |                                             | L    |
| 60  | khamsin dirham shawarma        | 50 AED, food                                        |                                             | L    |
| 61  | كم صرفت هذا الشهر              | Not understood                                      | This month's total                          | L    |
| 62  | كم أنفقت الشهر الماضي          | Not understood                                      | Last month's total                          | L    |

## 4. Quality factors

- **Languages in speech recognition.** Pro streams with Deepgram `en-IN` for every English locale, `hi` for Hindi and `multi` for Tamil and Arabic (`logic.ts:1094`). Deepgram documents Nova-3 `multi` as covering 55 languages including Tamil and Arabic, and a `language_hint` parameter for it; this PR sends the app's language plus English as hints. Two gaps remain. An English-language app user who mixes Tamil or Hindi is heard by an English-only model. And Free and offline users are heard by the phone recogniser in English only (`VoiceCapture.tsx:1024`), so spoken Tamil, Hindi or Arabic does not reach the parser at all on that path, even though the parser reads those scripts (rows 47, 55, 58). The hold-to-talk recorder does listen in the app language (`voice/HoldRecorder.tsx:235`).
- **Numbers and currency.** Strong on the phone: lakh, crore, "2.5k", "two fifty", "half a lakh", Hindi number words, native digits, AED/USD/GBP words (rows 2-9, 53, 59-60). The agent's prompt named none of these; it does now.
- **Relative dates.** "yesterday", "last Friday", "on the 10th" work. A date in the future is not treated as "due": row 12.
- **Names.** Member names bias recognition (keyterms), are matched by sound, and a corrected name is remembered (`apps/mobile/src/lib/voiceNames.ts`, `packages/core/src/voice/names.ts`). An unknown name is asked about on the phone path and dropped into the description on the agent path.
- **Ambiguity.** The agent is told to guess and let the person fix it, and to ask only when no amount was said (`logic.ts` prompt). The phone parser asks when two readings of an amount or name are close (`apps/mobile/src/lib/voiceAmountChoice.ts`).
- **Undo.** Auto-added items have an Undo; Pro and trial can also say "undo" or "make it 800" (`delete_expense`, `update_expense`), three turns per expense.
- **Offline.** Recognition and the phone parser work offline; spend and balance answers are computed on the phone. The agent needs a connection; on failure the phone parser takes the same sentence within 10 s (`voiceEnginePure.ts:97`).
- **Latency.** Server budget 9 s in total, 4 s per model attempt, up to three attempts (`handler.ts:153`). Sentences the phone parser is sure of skip the agent entirely.
- **Cost.** Deepgram about $0.008 a minute, so a 20 s command is about $0.003 (`docs/voice-cloud-stt-and-structuring.md` §10.1). The model step is one call with a cached prompt; with Claude Haiku 4.5 at $1/$5 per million tokens (`logic.ts` price table) that is roughly $0.002-0.004 a command. This is an estimate from the prompt size, not a measurement; the function logs the real cost per call.
- **Entitlements.** Free 10 agent commands a month, trial 20 in total, Pro 100 (`packages/core/src/voice/agentProtocol.ts:19-29`). Cloud recognition is Pro and trial only (`handler.ts:368`). Phone-parsed sentences and on-phone answers cost nothing and are not counted unless they were streamed.
- **Privacy.** No audio or transcript is logged, only counts and timings (`handler.ts:572`); Deepgram's model-improvement programme is opted out. One real problem found: a company's member names and balances were sent to the model for every member of that company who used the agent. Fixed in this PR: a company appears to the model by name only.
- **Errors.** Covered in `docs/voice-failure-modes.md`. One new state: inside a company, an advance, wages or attendance sentence now gets a specific message instead of a wrong entry.

## 5. What users expect, and where Waves stands

From general knowledge of the category, not a fresh survey: Google Pay's "Hello UPI" set the expectation in India that money can be moved by speaking Hindi or English with one confirmation. Ledger apps for small businesses (Khatabook, Vyapar) offer voice entry in Indian languages for "gave" and "got". Expense-sharing apps (Splitwise) have little voice beyond platform shortcuts. Budgeting apps with an assistant (Cleo, Copilot, Monarch) answer comparison questions ("this month vs last") in a sentence with a number. The common expectations are: speak in my own language and mix freely; one sentence, one confirmation, an obvious undo; answers that state the period they cover; and no silent wrong entry.

Waves is ahead on number and name handling, offline answers and the confirm-and-undo flow. It is behind on listening in the speaker's language outside Pro, on anything in Personal that is not a plain expense, and on company work.

## 6. Gaps, ranked by user impact

1. **Company work by voice is missing** (advance, wages, bata, attendance, vendor bills, approving). After this PR nothing wrong is saved, but nothing is done either.
2. **Free and offline listening is English only.** The largest gap for Tamil, Hindi and Arabic speakers who are not on Pro.
3. **Personal records beyond an expense** (income, bills due, recurring, rentals, vehicles, dates). Rows 12 and 13 still save a wrong expense on the phone path.
4. **English-app users who mix languages** are heard by an English-only model on Pro.
5. **Company spend questions** ("how much fuel did we claim this month") are not answered; the spend answer covers Personal and group shares only.
6. **"Ravi ko 500 dene hain"** and similar debt sentences in Hindi or Tamil are saved as expenses on the phone path.
7. **Category gaps**: US "gas" is filed under home; Tamil and Hindi script descriptions get no category.
8. **The saved default space is not used** when the mic is opened from Home.
9. **The 71-sentence eval set has no Arabic and no pure Tamil or Hindi script** (`supabase/functions/voice-agent/evals/utterances.json`: 37 English, 10 Hinglish, 6 Tamil-English, 18 corrections and clarifications).

## 7. Fixed in this PR

- **Spend questions**: "last N days / weeks / months" (digits or words, also "pichhle 2 mahine", "pona 3 maasam"), comparisons with "vs", "versus", "compared to" and "than", and Tamil, Hindi and Arabic period and spend words. A range is answered with its dates ("from 1 Sep to 30 Nov"). N weeks and N months are the full ones before the current one, so "last 3 months vs this month" does not overlap; N days run up to today.
- **"approve ..." is no longer read as a spend question.**
- **"who owes me the most (across groups)"** is answered on the phone.
- **Split lists without commas and a closing payer**: "split 2400 between me Ravi and Priya, Ravi paid" now reads three sharers and one payer on the phone parser.
- **Company safety**: inside a company, advance, wages, salary, bata, allowance, reimbursement, attendance and approval sentences are no longer saved as the speaker's own expense; the agent is never asked there; the server refuses a company launch before spending anything and no longer shows a company's people or balances to the model.
- **Company question**: "what is pending for approval" is answered from the entries on the phone, using the same visibility rules as the company screens.
- **Agent prompt**: mixed-language particles, spoken number forms, spoken currencies, answering in the speaker's language, balance questions across all groups, and a rule that bills due later, reminders, rentals, attendance, wages, advances and approvals are not shared expenses.
- **Recognition**: Tamil and Arabic locales send `language_hint` for their language plus English.

Files touched that PR #2252 also touches: `apps/mobile/src/app/voice.tsx` (46 lines, in the routing and save logic, away from its render changes) and `apps/mobile/src/i18n/index.ts` (five new strings per language, away from its hunks). Both were unavoidable: the company rules have to run where the sentence is routed.

## 8. Roadmap

1. **Company entries by voice for owners and managers.** A `add_company_entry` action (kind, employee, amount, date) with its own confirm card that names the kind and the person, written through `useAddCompanyEntry`. Needs the pool-funding and approval rules checked against the server before it ships, and a device pass.
2. **Attendance by voice** ("mark Ravi present", "Kumar half day"), same pattern.
3. **Listen in the app language on the phone recogniser** for Free and offline, with English as the fallback when the device lacks that language pack. The parser already reads the scripts.
4. **A "languages I speak" setting** that switches Pro recognition to `multi` with hints for English-app users who mix languages. Needs a side-by-side accuracy check on amounts first.
5. **Personal records**: income ("got 5000 from Kumar"), bill due ("electricity 2400 due on the 10th" creates an upcoming item), then rentals.
6. **Company answers**: spend by category and person from company entries, with the own-entries privacy rule applied on the phone.
7. **Eval set**: add Arabic, Tamil-script and Hindi-script sentences and the company and comparison cases from section 3; run it live before each prompt change.
8. Smaller: use the saved default space; "gas" as fuel for US locales; categories for Tamil and Hindi words.

## 9. To deploy and decide

- **Deploy** `voice-agent` and `voice-stream` (both import `voice-agent/logic.ts`) for the prompt, the company guard and the language hints. No migration. The app changes ride the next OTA or build.
- **Check after deploy**: one Tamil and one Arabic sentence on a Pro account with the app in that language. If Deepgram rejects a hint the stream is refused and the app falls back to the phone recogniser; the hints are two lines in `deepgramLanguageHints`.
- **Decide**: whether English on US, UK and Australian phones should use those accent models. It was left as Indian English for all, because many phones in India are set to US or UK English; a country signal other than the phone language is needed to do this safely.
- **Not done here**: the live eval set was not run against a model, and nothing was tried on a device.
