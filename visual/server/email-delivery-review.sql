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
