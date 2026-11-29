-- The App Store listing is live: replace the placeholder link. Versions are
-- left alone; they are bumped per release.
UPDATE public.app_releases
SET store_url = 'https://apps.apple.com/app/id6813446645'
WHERE platform = 'ios';
