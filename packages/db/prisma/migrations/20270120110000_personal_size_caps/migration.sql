-- PF-3 (docs/security/personal-family-2026-11-29.md): cap what a user can store in their own rows.
-- NOT VALID: existing rows are not re-checked, new writes are. Caps sit well above what the app writes.
ALTER TABLE public.personal_records
  ADD CONSTRAINT personal_records_data_size CHECK (pg_column_size(data) <= 262144) NOT VALID;

ALTER TABLE public.captures
  ADD CONSTRAINT captures_description_len CHECK (char_length(description) <= 500) NOT VALID,
  ADD CONSTRAINT captures_notes_len CHECK (char_length(notes) <= 5000) NOT VALID,
  ADD CONSTRAINT captures_raw_text_len CHECK (char_length(raw_text) <= 20000) NOT VALID,
  ADD CONSTRAINT captures_parsed_size CHECK (pg_column_size(parsed) <= 65536) NOT VALID;
