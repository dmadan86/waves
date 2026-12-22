# Contributing to Waves

Thanks for helping. Waves is a pnpm monorepo (Expo mobile app, Next.js web and admin, Supabase, `packages/core`, `packages/db`). By taking part you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md). Report security problems as described in [SECURITY.md](./SECURITY.md), not in public issues.

## Setup

You need Node 24+ (see `.nvmrc`) and pnpm 11 (`packageManager` in `package.json`; `corepack enable` picks it up).

```bash
pnpm install
pnpm edge:build     # generated code the edge functions import
pnpm test:core      # money engine, no services needed
pnpm test:app       # mobile app unit tests
pnpm test:web       # web app unit tests
pnpm lint
```

That is enough for `packages/core` and most of the app logic. To run the apps, the
database tests or a phone build, follow
[Getting started](./docs/dev/getting-started.md). It lists the environment files,
the Windows notes and the common traps.
[Architecture](./docs/dev/architecture.md) shows how the parts fit together.

## Good first contributions

Each is small, testable without any production access, and has its own folder:

- **Translations**: app strings live in `apps/mobile/src/i18n/`.
- **A bank-statement parser for a new bank**: `packages/core/src/statement/` (start at `profiles.ts`).
- **A settlement rail for a new country**: `packages/core/src/settlement/rails.ts`.
- **A receipt script** (a new language or numeral system): `packages/core/src/receipt/`.

Add a test next to your change. Money code is tested heavily; match the style of the neighbouring tests.

## Pull requests

- Work on a branch and open a pull request. Nobody commits straight to `main`.
- Keep them small and focused: one change per PR.
- Use conventional-style titles (`fix: ...`, `feat: ...`, `docs: ...`).
- Run `pnpm format` and `pnpm lint` first. CI must pass before review.
- Fix merge conflicts first: CI does not start on a pull request that conflicts with `main`.
- Read the ADRs ([`waves-adr.md`](./waves-adr.md)) before changing money, sync or encryption behaviour. They are constraints.

## Licence

Waves is licensed under the [AGPL-3.0](./LICENSE). By submitting a contribution you agree it is licensed under the same terms.
