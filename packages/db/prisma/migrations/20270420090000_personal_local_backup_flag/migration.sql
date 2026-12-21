-- NOT APPLIED. Written for review; the owner applies it, nothing here runs it.
-- Dark flag: when on, the Personal backup writes body version 2 (captures, tags, counts, digest).
-- Restore reads version 2 whatever this says. Off: the backup body is unchanged.
INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('personal_local_backup', 'Write backup body version 2 (adds captures and category tags, with counts and a digest). Restore always accepts it.', false, 0, '{control,treatment}')
ON CONFLICT (key) DO NOTHING;
