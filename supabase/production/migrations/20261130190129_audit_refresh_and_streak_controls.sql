BEGIN;
DO $$ BEGIN IF public.application_environment_identity()->>'project_ref' IS DISTINCT FROM 'bmvjcdgxwxqalaohpsnw' THEN RAISE EXCEPTION 'Wrong environment';END IF;END $$;

CREATE TABLE boff_dev_internal.betting_streak_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),revision integer NOT NULL DEFAULT 1,
 rules jsonb NOT NULL DEFAULT '{"enabled":true,"expirationDays":0,"milestones":[{"weeks":3,"percent":10},{"weeks":5,"percent":15},{"weeks":7,"percent":20},{"weeks":10,"percent":25}]}'
);
INSERT INTO boff_dev_internal.betting_streak_policy(singleton) VALUES(true);
CREATE TABLE boff_dev_internal.betting_streak_policy_history (
 revision integer PRIMARY KEY,rules jsonb NOT NULL,actor uuid REFERENCES auth.users,changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE boff_dev_internal.betting_streak_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE boff_dev_internal.betting_streak_policy_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON boff_dev_internal.betting_streak_policy,boff_dev_internal.betting_streak_policy_history FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO boff_dev_internal.betting_streak_policy_history(revision,rules) SELECT revision,rules FROM boff_dev_internal.betting_streak_policy;
ALTER TABLE boff_dev_internal.betting_streak_awards DROP CONSTRAINT betting_streak_awards_milestone_check;
ALTER TABLE boff_dev_internal.betting_streak_awards DROP CONSTRAINT betting_streak_awards_percent_check;
ALTER TABLE boff_dev_internal.betting_streak_awards ADD CONSTRAINT betting_streak_awards_milestone_check CHECK(milestone BETWEEN 2 AND 52);
ALTER TABLE boff_dev_internal.betting_streak_awards ADD CONSTRAINT betting_streak_awards_percent_check CHECK(percent BETWEEN 1 AND 100);
CREATE FUNCTION public.dev_betting_streak_policy(p_rules jsonb DEFAULT NULL,p_revision integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current boff_dev_internal.betting_streak_policy;item jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Verified sign-in required';END IF;
 IF p_rules IS NOT NULL THEN
  IF NOT sportsbook_private.is_platform_owner() THEN RAISE EXCEPTION 'Platform owner required';END IF;
  SELECT * INTO current FROM boff_dev_internal.betting_streak_policy WHERE singleton FOR UPDATE;
  IF p_revision IS DISTINCT FROM current.revision THEN RAISE EXCEPTION 'Settings changed. Reload and review again.';END IF;
  IF jsonb_typeof(p_rules)<>'object' OR (p_rules-ARRAY['enabled','expirationDays','milestones'])<>'{}'
    OR jsonb_typeof(p_rules->'enabled') IS DISTINCT FROM 'boolean'
    OR p_rules->>'expirationDays' NOT IN('0','7','14','28') OR p_rules->>'expirationDays' IS NULL
    OR jsonb_typeof(p_rules->'milestones') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid streak rules';END IF;
  IF jsonb_array_length(p_rules->'milestones') NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'Use 1 to 8 milestones';END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_rules->'milestones') LOOP
   IF jsonb_typeof(item)<>'object' OR (item-ARRAY['weeks','percent'])<>'{}'
     OR coalesce(item->>'weeks','')!~'^[0-9]{1,2}$' OR coalesce(item->>'percent','')!~'^[0-9]{1,3}$'
     OR (item->>'weeks')::integer NOT BETWEEN 2 AND 52 OR (item->>'percent')::integer NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid milestone';END IF;
  END LOOP;
  IF (SELECT count(DISTINCT value->>'weeks') FROM jsonb_array_elements(p_rules->'milestones'))<>jsonb_array_length(p_rules->'milestones') THEN RAISE EXCEPTION 'Milestone weeks must be unique';END IF;
  SELECT jsonb_set(p_rules,'{milestones}',jsonb_agg(value ORDER BY (value->>'weeks')::integer)) INTO p_rules FROM jsonb_array_elements(p_rules->'milestones');
  UPDATE boff_dev_internal.betting_streak_policy SET revision=revision+1,rules=p_rules WHERE singleton;
  INSERT INTO boff_dev_internal.betting_streak_policy_history SELECT revision,rules,auth.uid(),now() FROM boff_dev_internal.betting_streak_policy;
 END IF;
 SELECT * INTO current FROM boff_dev_internal.betting_streak_policy WHERE singleton;
 RETURN jsonb_build_object('revision',current.revision,'rules',current.rules,'history',CASE WHEN sportsbook_private.is_platform_owner() THEN
  (SELECT jsonb_agg(h) FROM(SELECT revision,rules,changed_at FROM boff_dev_internal.betting_streak_policy_history ORDER BY revision DESC LIMIT 10)h) ELSE NULL END);
END $$;
REVOKE ALL ON FUNCTION public.dev_betting_streak_policy(jsonb,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.dev_betting_streak_policy(jsonb,integer) TO authenticated;
DO $$ DECLARE body text;BEGIN
 body:=pg_get_functiondef('boff_dev_internal.qualify_betting_week(uuid)'::regprocedure);
 IF strpos(body,'pct:=CASE n WHEN 3 THEN 10 WHEN 5 THEN 15 WHEN 7 THEN 20 WHEN 10 THEN 25 END;')=0 THEN RAISE EXCEPTION 'Streak qualification anchor changed';END IF;
 body:=replace(body,'pct:=CASE n WHEN 3 THEN 10 WHEN 5 THEN 15 WHEN 7 THEN 20 WHEN 10 THEN 25 END;',
 $patch$SELECT (m->>'percent')::integer INTO pct FROM boff_dev_internal.betting_streak_policy p CROSS JOIN LATERAL jsonb_array_elements(p.rules->'milestones') m WHERE p.singleton AND p.rules->>'enabled'='true' AND (m->>'weeks')::integer=n;$patch$);
 body:=replace(body,$expiry$make_timestamptz(b.nfl_season+1,3,1,0,0,0,'UTC')$expiry$,
 $patch$CASE WHEN (SELECT (rules->>'expirationDays')::integer FROM boff_dev_internal.betting_streak_policy WHERE singleton)>0 THEN clock_timestamp()+make_interval(days=>(SELECT (rules->>'expirationDays')::integer FROM boff_dev_internal.betting_streak_policy WHERE singleton)) ELSE make_timestamptz(b.nfl_season+1,3,1,0,0,0,'UTC') END$patch$);
 EXECUTE body;
 body:=pg_get_functiondef('public.list_dev_fantasy_rewards(uuid,uuid[])'::regprocedure);
 body:=replace(body,$a$'ready',true)$a$,$a$'ready',true,'expiresAt',a.expires_at)$a$);EXECUTE body;
 -- Streaks use the existing reward push preference; no extra email is sent.
 body:=pg_get_functiondef('public.dev_notification_candidates(uuid)'::regprocedure);
 IF strpos(body,$a$SELECT 'reward','reward:'||a.id$a$)=0 THEN RAISE EXCEPTION 'Reward notification anchor changed';END IF;
 body:=replace(body,$a$SELECT 'reward','reward:'||a.id$a$,
 $patch$SELECT 'reward','streak:'||a.id,jsonb_build_object('Achievement',a.milestone||'-Week Betting Streak','Profit Boost',a.percent||'%','Week',a.week)
 FROM boff_dev_internal.betting_streak_awards a WHERE a.league_id=p_league AND a.user_id=r.user_id AND a.season=r.nfl_season AND a.ticket_id IS NULL AND a.expires_at>now()
 UNION ALL SELECT 'reward','reward:'||a.id$patch$);EXECUTE body;
END $$;
DO $$ DECLARE body text;anchor text:=E' IF p_kind=''recap'' THEN';BEGIN
 IF to_regprocedure('boff_dev_internal.email_edition_for_user(uuid,uuid,text,integer,uuid)') IS NOT NULL THEN
  body:=pg_get_functiondef('boff_dev_internal.email_edition_for_user(uuid,uuid,text,integer,uuid)'::regprocedure);
  IF strpos(body,anchor)=0 THEN RAISE EXCEPTION 'Email reward anchor changed';END IF;
  body:=replace(body,anchor,$patch$
 IF p_kind='opening' THEN
  rewards:=rewards||coalesce((SELECT jsonb_agg(jsonb_build_object('label',milestone||'-Week Betting Streak','percent',percent)) FROM boff_dev_internal.betting_streak_awards
   WHERE league_id=p_league AND user_id=p_user AND season=board.nfl_season AND ticket_id IS NULL AND expires_at>now()),'[]');
 END IF;
$patch$||anchor);EXECUTE body;
 END IF;
END $$;
NOTIFY pgrst,'reload schema';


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
