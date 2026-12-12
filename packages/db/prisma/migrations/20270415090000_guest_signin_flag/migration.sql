-- Console switch for "Continue as guest" on the sign-up page. Enabled: nothing changes until flipped.
INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('guest_signin', 'Show "Continue as guest" on the sign-up and welcome screens. Off hides it; invite-link guest joins stay.', true, 100, '{control,treatment}')
ON CONFLICT (key) DO NOTHING;
