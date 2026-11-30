BEGIN;
-- Materialize the twelve team states once, rather than expanding every starter
-- for every main/alternate quote. Acceptance retains its independent guard.
CREATE OR REPLACE FUNCTION boff_dev_internal.guard_weekly_team_quotes(book jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 WITH teams AS MATERIALIZED (
  SELECT t->>'id' id,(t->>'observed')::numeric score,
   boff_dev_internal.team_scoring_finished(book->'payload',t->>'id') finished
  FROM jsonb_array_elements(book->'payload'->'teams') t
 ), entries AS (
  SELECT q,ordinal,CASE WHEN q->>'kind' NOT IN('moneyline','spread','match_total','team_total') THEN NULL
   WHEN a.finished IS NULL OR h.finished IS NULL THEN 'Game State Unavailable'
   WHEN a.finished AND h.finished THEN 'Matchup Finished'
   WHEN q->>'kind'='team_total' AND subject.finished THEN 'Team Finished'
   WHEN q->>'kind'='moneyline' AND (a.finished AND h.score>a.score OR h.finished AND a.score>h.score) THEN 'Finished Team Already Trailing'
   END reason
  FROM jsonb_array_elements(book->'quotes') WITH ORDINALITY e(q,ordinal)
  LEFT JOIN teams a ON a.id=q->>'away_team_id'
  LEFT JOIN teams h ON h.id=q->>'home_team_id'
  LEFT JOIN teams subject ON subject.id=q->>'team_id'
 ) SELECT jsonb_set(book,'{quotes}',coalesce((SELECT jsonb_agg(CASE WHEN reason IS NULL THEN q ELSE
  q||jsonb_build_object('metadata',coalesce(q->'metadata','{}')||jsonb_build_object('cutoff','2000-01-01T00:00:00Z','close_reason',reason)) END ORDER BY ordinal) FROM entries),'[]'))
$$;
-- The last displayed score may remain visible, but failed/expired source data
-- cannot be accepted even if a caller presents the previous board revision.
CREATE OR REPLACE FUNCTION boff_dev_internal.check_player_quote_cutoff() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE reason text;
BEGIN
 IF NEW.settlement_context->'metadata'->>'cutoff' IS NOT NULL
 AND (NEW.settlement_context->'metadata'->>'cutoff')::timestamptz<=clock_timestamp()
 THEN RAISE EXCEPTION 'A selection has reached its cutoff';END IF;
 SELECT CASE WHEN c.last_error IS NOT NULL OR c.valid_until<=clock_timestamp() THEN 'Source Update Required'
 ELSE boff_dev_internal.weekly_quote_close_reason(c.payload,to_jsonb(m)) END INTO reason
 FROM public.sportsbook_markets m JOIN public.dev_current_book c ON c.board_id=m.board_id WHERE m.id=NEW.market_quote_id;
 IF reason IS NOT NULL THEN RAISE EXCEPTION 'Market closed: %',reason;END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE body text;BEGIN
 -- Cache invariant FK metadata once per bounded maintenance call.
 body:=pg_get_functiondef('boff_dev_internal.storage_maintenance(integer)'::regprocedure);
 body:=replace(body,'q record;fk record;','q record;fk record;fk_list jsonb;');
 body:=replace(body,' FOR q IN SELECT m.id FROM public.sportsbook_markets',
 $patch$ SELECT coalesce(jsonb_agg(jsonb_build_object('rel',c.conrelid::regclass::text,'col',a.attname)),'[]') INTO fk_list
 FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
 WHERE c.contype='f' AND c.confrelid='public.sportsbook_markets'::regclass;
 FOR q IN SELECT m.id FROM public.sportsbook_markets$patch$);
 body:=replace(body,$anchor$FOR fk IN SELECT c.conrelid::regclass AS rel,a.attname AS col FROM pg_catalog.pg_constraint c
   JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
   WHERE c.contype='f' AND c.confrelid='public.sportsbook_markets'::regclass LOOP$anchor$,
 $patch$FOR fk IN SELECT e->>'rel' rel,e->>'col' col FROM jsonb_array_elements(fk_list)e LOOP$patch$);
 IF strpos(body,'FOR fk IN SELECT c.conrelid')>0 THEN RAISE EXCEPTION 'Maintenance FK anchor changed';END IF;
 body:=replace(body,$anchor$EXECUTE $history$delete from cron.job_run_details where jobid in (select jobid from cron.job where jobname='boff-storage-maintenance') and end_time<now()-interval '24 hours'$history$;$anchor$,
 $patch$EXECUTE $history$WITH due AS(SELECT d.runid FROM cron.job_run_details d JOIN cron.job j USING(jobid)
 WHERE (j.jobname LIKE 'boff-%' OR j.jobname='sportsbook-weekly-worker') AND d.end_time IS NOT NULL
 AND d.end_time<now()-CASE WHEN d.status='succeeded' THEN interval '7 days' ELSE interval '30 days' END
 ORDER BY d.end_time LIMIT 2000) DELETE FROM cron.job_run_details d USING due WHERE d.runid=due.runid$history$;$patch$);
 EXECUTE body;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
