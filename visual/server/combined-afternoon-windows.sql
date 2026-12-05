-- Incremental market support. Existing accepted tickets keep their original terms.
DO $$ BEGIN
 IF public.application_environment_identity()->>'project_ref' NOT IN('bmvjcdgxwxqalaohpsnw','whlcnlacueweaqpsupqs') THEN RAISE EXCEPTION 'Known hosted environment required';END IF;
END $$;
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
     WHEN jsonb_typeof(meta->'window_kickoffs')='array' THEN
     EXISTS(SELECT 1 FROM jsonb_array_elements_text(meta->'window_kickoffs') k WHERE k::timestamptz=(p->>'kickoff')::timestamptz)
     ELSE (p->>'kickoff')::timestamptz=substr(meta->>'window_key',9)::timestamptz END;
  IF found<>expected THEN RETURN 'Window Players Or Game State Changed';END IF;
  IF side='home' THEN home_final:=finished;home_score:=total;ELSE away_final:=finished;away_score:=total;END IF;
 END LOOP;
 IF home_final AND away_final THEN RETURN 'Window Finished';END IF;
 IF home_final AND away_score>home_score OR away_final AND home_score>away_score THEN RETURN 'Window Outcome Decided';END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION boff_dev_internal.matchup_window_close_reason(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

