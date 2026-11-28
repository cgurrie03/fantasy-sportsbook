DO $$ BEGIN IF public.application_environment_identity()->>'project_ref' IS DISTINCT FROM 'bmvjcdgxwxqalaohpsnw' THEN RAISE EXCEPTION 'Wrong release target';END IF;END $$;
BEGIN;
CREATE TABLE IF NOT EXISTS boff_dev_internal.betting_streak_calendar(
 league_id uuid REFERENCES public.leagues,season integer,first_week integer NOT NULL,last_week integer NOT NULL,PRIMARY KEY(league_id,season));
CREATE TABLE IF NOT EXISTS boff_dev_internal.betting_streak_weeks(
 league_id uuid REFERENCES public.leagues,user_id uuid REFERENCES auth.users,season integer,week integer CHECK(week BETWEEN 1 AND 18),
 run_id uuid NOT NULL,streak integer NOT NULL CHECK(streak>0),ticket_id uuid REFERENCES public.tickets,PRIMARY KEY(league_id,user_id,season,week));
CREATE TABLE IF NOT EXISTS boff_dev_internal.betting_streak_awards(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),league_id uuid REFERENCES public.leagues,user_id uuid REFERENCES auth.users,team_id uuid REFERENCES public.teams,
 season integer NOT NULL,week integer NOT NULL,run_id uuid NOT NULL,milestone integer CHECK(milestone IN(3,5,7,10)),
 percent numeric NOT NULL CHECK(percent IN(10,15,20,25)),ticket_id uuid UNIQUE REFERENCES public.tickets,seen_at timestamptz,expires_at timestamptz NOT NULL,
 UNIQUE(league_id,user_id,run_id,milestone));
ALTER TABLE boff_dev_internal.betting_streak_calendar ENABLE ROW LEVEL SECURITY;
ALTER TABLE boff_dev_internal.betting_streak_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE boff_dev_internal.betting_streak_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON boff_dev_internal.betting_streak_calendar,boff_dev_internal.betting_streak_weeks,boff_dev_internal.betting_streak_awards FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO boff_dev_internal.betting_streak_calendar SELECT league_id,nfl_season,min(market_week),max(market_week) FROM public.sportsbook_boards
 WHERE board_type='weekly' AND status IN('published','closed') AND market_week BETWEEN 1 AND 18 GROUP BY league_id,nfl_season ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION boff_dev_internal.track_betting_calendar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.sportsbook_boards;settings jsonb;closing integer:=18;
BEGIN
 IF TG_OP='UPDATE' AND NEW.board_id IS NOT DISTINCT FROM OLD.board_id THEN RETURN NEW;END IF;
 SELECT * INTO b FROM public.sportsbook_boards WHERE id=NEW.board_id;
 IF b.status<>'published' OR b.market_week NOT BETWEEN 1 AND 18 THEN RETURN NEW;END IF;
 SELECT c.payload->'metadata'->'settings' INTO settings FROM public.dev_live_cache c JOIN public.leagues l ON c.key='league:'||l.sleeper_league_id WHERE l.id=b.league_id;
 IF settings->>'playoffWeekStart' IS NOT NULL AND settings->>'playoffTeams' IS NOT NULL THEN
  closing:=(settings->>'playoffWeekStart')::integer+ceil(log(2::numeric,greatest(2,(settings->>'playoffTeams')::integer)::numeric))::integer*CASE WHEN settings->>'roundType'='1' THEN 2 ELSE 1 END-1;
 END IF;
 IF b.market_week>closing THEN RETURN NEW;END IF;
 INSERT INTO boff_dev_internal.betting_streak_calendar VALUES(b.league_id,b.nfl_season,b.market_week,b.market_week)
 ON CONFLICT(league_id,season) DO UPDATE SET first_week=least(betting_streak_calendar.first_week,excluded.first_week),last_week=greatest(betting_streak_calendar.last_week,excluded.last_week)
 WHERE betting_streak_calendar.last_week<excluded.last_week OR betting_streak_calendar.first_week>excluded.first_week;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS track_betting_calendar ON public.dev_current_book;
CREATE TRIGGER track_betting_calendar AFTER INSERT OR UPDATE OF board_id ON public.dev_current_book FOR EACH ROW EXECUTE FUNCTION boff_dev_internal.track_betting_calendar();

CREATE OR REPLACE FUNCTION boff_dev_internal.betting_streak_value(p_league uuid,p_user uuid,p_season integer,p_week integer) RETURNS integer
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce((SELECT s.streak FROM boff_dev_internal.betting_streak_weeks s WHERE s.league_id=p_league AND s.user_id=p_user
 AND ((s.season=p_season AND s.week BETWEEN p_week-1 AND p_week) OR
 (s.season=p_season-1 AND s.week=(SELECT last_week FROM boff_dev_internal.betting_streak_calendar WHERE league_id=p_league AND season=s.season)
 AND p_week=(SELECT first_week FROM boff_dev_internal.betting_streak_calendar WHERE league_id=p_league AND season=p_season)))
 ORDER BY s.season DESC,s.week DESC LIMIT 1),0)
$$;
CREATE OR REPLACE FUNCTION boff_dev_internal.qualify_betting_week(p_ticket uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tickets;w public.user_wallets;b public.sportsbook_boards;previous boff_dev_internal.betting_streak_weeks;
 n integer:=1;run uuid:=gen_random_uuid();pct integer;settings jsonb;closing integer;
BEGIN
 SELECT * INTO STRICT t FROM public.tickets WHERE id=p_ticket;
 SELECT * INTO w FROM public.user_wallets WHERE id=t.user_wallet_id AND league_id=t.league_id AND status='approved';
 IF NOT FOUND OR NOT EXISTS(SELECT FROM auth.users WHERE id=w.user_id AND email_confirmed_at IS NOT NULL)
 OR NOT EXISTS(SELECT FROM boff_dev_internal.participant_links WHERE league_id=t.league_id AND user_id=w.user_id) THEN RETURN;END IF;
 SELECT sb.* INTO b FROM public.dev_current_book c JOIN public.sportsbook_boards sb ON sb.id=c.board_id WHERE c.league_id=t.league_id;
 IF NOT FOUND OR b.status<>'published' OR b.market_week NOT BETWEEN 1 AND 18 THEN RETURN;END IF;
 SELECT c.payload->'metadata'->'settings' INTO settings FROM public.dev_live_cache c JOIN public.leagues l ON c.key='league:'||l.sleeper_league_id WHERE l.id=t.league_id;
 IF settings->>'playoffWeekStart' IS NOT NULL AND settings->>'playoffTeams' IS NOT NULL THEN
  closing:=(settings->>'playoffWeekStart')::integer+ceil(log(2::numeric,greatest(2,(settings->>'playoffTeams')::integer)::numeric))::integer*
   CASE WHEN settings->>'roundType'='1' THEN 2 ELSE 1 END-1;
  IF b.market_week>closing THEN RETURN;END IF;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtext('boff-betting-streak'),hashtext(t.league_id::text||w.user_id::text));
 IF EXISTS(SELECT FROM boff_dev_internal.betting_streak_weeks WHERE league_id=t.league_id AND user_id=w.user_id AND season=b.nfl_season AND week=b.market_week) THEN RETURN;END IF;
 INSERT INTO boff_dev_internal.betting_streak_calendar VALUES(t.league_id,b.nfl_season,b.market_week,b.market_week)
 ON CONFLICT(league_id,season) DO UPDATE SET first_week=least(betting_streak_calendar.first_week,excluded.first_week),last_week=greatest(betting_streak_calendar.last_week,excluded.last_week)
 WHERE betting_streak_calendar.last_week<excluded.last_week OR betting_streak_calendar.first_week>excluded.first_week;
 SELECT * INTO previous FROM boff_dev_internal.betting_streak_weeks WHERE league_id=t.league_id AND user_id=w.user_id ORDER BY season DESC,week DESC LIMIT 1;
 IF previous.streak IS NOT NULL AND boff_dev_internal.betting_streak_value(t.league_id,w.user_id,b.nfl_season,b.market_week)>0 THEN n:=previous.streak+1;run:=previous.run_id;END IF;
 INSERT INTO boff_dev_internal.betting_streak_weeks VALUES(t.league_id,w.user_id,b.nfl_season,b.market_week,run,n,t.id);
 pct:=CASE n WHEN 3 THEN 10 WHEN 5 THEN 15 WHEN 7 THEN 20 WHEN 10 THEN 25 END;
 IF pct IS NOT NULL THEN INSERT INTO boff_dev_internal.betting_streak_awards(league_id,user_id,team_id,season,week,run_id,milestone,percent,expires_at)
 VALUES(t.league_id,w.user_id,w.team_id,b.nfl_season,b.market_week,run,n,pct,make_timestamptz(b.nfl_season+1,3,1,0,0,0,'UTC')) ON CONFLICT DO NOTHING;END IF;
END $$;
CREATE OR REPLACE FUNCTION boff_dev_internal.record_betting_streak() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN PERFORM boff_dev_internal.qualify_betting_week(NEW.id);RETURN NEW;END $$;
DROP TRIGGER IF EXISTS record_betting_streak ON public.tickets;
CREATE TRIGGER record_betting_streak AFTER INSERT ON public.tickets FOR EACH ROW EXECUTE FUNCTION boff_dev_internal.record_betting_streak();

-- Keep the proven fantasy-award route intact; add the separate activity rewards.
DO $$ DECLARE body text;BEGIN
 IF to_regprocedure('boff_dev_internal.place_fantasy_reward_only(uuid,integer,uuid[],numeric,uuid,uuid)') IS NULL THEN
  body:=pg_get_functiondef('public.place_dev_reward(uuid,integer,uuid[],numeric,uuid,uuid)'::regprocedure);
  EXECUTE replace(body,'public.place_dev_reward','boff_dev_internal.place_fantasy_reward_only');
 END IF;
 IF to_regprocedure('boff_dev_internal.list_fantasy_rewards_only(uuid,uuid[])') IS NULL THEN
  body:=pg_get_functiondef('public.list_dev_fantasy_rewards(uuid,uuid[])'::regprocedure);
  EXECUTE replace(body,'public.list_dev_fantasy_rewards','boff_dev_internal.list_fantasy_rewards_only');
 END IF;
 body:=pg_get_functiondef('sportsbook_private.user_settle_weekly_ticket(uuid,jsonb)'::regprocedure);
 IF strpos(body,'betting_streak_awards')=0 THEN
  IF strpos(body,'(select percent from boff_dev_internal.fantasy_reward_awards where ticket_id=p_ticket)')=0 THEN RAISE EXCEPTION 'Settlement boost anchor changed';END IF;
  EXECUTE replace(body,'(select percent from boff_dev_internal.fantasy_reward_awards where ticket_id=p_ticket)',
   '(select percent from boff_dev_internal.fantasy_reward_awards where ticket_id=p_ticket),(select percent from boff_dev_internal.betting_streak_awards where ticket_id=p_ticket)');
 END IF;
 body:=pg_get_functiondef('public.dev_standings_wallets(uuid)'::regprocedure);
 IF strpos(body,'bettingStreak')=0 THEN
  IF strpos(body,'''profit'',stats.profit')=0 THEN RAISE EXCEPTION 'Standings anchor changed';END IF;
  EXECUTE replace(body,'''profit'',stats.profit','''profit'',stats.profit,''bettingStreak'',boff_dev_internal.betting_streak_value(p_league,w.user_id,l.nfl_season,(select market_week from public.sportsbook_boards where id=(select board_id from public.dev_current_book where league_id=p_league)))');
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.list_dev_fantasy_rewards(p_league uuid,p_seen uuid[] DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 result:=boff_dev_internal.list_fantasy_rewards_only(p_league,p_seen);
 IF p_seen IS NOT NULL THEN UPDATE boff_dev_internal.betting_streak_awards SET seen_at=coalesce(seen_at,clock_timestamp()) WHERE league_id=p_league AND user_id=auth.uid() AND id=ANY(p_seen);END IF;
 RETURN result||coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'achievement','betting'||a.milestone,'percent',a.percent,'season',a.season,'week',a.week,'seen',a.seen_at IS NOT NULL,'ready',true))
 FROM boff_dev_internal.betting_streak_awards a JOIN public.leagues l ON l.id=a.league_id WHERE a.league_id=p_league AND a.user_id=auth.uid() AND a.season=l.nfl_season AND a.ticket_id IS NULL AND a.expires_at>now()
 AND NOT EXISTS(SELECT FROM public.sportsbook_boards sb JOIN public.sportsbook_markets m ON m.board_id=sb.id WHERE sb.league_id=a.league_id AND sb.nfl_season=a.season AND m.kind='future_champion' AND m.metadata->>'resolved'='true')),'[]');
END $$;
CREATE OR REPLACE FUNCTION public.place_dev_reward(p_board uuid,p_revision integer,p_picks uuid[],p_stake numeric,p_request uuid,p_reward uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a boff_dev_internal.betting_streak_awards;b public.sportsbook_boards;result jsonb;existing uuid;
BEGIN
 IF NOT EXISTS(SELECT FROM boff_dev_internal.betting_streak_awards WHERE id=p_reward) THEN RETURN boff_dev_internal.place_fantasy_reward_only(p_board,p_revision,p_picks,p_stake,p_request,p_reward);END IF;
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign-in required';END IF;
 SELECT * INTO STRICT b FROM public.sportsbook_boards WHERE id=p_board;
 IF NOT sportsbook_private.is_member(b.league_id) THEN RAISE EXCEPTION 'League membership required';END IF;
 IF b.board_type='future' THEN
  PERFORM pg_advisory_xact_lock(hashtext('boff-dev-futures-rules'),hashtext(b.league_id::text));
  IF NOT EXISTS(SELECT FROM boff_dev_internal.futures_board_state s
   JOIN LATERAL(SELECT revision,rules FROM boff_dev_internal.futures_rule_versions v WHERE v.league_id=s.league_id AND v.season=s.season ORDER BY revision DESC LIMIT 1) r ON true
   WHERE s.league_id=b.league_id AND s.season=b.nfl_season AND r.revision=s.rules_revision AND r.rules->>'rostersReady'='true') THEN RAISE EXCEPTION 'Futures prices changed';END IF;
 END IF;
 SELECT * INTO a FROM boff_dev_internal.betting_streak_awards WHERE id=p_reward AND user_id=auth.uid() AND league_id=b.league_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reward unavailable';END IF;
 SELECT id INTO existing FROM public.tickets WHERE request_key=p_request;
 IF existing IS NOT NULL THEN IF a.ticket_id IS DISTINCT FROM existing THEN RAISE EXCEPTION 'Request already used';END IF;RETURN boff_dev_internal.place_reward_ticket(p_board,p_revision,p_picks,p_stake,p_request,a.percent);END IF;
 IF a.ticket_id IS NOT NULL OR a.expires_at<=clock_timestamp() OR b.nfl_season<>a.season THEN RAISE EXCEPTION 'Reward unavailable';END IF;
 IF EXISTS(SELECT FROM public.sportsbook_boards sb JOIN public.sportsbook_markets m ON m.board_id=sb.id WHERE sb.league_id=a.league_id AND sb.nfl_season=a.season AND m.kind='future_champion' AND m.metadata->>'resolved'='true') THEN RAISE EXCEPTION 'This season has ended';END IF;
 IF EXISTS(SELECT FROM public.sportsbook_markets WHERE id=ANY(p_picks) AND boost_pct>0) THEN RAISE EXCEPTION 'Rewards cannot be stacked';END IF;
 result:=boff_dev_internal.place_reward_ticket(p_board,p_revision,p_picks,p_stake,p_request,a.percent);
 UPDATE boff_dev_internal.betting_streak_awards SET ticket_id=(result->>'ticket_id')::uuid WHERE id=a.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION boff_dev_internal.betting_streak_value(uuid,uuid,integer,integer),boff_dev_internal.qualify_betting_week(uuid),boff_dev_internal.record_betting_streak(),
 boff_dev_internal.track_betting_calendar(),boff_dev_internal.place_fantasy_reward_only(uuid,integer,uuid[],numeric,uuid,uuid),boff_dev_internal.list_fantasy_rewards_only(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.place_dev_reward(uuid,integer,uuid[],numeric,uuid,uuid),public.list_dev_fantasy_rewards(uuid,uuid[]) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.place_dev_reward(uuid,integer,uuid[],numeric,uuid,uuid),public.list_dev_fantasy_rewards(uuid,uuid[]) TO authenticated;
-- Begin with the current week's real person-owned wagers; never invent old logins.
DO $$ DECLARE r record;BEGIN FOR r IN SELECT DISTINCT ON(t.league_id,t.user_wallet_id) t.id FROM public.tickets t JOIN public.dev_current_book c ON c.league_id=t.league_id JOIN public.sportsbook_boards b ON b.id=c.board_id
 WHERE t.user_wallet_id IS NOT NULL AND t.nfl_season=b.nfl_season AND t.placed_at>=((date_trunc('week',(now() AT TIME ZONE 'America/New_York')-interval '1 day 5 hours')+interval '1 day 5 hours') AT TIME ZONE 'America/New_York')
 AND t.status<>'VOIDED' ORDER BY t.league_id,t.user_wallet_id,t.placed_at LOOP PERFORM boff_dev_internal.qualify_betting_week(r.id);END LOOP;END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
