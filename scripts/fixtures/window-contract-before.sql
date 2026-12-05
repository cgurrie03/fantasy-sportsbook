-- Existing contracts used by the isolated Game Windows migration regression.
CREATE OR REPLACE FUNCTION public.sportsbook_special_conflict(a sportsbook_markets, b sportsbook_markets)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare c public.sportsbook_markets; l public.sportsbook_markets; t public.sportsbook_markets; s public.sportsbook_markets;
begin
 if a.matchup_key is not null and a.matchup_key=b.matchup_key then
   if a.kind in ('position_group','team_milestone','winning_margin') or b.kind in ('position_group','team_milestone','winning_margin') then return true; end if;
   if a.kind in ('player_points','player_milestone','player_h2h') and b.kind in ('player_points','player_milestone','player_h2h')
    and exists(select 1 from unnest(array[a.metadata->>'player_id',case when a.kind='player_h2h' then a.metadata->>'opponent_player_id' end]) x
     where x is not null and x=any(array[b.metadata->>'player_id',case when b.kind='player_h2h' then b.metadata->>'opponent_player_id' end])) then return true; end if;
 end if;
 if ((a.kind='weekly_high' and b.kind='weekly_low') or (a.kind='weekly_low' and b.kind='weekly_high')) and a.team_id=b.team_id then return true; end if;
 if a.kind='weekly_count_150' then c:=a; elsif b.kind='weekly_count_150' then c:=b; end if;
 if a.kind='weekly_any_below_100' then l:=a; elsif b.kind='weekly_any_below_100' then l:=b; end if;
 if c.id is not null and l.side='yes' and c.line=coalesce((c.metadata->>'expected_team_count')::integer,12) then return true; end if;
 if a.kind='team_total' then t:=a;s:=b; elsif b.kind='team_total' then t:=b;s:=a; end if;
 if t.id is not null then
   if s.kind='weekly_any_below_100' and s.side='no' and t.side='under' and t.line<=100 then return true; end if;
   if s.kind='weekly_any_200' and s.side='no' and t.side='over' and t.line>=200 then return true; end if;
   if c.id is not null and t.side='under' and t.line<=150 and c.line=coalesce((c.metadata->>'expected_team_count')::integer,12) then return true; end if;
 end if;
 return sportsbook_private.more_special_conflict(a,b);
end $function$
;

CREATE OR REPLACE FUNCTION sportsbook_private.validate_extra_leg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k text:=new.settlement_context->>'kind'; cutoff timestamptz;
begin
 if k not in ('player_h2h','position_group','player_milestone','team_milestone','winning_margin') then return new; end if;
 if k in ('player_h2h','position_group','player_milestone') then
  cutoff:=(new.settlement_context->'metadata'->>'cutoff_at')::timestamptz;
  if cutoff is null or cutoff<=now() then raise exception 'This player market has reached kickoff or its kickoff is unavailable.'; end if;
 end if;
 if exists(select 1 from public.ticket_legs l where l.ticket_id=new.ticket_id
  and l.settlement_context->>'home_team_id'=new.settlement_context->>'home_team_id'
  and l.settlement_context->>'away_team_id'=new.settlement_context->>'away_team_id'
  and (k in ('position_group','team_milestone','winning_margin') or l.settlement_context->>'kind' in ('position_group','team_milestone','winning_margin')))
 then raise exception 'Position groups, team milestones and winning margins require separate fantasy matchups in a parlay.'; end if;
 new.market_type:=case k when 'position_group' then 'Position Group Head to Head' when 'player_h2h' then 'Head to Head' when 'player_milestone' then 'Player Milestone' when 'team_milestone' then 'Team Milestone' else 'Winning Margin' end;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION boff_dev_internal.email_open_leg_result(p_league uuid, p_season integer, p_week integer, p_context jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE kind text:=p_context->>'kind'; game jsonb; teams jsonb:='[]'; payload jsonb; value numeric; label text; ids jsonb; target text; count_found integer; group_score numeric;
BEGIN
 game:=boff_dev_internal.email_matchup_context(p_league,p_season,p_week,p_context,true);
 IF kind IN ('moneyline','spread','winning_margin') THEN
  IF game IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('label','Scores','current',game->'current','teams',game->'teams');
 ELSIF kind='match_total' THEN
  IF game IS NULL THEN RETURN NULL; END IF;
  SELECT sum((v->>'score')::numeric) INTO value FROM jsonb_array_elements(game->'teams') v;
  RETURN jsonb_build_object('label','Match Total','current',game->'current','value',value,'teams',game->'teams');
 END IF;
 SELECT c.payload INTO payload FROM public.dev_current_book c JOIN public.sportsbook_boards b ON b.id=c.board_id
  WHERE c.league_id=p_league AND b.nfl_season=p_season AND b.market_week=p_week AND c.valid_until>now() AND c.last_error IS NULL;
 IF payload IS NULL THEN RETURN NULL; END IF;
 IF kind IN ('team_total','team_milestone') THEN
  SELECT jsonb_build_array(jsonb_build_object('name',v->>'name','avatar',v->>'avatar','score',v->'observed')),(v->>'observed')::numeric INTO teams,value
   FROM jsonb_array_elements(payload->'teams') v WHERE v->>'id'=p_context->>'team_id' AND jsonb_typeof(v->'observed')='number' LIMIT 1;
  label:=CASE WHEN kind='team_total' THEN 'Team Total' ELSE 'Fantasy Points' END;
 ELSIF kind IN ('player_points','player_milestone','player_h2h') THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('name',v->>'name','avatar',v->>'headshot','score',v->'current') ORDER BY v->>'id'),'[]') INTO teams
   FROM jsonb_array_elements(payload->'players') v WHERE jsonb_typeof(v->'current')='number' AND
    (v->>'id'=p_context->'metadata'->>'player_id' OR (kind='player_h2h' AND v->>'id'=p_context->'metadata'->>'opponent_player_id'));
  IF jsonb_array_length(teams)<>(CASE WHEN kind='player_h2h' THEN 2 ELSE 1 END) THEN RETURN NULL; END IF;
  IF kind='player_h2h' THEN label:='Scores'; ELSE label:='Fantasy Points';value:=(teams->0->>'score')::numeric; END IF;
 ELSIF kind='position_group' THEN
  FOREACH target IN ARRAY ARRAY['home','away'] LOOP
   ids:=p_context->'metadata'->(target||'_player_ids');
   IF jsonb_typeof(ids) IS DISTINCT FROM 'array' OR jsonb_array_length(ids)=0 THEN RETURN NULL; END IF;
   SELECT count(*),sum((v->>'current')::numeric) INTO count_found,group_score FROM jsonb_array_elements(payload->'players') v
    WHERE jsonb_typeof(v->'current')='number' AND v->>'id' IN (SELECT jsonb_array_elements_text(ids));
   IF count_found<>jsonb_array_length(ids) THEN RETURN NULL; END IF;
   SELECT teams||jsonb_build_array(jsonb_build_object('name',v->>'name','avatar',v->>'avatar','score',group_score)) INTO teams
    FROM jsonb_array_elements(payload->'teams') v WHERE v->>'id'=p_context->>(target||'_team_id') LIMIT 1;
  END LOOP;
  label:='Scores';
 ELSIF kind IN ('weekly_average','weekly_highest_score','weekly_high','weekly_low','weekly_any_200','weekly_any_below_100','weekly_count_150','weekly_count_projection') THEN
  IF kind='weekly_count_projection' THEN
   IF p_context->'metadata'->'projection_targets' IS NULL THEN RETURN NULL; END IF;
   SELECT count(*) FILTER(WHERE (v->>'observed')::numeric>(p_context->'metadata'->'projection_targets'->>(v->>'id'))::numeric) INTO value FROM jsonb_array_elements(payload->'teams') v;
   label:='Teams Above Projection';
  ELSE
   SELECT CASE WHEN kind='weekly_average' THEN avg((v->>'observed')::numeric)
    WHEN kind='weekly_count_150' THEN count(*) FILTER(WHERE (v->>'observed')::numeric>=150)
    WHEN kind IN ('weekly_low','weekly_any_below_100') THEN min((v->>'observed')::numeric)
    ELSE max((v->>'observed')::numeric) END INTO value FROM jsonb_array_elements(payload->'teams') v WHERE jsonb_typeof(v->'observed')='number';
   label:=CASE WHEN kind='weekly_average' THEN 'League Average' WHEN kind='weekly_count_150' THEN 'Teams Scoring 150+'
    WHEN kind IN ('weekly_low','weekly_any_below_100') THEN 'Lowest Score' ELSE 'Highest Score' END;
  END IF;
 ELSE RETURN NULL;
 END IF;
 IF teams IS NULL OR (value IS NULL AND label<>'Scores') THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('label',label,'current',true,'value',value,'teams',teams);
END $function$
;

CREATE OR REPLACE FUNCTION public.account_score_progress(p_league uuid, p_tickets uuid[] DEFAULT '{}'::uuid[], p_current jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_result jsonb;v_season integer;v_week integer;
begin
 if not sportsbook_private.is_member(p_league) then raise exception 'League access required';end if;
 if p_tickets is null or cardinality(p_tickets)>20 or array_position(p_tickets,null) is not null then raise exception 'At most 20 visible tickets required';end if;
 if p_current is not null and p_current<>'null'::jsonb then
  if jsonb_typeof(p_current)<>'object' or not(p_current ?& array['season','week'])
   or exists(select 1 from jsonb_object_keys(p_current) k where k not in ('season','week')) then raise exception 'Invalid current score period';end if;
  v_season:=(p_current->>'season')::integer;v_week:=(p_current->>'week')::integer;
  if v_season is null or v_week is null or v_week not between 1 and 18
   or v_season is distinct from (select nfl_season from public.leagues where id=p_league)
   then raise exception 'Invalid current score period';end if;
 end if;
 with visible as materialized (
  select id,nfl_season,market_week from public.tickets where league_id=p_league and id=any(p_tickets)
   and status='OPEN' and ticket_type<>'future'
 ), periods as (
  select nfl_season,market_week from visible union select v_season,v_week where v_week is not null
 ), players as (
  select distinct v.nfl_season,v.market_week,p.id from visible v join public.ticket_legs l on l.ticket_id=v.id
   cross join lateral(values(l.settlement_context->'metadata'->>'player_id'),(l.settlement_context->'metadata'->>'opponent_player_id')) p(id)
   where l.status='OPEN' and l.settlement_context->>'kind' in ('player_points','player_milestone','player_h2h') and p.id is not null
 ), observations as (
  select o.league_id,o.nfl_season,o.market_week,o.fetched_at,o.cadence_minutes,
   jsonb_build_object('teams',coalesce(o.payload->'teams','{}'::jsonb),'players',coalesce((
    select jsonb_object_agg(p.id,o.payload->'players'->p.id) from players p
    where p.nfl_season=o.nfl_season and p.market_week=o.market_week and o.payload->'players' ? p.id),'{}'::jsonb),
    'week_final',o.payload->'week_final','provider_observed_at',o.payload->'provider_observed_at',
    'observation_note',o.payload->'observation_note') as payload
   from public.ticket_score_observations o join periods p using(nfl_season,market_week) where o.league_id=p_league
 ) select coalesce(jsonb_agg(to_jsonb(o) order by nfl_season,market_week),'[]'::jsonb) into v_result from observations o;
 if octet_length(v_result::text)>262144 then raise exception 'Visible score response exceeds byte budget';end if;
 return v_result;
end $function$
;

CREATE OR REPLACE FUNCTION sportsbook_private.compact_shared_progress()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE body jsonb;players jsonb;teams jsonb;
BEGIN
 IF jsonb_typeof(NEW.payload->'teams') IS DISTINCT FROM 'object' OR jsonb_typeof(NEW.payload->'players') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Numeric score maps required';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(NEW.payload->'teams') WHERE jsonb_typeof(value)<>'number')
 OR EXISTS(SELECT 1 FROM jsonb_each(NEW.payload->'players') WHERE jsonb_typeof(value)<>'number') THEN RAISE EXCEPTION 'Invalid score observation';END IF;
 SELECT coalesce(jsonb_object_agg(t.id::text,NEW.payload->'teams'->t.id::text),'{}') INTO teams FROM public.teams t
 WHERE t.league_id=NEW.league_id AND NEW.payload->'teams' ? t.id::text;
 SELECT coalesce(jsonb_object_agg(p.id,NEW.payload->'players'->p.id),'{}') INTO players FROM (
  SELECT DISTINCT v.id FROM public.ticket_legs l JOIN public.tickets t ON t.id=l.ticket_id
  CROSS JOIN LATERAL (VALUES(l.settlement_context->'metadata'->>'player_id'),(l.settlement_context->'metadata'->>'opponent_player_id')) v(id)
  WHERE t.league_id=NEW.league_id AND t.nfl_season=NEW.nfl_season AND t.market_week=NEW.market_week
   AND t.status='OPEN' AND l.status='OPEN' AND v.id IS NOT NULL
 ) p WHERE NEW.payload->'players' ? p.id;
 SELECT coalesce(jsonb_object_agg(key,value),'{}') INTO body FROM jsonb_each(NEW.payload)
 WHERE key IN ('week_final','provider_observed_at','observation_note');
 NEW.payload:=body||jsonb_build_object('teams',teams,'players',players);
 IF octet_length(NEW.payload::text)>65536 THEN RAISE EXCEPTION 'Shared progress exceeds byte budget';END IF;
 RETURN NEW;
END $function$
;

