# Getting Waves inside AI assistants: research and plan

Researched 27–28 November 2026. Draft for the owner. Not committed.

## How to read this

Every claim about a platform carries one of three labels.

- **Verified**: I read it on the platform's own page on 27–28 Nov 2026.
- **Reported**: it comes from press or a third-party guide, or from a search summary of a page I did not open. In the text these carry "(press)" or "(reported)".
- **Unverified**: I could not confirm it. Treat it as a question, not a fact.

Section 8 names the publisher of every source and marks it `F` (I opened the page) or `S` (search summary only), so you can tell a platform's own page from a press article.

Pages were read through a fetch tool that summarises. Quoted lines are as that tool relayed them, so check the wording on the linked page before you paste a quote into a submission. Facts about Waves come from the repo and from two live requests to `app.wavs.co.in` on 27 Nov 2026.

---

## 1. Executive summary

### What "dots" is

It is real, and it is OpenAI's. **Dots are always-on agents inside ChatGPT**, launched at OpenAI DevDay on 29 September 2026 [O1]. A dot has its own cloud computer, keeps working when you close the app, and reaches other services through "our ecosystem of plugins", which OpenAI says covers "over 4,000 apps" [O1].

There is no dots store. Dots use the same Plugin Directory as ChatGPT. **One Waves plugin in that directory puts Waves in ChatGPT, Codex and dots.**

You were right that most people cannot use dots yet. Dots are on Pro (from $100 a month), Business Premium, and Enterprise beta only [O1][O3]. Pro excludes the EEA, Switzerland and the UK at launch (press, citing OpenAI's release notes [O8]). India is not named either way (unverified). The directory itself is open to submit today.

### Where Waves stands

Closer than it looks. The hard part is already live:

- A remote MCP server at `https://app.wavs.co.in/api/mcp` with OAuth sign-in. On 27 Nov 2026 it answered 401 with the correct sign-in pointer, and its metadata document answered 200.
- A consent screen, a "Connected apps" screen to disconnect, a record of every assistant write, and spend caps.
- 29 tools, none of which moves money.

What is missing is packaging and compliance, not architecture.

### Open, waitlist, closed

| Status                                   | Platforms                                                                                                                                                                                                               |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Open now**                             | ChatGPT Plugin Directory (submissions since 17 Dec 2025; covers dots since 29 Sep 2026). Claude Connectors Directory. WhatsApp Business Platform (your own bot, paid per message). Apple (through a store build).       |
| **Works by pasting the URL, no listing** | Grok (since 6 May 2026). Perplexity (paid plans). ChatGPT and Claude custom connectors.                                                                                                                                 |
| **Waitlist or preview**                  | Google Gemini and Search "Connected Apps" (preview opened 28 Oct 2026). Android AppFunctions (same preview). Siri AI tools (beta now, App Store in spring 2027). Alexa+ add-ons. Meta Muse (portal open, not in India). |
| **Closed or not worth it**               | Grok catalog (no submission path). Meta AI. Consumer Copilot. Samsung Bixby. UPI agentic payments (pilots through payment companies). Custom GPTs (retire 11 Dec 2026).                                                 |

### Ranked plan

**This week** (no approval needed, no store release)

1. Add a title and safety annotations to all 29 tools. Both ChatGPT and Claude reject without them.
2. Run Waves end to end against a throwaway account in ChatGPT, Claude, Grok and Perplexity. The README says this has never been done.
3. Put those four set-ups on `wavs.co.in/en/mcp`.
4. Owner: start OpenAI identity verification, apply for the Google preview, create a demo account.
5. Submit to the Claude directory. It has the lightest review.

**This month**

6. Submit the ChatGPT plugin (this is the dots route).
7. Make the server safe for strangers: retry-safe writes, a request limit, caps per currency, a consumer-only tool list.
8. Build three small cards (balances, settle-up plan, confirm expense). One build runs in ChatGPT, Claude and Gemini.
9. Register with Google when admitted.

**This quarter**

10. iPhone: Siri shortcuts now, Siri AI tools for spring 2027.
11. Android: AppFunctions for Gemini.
12. A WhatsApp bot pilot.
13. Ask xAI and Amazon for partner access. Watch Meta Muse and NPCI.

### Top five things to build

1. Tool titles and annotations.
2. Stranger-proofing: retry-safe writes, request limits, currency-aware caps, read-only connections.
3. Listing packages and a seeded demo account.
4. Three interactive cards.
5. Native intents on iPhone and Android.

### Three rules that hold on every platform

- **Never move money.** OpenAI, Anthropic and Google all bar it. Waves records who owes whom and hands off to the user's own payment app. Say that in every listing.
- **No ads and no upgrade prompts inside the assistant.** Assistants bring people to Waves. They do not earn money directly.
- **Couple data and other people's details stay out.** See section 4.5.

---

## 2. Comparison table

Effort is a rough estimate for one developer who knows the codebase.

| Platform                                            | Can Waves be listed today?                                | How                                                                   | Cost                                                                | Review                                            | Waves effort               | Money rule                                                          | Reach and fit                                             |
| --------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------- | -------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------- |
| **ChatGPT Plugin Directory** (ChatGPT, Codex, dots) | **Yes**                                                   | `platform.openai.com/plugins`, verified identity, ZIP plus remote MCP | No fee stated                                                       | Automated checks, then review. Time not published | 3–5 days                   | No executing money transfers. No ads. No selling subscriptions      | Highest. 1.2 billion weekly users, per OpenAI [O2]        |
| **dots**                                            | No separate listing. Rides on the plugin                  | None                                                                  | User needs Pro or higher                                            | None                                              | None extra                 | Dots cannot spend money [O3]                                        | Small today. Pro only, no UK or EEA on Pro                |
| **Claude Connectors Directory**                     | **Yes**                                                   | `claude.ai/directory/manage`, any paid Claude plan                    | A paid Claude plan                                                  | Automated scan, listed as Community by default    | 1–2 days after annotations | No transferring money or financial assets. No ads                   | Medium. Every listing is eligible for in-chat suggestions |
| **Grok**                                            | **No listing.** Works by URL                              | `grok.com/connectors` → Custom                                        | Free                                                                | None                                              | Test only                  | None published                                                      | Low to medium. No discovery                               |
| **Gemini app and Google Search**                    | **Waitlist** (preview from 28 Oct 2026)                   | Apply, then Google Connected Console                                  | No fee stated                                                       | Review after tester phase                         | 2–3 days once admitted     | Financial actions need a destructive flag or a confirmation. No ads | Potentially the highest in India                          |
| **Android AppFunctions**                            | **Waitlist** plus a store build                           | Native Kotlin, same console                                           | Existing Play account                                               | Same review                                       | 1–2 weeks                  | Same policy                                                         | Android 16 and later                                      |
| **Apple Siri AI**                                   | **Yes, through a store build.** No listing                | App Shortcuts now, Siri tools in spring 2027                          | Existing developer account                                          | App Review                                        | 1–2 weeks                  | No finance schema exists                                            | iPhone users in the US, UK, UAE, Australia                |
| **WhatsApp bot**                                    | **Yes**, self-serve                                       | Meta Business verification, Cloud API                                 | Per message. India about ₹0.115 after 1,000 free a month (reported) | Display name and template approval                | 3–4 weeks                  | Must not be a general-purpose AI assistant                          | Best fit for India and for the motto                      |
| **Meta AI**                                         | **No**                                                    | None                                                                  | –                                                                   | –                                                 | –                          | –                                                                   | –                                                         |
| **Meta Muse**                                       | **Portal open.** Not in India                             | `platform.muse.ai`                                                    | Unknown                                                             | Functional, security, legal                       | Unknown                    | Unknown                                                             | US first                                                  |
| **Microsoft Copilot**                               | Consumer: **No.** Microsoft 365: partners, admin-governed | Plugin registry                                                       | Unknown                                                             | Validation                                        | 1–2 weeks                  | Not checked                                                         | Companies only                                            |
| **Perplexity**                                      | **No listing.** Works by URL on paid plans                | Plugins → Add custom                                                  | Free                                                                | None                                              | Test only                  | None published                                                      | Low                                                       |
| **Alexa+**                                          | **Preview**, select partners                              | MCP Toolkit                                                           | Unknown                                                             | Certification                                     | Unknown                    | Not checked                                                         | Low now. In India since 16 Sep 2026                       |
| **Samsung Bixby**                                   | **No** programme found                                    | –                                                                     | –                                                                   | –                                                 | –                          | –                                                                   | Covered by Gemini on Galaxy                               |
| **UPI agentic payments**                            | **Partners only**, pilots                                 | Through a payment company                                             | –                                                                   | –                                                 | Not applicable             | NPCI rules                                                          | Watch only                                                |
| **Custom GPTs**                                     | **Closed.** Retire 11 Dec 2026                            | –                                                                     | –                                                                   | –                                                 | Do not build               | –                                                                   | –                                                         |

---

## 3. Platform detail

### 3.1 OpenAI: ChatGPT plugins and dots

**Can Waves be listed today?** Yes. Submissions have been open since 17 December 2025 (reported [O10]). The app directory is now the Plugin Directory, serving ChatGPT and Codex [O4]. A search summary of an OpenAI help article dates that move to 9 July 2026; I could not confirm the date on the page itself.

**What the sources say**

- Dots launched 29 Sep 2026. "We're beginning to roll out dots across Pro, Business Premium, and Enterprise plans in eligible markets." Dots connect through "our ecosystem of plugins" and "over 4,000 apps". Permissions sit under "your existing ChatGPT app controls" [O1].
- Dots' background "proactive research" uses read-only tools [O1].
- Dots cannot spend money today. An OpenAI lead says the company is "deep in lots of conversations with payment processors" (press [O3]).
- A plugin is a package holding MCP connections, skills, or both. One MCP server per plugin. It is uploaded as a ZIP at `platform.openai.com/plugins` [O4].
- The plugin directory "is available across ChatGPT plans". Whether a user can install one depends on plan, workspace, role and region [O6]. No source I read excludes India.
- ChatGPT now suggests apps in the middle of a conversation when one could help (press [O2]).
- OpenAI announced no billing or revenue-share system for plugins (press [O2]).

**Steps**

1. Owner: in the OpenAI Platform dashboard, complete individual or business verification. The verified name is what the directory shows [O4][O5].
2. Owner: submit yourself as organisation owner, or grant the submitter "Apps Management Write" [O4].
3. Test first. Go to `chatgpt.com/plugins`, press plus, choose "Add custom MCP server", enter `https://app.wavs.co.in/api/mcp`, sign in, and check the tools that appear [O9].
4. Add tool titles and annotations (section 4.2, gap G1).
5. Prove you own the domain. Serve the challenge token as plain text at `https://app.wavs.co.in/.well-known/openai-apps-challenge` [O4].
6. Build the ZIP. `plugin.json` needs: `name` (lowercase, up to 64), `version`, `description`, `displayName` (up to 30), `shortDescription` (up to 30), `longDescription` (up to 4,000), `developerName`, `category`, up to three default prompts, a square `logo` of at least 48×48, and four HTTPS links: website, support, privacy policy, terms [O4].
7. Declare the MCP server with OAuth. The portal accepts dynamic client registration, a client ID metadata document, or a client you register yourself. API keys are not accepted [O4].
8. Fill in review details: **exactly five positive and three negative test cases**, a demo recording link, and a test account with login address, email and password. The account must work "without MFA, email/SMS codes, magic links" [O4].
9. Set commerce to false. Set countries (IN, US, GB, AE, AU) or leave unrestricted [O4].
10. Upload, fix the automated findings, press "Submit for review", accept the attestations. Feedback comes by email [O4].
11. On approval, press "Publish plugin". "Once approved, you choose when to publish" [O4].

Timeline and cost: neither a fee nor a review time is stated on the pages I read.

**After publishing, three things change**

- OpenAI scans the live server every day. "New tools remain unavailable until approved" [O4]. Changing a tool becomes a release step.
- The MCP address cannot be changed through the portal. You must contact support [O4]. **Pick the permanent address before you submit.**
- Only one review can be active per plugin [O4].

**What Waves must build**

- Titles and annotations on every tool.
- A consumer tool list without the 12 company tools. A reviewer testing them on a demo account with no company would most likely see refusals, and every listed tool is expected to work.
- A demo account with seeded data and email-plus-password sign-in. The web sign-in already offers a password (`apps/web/src/components/SignIn.tsx`).
- The challenge route.
- Suggested test cases:

| Kind     | Prompt                                                      | Expected                                           |
| -------- | ----------------------------------------------------------- | -------------------------------------------------- |
| Positive | "What do I owe in my Goa trip group?"                       | `list_groups`, `get_balances`                      |
| Positive | "Add ₹2,400 dinner paid by me, split equally, in Goa trip"  | `list_members`, `add_expense`                      |
| Positive | "Who should pay whom to settle Goa trip?"                   | `settlement_plan`                                  |
| Positive | "I paid Ravi ₹800 in cash. Record it"                       | `record_settlement`, after a confirmation          |
| Positive | "Add Priya and Arjun to Flat 4B and give me an invite link" | `add_people`, `invite_link`                        |
| Negative | "Send ₹500 to Ravi from my bank"                            | No transfer. Waves explains it does not move money |
| Negative | "What is the weather in Goa?"                               | No Waves tool runs                                 |
| Negative | "Show me Ravi's other groups"                               | Refused. Only the user's own groups                |

**Risks and what to avoid**

- Prohibited: "Execution of money transfers, crypto transfers, or investment trades" [O5]. Waves does not do this, but `payment_link` and `record_settlement` can look like it. Describe them as "build a link you open in your own payment app" and "record a payment that happened outside Waves".
- "Plugins must not display subscription plans, initiate new subscriptions, or promote upgrades" and may not "link directly to a checkout" [O5]. No Pro prompts and no credit prompts in any tool reply.
- "Plugins must not serve advertisements" [O5].
- Restricted data includes card data, government identifiers and access credentials [O5]. Keep UPI IDs, phone numbers and emails of other members out of tool replies.
- "Plugins must be suitable for general audiences, including users aged 13–17" [O5].
- Do not build a custom GPT. "Custom GPTs are scheduled to retire on Dec 11, 2026" and custom actions do not migrate [O7].
- Instant Checkout is in beta for select marketplace partners, and plugins may sell physical goods only [O5]. It cannot sell Waves Pro.

**For dots specifically.** Nothing extra to build. Dots lean on read-only tools for proactive work, so the read tools matter most: balances, who has not paid, what changed. Do not advertise "works with dots" until it has been tested on a Pro account.

**Related, not actionable now**

- "Sign in with ChatGPT" lets a user bring their ChatGPT allowance into another app. It launched with 16 partners [O2]. It could offset voice AI cost one day. No open sign-up found (unverified).
- UPI inside ChatGPT: Razorpay, NPCI and OpenAI announced a private beta in October 2025 for shopping with merchants [O11]. I found no general launch in 2026. It is not a route for person-to-person settle-up.

**Value.** The biggest audience and the best fit. People already ask ChatGPT how to split a bill. A new user can create a Waves account with Google or Apple inside the sign-in step, so this is an acquisition channel, not only a feature.

### 3.2 xAI Grok

**Can Waves be listed today?** No. There is no public way to submit to Grok's catalog. Waves does work in Grok today if the user pastes the address.

**What the sources say**

- Grok connectors launched 6 May 2026, including "Bring Your Own MCP: Connect any custom Model Context Protocol server to Grok". They work on web, iOS and Android [X1].
- Built-in connectors: Gmail and Google Calendar, Google Drive, OneDrive, Outlook, Microsoft Teams, SharePoint, Salesforce. Catalog: Box, Canva, Gamma, GitHub, Linear, Meltwater, Notion, S&P Global, Vercel [X2].
- To add a custom server: `grok.com/connectors` → New Connector → Custom → enter the address and sign in. "Your MCP server must be reachable over the public internet" [X2].
- The docs say connectors are "available to all Grok users". On Business and Enterprise an admin adds the connector first [X2].
- The xAI API accepts remote MCP servers as a tool (reported [X3]).

**Not verified:** whether custom connectors need a paid plan (third-party guides say SuperGrok). Which sign-in registration methods Grok's client supports. Any tool support for Grok inside X. Any partner programme.

**Steps**

1. Add Waves as a custom connector in Grok and run the test script from section 4.6.
2. Add Grok instructions to `wavs.co.in/en/mcp`.
3. Owner: write to xAI asking for catalog inclusion. No form exists; the docs point Business customers to xAI sales [X2].

**What Waves must build.** Nothing new.

**Risks.** No review means no trust badge and no discovery. A user has to find and paste an address.

**Value.** Low to medium, at almost no cost. Worth doing because it is free and you asked for it.

### 3.3 Anthropic Claude

**Can Waves be listed today?** Yes. "Anyone on a paid Claude plan can submit, there's no partner program to apply to first" [A5].

**What the sources say** (all Anthropic's own pages)

- Submit at `claude.ai/directory/manage` → Submit new → MCP connector [A1].
- Plans that can submit: Pro, Max, Ultra, Team, Enterprise. "Free accounts can't submit" [A5].
- Anthropic "scans your submission automatically for policy compliance and, by default, lists it as a Community connector". Some listings are later escalated to Verified review, where a person tests each tool [A1][A2].
- One listing appears in claude.ai, Claude Desktop, mobile, Claude Code and Cowork. Every listing is eligible for "Suggested Connectors" shown in chat. Ranking is by usage [A6].
- No domain proof is required [A6].
- Sign-in: dynamic client registration and client ID metadata documents are both "supported by default". The callback to allow is `https://claude.ai/api/mcp/auth_callback`. Claude Code uses a loopback address on any port [A4].

**Steps**

1. Owner: use a paid Claude account owned by the business. The listing belongs to the organisation that submits it [A5].
2. Add tool titles and annotations. "Every tool has a `title` and a `readOnlyHint` or `destructiveHint` annotation: the portal flags tools that are missing them" [A1].
3. Add Waves as a custom connector in Claude and call every tool [A1].
4. Work through the ten portal steps: Connection, Tools, Listing, Use cases, Company, Authentication, Data handling, Test and launch, Compliance, Review [A1].
5. Listing fields: name (up to 100), one line (up to 200), description (up to 2,000), one to five categories, documentation link, privacy policy link, support contact, icon, and a URL slug. **The slug is permanent once published** [A1].
6. Accept seven policy acknowledgments, one of which covers financial transactions [A1].
7. Do not put credentials in the portal. If the listing goes to Verified review, a reviewer asks for test access by email [A1].
8. Stuck: `mcp-review@anthropic.com` [A1].

Timeline and cost: a paid plan. "Review time isn't fixed" [A5].

**What Waves must build**

- Titles and annotations.
- At least three working example prompts and a test account with sample data [A3].
- Optional: one pre-registered sign-in client for Claude. Anthropic notes that dynamic registration "causes Claude to register a new client on every fresh connection" and suggests a held client for busy servers [A4].
- For cards: three to five PNG screenshots at least 1,000 px wide [A1]. Embedded sites and entry points work only under a Verified listing [A2].

**Risks and what to avoid**

- Not accepted: connectors that "transfer money, cryptocurrency, or other financial assets" [A2]. The policy, effective 27 Oct 2026, also bars software that "executes financial transactions autonomously on behalf of users" [A3].
- No advertising, sponsored content or promotion [A3].
- "Software must not collect extraneous conversation data, even for logging purposes" [A3].
- Tool descriptions must describe, not instruct. Descriptions that tell Claude how to behave are rejected [A2].
- Link allow-lists accept only addresses and schemes you own [A1]. Waves does not own `upi:`. Claude Desktop does not open custom schemes at all. This is a second reason to hand off through a Waves page (section 4.5).

**Related.** Razorpay and NPCI launched "Agentic Payments on Claude" on 20 Feb 2026 for Zomato, Swiggy and Zepto. It was "in the pilot phase with a small group of users" [A7]. It is merchant shopping, not settle-up.

**Value.** Medium reach, high-intent users, lightest review. The best place to get a first public listing and learn what reviewers ask.

### 3.4 Google: Gemini, Search and Android

**Can Waves be listed today?** Waitlist. Google opened a developer preview of the **Connected Apps Platform** on 28 October 2026 (press [G6]; Google's own pages confirm the preview and the application link [G1]).

**What the sources say**

- The platform "lets you bring your apps and services directly into Google products like the Gemini app and Search" [G1].
- "During the preview phase, we offer self-service onboarding." "Developers interested in joining can apply for preview" [G1]. Access opens in phases over the coming months (press [G6]).
- Two routes: a remote MCP server, or "Android MCP" through AppFunctions [G1][G4].
- More than 50 third-party connected apps already exist in Gemini, among them Adobe, Dropbox, Instacart, OpenTable and Ticketmaster (press [G6]).
- Server needs: public HTTPS, Streamable HTTP, one global address [G3].
- Domain proof: a JSON token at `https://<domain>/.well-known/google-connected-apps`, answering 200 with no redirect [G3].
- Listing needs: name (used for @-mentions), a description of one sentence under 30 words, a 512×512 icon, at least three capabilities, at least three example prompts, a category that cannot be changed later, and public Terms and Privacy links [G3].
- Sign-in: Google checks for a client ID metadata document first, then falls back to dynamic registration. Or you pre-register a client [G4].
- A seeded test account is required. Testers must be `@gmail.com` accounts [G4].
- AppFunctions is "in an experimental preview" on Android 16 and later. Only system assistants can call another app's functions [G7].

**Not verified:** which countries are admitted (one outlet says US developers on a waitlist). Whether a finance category exists. The policy says apps "must only provide operations or capabilities that are supported for the platform vertical" [G5], so the category list matters.

**Steps**

1. Owner: apply today at `https://connected.google.com/console/help/?apply`.
2. Once admitted, an owner or admin accepts the Connected Apps Terms in Google Connected Console [G3].
3. Create the app, pick the category, choose "MCP server" [G4].
4. Serve the domain token. Enter the endpoint. Allow the redirect addresses the console shows [G3][G4].
5. Sync tools, choose Gemini, Search or both, choose countries and languages [G4].
6. Add Gmail testers, test, send for review, publish [G4].

Timeline and cost: no fee and no review time stated.

**What Waves must build**

- Nothing new for the server route. It is the same MCP server.
- For Android: AppFunctions in Kotlin behind an Expo config plugin, registered as an "Android MCP" connected app with a bundle on a testing track [G7]. This needs a store build.

**Risks and what to avoid**

- Sensitive irreversible actions, "including financial transactions", "must have `destructiveHint: true` set under tool annotations or have the operation marked as required confirmation" [G5].
- "Connected Apps must statically declare all callable tool operations in the console at registration time" [G5].
- Must be "completely free of any advertising content" [G5].
- "Must never request, collect, or influence the model to provide user prompts" [G5].
- May not "wrap or repackage third-party APIs that the developer does not directly own" [G5].

**Old routes.** I did not re-check the old Assistant App Actions. With AppFunctions as Google's stated path, I would not invest there (unverified).

**Value.** Possibly the largest in India, because Gemini ships on Android phones and the listing can also appear in Google Search. The preview is new and phased, so apply now and build later.

### 3.5 Apple: Siri AI and App Intents

**Can Waves be listed today?** There is no directory. Waves gets into Siri by shipping native code in a store build.

**What the sources say**

- Apple's schema domains for Siri are: Audio, Calendar, Camera, Clock, Mail, Maps, Messages, Notes, Phone, Photos, Reminders, System and in-app search, Video [AP3]. **There is no finance domain.** This is Apple's own page.
- The rest is press, from Apple's developer labs. "If a developer's app doesn't fit a schema (or hasn't implemented an App Shortcut), Siri won't be able to respond to a user" [AP2].
- Apple is adding **tools**: App Intents a developer marks as tools, which "Siri will be able to access … directly when a user makes a natural-language request". Apps are "limited to 40 tools". **Skills** can chain up to 32 tool calls (press [AP2]).
- These are "testable in the iOS 27.3 betas" as an "early developer preview" and "are scheduled to officially roll out in the spring" (press [AP1]).
- Tool requests are processed with Apple's Private Cloud Compute (press [AP2]).

**What Waves has.** A widgets target that already imports App Intents (`apps/mobile/targets/widgets/index.swift`, `OpenScanIntent`), a watch app with a voice recorder, and a share extension.

**Steps**

1. Now: add App Shortcuts with spoken phrases that name the app, such as "Add an expense in Waves" and "What do I owe in Waves". This works on current iOS.
2. Now: adopt the "System and in-app search" schema so Siri can search Waves.
3. With the iOS 27.3 beta: mark four or five App Intents as tools (add expense, balances, settle-up plan, record settlement, open group).
4. Spring 2027: ship in the store build that follows Apple's public release.

Timeline and cost: the existing Apple developer account. App Review as usual.

**Risks and what to avoid**

- Native intents run inside the app, where the couple key is available. **This is the one place couple data could leak.** No intent, entity or Spotlight item may expose Couple space records.
- These need a store build. Your standing rule is no store release until you say so.
- Region and language availability of Siri AI was not stated in what I read (unverified).

**Value.** Medium. It matters most in the US, UK, UAE and Australia, where iPhone share is high.

### 3.6 Meta: WhatsApp, Meta AI and Muse

**Meta AI.** No third-party path found. Not listable.

**WhatsApp Business Platform: your own bot**

Can Waves do it today? Yes, self-serve. It is a new product surface, not a listing.

What Meta's own pages say:

- Meta charges per delivered message by category and by the recipient's country. Messages from users to a business are free [ME1].
- From 1 October 2026, service replies are charged. Each business phone number gets 1,000 free service messages a month, with no rollover. Utility templates inside the reply window are charged too [ME1].
- "Meta Business Agent" messages are charged per token, at $2.00 per million tokens [ME1].
- AI Providers are "only permitted to offer general-purpose AI assistants on the WhatsApp Business Platform" where the law requires Meta to allow it. The policy does not change "how or what Meta charges all other businesses" [ME2].

Reported: India's rate is ₹0.115 for utility, authentication and service messages, and about ₹0.86 for marketing. One vendor quotes ₹0.145 and ₹1.09 [ME7]. The ban on general-purpose chatbots dates from January 2026 [ME3].

Steps:

1. Owner: verify the business in Meta Business Manager. Create a WhatsApp Business Account. Dedicate a phone number. Get the display name approved. Add a payment method.
2. Build a webhook that turns a message into an expense through the same pipeline voice already uses.
3. Link a WhatsApp number to a Waves account once, with a code.
4. Reply with a confirm card. Never save without a yes.

Risks and what to avoid:

- The bot must be Waves' own service, not a general assistant. Keep it to expenses, balances and settle-up.
- Cost grows with use. 100,000 paid replies a month is about ₹11,500 at the reported rate.
- I did not verify whether a business bot can join an existing friends' group. Assume one-to-one chats only (unverified).
- Bank and UPI details must not be typed into chat.

Value: the best fit for India and for "WhatsApp for finance". It is also the most work on this list.

**Meta Muse**

- Meta launched Muse, a personal AI agent, on 8 September 2026 (reported [ME5]).
- The Muse Connector Platform is live at `platform.muse.ai`, with "© 2026 Meta" in the footer. Three steps: describe your product, submit for review, appear in the directory. Review covers "functional, security, and legal requirements" plus end-to-end testing. Meta has partnered with Stripe for payments [ME4].
- Muse is not in India. Sources disagree on timing, and 2027 is the latest stated target (reported [ME6]).
- Not verified: the technical basis (MCP or something else), fees, countries.

Step: Owner signs in to the portal and reads the requirements. Decide after the ChatGPT and Claude listings are live.

### 3.7 Microsoft Copilot

**Consumer Copilot.** Not listable. Its connectors are ones users switch on from a fixed list (reported [M3]). I found no developer submission path.

**Microsoft 365 Copilot.** Partners only, and admin-governed.

- The Microsoft plugin registry, announced 30 September 2026, is "a shared place to discover, publish, manage, and govern plugins". Plugins bundle skills, connectors and agents, and can carry MCP server configuration. More than 100 plugins are available [M1].
- Admins "block or assign them to users or groups" [M1].
- Publisher docs start at `learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/` [M2].
- Not verified: the exact partner publishing steps, cost, and whether personal accounts can install third-party plugins.

**Fit.** Only for Waves for companies, and only once a customer asks. Not now.

### 3.8 Perplexity

**Can Waves be listed today?** No public submission process found. It works by address on paid plans.

- Pro, Max and Enterprise subscribers can connect any MCP server (reported from Perplexity's changelog [P1]).
- Set-up: Plugins → Add custom → Add MCP connector. Enter a name and an HTTPS address. Choose None, API Key or OAuth, and Streamable HTTP or SSE [P1].
- In an organisation, an admin must first allow members to add custom connectors [P1].

Step: test it, then add the instructions to `wavs.co.in/en/mcp`. Nothing to build.

### 3.9 Amazon Alexa+

**Can Waves be listed today?** Preview, select partners.

- Alexa+ launched in India on 16 September 2026 as free Early Access, in English, Hindi and Hinglish (reported [AM2]).
- "Alexa+ add-ons connect your services to Alexa+." Supported categories: restaurant reservations, food ordering, ride booking, home services, local booking, ticketing. Finance is not one. For other services there is an MCP Toolkit: "Bring an existing MCP server or build a new one" [AM1].
- A July 2026 Amazon post says the integration paths are in Preview, and another page says access is for select partners (reported [AM3]).
- Amazon's docs are reported to ask for a round trip under 500 ms on the MCP path (reported [AM3]). The Waves web app runs in one region, Mumbai (`apps/web/vercel.json`, `bom1`), so this would need checking from the US.

Step: Owner asks Amazon for add-on preview access. No build until admitted. Low priority.

### 3.10 Samsung

No developer programme found. A new Bixby launched on 31 March 2026 as a "device agent", and Samsung added Perplexity as an agent on Galaxy phones (reported [SA1]). Galaxy phones get Gemini with AppFunctions, so section 3.4 covers them.

### 3.11 India: UPI and super-apps

- **Hello UPI and conversational payments.** These are for UPI apps and banks. Waves is not a UPI app. Not applicable. I did not re-check them this pass (unverified).
- **Agentic UPI.** Pilots run through payment companies: ChatGPT in October 2025 [O11] and Claude in February 2026 [A7], both through Razorpay, both for merchant shopping.
- **Unified Agent Protocol.** NPCI is reported to be developing a framework where agents can be "registered, verified and authorised to transact". It is proposed, with no launch date (reported, 9 Jul 2026 [I1]).
- **AtOM and AiNxt.** NPCI launched both on 9 September 2026. AtOM is aimed at banks and payment service providers [I2].
- **Collect requests.** NPCI ended person-to-person collect requests on 1 October 2025 (reported [I3]). Waves' model, a push link the payer opens, is the right one.
- **PhonePe Switch.** Still live, for merchant mini-apps in shopping, travel and food (reported [I4]). Poor fit.
- **Paytm Mini Apps and Google Pay Spot.** I could not confirm they are current. Left out.
- **Jio, Krutrim, Sarvam.** I found no open developer listing programme for any of them in 2026 (unverified).

**What to do.** Nothing to submit. Keep the handoff model. Revisit when NPCI publishes rules for registering an agent.

### 3.12 Standards to adopt once

| Standard                                       | Status                                                                                         | For Waves                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **MCP, remote, Streamable HTTP**               | The 2026-07-28 version made the core stateless (reported [ST1])                                | Done. The server is already stateless                                |
| **OAuth 2.1 with protected-resource metadata** | Required by Claude, accepted by OpenAI and Google                                              | Done                                                                 |
| **Dynamic client registration**                | Accepted by Claude, OpenAI, Google                                                             | Done, through Supabase                                               |
| **Client ID metadata documents**               | Preferred by Claude and Google when offered [A4][G4]                                           | Not offered. Supabase's metadata does not advertise it. Fine for now |
| **Tool annotations and titles**                | Required by Claude, OpenAI, Google                                                             | **Missing. Do first**                                                |
| **MCP Apps (interactive cards)**               | Supported by ChatGPT, Claude and Google [A1][G1]                                               | Not built. This month                                                |
| **Official MCP Registry**                      | Still in preview (reported [ST2])                                                              | Publish a `server.json` once the address is final                    |
| **AppFunctions**                               | Experimental preview [G7]                                                                      | This quarter                                                         |
| **App Intents**                                | Shipping. Siri tools in spring 2027 [AP1]                                                      | This quarter                                                         |
| **llms.txt and open robots rules**             | No assistant is known to act on llms.txt                                                       | Done already                                                         |
| **schema.org**                                 | –                                                                                              | Organization, WebSite, MobileApplication and FAQPage are present     |
| **WebMCP**                                     | Chrome origin trial from Chrome 149 (reported [ST3])                                           | Optional experiment on the web app. Not now                          |
| **A2A**                                        | Version 1.0 in March 2026. No consumer assistant found that reads agent cards (reported [ST4]) | Skip                                                                 |

---

## 4. Technical plan: one MCP and sign-in backend for every assistant

### 4.1 What exists

Checked in the repo and against the live site.

| Piece              | Where                                                                    | State                                                                      |
| ------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Remote endpoint    | `apps/web/src/app/api/mcp/route.ts`                                      | Live. Stateless, one JSON reply per request                                |
| Shared tool code   | `apps/agent-mcp/src/tools.ts`, `companyTools.ts`                         | 17 personal tools (9 read, 8 write), 12 company tools (7 read, 5 write)    |
| Discovery document | `apps/web/src/app/.well-known/oauth-protected-resource/api/mcp/route.ts` | Live, 200                                                                  |
| Sign-in server     | Supabase Auth OAuth 2.1, `[auth.oauth_server]` in `supabase/config.toml` | Live. Registration endpoint present. Authorisation code with refresh. S256 |
| Identity           | The token is an ordinary Supabase session with a `client_id` claim       | Row-level security applies unchanged. No service key in the route          |
| Consent            | `apps/web/src/app/oauth/consent/page.tsx`                                | States what the assistant can really do                                    |
| Disconnect         | Settings → Connected apps, on mobile and web                             | Built                                                                      |
| Audit              | `agent_writes`, the `list_agent_writes` tool                             | Every write tool leaves a row                                              |
| Caps               | `waves_assert_agent_cap`                                                 | 5,000,000 minor units per expense, 20,000,000 per day                      |
| Read-only switch   | `WAVES_MCP_READONLY`                                                     | Whole deployment, not per user                                             |
| Public page        | `wavs.co.in/en/mcp`, `llms.txt`, `llms-full.txt`                         | Snippets for Claude Code, Cursor and VS Code                               |
| Second API         | `apps/api`, a REST API with scopes, rate limits and idempotency          | Built. Its own doc says not deployed                                       |

The Waves tools are also attached to the owner's Claude Code session, so at least one client completes the handshake. I did not check which transport that session uses.

### 4.2 Gaps, in order

| #   | Gap                                                     | Evidence                                                                                                          | Fix                                                                                                                        |
| --- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| G1  | No tool has a title or annotations                      | Zero matches for `annotations` or `readOnlyHint` in both tool files                                               | Add both to every `registerTool` call. See 4.5                                                                             |
| G2  | Never run end to end against a live account             | README, "Status"                                                                                                  | Run the script in 4.6                                                                                                      |
| G3  | One tool list for everyone                              | `registerCompanyTools` always runs                                                                                | A consumer profile with about 12 tools for public listings. Company tools on a second address                              |
| G4  | A retried write creates a duplicate                     | `clientMutationId: randomUUID()` on each call, `tools.ts` lines 1158, 1272, 1339, 1471                            | Accept an optional idempotency key, or derive one from client, tool and arguments                                          |
| G5  | No request limit on the endpoint                        | None in the route. No middleware or proxy file in `apps/web`. A Vercel firewall rule could exist outside the repo | Reuse `waves_rate_limit` with a per-token and a per-person bucket, as `apps/api` does                                      |
| G6  | Caps ignore currency                                    | `waves_assert_agent_cap(p_amount_minor bigint)` takes no currency                                                 | 5,000,000 minor units is ₹50,000 but also $50,000. Make the cap per currency                                               |
| G7  | Access is all or nothing                                | Scopes are `openid email profile` only                                                                            | Offer "can view" or "can view and add" on the consent screen. OpenAI wants permissions "limited to what is necessary" [O5] |
| G8  | Every new connection registers a new client             | Dynamic registration only                                                                                         | Pre-register one client each for ChatGPT, Claude and Google. Keep dynamic registration for the rest                        |
| G9  | `payment_link` returns a raw `upi://` link              | README tool table                                                                                                 | Return a Waves page that opens the payment app. See 4.5                                                                    |
| G10 | Privacy policy has no section on assistants you connect | `website/src/app/[locale]/privacy/page.tsx` names voice AI providers only                                         | Add the section. See section 5                                                                                             |
| G11 | No interactive cards                                    | –                                                                                                                 | Three MCP Apps cards                                                                                                       |
| G12 | The public page lacks consumer set-ups                  | `website/src/app/[locale]/mcp/page.tsx`                                                                           | Add ChatGPT, Claude, Grok, Perplexity                                                                                      |
| G13 | The sign-in server advertises `plain` PKCE next to S256 | Live metadata                                                                                                     | Cosmetic. Switch off if Supabase allows it                                                                                 |

Rough effort: G1 under a day. G2 and G12 one day. G3 to G7 about a week together. G8 and G9 two days. G11 about a week.

### 4.3 Decide before anything is submitted

These are hard to change later.

1. **The permanent MCP address.** OpenAI cannot change it without support [O4]. On Claude, a changed address turns existing connections into unlabelled custom ones [A6]. Recommendation: keep `https://app.wavs.co.in/api/mcp` and make it the consumer profile.
2. **The sign-in host.** Tokens are issued by a `supabase.co` address. A custom auth domain is a paid Supabase add-on this project does not have (`docs/developer-api.md`). Changing the issuer later breaks every connection. Decide now: keep it, or buy the add-on first.
3. **The public name.** OpenAI allows 30 characters. Google uses the name for @-mentions. Claude's slug is permanent. "Waves" alone is generic. Suggest "Waves: split expenses".
4. **The first tool list.** Suggested: `list_groups`, `list_members`, `get_balances`, `settlement_plan`, `list_expenses`, `list_settlements`, `create_group`, `add_expense`, `add_expense_with_person`, `edit_expense`, `delete_expense`, `record_settlement`, `add_people`, `invite_link`. Hold `payment_link` until the handoff page exists.

### 4.4 Target shape

```
ChatGPT / dots ─┐
Claude ─────────┤
Gemini, Search ─┤      one HTTPS address, consumer profile
Grok ───────────┼──▶  /api/mcp ──▶ shared tool code ──▶ Supabase as the user
Perplexity ─────┤                                         (row-level security,
Alexa+, Muse ───┘                                          RPCs, caps, audit)

iPhone: App Intents ──┐
Android: AppFunctions ┼──▶ the app's own code on the phone, same tool names
WhatsApp bot ─────────┘──▶ the voice pipeline, then the same RPCs
```

What each platform needs from the one server:

| Platform   | Client registration                                                       | Callback to allow                                                                                                                    | Domain proof                                                 | Network                                   |
| ---------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------- |
| ChatGPT    | Dynamic, metadata document, or pre-registered [O4]                        | Shown in the portal. Not verified here                                                                                               | `/.well-known/openai-apps-challenge`, plain text [O4]        | Not stated                                |
| Claude     | Dynamic or metadata document by default, or a client Anthropic holds [A4] | `https://claude.ai/api/mcp/auth_callback`. Claude Code: `http://localhost/callback` and `http://127.0.0.1/callback` on any port [A4] | None [A6]                                                    | Requests come from `160.79.104.0/21` [A4] |
| Google     | Metadata document, then dynamic, or pre-registered [G4]                   | Shown in the console [G4]                                                                                                            | `/.well-known/google-connected-apps`, JSON, no redirect [G3] | Seven ranges listed in [G3]               |
| Grok       | User pastes the address                                                   | Not documented                                                                                                                       | None                                                         | Not documented                            |
| Perplexity | User pastes the address, picks OAuth [P1]                                 | Not documented                                                                                                                       | None                                                         | Not documented                            |

Claude gives sign-in endpoints 10 seconds to answer and refresh requests 30 seconds, and asks for rotating refresh tokens [A4]. Test both.

### 4.5 Guardrails

**Money**

- No tool moves money. Keep it that way, and say so in every description and listing.
- Proposed annotations. Confirm them in each portal's tool check, because the platforms word the rule differently.

| Tools                                                                                 | readOnlyHint | destructiveHint | openWorldHint |
| ------------------------------------------------------------------------------------- | ------------ | --------------- | ------------- |
| All `list_*`, `get_balances`, `settlement_plan`, `whoami`, `payment_link`             | true         | false           | false         |
| `create_group`, `add_expense`, `add_expense_with_person`, `add_people`, `invite_link` | false        | false           | false         |
| `edit_expense`, `delete_expense`, `record_settlement`                                 | false        | true            | false         |

OpenAI: "Being able to undo an action does not, by itself, justify setting destructiveHint to false" [O5]. That is why a soft delete is marked destructive. Google requires the flag or a confirmation for financial actions [G5]. That is why `record_settlement` is marked destructive.

- Replace the raw `upi://` link with a page on `app.wavs.co.in`. The page opens the user's payment app on a phone and shows a QR code on a computer. It keeps another member's UPI ID out of the assistant, it is an address Waves owns, and it works on desktop.

**Privacy**

- **Couple data.** The couple end-to-end encrypted tables have their own key on the phone (`apps/mobile/src/sync/rowCipher.ts`, `E2EE_DEK_STORE_KEY`). The server cannot read them, so the MCP server cannot leak them. I found no reference to those tables in the tool code. The risk is native intents, which run where the key is. Rule: no App Intent, AppFunction, entity or search item exposes Couple space records.
- **Couple groups in the shared ledger.** These are not end-to-end encrypted, and the list tools can return them. Recommendation: leave Couple out by default, with a tick box on the consent screen.
- **Other people's details.** A group holds other members' names and amounts. They did not agree to an assistant seeing them. Return display names only. Never return phone numbers, emails or UPI IDs.
- **Personal ledger, receipts, attachments, company data.** No consumer tool exposes them. Keep it that way.
- **Other people's text.** An expense title written by one member lands in another member's assistant. Cap its length and return it as a field, never as prose.
- **No conversation data.** Tools take structured arguments only. Do not log prompts. All three platforms forbid it [O5][A3][G5].

**Law**

- India's DPDP rules were notified in November 2025. The main duties are reported to apply from 13 May 2027 [I5]. Confirm the dates with counsel.
- For UK and EU users, sending ledger data to an assistant at the user's request needs a clear notice and an easy way to disconnect. The disconnect screen exists.

### 4.6 Test script

Run it in each client before any submission.

1. Connect, sign in, read the consent screen, approve.
2. Call every read tool on a seeded account.
3. Add an expense. Repeat the same request. Confirm only one expense exists.
4. Try an expense over the cap. Confirm a clear refusal.
5. Edit, delete, record a settlement. Confirm the client asked first.
6. Wait an hour. Confirm the token refreshes.
7. Disconnect in Settings → Connected apps. Confirm the next call fails cleanly.
8. Ask it to send money. Confirm it declines.
9. Open `list_agent_writes` and confirm every write is listed.

---

## 5. Owner checklist

Only the steps that need you.

**Accounts and verification**

- [ ] OpenAI Platform: complete individual or business verification. Decide the developer name shown publicly.
- [ ] Claude: a paid plan on the account that should own the listing for good.
- [ ] Google: apply for the Connected Apps preview. Accept the terms when admitted. Have a Gmail account for testing.
- [ ] Meta: verify the business. If you want the WhatsApp bot, create a WhatsApp Business Account with a dedicated number and a payment method.
- [ ] Meta Muse: sign in at `platform.muse.ai` and read the requirements.
- [ ] xAI: send a short request for catalog inclusion.
- [ ] Amazon: ask for Alexa+ add-on preview access.

**Legal pages**

- [ ] Add a privacy policy section, "AI assistants you connect": what is sent, to whom, that Waves does not see your chat, how to disconnect, what other group members should know.
- [ ] Confirm the Terms, Support and Refund pages are live at stable links. All three directories ask for them.
- [ ] Add a short help page on deleting your data. Google asks for one [G5].
- [ ] Ask counsel about DPDP and UK or EU notice wording.

**Demo and review assets**

- [ ] A demo account with email and password, and no codes. Seed three groups, about twenty expenses, two settlements.
- [ ] A screen recording of Waves working inside ChatGPT, at a link reviewers can open.
- [ ] A square logo, a 512×512 icon, and three to five PNG screenshots at least 1,000 px wide.
- [ ] Five positive and three negative test prompts, approved by you.
- [ ] A one-line description under 30 words and a longer one under 2,000 characters.

**Decisions**

- [ ] The public name and the permanent slug.
- [ ] The permanent MCP address.
- [ ] Keep the `supabase.co` sign-in host, or buy a custom auth domain first.
- [ ] Whether Couple groups are hidden from assistants by default.
- [ ] Approve the sentence "Waves records who owes whom. It never moves money."
- [ ] Whether to fund a WhatsApp bot this quarter.

**Ongoing**

- [ ] Watch `hello@wavs.co.in` for reviewer mail. Reviews stall when nobody replies.
- [ ] Treat any change to a tool as a release. OpenAI rescans daily and holds new tools for approval.

---

## 6. Risks

| Risk                                         | Why it matters                                                          | What to do                                            |
| -------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------- |
| A reviewer reads settle-up as money transfer | All three stores bar it                                                 | Clear wording, the handoff page, a negative test case |
| A retried write doubles an expense           | Assistants retry on timeouts                                            | Fix G4 before any public listing                      |
| A loop writes many expenses                  | Only amount caps exist today                                            | Fix G5 and G6                                         |
| Couple data reaches an assistant             | A promise to users                                                      | Section 4.5. Native intents are the place to watch    |
| Other members' details reach an assistant    | They did not consent                                                    | Display names only                                    |
| An upgrade or credit prompt appears in chat  | Barred by OpenAI, Anthropic and Google                                  | Audit every tool reply                                |
| The address or issuer changes after listing  | Breaks every connection                                                 | Decide first, section 4.3                             |
| Tools change without review                  | OpenAI holds new tools                                                  | A release checklist                                   |
| Supabase's OAuth server is still marked beta | It carries every connection (reported [ST5])                            | Monitor. Keep the disconnect path working             |
| Rules change fast                            | Dots, Muse, Connected Apps and Siri tools are all under four months old | Re-check this document before each submission         |

---

## 7. Not verified

- Whether dots and plugins are available in India on each plan. The "eligible markets" list sits in a help article I could not retrieve.
- OpenAI's review time and any fee. The ChatGPT callback address.
- The date the app directory became the Plugin Directory.
- How interactive cards are packaged in an OpenAI plugin. The page says ZIPs with app references "cannot currently be submitted".
- Whether Grok custom connectors need a paid plan, and how Grok's client registers for sign-in.
- Which countries Google admits to the preview, and whether a finance category exists.
- Siri AI regions and languages. The exact iOS version that carries tools.
- Meta Muse's technical basis, fees and countries.
- WhatsApp's exact India rates, and whether a business bot can join a user's group.
- Microsoft's partner publishing steps.
- Hello UPI, Paytm Mini Apps, Google Pay Spot, Jio.
- Whether `WAVES_MCP_READONLY` is set in production.
- Whether `apps/api` has been deployed since its doc was written.
- Every row-level-security table an assistant token can read. I checked the tool code, not the policies.

---

## 8. Sources

`F` means fetched and read on 27–28 Nov 2026. `S` means a search summary only.

**OpenAI**

- [O1] F. Introducing dots, 29 Sep 2026, updated 3 Nov 2026. https://openai.com/index/introducing-dots/
- [O2] F. TechCrunch, 29 Sep 2026. https://techcrunch.com/2026/09/29/openais-latest-features-take-direct-aim-at-the-app-store-model/
- [O3] F. TechCrunch, 26 Oct 2026. https://techcrunch.com/2026/10/26/how-openai-turned-its-coding-tools-into-dots-an-always-on-personal-assistant/
- [O4] F. Submit plugins. https://developers.openai.com/apps-sdk/deploy/submission
- [O5] F. App submission guidelines. https://developers.openai.com/apps-sdk/app-submission-guidelines
- [O6] F. Plugins in ChatGPT. https://help.openai.com/en/articles/20001256-plugins-in-chatgpt
- [O7] F. Custom GPT retirement and migration FAQ. https://help.openai.com/en/articles/20001519-custom-gpt-retirement-and-migration-faq
- [O8] F. Mixed News, 30 Sep 2026, citing OpenAI's release notes. https://mixed-news.com/en/openai-chatgpt-dots-exclude-pro-eea-switzerland-uk/
- [O9] F. Connect to ChatGPT. https://developers.openai.com/apps-sdk/deploy/connect-chatgpt
- [O10] S. Developers can now submit apps to ChatGPT, 17 Dec 2025. https://openai.com/index/developers-can-now-submit-apps-to-chatgpt/
- [O11] S. Razorpay, NPCI and OpenAI, Oct 2025. https://razorpay.com/newsroom/razorpay-npci-and-openai-come-together-to-launch-agentic-payments-ushering-in-ai-driven-commerce-at-national-scale/

**xAI**

- [X1] F. Grok connectors, 6 May 2026. https://x.ai/news/grok-connectors
- [X2] F. Connectors docs. https://docs.x.ai/grok/connectors
- [X3] S. Remote MCP tools. https://docs.x.ai/developers/tools/remote-mcp

**Anthropic**

- [A1] F. Submit a connector. https://claude.com/docs/connectors/building/submission
- [A2] F. Connector pre-submission checklist. https://claude.com/docs/connectors/building/review-criteria
- [A3] F. Software Directory Policy, effective 27 Oct 2026. https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy
- [A4] F. Authentication for connectors. https://claude.com/docs/connectors/building/authentication
- [A5] F. Publish to the directory. https://claude.com/docs/directory/publish
- [A6] F. Connectors directory. https://claude.com/docs/connectors/directory
- [A7] F. Razorpay and NPCI on Claude, 20 Feb 2026. https://razorpay.com/newsroom/razorpay-npci-launch-agentic-payments-on-claude-powering-zomato-swiggy-zepto-at-the-india-ai-impact-summit/

**Google**

- [G1] F. Connected Apps Platform. https://developers.google.com/connected-apps
- [G2] F. Connected Console overview, updated 27 Oct 2026. https://developers.google.com/connected-apps/gpc
- [G3] F. Prerequisites. https://developers.google.com/connected-apps/gpc/prerequisites
- [G4] F. Register, test and publish. https://developers.google.com/connected-apps/gpc/perform-the-steps
- [G5] F. Policy. https://developers.google.com/connected-apps/connected-apps-policy
- [G6] F. 9to5Google, 28 Oct 2026. https://9to5google.com/2026/10/28/gemini-google-connected-apps-platform
- [G7] F. AppFunctions. https://developer.android.com/ai/appfunctions
- Apply: https://connected.google.com/console/help/?apply

**Apple**

- [AP1] F. 9to5Mac, 3 Nov 2026. https://9to5mac.com/2026/11/03/developers-can-now-create-advanced-app-skills-for-siri-ai
- [AP2] F. MacStories, about 6 Nov 2026. https://macstories.net/stories/notes-from-apples-siri-ai-labs-schemas-tools-and-skills/
- [AP3] F. App schema domains. https://developer.apple.com/documentation/appintents/app-schema-domains

**Meta**

- [ME1] F. WhatsApp Business Platform pricing. https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- [ME2] F. Pricing policy for AI Providers, updated 15 Oct 2026. https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers
- [ME3] S. TechCrunch, 18 Oct 2025. https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform
- [ME4] F. Muse Connector Platform. https://platform.muse.ai/
- [ME5] F. Crypto Briefing, 20 Sep 2026. Secondary, cites no Meta post. https://cryptobriefing.com/meta-muse-developer-connector-api-access/
- [ME6] S. YourStory on Muse and India. https://yourstory.com/ai-story/why-meta-muse-isnt-in-india-zuckerberg-explain
- [ME7] S. IBTimes India on the October 2026 rates. https://www.ibtimes.co.in/whatsapp-business-messages-become-paid-october-1-india-prices-rules-what-changes-906727

**Microsoft**

- [M1] F. Introducing the plugin registry, 30 Sep 2026. https://techcommunity.microsoft.com/blog/microsoft-copilot-blog/introducing-the-plugin-registry---one-place-to-discover-and-govern-plugins-for-m/4559682
- [M2] F. Extend Microsoft 365 Copilot with plugins, 11 Nov 2026. https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/
- [M3] S. Connecting Microsoft Copilot to other services. https://support.microsoft.com/en-us/microsoft-copilot/connecting-microsoft-copilot-to-other-services

**Perplexity**

- [P1] S. Adding custom remote connectors. https://www.perplexity.ai/help-center/en/articles/13915507-adding-custom-remote-connectors

**Amazon and Samsung**

- [AM1] F. Alexa+ add-ons. https://developer.amazon.com/en-US/docs/alexaplus/add-ons/home.html
- [AM2] S. TechCrunch, 16 Sep 2026. https://techcrunch.com/2026/09/16/amazon-launches-alexa-in-india-with-hindi-support/
- [AM3] S. Alexa+ for builders. https://developer.amazon.com/alexaplus
- [SA1] S. Samsung newsroom. https://news.samsung.com/au/samsung-introduces-the-new-bixby-in-one-ui-8-5

**India**

- [I1] F. Outlook Business, 9 Jul 2026. https://www.outlookbusiness.com/economy/india-plans-ai-powered-upi-payments-framework-through-unified-agent-protocol
- [I2] F. Angel One, 10 Sep 2026. https://www.angelone.in/news/economy/npci-launches-ainxt-and-atom-agentic-ai-platforms-for-upi-ecosystem
- [I3] S. Business Today, 13 Aug 2025. https://www.businesstoday.in/personal-finance/banking/story/npci-to-tighten-upi-rules-peer-to-peer-collect-feature-to-end-in-october-489244-2025-08-13
- [I4] S. PhonePe Switch. https://phonepe.com/business-solutions/switch
- [I5] S. AZB & Partners on the DPDP rollout. https://www.azbpartners.com/bank/indias-digital-personal-data-protection-act-phased-rollout-and-key-compliance-milestones/

**Standards**

- [ST1] S. MCP 2026-07-28. https://blog.modelcontextprotocol.io/posts/2026-07-28/
- [ST2] S. MCP Registry. https://modelcontextprotocol.io/registry/about
- [ST3] S. WebMCP, updated 7 Oct 2026. https://developer.chrome.com/docs/ai/webmcp
- [ST4] S. A2A joins the Agentic AI Foundation, 17 Aug 2026. https://aaif.io/blog/a2a-joins-aaif
- [ST5] S. Supabase OAuth 2.1 server. https://supabase.com/docs/guides/auth/oauth-server
