-- Dark flag for the local Personal store (slice P1). Off, 0% rollout: with it off the app reads and writes Personal exactly as before.
INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('personal_local_store', 'Keep a local copy of Personal records on the phone and compare it with the server (shadow mode, server stays the source of truth).', false, 0, '{control,treatment}')
ON CONFLICT (key) DO NOTHING;
