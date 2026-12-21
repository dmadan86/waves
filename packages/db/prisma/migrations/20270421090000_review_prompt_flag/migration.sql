-- NOT APPLIED. Do not apply to prod until the owner asks. Seeds the remote flag for the one-time "Enjoying Waves?" review ask, off.
INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('review_prompt', 'After the second saved voice expense, ask once whether Waves is working well, then offer the store review.', false, 0, '{control,treatment}')
ON CONFLICT (key) DO NOTHING;
