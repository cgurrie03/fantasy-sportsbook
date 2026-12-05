-- Incremental market support. Existing accepted tickets keep their original terms.
DO $$ BEGIN
 IF public.application_environment_identity()->>'project_ref' NOT IN('bmvjcdgxwxqalaohpsnw','whlcnlacueweaqpsupqs') THEN RAISE EXCEPTION 'Known hosted environment required';END IF;
END $$;
CREATE OR REPLACE FUNCTION sportsbook_private.matchup_window_conflict(a jsonb,b jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE left_ids text[];right_ids text[];other jsonb;
BEGIN
 IF a->>'kind'<>'matchup_window' AND b->>'kind'<>'matchup_window' THEN RETURN false;END IF;
 other:=CASE WHEN a->>'kind'='matchup_window' THEN b ELSE a END;
 IF other->>'kind' LIKE 'weekly_%' THEN RETURN true;END IF;
 IF NOT(coalesce(a->>'home_team_id','')<>'' AND a->>'home_team_id'=b->>'home_team_id' AND a->>'away_team_id'=b->>'away_team_id') THEN RETURN false;END IF;
 IF other->>'kind' NOT IN('matchup_window','position_group','player_points','player_milestone','player_h2h') THEN RETURN true;END IF;
 SELECT array_agg(DISTINCT id) FILTER(WHERE id IS NOT NULL) INTO left_ids FROM (
  SELECT jsonb_array_elements_text(coalesce(a->'metadata'->'home_player_ids','[]')) id
  UNION ALL SELECT jsonb_array_elements_text(coalesce(a->'metadata'->'away_player_ids','[]'))
  UNION ALL SELECT a->'metadata'->>'player_id' UNION ALL SELECT a->'metadata'->>'opponent_player_id'
 ) ids;
 SELECT array_agg(DISTINCT id) FILTER(WHERE id IS NOT NULL) INTO right_ids FROM (
  SELECT jsonb_array_elements_text(coalesce(b->'metadata'->'home_player_ids','[]')) id
  UNION ALL SELECT jsonb_array_elements_text(coalesce(b->'metadata'->'away_player_ids','[]'))
  UNION ALL SELECT b->'metadata'->>'player_id' UNION ALL SELECT b->'metadata'->>'opponent_player_id'
 ) ids;
 RETURN coalesce(cardinality(left_ids),0)=0 OR coalesce(cardinality(right_ids),0)=0 OR left_ids&&right_ids;
END $$;
REVOKE ALL ON FUNCTION sportsbook_private.matchup_window_conflict(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION boff_dev_internal.matchup_window_close_reason(payload jsonb,q jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE meta jsonb:=q->'metadata';side text;ids jsonb;expected integer;found integer;finished boolean;total numeric;home_final boolean;away_final boolean;home_score numeric;away_score numeric;roster text;
BEGIN
 IF q->>'kind' IS DISTINCT FROM 'matchup_window' THEN RETURN NULL;END IF;
 IF meta->>'window_scope' NOT IN('day','kickoff') OR meta->>'window_key' IS NULL THEN RETURN 'Window Definition Unavailable';END IF;
 FOREACH side IN ARRAY ARRAY['home','away'] LOOP
  ids:=meta->(side||'_player_ids');
  IF jsonb_typeof(ids) IS DISTINCT FROM 'array' OR jsonb_array_length(ids)=0 THEN RETURN 'Window Players Unavailable';END IF;
  expected:=jsonb_array_length(ids);
  IF expected<>(SELECT count(DISTINCT id) FROM jsonb_array_elements_text(ids) id) THEN RETURN 'Window Players Unavailable';END IF;
  SELECT t->>'roster_id' INTO roster FROM jsonb_array_elements(payload->'teams') t
   WHERE t->>'id'=q->>(side||'_team_id') AND t->>'clockVerified'='true';
  IF roster IS NULL THEN RETURN 'Game State Unavailable';END IF;
  SELECT count(*),bool_and(p->>'gameState'='post'),sum((p->>'current')::numeric)
  INTO found,finished,total FROM jsonb_array_elements(payload->'players') p
   WHERE p->>'id' IN(SELECT jsonb_array_elements_text(ids)) AND p->>'roster'=roster
    AND (p->>'lineupIndex')::integer>=0 AND p->>'clockVerified'='true' AND p->>'gameState' IN('pre','in','post')
    AND jsonb_typeof(p->'current')='number' AND p->>'kickoff' IS NOT NULL
    AND CASE WHEN meta->>'window_scope'='day' THEN
     to_char((p->>'kickoff')::timestamptz AT TIME ZONE 'America/New_York','YYYY-MM-DD')=substr(meta->>'window_key',5)
     ELSE (p->>'kickoff')::timestamptz=substr(meta->>'window_key',9)::timestamptz END;
  IF found<>expected THEN RETURN 'Window Players Or Game State Changed';END IF;
  IF side='home' THEN home_final:=finished;home_score:=total;ELSE away_final:=finished;away_score:=total;END IF;
 END LOOP;
 IF home_final AND away_final THEN RETURN 'Window Finished';END IF;
 IF home_final AND away_score>home_score OR away_final AND home_score>away_score THEN RETURN 'Window Outcome Decided';END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION boff_dev_internal.matchup_window_close_reason(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $migration$
DECLARE body text;updated text;definition text;
BEGIN
 SELECT pg_get_constraintdef(oid) INTO STRICT definition FROM pg_constraint
  WHERE conrelid='public.sportsbook_markets'::regclass AND conname='sportsbook_markets_kind_check';
 IF strpos(definition,'''matchup_window''')=0 THEN
  updated:=replace(definition,'''position_group''::text','''position_group''::text, ''matchup_window''::text');
  IF updated=definition THEN RAISE EXCEPTION 'Market kind constraint changed';END IF;
  ALTER TABLE public.sportsbook_markets DROP CONSTRAINT sportsbook_markets_kind_check;
  EXECUTE 'ALTER TABLE public.sportsbook_markets ADD CONSTRAINT sportsbook_markets_kind_check '||updated;
 END IF;
 body:=pg_get_functiondef('public.publish_dev_book(uuid,jsonb)'::regprocedure);
 IF strpos(body,'''matchup_window''')=0 THEN
  updated:=replace(body,'''position_group''','''position_group'',''matchup_window''');
  IF updated=body THEN RAISE EXCEPTION 'Publisher kind list changed';END IF;
  EXECUTE updated;
 END IF;
 body:=pg_get_functiondef('public.sportsbook_special_conflict(public.sportsbook_markets,public.sportsbook_markets)'::regprocedure);
 IF strpos(body,'matchup_window_conflict')=0 THEN
  updated:=regexp_replace(body,'begin',E'begin\n if a.kind=''matchup_window'' or b.kind=''matchup_window'' then return sportsbook_private.matchup_window_conflict(to_jsonb(a),to_jsonb(b));end if;','i');
  IF updated=body THEN RAISE EXCEPTION 'Conflict guard changed';END IF;EXECUTE updated;
 END IF;
 body:=pg_get_functiondef('sportsbook_private.validate_extra_leg()'::regprocedure);
 IF strpos(body,'matchup_window_conflict')=0 THEN
  updated:=regexp_replace(body,'begin',$branch$begin
 if exists(select from public.ticket_legs l where l.ticket_id=new.ticket_id
  and sportsbook_private.matchup_window_conflict(new.settlement_context,l.settlement_context)) then
  raise exception 'These selections share scoring players or overlap a matchup market. Use separate tickets.';
 end if;
 if k='matchup_window' then
  cutoff:=(new.settlement_context->'metadata'->>'cutoff_at')::timestamptz;
  if cutoff is null or cutoff<=clock_timestamp() then raise exception 'This game window is closed or awaiting verified data.';end if;
  if new.settlement_context->'metadata'->>'window_key' is null then raise exception 'Accepted window definition required';end if;
  if coalesce(new.settlement_context->>'side','') not in('home','away')
   or jsonb_typeof(new.settlement_context->'metadata'->'home_player_ids') is distinct from 'array'
   or jsonb_typeof(new.settlement_context->'metadata'->'away_player_ids') is distinct from 'array'
   then raise exception 'Both window player sets and a valid side are required';end if;
  if jsonb_array_length(new.settlement_context->'metadata'->'home_player_ids')=0
   or jsonb_array_length(new.settlement_context->'metadata'->'away_player_ids')=0 then raise exception 'Both window player sets are required';end if;
  new.market_type:='Game Window';return new;
 end if;
$branch$,'i');
  -- Windows were checked using their actual player sets above, not the broad group guard.
  updated:=replace(updated,'and (k in (''position_group''','and l.settlement_context->>''kind''<>''matchup_window'' and (k in (''position_group''');
  EXECUTE updated;
 END IF;
 body:=pg_get_functiondef('boff_dev_internal.weekly_quote_close_reason(jsonb,jsonb)'::regprocedure);
 IF strpos(body,'matchup_window_close_reason')=0 THEN
  EXECUTE regexp_replace(body,'BEGIN',E'BEGIN\n IF q->>''kind''=''matchup_window'' THEN RETURN boff_dev_internal.matchup_window_close_reason(payload,q);END IF;','i');
 END IF;
 body:=pg_get_functiondef('boff_dev_internal.email_open_leg_result(uuid,integer,integer,jsonb)'::regprocedure);
 IF strpos(body,'''matchup_window''')=0 THEN
  updated:=replace(body,'kind=''position_group''','kind IN (''position_group'',''matchup_window'')');
  IF updated=body THEN RAISE EXCEPTION 'Open email group result changed';END IF;EXECUTE updated;
 END IF;
 -- Full-matchup scores must not stand in for the points scored in this window.
 body:=pg_get_functiondef('boff_dev_internal.email_matchup_context(uuid,integer,integer,jsonb,boolean)'::regprocedure);
 IF strpos(body,'''matchup_window''')=0 THEN
  updated:=regexp_replace(body,'BEGIN',E'BEGIN\n IF p_context->>''kind''=''matchup_window'' THEN RETURN NULL;END IF;','i');
  IF updated=body THEN RAISE EXCEPTION 'Email matchup context changed';END IF;EXECUTE updated;
 END IF;
 body:=pg_get_functiondef('boff_dev_internal.email_leg_result(uuid,integer,integer,jsonb,numeric)'::regprocedure);
 IF strpos(body,'''matchup_window''')=0 THEN
  updated:=regexp_replace(body,'BEGIN',E'BEGIN\n IF p_context->>''kind''=''matchup_window'' THEN RETURN NULL;END IF;','i');
  IF updated=body THEN RAISE EXCEPTION 'Email final result context changed';END IF;EXECUTE updated;
 END IF;
 body:=pg_get_functiondef('sportsbook_private.compact_shared_progress()'::regprocedure);
 IF strpos(body,'home_player_ids')=0 THEN
  updated:=replace(body,'(VALUES(l.settlement_context->''metadata''->>''player_id''),(l.settlement_context->''metadata''->>''opponent_player_id''))',
   $players$(SELECT l.settlement_context->'metadata'->>'player_id' AS id UNION ALL SELECT l.settlement_context->'metadata'->>'opponent_player_id'
    UNION ALL SELECT jsonb_array_elements_text(coalesce(l.settlement_context->'metadata'->'home_player_ids','[]'))
    UNION ALL SELECT jsonb_array_elements_text(coalesce(l.settlement_context->'metadata'->'away_player_ids','[]')))$players$);
  IF updated=body THEN RAISE EXCEPTION 'Shared player progress shape changed';END IF;EXECUTE updated;
 END IF;
 body:=pg_get_functiondef('public.account_score_progress(uuid,uuid[],jsonb)'::regprocedure);
 IF strpos(body,'home_player_ids')=0 THEN
  updated:=replace(body,$old$cross join lateral(values(l.settlement_context->'metadata'->>'player_id'),(l.settlement_context->'metadata'->>'opponent_player_id')) p(id)$old$,
   $new$cross join lateral(SELECT l.settlement_context->'metadata'->>'player_id' AS id UNION ALL SELECT l.settlement_context->'metadata'->>'opponent_player_id'
    UNION ALL SELECT jsonb_array_elements_text(coalesce(l.settlement_context->'metadata'->'home_player_ids','[]'))
    UNION ALL SELECT jsonb_array_elements_text(coalesce(l.settlement_context->'metadata'->'away_player_ids','[]'))) p(id)$new$);
  updated:=replace(updated,'''player_points'',''player_milestone'',''player_h2h''','''player_points'',''player_milestone'',''player_h2h'',''position_group'',''matchup_window''');
  IF updated=body OR strpos(updated,'home_player_ids')=0 THEN RAISE EXCEPTION 'Account player progress shape changed';END IF;EXECUTE updated;
 END IF;
END $migration$;
NOTIFY pgrst,'reload schema';
