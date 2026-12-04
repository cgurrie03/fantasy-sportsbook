-- Bounded pools, different fantasy matchups and pregame cutoffs prevent
-- contradictory combinations and avoid a full Cartesian scan of player lines.
CREATE OR REPLACE FUNCTION boff_dev_internal.weekly_offer_options(p_board uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH book AS (
  SELECT d.payload,b.closes_at,b.market_week FROM public.dev_current_book d
  JOIN public.sportsbook_boards b ON b.id=d.board_id
  WHERE b.id=p_board AND b.status='published' AND b.opens_at<=now() AND b.closes_at>now()
   AND d.valid_until>now() AND d.last_error IS NULL
 ), matchup_deadlines AS (
  SELECT t.value->>'matchupId' AS matchup,min((p.value->>'kickoff')::timestamptz) AS kickoff
  FROM book CROSS JOIN LATERAL jsonb_array_elements(payload->'teams') t
  JOIN LATERAL jsonb_array_elements(payload->'players') p ON p.value->>'roster'=t.value->>'roster_id'
  WHERE p.value->>'kickoff' IS NOT NULL GROUP BY 1
 ), eligible AS MATERIALIZED (
  SELECT m.*,least(book.closes_at,coalesce((m.metadata->>'cutoff')::timestamptz,d.kickoff,(book.payload->>'firstGame')::timestamptz)) AS deadline,
   CASE WHEN odds>0 THEN 1+odds/100.0 ELSE 1+100.0/abs(odds) END AS decimal_price
  FROM book JOIN public.sportsbook_markets m ON m.board_id=p_board
  LEFT JOIN matchup_deadlines d ON d.matchup=m.matchup_key
  WHERE m.odds>=-1000 AND m.odds<>0 AND m.active AND m.market_state='open' AND m.suspension_reason IS NULL AND m.boost_pct=0
   AND m.matchup_key IS NOT NULL AND m.metadata->>'alternate' IS DISTINCT FROM 'true'
   AND (m.kind NOT IN ('player_h2h','player_milestone') OR
    (m.metadata->>'cutoff' IS NOT NULL AND m.metadata->>'live' IS DISTINCT FROM 'true'))
   AND coalesce((m.metadata->>'cutoff')::timestamptz,d.kickoff,(book.payload->>'firstGame')::timestamptz)>now()
 ), ranked AS (
  SELECT e.*,row_number() OVER(PARTITION BY kind,side,matchup_key ORDER BY abs(odds),id) AS pick_rank
  FROM eligible e WHERE kind IN ('moneyline','spread','match_total','player_h2h','player_milestone')
   AND odds BETWEEN -250 AND 500
 ), pool AS MATERIALIZED (
  SELECT * FROM ranked WHERE pick_rank=1
 ), themes AS (
  SELECT * FROM (VALUES
   (0,'favorites','Win & Keep It Close','A favorite to win and an underdog to cover in another matchup.',40,'moneyline','favorite','spread','underdog'),
   (1,'favorites','Scoreboard Surge','Two different fantasy matchups to clear their totals.',40,'match_total','over','match_total','over'),
   (2,'favorites','Cover & Cooldown','A favorite covers while another matchup stays under.',40,'spread','favorite','match_total','under'),
   (0,'underdogs','Double Upset','Two underdogs, two matchups, one boosted ticket.',60,'moneyline','underdog','moneyline','underdog'),
   (1,'underdogs','Chaos & Points','An underdog wins and another matchup goes over.',60,'moneyline','underdog','match_total','over'),
   (2,'underdogs','Dogs & Duels','A matchup underdog and a player duel underdog join forces.',60,'moneyline','underdog','player_h2h','underdog')
  ) t(rotation,slot,title,description,percent,first_kind,first_side,second_kind,second_side)
  WHERE rotation=(SELECT market_week%3 FROM book)
 ), pairs AS (
  SELECT t.slot,t.title,t.description,t.percent,a.id AS first_id,b.id AS second_id,
   least(a.deadline,b.deadline) AS deadline,a.decimal_price*b.decimal_price AS base,
   jsonb_build_array(
    jsonb_build_object('id',a.id,'label',a.label,'odds',a.odds,'subject',a.subject,'kind',a.kind,'matchup',a.matchup_key),
    jsonb_build_object('id',b.id,'label',b.label,'odds',b.odds,'subject',b.subject,'kind',b.kind,'matchup',b.matchup_key)) AS picks
  FROM themes t JOIN pool a ON a.kind=t.first_kind
   AND CASE t.first_side WHEN 'favorite' THEN CASE WHEN a.kind='spread' THEN a.line<0 ELSE a.odds<0 END
    WHEN 'underdog' THEN CASE WHEN a.kind='spread' THEN a.line>0 ELSE a.odds>0 END ELSE a.side=t.first_side END
  JOIN pool b ON b.kind=t.second_kind AND b.matchup_key<>a.matchup_key
   AND CASE t.second_side WHEN 'favorite' THEN CASE WHEN b.kind='spread' THEN b.line<0 ELSE b.odds<0 END
    WHEN 'underdog' THEN CASE WHEN b.kind='spread' THEN b.line>0 ELSE b.odds>0 END ELSE b.side=t.second_side END
  WHERE a.decimal_price*b.decimal_price BETWEEN 2.5 AND 25
   AND (t.first_kind<>t.second_kind OR a.id<b.id)
 ), selected AS (
  SELECT DISTINCT ON(slot) slot,title,description,deadline,picks,base,percent
  FROM pairs ORDER BY slot,abs(base-5),deadline DESC,first_id,second_id
 ), player_pairs AS (
  SELECT 'milestone'::text AS slot,
   CASE WHEN b.kind='moneyline' THEN 'Stars & Scoreboards' ELSE 'Double Digits Duo' END AS title,
   'Two selections across different matchups, with a 50% profit boost.'::text AS description,
   least(a.deadline,b.deadline) AS deadline,a.decimal_price*b.decimal_price AS base,50 AS percent,
   jsonb_build_array(
    jsonb_build_object('id',a.id,'label',a.label,'odds',a.odds,'subject',a.subject,'kind',a.kind,'matchup',a.matchup_key),
    jsonb_build_object('id',b.id,'label',b.label,'odds',b.odds,'subject',b.subject,'kind',b.kind,'matchup',b.matchup_key)) AS picks,
   a.id AS first_id,b.id AS second_id,b.kind='moneyline' AS main_line
  FROM pool a JOIN pool b ON b.matchup_key<>a.matchup_key AND
   (b.kind='moneyline' OR (b.kind='player_milestone' AND b.id>a.id))
  WHERE a.kind='player_milestone' AND a.side='over' AND a.line IN(10,15,20)
   AND a.odds>=-180 AND b.odds>=-180
   AND (b.kind<>'player_milestone' OR (b.side='over' AND b.line IN(10,15,20)))
   AND a.decimal_price*b.decimal_price BETWEEN 3 AND 15
 ), player_offer AS (
  SELECT slot,title,description,deadline,picks,base,percent FROM player_pairs
  ORDER BY main_line DESC,abs(base-5),deadline DESC,first_id,second_id LIMIT 1
 ), options AS (
  SELECT * FROM selected UNION ALL SELECT * FROM player_offer
  UNION ALL SELECT 'duels','Four Corners','Build your own four-player duel ticket across different fantasy matchups.',
   min(deadline),'[]'::jsonb,NULL::numeric,25 FROM eligible
   WHERE kind='player_h2h' AND metadata->>'live'='false' HAVING count(DISTINCT matchup_key)>=4
 )
 SELECT coalesce(jsonb_agg(to_jsonb(options) ORDER BY slot),'[]') FROM options
$$;

-- Development captures mail; Production records provider delivery receipts.
DO $install$ BEGIN
 IF to_regclass('sportsbook_private.communication_deliveries') IS NOT NULL THEN
  EXECUTE $production$CREATE OR REPLACE FUNCTION public.dev_owner_filtered_email_log(p_league uuid, p_member uuid DEFAULT NULL::uuid, p_status text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT sportsbook_private.is_platform_owner() THEN RAISE EXCEPTION 'Platform owner access required'; END IF;
 RETURN (
  WITH members AS MATERIALIZED (
   SELECT DISTINCT ON(m.user_id) m.user_id AS id,m.display_name AS name,u.email
   FROM boff_dev_internal.participant_links m JOIN auth.users u ON u.id=m.user_id
   WHERE m.league_id=p_league
   ORDER BY m.user_id,m.display_name
  ), logs AS (
   (SELECT 'event' AS source,c.event_key||':'||c.user_id AS id,c.kind,c.subject,u.email AS recipient,
    coalesce(delivery.status,'captured') AS status,coalesce(delivery.attempts,0) AS attempts,delivery.last_error AS error,coalesce(delivery.sent_at,c.created_at) AS time,c.kind<>'signin' AND c.html<>'' AS "hasPreview"
    FROM boff_dev_internal.notification_capture c LEFT JOIN auth.users u ON u.id=c.user_id LEFT JOIN sportsbook_private.communication_deliveries delivery ON (delivery.league_id,delivery.user_id,delivery.event_key)=(c.league_id,c.user_id,c.event_key)
    WHERE c.league_id=p_league AND (p_member IS NULL OR c.user_id=p_member)
     AND (p_status IS NULL OR p_status=coalesce(delivery.status,'captured'))
    ORDER BY c.created_at DESC,c.event_key LIMIT 50)
   UNION ALL
   (SELECT 'outbox',e.id::text,e.kind,c.payload->>'subject',e.recipient,e.status,e.attempts,CASE WHEN e.last_error='Production email notifications are disabled.' THEN 'Legacy email sender disabled. Current communications are logged separately.' ELSE e.last_error END,
    coalesce(e.sent_at,c.created_at,e.terminal_at,e.created_at),
    e.kind<>'signin' AND c.payload->>'html' IS NOT NULL
    FROM public.outbound_emails e LEFT JOIN sportsbook_private.development_mail_captures c ON c.email_id=e.id
    WHERE e.league_id=p_league
     AND NOT (e.kind='confirmation' AND e.status='skipped' AND e.last_error IN ('Production email notifications are disabled.','Legacy email sender disabled. Current communications are logged separately.') AND EXISTS(
      SELECT FROM boff_dev_internal.notification_capture current_email JOIN auth.users recipient ON recipient.id=current_email.user_id
      WHERE current_email.league_id=e.league_id AND current_email.event_key='confirmation:'||e.ticket_id::text
       AND lower(recipient.email)=lower(e.recipient)))
     AND (p_status IS NULL OR e.status=p_status)
     AND (p_member IS NULL OR EXISTS(SELECT FROM members m WHERE m.id=p_member AND (
      coalesce(e.staff_user_id::text,e.routine_context->>'user_id',m.id::text)=m.id::text
      AND (e.staff_user_id=m.id OR e.routine_context->>'user_id'=m.id::text OR lower(e.recipient)=lower(m.email))
     )))
    ORDER BY coalesce(e.sent_at,c.created_at,e.terminal_at,e.created_at) DESC,e.id LIMIT 50)
  ), recent AS (SELECT * FROM logs ORDER BY time DESC,id LIMIT 50)
  SELECT jsonb_build_object(
   'members',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id) FROM members),'[]'),
   'logs',coalesce((SELECT jsonb_agg(to_jsonb(recent) ORDER BY time DESC,id) FROM recent),'[]'))
 );
END $function$
;

$production$;
 ELSE
  EXECUTE $development$CREATE OR REPLACE FUNCTION public.dev_owner_filtered_email_log(p_league uuid, p_member uuid DEFAULT NULL::uuid, p_status text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT sportsbook_private.is_platform_owner() THEN RAISE EXCEPTION 'Platform owner access required'; END IF;
 RETURN (
  WITH members AS MATERIALIZED (
   SELECT DISTINCT ON(m.user_id) m.user_id AS id,m.display_name AS name,u.email
   FROM boff_dev_internal.participant_links m JOIN auth.users u ON u.id=m.user_id
   WHERE m.league_id=p_league
   ORDER BY m.user_id,m.display_name
  ), logs AS (
   (SELECT 'event' AS source,c.event_key||':'||c.user_id AS id,c.kind,c.subject,u.email AS recipient,
    'captured' AS status,0 AS attempts,NULL::text AS error,c.created_at AS time,c.kind<>'signin' AND c.html<>'' AS "hasPreview"
    FROM boff_dev_internal.notification_capture c LEFT JOIN auth.users u ON u.id=c.user_id
    WHERE c.league_id=p_league AND (p_member IS NULL OR c.user_id=p_member)
     AND (p_status IS NULL OR p_status='captured')
    ORDER BY c.created_at DESC,c.event_key LIMIT 50)
   UNION ALL
   (SELECT 'outbox',e.id::text,e.kind,c.payload->>'subject',e.recipient,e.status,e.attempts,CASE WHEN e.last_error='Production email notifications are disabled.' THEN 'Legacy email sender disabled. Current communications are logged separately.' ELSE e.last_error END,
    coalesce(e.sent_at,c.created_at,e.terminal_at,e.created_at),
    e.kind<>'signin' AND c.payload->>'html' IS NOT NULL
    FROM public.outbound_emails e LEFT JOIN sportsbook_private.development_mail_captures c ON c.email_id=e.id
    WHERE e.league_id=p_league
     AND NOT (e.kind='confirmation' AND e.status='skipped' AND e.last_error IN ('Production email notifications are disabled.','Legacy email sender disabled. Current communications are logged separately.') AND EXISTS(
      SELECT FROM boff_dev_internal.notification_capture current_email JOIN auth.users recipient ON recipient.id=current_email.user_id
      WHERE current_email.league_id=e.league_id AND current_email.event_key='confirmation:'||e.ticket_id::text
       AND lower(recipient.email)=lower(e.recipient)))
     AND (p_status IS NULL OR e.status=p_status)
     AND (p_member IS NULL OR EXISTS(SELECT FROM members m WHERE m.id=p_member AND (
      coalesce(e.staff_user_id::text,e.routine_context->>'user_id',m.id::text)=m.id::text
      AND (e.staff_user_id=m.id OR e.routine_context->>'user_id'=m.id::text OR lower(e.recipient)=lower(m.email))
     )))
    ORDER BY coalesce(e.sent_at,c.created_at,e.terminal_at,e.created_at) DESC,e.id LIMIT 50)
  ), recent AS (SELECT * FROM logs ORDER BY time DESC,id LIMIT 50)
  SELECT jsonb_build_object(
   'members',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name,id) FROM members),'[]'),
   'logs',coalesce((SELECT jsonb_agg(to_jsonb(recent) ORDER BY time DESC,id) FROM recent),'[]'))
 );
END $function$
;

$development$;
 END IF;
END $install$;
CREATE OR REPLACE FUNCTION public.dev_weekly_offer_changes(p_league uuid, p_version text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b public.sportsbook_boards;
DECLARE input_version text;
DECLARE offers jsonb := '[]';
DECLARE version text;
BEGIN
 IF auth.uid() IS NULL OR NOT sportsbook_private.is_member(p_league) THEN RAISE EXCEPTION 'League membership required'; END IF;
 SELECT sb.* INTO b FROM public.dev_current_book d
 JOIN public.sportsbook_boards sb ON sb.id=d.board_id
 WHERE d.league_id=p_league AND sb.status='published' AND sb.opens_at<=now()
  AND sb.closes_at>now() AND d.valid_until>now() AND d.last_error IS NULL;
 IF b.id IS NOT NULL THEN
  SELECT concat_ws(':',b.id,b.revision,b.content_version,d.source_hash,d.offer_schedule_hash)
  INTO input_version FROM public.dev_current_book d WHERE d.league_id=p_league AND d.board_id=b.id;
  IF input_version IS NOT NULL THEN
   SELECT coalesce(jsonb_agg(o.value || jsonb_build_object('claimed',c.user_id IS NOT NULL,'used',c.ticket_id IS NOT NULL,'percent',coalesce(c.percent,(o.value->>'percent')::numeric))
     ORDER BY o.position),'[]') INTO offers
   FROM jsonb_array_elements(boff_dev_internal.cached_weekly_offer_options(p_league,b.id,input_version))
    WITH ORDINALITY o(value,position)
   LEFT JOIN boff_dev_internal.weekly_offer_claims c
     ON (c.league_id,c.season,c.week,c.slot,c.user_id)=(p_league,b.nfl_season,b.market_week,o.value->>'slot',auth.uid());
  END IF;
 END IF;
 version:=md5(offers::text);
 RETURN CASE WHEN version=p_version THEN jsonb_build_object('version',version)
  ELSE jsonb_build_object('version',version,'offers',offers) END;
END $function$
;

CREATE OR REPLACE FUNCTION public.dev_weekly_offers(p_league uuid, p_claim text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b public.sportsbook_boards; options jsonb; promo jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT sportsbook_private.is_member(p_league) THEN RAISE EXCEPTION 'League membership required'; END IF;
 SELECT sb.* INTO b FROM public.dev_current_book d JOIN public.sportsbook_boards sb ON sb.id=d.board_id WHERE d.league_id=p_league;
 IF b.id IS NULL THEN RETURN '[]'; END IF;
 options:=boff_dev_internal.weekly_offer_options(b.id);
 IF p_claim IS NOT NULL THEN
  SELECT value INTO promo FROM jsonb_array_elements(options) WHERE value->>'slot'=p_claim AND p_claim='duels';
  IF promo IS NULL THEN RAISE EXCEPTION 'Offer unavailable'; END IF;
  INSERT INTO boff_dev_internal.weekly_offer_claims VALUES(p_league,b.nfl_season,b.market_week,p_claim,auth.uid(),NULL,(promo->>'percent')::numeric)
  ON CONFLICT DO NOTHING;
 END IF;
 RETURN COALESCE((SELECT jsonb_agg(value||jsonb_build_object('claimed',c.user_id IS NOT NULL,'used',c.ticket_id IS NOT NULL,'percent',coalesce(c.percent,(value->>'percent')::numeric)))
  FROM jsonb_array_elements(options) o
  LEFT JOIN boff_dev_internal.weekly_offer_claims c ON (c.league_id,c.season,c.week,c.slot,c.user_id)=(p_league,b.nfl_season,b.market_week,value->>'slot',auth.uid())),'[]');
END $function$
;

-- Preserve the retired queue fence; never enable a second sender.
DO $migration$ BEGIN
 IF to_regprocedure('sportsbook_private.suppress_production_notifications()') IS NOT NULL THEN
  EXECUTE $definition$CREATE OR REPLACE FUNCTION sportsbook_private.suppress_production_notifications()
  RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $body$
  BEGIN
   IF NEW.status='sending' THEN RETURN NULL; END IF;
   NEW.status:='skipped';NEW.lease_until:=NULL;
   NEW.last_error:='Legacy email sender disabled. Current communications are logged separately.';
   RETURN NEW;
  END $body$$definition$;
 END IF;
END $migration$;
UPDATE boff_dev_internal.weekly_offer_cache SET input_version='' WHERE input_version<>'';
NOTIFY pgrst,'reload schema';
