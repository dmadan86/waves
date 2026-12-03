# Voice agent evals

`utterances.json` (EV-01..EV-128) is the one set of sentences behind two checks:

- `evals.test.ts` (runs in CI, no model): every expected tool call must pass the
  production validator (`parseToolCalls`) in its fixture context from `fixtures.json`.
- `scripts/voice-eval.mjs` (live, opt-in): sends each sentence to a real model through
  the production prompt and tools, and scores the calls against the expected ones.

Languages (`lang`): `en`, `hinglish`, `tamil-english`, `correction`, `clarify`, plus
`tamil`, `hindi` and `arabic` (native script), `comparison` ("last 3 months vs this
month": the agent cannot see personal spend, so it points to the Personal tab) and
`company` (advances, attendance, company spend: never an action, it points to the
company screen).

## Run it live before every change to the prompt, tools or model

Never against production data: the script touches no Supabase, only the model API.

```sh
OPENROUTER_API_KEY=... node scripts/voice-eval.mjs                 # all 128
OPENROUTER_API_KEY=... node scripts/voice-eval.mjs --lang tamil,hindi,arabic,company,comparison
ANTHROPIC_API_KEY=...  node scripts/voice-eval.mjs --provider anthropic --json out.json
```

Pass bars (exit code 1 on a miss): tool match 90% overall, 85% Hinglish, 75%
Tamil-English and 75% Tamil, Hindi and Arabic script; full match 85%; no action tool in
follow-up turns, company or comparison cases. Compare against the previous run, not only
against the bars.

`context` names: `default`, `noGroups`, `followup:*` (a just-saved expense), and `office` /
`office:recent` (one group with two Madans, for the name-clash and "same people as before"
sentences; `recent` is what the server reads for such a sentence).

When you add a sentence, keep ids sequential and update the counts in `evals.test.ts`.
