-- Aggregate-only operational usage for the admin console. No row identifiers,
-- personal details, device identifiers, mailbox keys or encrypted content leave.
CREATE FUNCTION public.waves_admin_usage_sync(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
WITH args AS (
  SELECT LEAST(GREATEST(COALESCE(p_days,30),1),365) AS n,
         ((now() AT TIME ZONE 'UTC')::date - (LEAST(GREATEST(COALESCE(p_days,30),1),365)-1))::timestamp AT TIME ZONE 'UTC' AS since,
         COALESCE(p_include_test,false) AS incl
), days AS (
  SELECT d::date AS day FROM args, generate_series((now() AT TIME ZONE 'UTC')::date-(n-1),(now() AT TIME ZONE 'UTC')::date,interval '1 day') d
), profiles AS (
  SELECT p.id,p.created_at FROM public.profiles p,args
  WHERE args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=p.id)
), sessions AS (
  SELECT d.profile_id,lower(d.platform) platform,COALESCE(NULLIF(d.app_version,''),'unknown') version,d.last_seen_at
  FROM public.device_sessions d,args
  WHERE d.revoked_at IS NULL AND d.last_seen_at >= now()-interval '30 days'
    AND (args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=d.profile_id))
), groups_ AS (
  SELECT g.id,g.type,g.created_at FROM public.groups g,args WHERE g.deleted_at IS NULL
    AND (args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=g.created_by))
), mutations AS (
  SELECT m.applied_at,m.profile_id,m.group_id FROM public.sync_mutations m,args
  WHERE m.applied_at>=args.since AND (args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=m.profile_id))
), mail_devices AS (
  SELECT d.profile_id FROM public.e2ee_devices d,args
  WHERE d.replaced_at IS NULL AND (args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=d.profile_id))
), receipts AS (
  SELECT r.created_at FROM public.group_mailbox_receipts r,args
  WHERE r.created_at>=args.since AND (args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=r.sender_profile_id))
), mailbox AS (
  SELECT m.ciphertext FROM public.group_mailbox m,args
  WHERE args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=m.sender_profile_id)
)
SELECT jsonb_build_object(
 'users',jsonb_build_object(
  'total',(SELECT count(*) FROM profiles),
  'new_7d',(SELECT count(*) FROM profiles,args WHERE created_at>=now()-interval '7 days'),
  'new_30d',(SELECT count(*) FROM profiles,args WHERE created_at>=now()-interval '30 days'),
  'active_7d',(SELECT count(DISTINCT profile_id) FROM sessions WHERE last_seen_at>=now()-interval '7 days'),
  'active_30d',(SELECT count(DISTINCT profile_id) FROM sessions),
  'signups_daily',(SELECT COALESCE(jsonb_agg(jsonb_build_object('day',to_char(days.day,'YYYY-MM-DD'),'count',x.c) ORDER BY days.day),'[]') FROM days LEFT JOIN LATERAL (SELECT count(*) c FROM profiles p WHERE (p.created_at AT TIME ZONE 'UTC')::date=days.day) x ON true),
  'by_platform',(SELECT COALESCE(jsonb_agg(jsonb_build_object('value',value,'devices',devices,'people',people) ORDER BY devices DESC,value),'[]') FROM (SELECT platform value,count(*) devices,count(DISTINCT profile_id) people FROM sessions GROUP BY 1) q),
  'by_version',(SELECT COALESCE(jsonb_agg(jsonb_build_object('value',q.value,'devices',q.devices,'people',q.people,'below_minimum',q.below_minimum) ORDER BY q.devices DESC,q.value),'[]') FROM (SELECT s.version value,count(*) devices,count(DISTINCT s.profile_id) people,COALESCE(bool_or(CASE WHEN s.version ~ '^\d+(\.\d+)*$' AND a.minimum_version ~ '^\d+(\.\d+)*$' THEN (string_to_array(s.version,'.')::int[]||ARRAY[0,0,0,0])[1:4] < (string_to_array(a.minimum_version,'.')::int[]||ARRAY[0,0,0,0])[1:4] ELSE false END),false) below_minimum FROM sessions s LEFT JOIN public.app_releases a ON lower(a.platform)=s.platform GROUP BY s.version ORDER BY count(*) DESC,s.version LIMIT 15) q),
  'devices_per_user',(SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket',bucket,'people',people) ORDER BY ord),'[]') FROM (SELECT b.bucket,b.ord,count(*) people FROM (SELECT profile_id,CASE WHEN count(*)>=4 THEN '4+' ELSE count(*)::text END bucket FROM sessions GROUP BY profile_id) s JOIN (VALUES('1',1),('2',2),('3',3),('4+',4)) b(bucket,ord) ON b.bucket=s.bucket GROUP BY b.bucket,b.ord) q),
  'min_version',(SELECT COALESCE(jsonb_agg(jsonb_build_object('platform',a.platform,'latest',a.latest_version,'minimum',a.minimum_version,'active_people',COALESCE(x.people,0),'people_below_minimum',COALESCE(x.below,0)) ORDER BY a.platform),'[]') FROM public.app_releases a LEFT JOIN LATERAL (SELECT count(DISTINCT s.profile_id) people,count(DISTINCT s.profile_id) FILTER(WHERE s.version ~ '^\d+(\.\d+)*$' AND a.minimum_version ~ '^\d+(\.\d+)*$' AND (string_to_array(s.version,'.')::int[]||ARRAY[0,0,0,0])[1:4] < (string_to_array(a.minimum_version,'.')::int[]||ARRAY[0,0,0,0])[1:4]) below FROM sessions s WHERE s.platform=lower(a.platform)) x ON true)
 ),
 'spaces',jsonb_build_object(
  'created_daily',(SELECT COALESCE(jsonb_agg(jsonb_build_object('day',to_char(days.day,'YYYY-MM-DD'),'group',x.g,'family',x.f,'company',x.c) ORDER BY days.day),'[]') FROM days LEFT JOIN LATERAL (SELECT count(*) FILTER(WHERE type NOT IN ('home','couple','company')) g,count(*) FILTER(WHERE type IN ('home','couple')) f,count(*) FILTER(WHERE type='company') c FROM groups_ z WHERE (z.created_at AT TIME ZONE 'UTC')::date=days.day) x ON true),
  'created_total',(SELECT jsonb_build_object('group',count(*) FILTER(WHERE type NOT IN ('home','couple','company')),'family',count(*) FILTER(WHERE type IN ('home','couple')),'company',count(*) FILTER(WHERE type='company')) FROM groups_),
  'active_30d',(SELECT count(DISTINCT m.group_id) FROM mutations m WHERE m.group_id IS NOT NULL),
  'members_distribution',(SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket',bucket,'spaces',spaces) ORDER BY ord),'[]') FROM (SELECT b.bucket,b.ord,count(*) spaces FROM (SELECT g.id,CASE WHEN count(m.id)=0 THEN '0' WHEN count(m.id)=1 THEN '1' WHEN count(m.id)=2 THEN '2' WHEN count(m.id)<=5 THEN '3-5' WHEN count(m.id)<=10 THEN '6-10' ELSE '11+' END bucket FROM groups_ g CROSS JOIN args LEFT JOIN public.group_members m ON m.group_id=g.id AND m.left_at IS NULL AND m.removed_at IS NULL AND (args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=m.profile_id)) GROUP BY g.id) x JOIN (VALUES('1',1),('2',2),('3-5',3),('6-10',4),('11+',5)) b(bucket,ord) ON b.bucket=x.bucket GROUP BY b.bucket,b.ord) q)
 ),
 'sync',jsonb_build_object(
  'pushes_daily',(SELECT COALESCE(jsonb_agg(jsonb_build_object('day',to_char(days.day,'YYYY-MM-DD'),'pushes',x.n,'people',x.p) ORDER BY days.day),'[]') FROM days LEFT JOIN LATERAL (SELECT count(*) n,count(DISTINCT profile_id) p FROM mutations m WHERE (m.applied_at AT TIME ZONE 'UTC')::date=days.day) x ON true),
  'refusals',(SELECT COALESCE(jsonb_agg(jsonb_build_object('code',code,'count',n) ORDER BY n DESC,code),'[]') FROM (SELECT r.code,count(*) n FROM public.sync_refusals r,args WHERE r.created_at>=args.since AND (args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=r.profile_id)) GROUP BY r.code ORDER BY count(*) DESC,r.code LIMIT 15) q)
 ),
 'mailbox',jsonb_build_object(
  'devices_registered',(SELECT count(*) FROM mail_devices),
  'people_with_device',(SELECT count(DISTINCT profile_id) FROM mail_devices),
  'sent_daily',(SELECT COALESCE(jsonb_agg(jsonb_build_object('day',to_char(days.day,'YYYY-MM-DD'),'sent',x.n) ORDER BY days.day),'[]') FROM days LEFT JOIN LATERAL (SELECT count(*) n FROM receipts r WHERE (r.created_at AT TIME ZONE 'UTC')::date=days.day) x ON true),
  'sent',(SELECT count(*) FROM receipts),
  'pending',(SELECT count(*) FROM mailbox),
  'pending_bytes',(SELECT COALESCE(sum(octet_length(ciphertext)),0) FROM mailbox),
  'oldest_pending_days',(SELECT CASE WHEN min(m.created_at) IS NULL THEN NULL ELSE floor(extract(epoch FROM now()-min(m.created_at))/86400)::bigint END FROM public.group_mailbox m,args WHERE args.incl OR NOT EXISTS(SELECT 1 FROM public.test_accounts t WHERE t.user_id=m.sender_profile_id))
 )
);
$$;
REVOKE ALL ON FUNCTION public.waves_admin_usage_sync(integer,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_usage_sync(integer,boolean) TO service_role;
