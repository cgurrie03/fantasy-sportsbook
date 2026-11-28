DO $$ BEGIN IF public.application_environment_identity()->>'project_ref' IS DISTINCT FROM 'bmvjcdgxwxqalaohpsnw' THEN RAISE EXCEPTION 'Wrong release target';END IF;END $$;
BEGIN;
-- Display attribution is separate from financial ownership and personal access.
CREATE TABLE IF NOT EXISTS boff_dev_internal.legacy_bettor_display(
 league_id uuid NOT NULL REFERENCES public.leagues,
 team_id uuid NOT NULL REFERENCES public.teams,
 season integer NOT NULL,
 display_name text NOT NULL,
 participant_id uuid NOT NULL,
 reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(league_id,team_id,season)
);
ALTER TABLE boff_dev_internal.legacy_bettor_display ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON boff_dev_internal.legacy_bettor_display FROM PUBLIC,anon,authenticated,service_role;

-- Snapshot the owner-authorized team-to-manager attribution. Do not let future
-- manager replacements silently reassign old display identities.
INSERT INTO boff_dev_internal.legacy_bettor_display(league_id,team_id,season,display_name,participant_id,reason)
SELECT DISTINCT t.league_id,t.team_id,t.nfl_season,p.display_name,coalesce(w.id,t.team_id),
 CASE WHEN p.is_co_manager THEN 'Owner confirmed older Diabloo tickets belong to Nelson Barboza (nellyknowsball).'
 ELSE 'Owner authorized attribution of older team-owned tickets to the mapped manager.' END
FROM public.tickets t JOIN public.leagues l ON l.id=t.league_id
JOIN LATERAL (
 SELECT c.user_id,c.display_name,true AS is_co_manager FROM boff_dev_internal.co_manager_links c
 WHERE c.league_id=t.league_id AND c.team_id=t.team_id AND c.display_name='Nelson Barboza'
 UNION ALL
 SELECT m.user_id,m.display_name,false FROM public.league_memberships m
 WHERE m.league_id=t.league_id AND m.team_id=t.team_id AND nullif(trim(m.display_name),'') IS NOT NULL
 ORDER BY is_co_manager DESC LIMIT 1
) p ON true
LEFT JOIN public.user_wallets w ON w.league_id=t.league_id AND w.user_id=p.user_id
WHERE l.sleeper_league_id='1312126153980391424' AND t.user_wallet_id IS NULL AND t.bettor_display_name IS NULL
ON CONFLICT DO NOTHING;

DO $$
DECLARE body text;columns_sql text;wallet_sql text;joins_sql text;scope_start integer;filter_start integer;scope_sql text;
BEGIN
 body:=pg_get_functiondef('public.dev_ticket_history_page(uuid,boolean,text,integer,uuid,text,text,jsonb,integer)'::regprocedure);
 SELECT string_agg('t.'||quote_ident(attname),',' ORDER BY attnum) INTO columns_sql
 FROM pg_attribute WHERE attrelid='public.tickets'::regclass AND attnum>0 AND NOT attisdropped
 AND attname NOT IN('user_wallet_id','bettor_display_name');
 wallet_sql:='t.user_wallet_id';joins_sql:='';
 -- Preserve Production's previously reviewed individual legacy routes.
 IF strpos(body,'legacy.wallet_id')>0 THEN
  wallet_sql:='coalesce(t.user_wallet_id,legacy.wallet_id)';
  joins_sql:=' LEFT JOIN sportsbook_private.production_legacy_routes legacy ON legacy.ticket_id=t.id';
 END IF;
 scope_sql:=' SELECT '||columns_sql||','||wallet_sql||' AS user_wallet_id,'||
 'coalesce(t.bettor_display_name,person.display_name,mapped.display_name) AS bettor_display_name,'||
 'coalesce('||wallet_sql||',mapped.participant_id,t.team_id) AS display_participant_id FROM public.tickets t'||joins_sql||
 ' LEFT JOIN public.user_wallets person ON person.id='||wallet_sql||
 ' LEFT JOIN boff_dev_internal.legacy_bettor_display mapped ON mapped.league_id=t.league_id AND mapped.team_id=t.team_id AND mapped.season=t.nfl_season'||
 ' WHERE t.league_id=p_league AND (NOT p_mine OR '||wallet_sql||' IN(SELECT id FROM public.user_wallets WHERE league_id=p_league AND user_id=auth.uid()))';
 scope_start:=strpos(body,'WITH scope AS NOT MATERIALIZED (');filter_start:=strpos(body,'), filtered AS NOT MATERIALIZED (');
 IF scope_start=0 OR filter_start<=scope_start THEN RAISE EXCEPTION 'History scope anchor changed';END IF;
 body:=left(body,scope_start-1)||'WITH scope AS NOT MATERIALIZED ('||scope_sql||E'\n '||substr(body,filter_start);
 IF strpos(body,'t.user_wallet_id=p_participant OR (t.user_wallet_id IS NULL AND t.team_id=p_participant)')=0
 AND strpos(body,'t.display_participant_id=p_participant')=0 THEN RAISE EXCEPTION 'Participant filter anchor changed';END IF;
 body:=replace(body,'t.user_wallet_id=p_participant OR (t.user_wallet_id IS NULL AND t.team_id=p_participant)','t.display_participant_id=p_participant');
 body:=replace(body,'coalesce(s.user_wallet_id,s.team_id)','s.display_participant_id');
 EXECUTE body;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
