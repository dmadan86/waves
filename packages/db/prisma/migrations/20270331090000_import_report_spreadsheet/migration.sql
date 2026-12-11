-- A failed spreadsheet import (CSV or Excel from another money app, or the
-- person's own sheet) can be reported like a statement or a Money Manager file.
-- Additive: existing reports and the RPCs that cast p_source to this type are
-- unchanged; the new value is only ever written by the import-report function.
ALTER TYPE public.import_report_source ADD VALUE IF NOT EXISTS 'spreadsheet';
