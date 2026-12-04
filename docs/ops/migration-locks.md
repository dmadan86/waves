# Migration locks: CHECK constraints on big tables

Nothing to change in production. A note for future migrations.

The company stack (#2298, migrations 20270301 to 20270307) added CHECK constraints to `company_entries`,
`company_vendor_entries` and similar tables with plain `ADD CONSTRAINT ... CHECK (...)`. That takes an
`ACCESS EXCLUSIVE` lock and scans the whole table while holding it, so every read and write on the table waits
for the scan. On the tables as they were (small) this was fine.

For a table that is large, or hot, add the constraint in two steps:

```sql
ALTER TABLE public.some_table ADD CONSTRAINT some_check CHECK (...) NOT VALID;  -- brief lock, no scan
ALTER TABLE public.some_table VALIDATE CONSTRAINT some_check;                    -- scans, but only a SHARE UPDATE EXCLUSIVE lock
```

`NOT VALID` still enforces the rule on every new or changed row; `VALIDATE` then proves the old rows. The same
applies to a new `FOREIGN KEY` (`NOT VALID`, then `VALIDATE`) and to `SET NOT NULL` on a big table (add a
`CHECK (col IS NOT NULL) NOT VALID`, validate it, then `SET NOT NULL`, which no longer scans).

Also, when a migration rewrites rows (a backfill, or bumping `updated_seq` to re-send rows to sync clients as
20270308000100 does), keep it to the rows that need it, and batch it if there could be many.
