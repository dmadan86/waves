-- Public feedback board, roadmap and changelog (website /feedback, /roadmap, /changelog).
--
-- Four tables, all RLS-on and service_role only, like every other table the website
-- reaches: nothing selects from them directly. Reads are the anon-callable
-- waves_feedback_* functions; writes are the authenticated waves_feedback_* functions,
-- which act only as public.waves_current_profile_id() (a bare guest session is refused); status changes and
-- the changelog are waves_admin_* functions, service_role only (the admin console).
--
-- Counts: vote_count / comment_count are kept by triggers on the child tables, so a
-- delete by an admin or a cascade keeps them right.
-- Abuse limits: title <= 120, body <= 4000, comment <= 2000 (CHECKs); 5 posts a day,
-- 10 comments an hour and 60 votes an hour per person (checked inside the functions,
-- which raise 'rate_limited'). Everything else is an exception with a short code
-- ('sign_in_required', 'invalid_input', 'not_found') the website maps to words.

CREATE TABLE public.feedback_posts (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id         uuid REFERENCES public.profiles (id) ON DELETE SET NULL ON UPDATE CASCADE,
  title             text NOT NULL,
  body              text NOT NULL DEFAULT '',
  category          text NOT NULL DEFAULT 'feature',
  status            text NOT NULL DEFAULT 'under_review',
  vote_count        integer NOT NULL DEFAULT 0,
  comment_count     integer NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feedback_posts_title_len CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  CONSTRAINT feedback_posts_body_len CHECK (char_length(body) <= 4000),
  CONSTRAINT feedback_posts_category_known CHECK (category = ANY (ARRAY['feature','improvement','bug','splitting','personal','voice','web','other'])),
  CONSTRAINT feedback_posts_status_known CHECK (status = ANY (ARRAY['under_review','planned','in_progress','shipped','closed']))
);
CREATE INDEX feedback_posts_created_at_idx ON public.feedback_posts (created_at DESC);
CREATE INDEX feedback_posts_status_status_changed_at_idx ON public.feedback_posts (status, status_changed_at DESC);
CREATE INDEX feedback_posts_author_id_created_at_idx ON public.feedback_posts (author_id, created_at DESC);

CREATE TABLE public.feedback_votes (
  post_id    uuid NOT NULL REFERENCES public.feedback_posts (id) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id    uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX feedback_votes_user_id_created_at_idx ON public.feedback_votes (user_id, created_at DESC);

CREATE TABLE public.feedback_comments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    uuid NOT NULL REFERENCES public.feedback_posts (id) ON DELETE CASCADE ON UPDATE CASCADE,
  author_id  uuid REFERENCES public.profiles (id) ON DELETE SET NULL ON UPDATE CASCADE,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feedback_comments_body_len CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000)
);
CREATE INDEX feedback_comments_post_id_created_at_idx ON public.feedback_comments (post_id, created_at);
CREATE INDEX feedback_comments_author_id_created_at_idx ON public.feedback_comments (author_id, created_at DESC);

CREATE TABLE public.changelog_entries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title        text NOT NULL,
  body         text NOT NULL DEFAULT '',
  published_at timestamptz NOT NULL DEFAULT now(),
  post_ids     uuid[] NOT NULL DEFAULT '{}',
  CONSTRAINT changelog_entries_title_len CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  CONSTRAINT changelog_entries_body_len CHECK (char_length(body) <= 20000)
);
CREATE INDEX changelog_entries_published_at_idx ON public.changelog_entries (published_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['feedback_posts','feedback_votes','feedback_comments','changelog_entries'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
    -- Every public table carries the view-only-assistant guard (see 20270118090000).
    EXECUTE format('CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard()', t);
  END LOOP;
END
$$;

-- Counts -------------------------------------------------------------------

CREATE FUNCTION public.waves_feedback_count_votes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.feedback_posts SET vote_count = vote_count + 1 WHERE id = NEW.post_id;
  ELSE
    UPDATE public.feedback_posts SET vote_count = greatest(vote_count - 1, 0) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.waves_feedback_count_votes() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER feedback_votes_count AFTER INSERT OR DELETE ON public.feedback_votes
  FOR EACH ROW EXECUTE FUNCTION public.waves_feedback_count_votes();

CREATE FUNCTION public.waves_feedback_count_comments() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.feedback_posts SET comment_count = comment_count + 1 WHERE id = NEW.post_id;
  ELSE
    UPDATE public.feedback_posts SET comment_count = greatest(comment_count - 1, 0) WHERE id = OLD.post_id;
  END IF;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.waves_feedback_count_comments() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER feedback_comments_count AFTER INSERT OR DELETE ON public.feedback_comments
  FOR EACH ROW EXECUTE FUNCTION public.waves_feedback_count_comments();

-- The signed-in caller, or an exception. A bare guest session does not count.
CREATE FUNCTION public.waves_feedback_caller() RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v uuid := public.waves_current_profile_id();
BEGIN
  IF v IS NULL OR COALESCE((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'is_anonymous')::boolean, false)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v) THEN
    RAISE EXCEPTION 'sign_in_required' USING ERRCODE = 'P0001';
  END IF;
  RETURN v;
END
$$;
REVOKE ALL ON FUNCTION public.waves_feedback_caller() FROM PUBLIC, anon, authenticated;

-- Reads (anon + authenticated) ---------------------------------------------

-- The card shape shared by the list, the roadmap and one post. `mine` is true for the
-- signed-in author. The author is shown by first name only.
CREATE FUNCTION public.waves_feedback_card(p public.feedback_posts, p_full boolean) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'body', CASE WHEN p_full THEN p.body ELSE left(p.body, 240) END,
    'category', p.category,
    'status', p.status,
    'vote_count', p.vote_count,
    'comment_count', p.comment_count,
    'created_at', p.created_at,
    'author', COALESCE(NULLIF(split_part(btrim(pr.display_name), ' ', 1), ''), 'Waves user'),
    'mine', p.author_id IS NOT NULL AND p.author_id = public.waves_current_profile_id())
  FROM (SELECT 1) one LEFT JOIN public.profiles pr ON pr.id = p.author_id;
$$;
REVOKE ALL ON FUNCTION public.waves_feedback_card(public.feedback_posts, boolean) FROM PUBLIC, anon, authenticated;

-- p_sort: top (votes), trending (votes decayed by age), new. Trending is
-- (votes + 1) / (hours old + 2)^1.5: a new post with a few votes beats an old one with more.
-- p_q is a plain substring match on title and body.
CREATE FUNCTION public.waves_feedback_list(
  p_sort text DEFAULT 'top',
  p_category text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_q text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_q text := NULLIF(btrim(left(COALESCE(p_q, ''), 100)), '');
  v_pat text;
  v_total integer;
  v_items jsonb;
BEGIN
  IF v_q IS NOT NULL THEN
    v_pat := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;
  SELECT count(*) INTO v_total FROM public.feedback_posts f
   WHERE (p_category IS NULL OR f.category = p_category)
     AND (p_status IS NULL OR f.status = p_status)
     AND (v_pat IS NULL OR f.title ILIKE v_pat OR f.body ILIKE v_pat);
  SELECT COALESCE(jsonb_agg(public.waves_feedback_card(x.post, false) ORDER BY x.rn), '[]'::jsonb) INTO v_items
    FROM (
      SELECT f AS post, row_number() OVER (ORDER BY
               CASE WHEN p_sort = 'trending'
                    THEN (f.vote_count + 1) / power(extract(epoch FROM now() - f.created_at) / 3600 + 2, 1.5) END DESC NULLS LAST,
               CASE WHEN p_sort NOT IN ('new', 'trending') THEN f.vote_count END DESC NULLS LAST,
               f.created_at DESC, f.id) AS rn
        FROM public.feedback_posts f
       WHERE (p_category IS NULL OR f.category = p_category)
         AND (p_status IS NULL OR f.status = p_status)
         AND (v_pat IS NULL OR f.title ILIKE v_pat OR f.body ILIKE v_pat)
       ORDER BY rn
       LIMIT least(greatest(COALESCE(p_limit, 20), 1), 50) OFFSET greatest(COALESCE(p_offset, 0), 0)
    ) x;
  RETURN jsonb_build_object('total', v_total, 'items', v_items);
END
$$;

CREATE FUNCTION public.waves_feedback_get(p_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_post public.feedback_posts;
BEGIN
  SELECT * INTO v_post FROM public.feedback_posts WHERE id = p_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'post', public.waves_feedback_card(v_post, true),
    'comments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', c.id, 'body', c.body, 'created_at', c.created_at,
               'author', COALESCE(NULLIF(split_part(btrim(pr.display_name), ' ', 1), ''), 'Waves user'),
               'mine', c.author_id IS NOT NULL AND c.author_id = public.waves_current_profile_id()) ORDER BY c.created_at)
        FROM (SELECT * FROM public.feedback_comments WHERE post_id = p_id ORDER BY created_at LIMIT 300) c
        LEFT JOIN public.profiles pr ON pr.id = c.author_id), '[]'::jsonb));
END
$$;

CREATE FUNCTION public.waves_feedback_roadmap() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'planned', COALESCE((SELECT jsonb_agg(public.waves_feedback_card(f, false) ORDER BY f.vote_count DESC, f.created_at)
      FROM public.feedback_posts f WHERE f.status = 'planned'), '[]'::jsonb),
    'in_progress', COALESCE((SELECT jsonb_agg(public.waves_feedback_card(f, false) ORDER BY f.vote_count DESC, f.created_at)
      FROM public.feedback_posts f WHERE f.status = 'in_progress'), '[]'::jsonb),
    'shipped', COALESCE((SELECT jsonb_agg(public.waves_feedback_card(s, false) ORDER BY s.status_changed_at DESC)
      FROM (SELECT * FROM public.feedback_posts WHERE status = 'shipped' ORDER BY status_changed_at DESC LIMIT 30) s), '[]'::jsonb));
$$;

CREATE FUNCTION public.waves_changelog_list(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.changelog_entries WHERE published_at <= now()),
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', e.id, 'title', e.title, 'body', e.body, 'published_at', e.published_at,
               'posts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title))
                                    FROM public.feedback_posts f WHERE f.id = ANY (e.post_ids)), '[]'::jsonb))
             ORDER BY e.published_at DESC)
        FROM (SELECT * FROM public.changelog_entries WHERE published_at <= now()
               ORDER BY published_at DESC
               LIMIT least(greatest(COALESCE(p_limit, 20), 1), 50) OFFSET greatest(COALESCE(p_offset, 0), 0)) e), '[]'::jsonb));
$$;

-- Writes (authenticated) ---------------------------------------------------

CREATE FUNCTION public.waves_feedback_create(p_title text, p_body text, p_category text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user uuid := public.waves_feedback_caller();
  v_id uuid;
BEGIN
  IF char_length(btrim(COALESCE(p_title, ''))) NOT BETWEEN 1 AND 120
     OR char_length(COALESCE(p_body, '')) > 4000
     OR p_category IS NULL OR p_category <> ALL (ARRAY['feature','improvement','bug','splitting','personal','voice','web','other']) THEN
    RAISE EXCEPTION 'invalid_input' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.feedback_posts WHERE author_id = v_user AND created_at > now() - interval '1 day') >= 5 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.feedback_posts (author_id, title, body, category)
  VALUES (v_user, btrim(p_title), btrim(COALESCE(p_body, '')), p_category)
  RETURNING id INTO v_id;
  -- Your own post starts with your vote, as on the boards this is modelled on.
  INSERT INTO public.feedback_votes (post_id, user_id) VALUES (v_id, v_user);
  RETURN v_id;
END
$$;

-- Toggle: a second call removes the vote. Returns the new state and count.
CREATE FUNCTION public.waves_feedback_vote(p_post_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user uuid := public.waves_feedback_caller();
  v_voted boolean;
  v_count integer;
BEGIN
  PERFORM 1 FROM public.feedback_posts WHERE id = p_post_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.feedback_votes WHERE user_id = v_user AND created_at > now() - interval '1 hour') >= 60 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;
  DELETE FROM public.feedback_votes WHERE post_id = p_post_id AND user_id = v_user;
  v_voted := NOT FOUND;
  IF v_voted THEN
    INSERT INTO public.feedback_votes (post_id, user_id) VALUES (p_post_id, v_user) ON CONFLICT DO NOTHING;
  END IF;
  SELECT vote_count INTO v_count FROM public.feedback_posts WHERE id = p_post_id;
  RETURN jsonb_build_object('voted', v_voted, 'vote_count', v_count);
END
$$;

-- Which of these posts the caller has voted for. Empty for a signed-out caller.
CREATE FUNCTION public.waves_feedback_my_votes(p_post_ids uuid[]) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(array_agg(post_id), '{}')
    FROM public.feedback_votes
   WHERE user_id = public.waves_current_profile_id() AND post_id = ANY (p_post_ids[1:100]);
$$;

CREATE FUNCTION public.waves_feedback_comment(p_post_id uuid, p_body text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user uuid := public.waves_feedback_caller();
  v_id uuid;
BEGIN
  IF char_length(btrim(COALESCE(p_body, ''))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'invalid_input' USING ERRCODE = 'P0001';
  END IF;
  PERFORM 1 FROM public.feedback_posts WHERE id = p_post_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0001'; END IF;
  IF (SELECT count(*) FROM public.feedback_comments WHERE author_id = v_user AND created_at > now() - interval '1 hour') >= 10 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.feedback_comments (post_id, author_id, body) VALUES (p_post_id, v_user, btrim(p_body))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$$;

-- Own post or comment only. A post that already has votes from other people stays
-- (an admin can still remove it), so a popular request cannot be pulled out from under them.
CREATE FUNCTION public.waves_feedback_delete_post(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user uuid := public.waves_feedback_caller();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.feedback_posts WHERE id = p_id AND author_id = v_user) THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM public.feedback_votes WHERE post_id = p_id AND user_id <> v_user) THEN
    RAISE EXCEPTION 'has_votes' USING ERRCODE = 'P0001';
  END IF;
  DELETE FROM public.feedback_posts WHERE id = p_id AND author_id = v_user;
  RETURN FOUND;
END
$$;

CREATE FUNCTION public.waves_feedback_delete_comment(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user uuid := public.waves_feedback_caller();
BEGIN
  DELETE FROM public.feedback_comments WHERE id = p_id AND author_id = v_user;
  RETURN FOUND;
END
$$;

-- Admin (service_role only) -------------------------------------------------

CREATE FUNCTION public.waves_admin_feedback_set_status(p_id uuid, p_status text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_status IS NULL OR p_status <> ALL (ARRAY['under_review','planned','in_progress','shipped','closed']) THEN
    RAISE EXCEPTION 'invalid_input' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.feedback_posts
     SET status = p_status,
         status_changed_at = CASE WHEN status = p_status THEN status_changed_at ELSE now() END
   WHERE id = p_id;
  RETURN FOUND;
END
$$;

CREATE FUNCTION public.waves_admin_feedback_delete(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  DELETE FROM public.feedback_posts WHERE id = p_id;
  RETURN FOUND;
END
$$;

CREATE FUNCTION public.waves_admin_feedback_delete_comment(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  DELETE FROM public.feedback_comments WHERE id = p_id;
  RETURN FOUND;
END
$$;

-- Create (p_id NULL) or replace one changelog entry. p_published_at NULL means now.
CREATE FUNCTION public.waves_admin_changelog_put(p_id uuid, p_title text, p_body text, p_published_at timestamptz, p_post_ids uuid[]) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_id IS NULL THEN
    INSERT INTO public.changelog_entries (title, body, published_at, post_ids)
    VALUES (btrim(p_title), COALESCE(p_body, ''), COALESCE(p_published_at, now()), COALESCE(p_post_ids, '{}'))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.changelog_entries
       SET title = btrim(p_title), body = COALESCE(p_body, ''),
           published_at = COALESCE(p_published_at, published_at), post_ids = COALESCE(p_post_ids, '{}')
     WHERE id = p_id
    RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END
$$;

CREATE FUNCTION public.waves_admin_changelog_delete(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  DELETE FROM public.changelog_entries WHERE id = p_id;
  RETURN FOUND;
END
$$;

-- Grants. The house pattern is FROM PUBLIC, anon, authenticated (anon-surface.test.ts).
-- Admin reads (the admin app only reads through waves_admin_* functions): newest posts of any status, all changelog entries.
CREATE FUNCTION public.waves_admin_feedback_list(p_limit integer DEFAULT 50) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$ SELECT public.waves_feedback_list('new', NULL, NULL, NULL, p_limit, 0) $$;
CREATE FUNCTION public.waves_admin_changelog_list(p_limit integer DEFAULT 50) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$ SELECT public.waves_changelog_list(p_limit, 0) $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'waves_feedback_list(text, text, text, text, integer, integer)',
    'waves_feedback_get(uuid)', 'waves_feedback_roadmap()', 'waves_changelog_list(integer, integer)',
    'waves_feedback_create(text, text, text)', 'waves_feedback_vote(uuid)', 'waves_feedback_my_votes(uuid[])',
    'waves_feedback_comment(uuid, text)', 'waves_feedback_delete_post(uuid)', 'waves_feedback_delete_comment(uuid)',
    'waves_admin_feedback_set_status(uuid, text)', 'waves_admin_feedback_delete(uuid)',
    'waves_admin_feedback_delete_comment(uuid)',
    'waves_admin_changelog_put(uuid, text, text, timestamptz, uuid[])', 'waves_admin_changelog_delete(uuid)',
    'waves_admin_feedback_list(integer)', 'waves_admin_changelog_list(integer)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'waves_feedback_list(text, text, text, text, integer, integer)',
    'waves_feedback_get(uuid)', 'waves_feedback_roadmap()', 'waves_changelog_list(integer, integer)',
    'waves_feedback_my_votes(uuid[])'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY[
    'waves_feedback_create(text, text, text)', 'waves_feedback_vote(uuid)', 'waves_feedback_comment(uuid, text)',
    'waves_feedback_delete_post(uuid)', 'waves_feedback_delete_comment(uuid)'
  ] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END
$$;
