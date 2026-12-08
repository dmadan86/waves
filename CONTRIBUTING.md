# Contributing to Waves

Thanks for helping. Waves is a pnpm monorepo (Expo mobile app, Next.js web and admin, Supabase, `packages/core`, `packages/db`). By taking part you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md). Report security problems as described in [SECURITY.md](./SECURITY.md), not in public issues.

## Setup

You need Node 24+ (see `.nvmrc`) and pnpm 11 (`packageManager` in `package.json`; `corepack enable` picks it up).

```bash
pnpm install
pnpm test:core      # money engine, no services needed
pnpm test:app       # mobile app unit tests
pnpm test:web       # web app unit tests
pnpm typecheck
pnpm lint
```

Run the apps:

```bash
pnpm --filter @waves/mobile start      # Expo dev server (also: android, ios in the same package)
pnpm --filter @waves/web dev           # Next.js web app
pnpm --filter @waves/admin dev         # admin, port 3100
```

`packages/db` tests need a real Postgres (Docker): `pnpm db:pg:up` starts one on port 54330, then `cp .env.example packages/db/.env`, `pnpm db:migrate`, `pnpm test:db`.

## Good first contributions

Each is small, testable without any production access, and has its own folder:

- **Translations**: app strings live in `apps/mobile/src/i18n/`.
- **A bank-statement parser for a new bank**: `packages/core/src/statement/` (start at `profiles.ts`).
- **A settlement rail for a new country**: `packages/core/src/settlement/rails.ts`.
- **A receipt script** (a new language or numeral system): `packages/core/src/receipt/`.

Add a test next to your change. Money code is tested heavily; match the style of the neighbouring tests.

## Pull requests

- Keep them small and focused: one change per PR.
- Use conventional-style titles (`fix: ...`, `feat: ...`, `docs: ...`).
- CI must pass before review.
- Read the ADRs ([`waves-adr.md`](./waves-adr.md)) before changing money, sync or encryption behaviour. They are constraints.

## Licence

Waves is licensed under the [AGPL-3.0](./LICENSE). By submitting a contribution you agree it is licensed under the same terms.
