DO $$ BEGIN IF public.application_environment_identity()->>'project_ref' IS DISTINCT FROM 'whlcnlacueweaqpsupqs' THEN RAISE EXCEPTION 'Wrong release target';END IF;END $$;
BEGIN;
CREATE OR REPLACE FUNCTION boff_dev_internal.team_scoring_finished(payload jsonb,team_id text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 WITH team AS (SELECT t->>'roster_id' roster FROM jsonb_array_elements(payload->'teams') t WHERE t->>'id'=team_id),
 starters AS (SELECT p FROM jsonb_array_elements(payload->'players') p,team WHERE p->>'roster'=team.roster AND (p->>'lineupIndex')::integer>=0),
 slots AS (SELECT count(*) n FROM jsonb_array_elements_text(payload->'positions') s WHERE s NOT IN('BN','IR','TAXI'))
 SELECT CASE WHEN (SELECT n FROM slots)=0 OR count(*)<>(SELECT n FROM slots)
 OR count(*) FILTER(WHERE p->>'gameState' NOT IN('pre','in','post','bye') OR p->>'gameState' IS NULL
  OR (p->>'gameState'<>'bye' AND p->>'clockVerified' IS DISTINCT FROM 'true'))>0 THEN NULL
 ELSE bool_and(p->>'gameState' IN('post','bye')) END FROM starters
$$;
CREATE OR REPLACE FUNCTION boff_dev_internal.weekly_quote_close_reason(payload jsonb,q jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE a boolean;h boolean;away_score numeric;home_score numeric;
BEGIN
 IF q->>'kind' NOT IN('moneyline','spread','match_total','team_total') THEN RETURN NULL;END IF;
 a:=boff_dev_internal.team_scoring_finished(payload,q->>'away_team_id');h:=boff_dev_internal.team_scoring_finished(payload,q->>'home_team_id');
 IF a IS NULL OR h IS NULL THEN RETURN 'Game State Unavailable';END IF;
 IF a AND h THEN RETURN 'Matchup Finished';END IF;
 IF q->>'kind'='team_total' AND boff_dev_internal.team_scoring_finished(payload,q->>'team_id') THEN RETURN 'Team Finished';END IF;
 IF q->>'kind'='moneyline' THEN
  SELECT (t->>'observed')::numeric INTO away_score FROM jsonb_array_elements(payload->'teams') t WHERE t->>'id'=q->>'away_team_id';
  SELECT (t->>'observed')::numeric INTO home_score FROM jsonb_array_elements(payload->'teams') t WHERE t->>'id'=q->>'home_team_id';
  IF a AND home_score>away_score OR h AND away_score>home_score THEN RETURN 'Finished Team Already Trailing';END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION boff_dev_internal.guard_weekly_team_quotes(book jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_set(book,'{quotes}',coalesce((SELECT jsonb_agg(CASE WHEN reason IS NULL THEN q ELSE
  q||jsonb_build_object('metadata',coalesce(q->'metadata','{}')||jsonb_build_object('cutoff','2000-01-01T00:00:00Z','close_reason',reason)) END ORDER BY ordinal)
 FROM jsonb_array_elements(book->'quotes') WITH ORDINALITY entries(q,ordinal)
 CROSS JOIN LATERAL (SELECT boff_dev_internal.weekly_quote_close_reason(book->'payload',q) reason) r),'[]'))
$$;
REVOKE ALL ON FUNCTION boff_dev_internal.team_scoring_finished(jsonb,text),boff_dev_internal.weekly_quote_close_reason(jsonb,jsonb),boff_dev_internal.guard_weekly_team_quotes(jsonb) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE body text;anchor text:='h:=md5((p_book->''quotes'')::text);';BEGIN
 body:=pg_get_functiondef('public.publish_dev_book(uuid,jsonb)'::regprocedure);
 IF strpos(body,'guard_weekly_team_quotes')=0 THEN
  IF strpos(body,anchor)=0 THEN RAISE EXCEPTION 'Weekly publisher anchor changed';END IF;
  EXECUTE replace(body,anchor,'p_book:=boff_dev_internal.guard_weekly_team_quotes(p_book); '||anchor);
 END IF;
END $$;
CREATE OR REPLACE FUNCTION boff_dev_internal.check_player_quote_cutoff() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE reason text;
BEGIN
 IF NEW.settlement_context->'metadata'->>'cutoff' IS NOT NULL
 AND (NEW.settlement_context->'metadata'->>'cutoff')::timestamptz<=clock_timestamp()
 THEN RAISE EXCEPTION 'A selection has reached its cutoff';END IF;
 SELECT boff_dev_internal.weekly_quote_close_reason(c.payload,to_jsonb(m)) INTO reason
 FROM public.sportsbook_markets m JOIN public.dev_current_book c ON c.board_id=m.board_id WHERE m.id=NEW.market_quote_id;
 IF reason IS NOT NULL THEN RAISE EXCEPTION 'Market closed: %',reason;END IF;
 RETURN NEW;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
