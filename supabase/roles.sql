-- Runs once, when `supabase start` makes a new local database, before the API starts. The API will not serve anything
-- while a schema listed in config.toml is missing; the tables come later, from `pnpm db:migrate`.
CREATE SCHEMA IF NOT EXISTS business;
