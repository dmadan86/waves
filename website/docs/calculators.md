# Calculators

The free calculators live at `/en/calculators`. Every page is built from the same parts, so a new one
needs copy, a sum and a screen, and no layout work. They are in English only for now.

| What                                                           | Where                                                                                   |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Name, title, description, heading, questions                   | `src/content/calculators.ts`, or `src/content/tools.ts` for pages under `/tools`        |
| Intro, method, limits, sources, worked examples, related tools | `src/content/calc-guides.ts`                                                            |
| The sum, its starting inputs and what is shared                | `src/lib/calc-results.ts` (guest stay: `guest-stay.ts`; CSV viewer: `splitwise-csv.ts`) |
| The screen                                                     | `src/components/calculators.tsx` or `src/components/tools.tsx`                          |
| Shared fields, result panel, sharing, reset and undo           | `src/components/calc-ui.tsx`                                                            |
| The drawing                                                    | `src/components/calc-art.tsx`                                                           |
| Page layout and JSON-LD                                        | `src/components/calc-page.tsx`                                                          |

## Add one

Say the new tool is `tools/taxi-split`.

1. `src/lib/calc-results.ts`: add its state type and an entry with `defaults` and `compute`, and list it
   in `calcTools`. `compute` takes the typed text and returns an `Outcome`. Return `nothing(label, why)`
   for input that has no answer. Mark a row with `part` only if it is a real part of one total. Leave
   private inputs, such as pay, out of `share`.
2. `src/content/tools.ts`: add the copy.

   ```ts
   {
     slug: 'tools/taxi-split',
     name: 'Taxi fare splitter',
     title: 'Taxi fare splitter: share a ride by distance | Waves',
     description: '…',
     h1: 'Taxi fare splitter',
     faq: [{ q: 'Who pays the base fare?', a: '…' }, common.data],
   },
   ```

3. `src/content/calc-guides.ts`: add the guide. Write examples with `ex(slug, title, body, inputs)`, which
   works out the figures with the code from step 1. Never type a result by hand.
4. `src/content/calculators.ts`: put the slug in one of `calculatorGroups`.
5. `src/components/calc-art.tsx`: add a drawing, 160 by 120, in the `--calc-*` colours.
6. `src/components/tools.tsx`: add the screen, `CalcLayout` with an `InputPanel` and a `ResultPanel`. Use
   `set` for typing and `replace` for anything that throws work away, so that it can be undone.
7. `src/app/[locale]/tools/[slug]/page.tsx`: add the screen to `TOOLS`. A page outside `/tools` needs its
   own `page.tsx` and a line in `src/lib/route-locales.ts`.

The index page, sitemap, `llms.txt`, metadata, breadcrumbs and links from the other pages follow from
the list.

## Check it

From `website/`:

```sh
node --import ./tests/alias.mjs --test tests/calculators.test.mjs
pnpm build && pnpm start
node --import ./tests/alias.mjs tests/calculators-html.mjs http://localhost:3000
```

The first fails if a calculator has no group, route, drawing, guide or worked example, or if a published
answer changed. The second reads the built pages without JavaScript and fails on a missing canonical,
sitemap entry, answer, example or link.

Nothing typed into a calculator may reach a server, a URL, storage, analytics or the page's metadata.
