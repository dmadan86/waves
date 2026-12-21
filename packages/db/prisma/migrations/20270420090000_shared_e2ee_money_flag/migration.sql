-- NOT APPLIED. Do not apply to prod until the owner asks. Seeds the remote flag for Family E2EE money (slice F4), off.
INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('shared_e2ee_money', 'Family expenses, settlements and balances live in the end-to-end encrypted store on the phones.', false, 0, '{control,treatment}')
ON CONFLICT (key) DO NOTHING;
