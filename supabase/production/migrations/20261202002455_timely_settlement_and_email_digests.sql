-- Shared Development / Production upgrade. No accepted terms or historical payouts change.
CREATE FUNCTION boff_dev_internal.weekly_recap_due(p_at timestamptz DEFAULT now()) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT (extract(isodow FROM p_at AT TIME ZONE 'America/New_York')=2 AND extract(hour FROM p_at AT TIME ZONE 'America/New_York')>=8)
  OR (extract(isodow FROM p_at AT TIME ZONE 'America/New_York')=3 AND extract(hour FROM p_at AT TIME ZONE 'America/New_York')<5)
$$;
REVOKE ALL ON FUNCTION boff_dev_internal.weekly_recap_due(timestamptz) FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE body text; updated text; signature text; BEGIN
 FOREACH signature IN ARRAY ARRAY['sportsbook_private.user_settle_weekly_ticket(uuid,jsonb)','sportsbook_private.legacy_settle_weekly_ticket(uuid,jsonb)'] LOOP
  body:=pg_get_functiondef(to_regprocedure(signature));
  updated:=replace(body,'if v_pending then return','if v_pending and not v_lost then return');
  IF signature LIKE '%user_settle%' THEN
   updated:=replace(updated,'if v_ticket.status<>''OPEN'' then return','if v_ticket.status not in (''OPEN'',''LOST'') then return');
   updated:=replace(updated,'if v_pending and not v_lost then return',E'if v_ticket.status=''LOST'' then return jsonb_build_object(''duplicate'',true,''status'',''LOST'',''payout'',0); end if;\n if v_pending and not v_lost then return');
  END IF;
  IF updated=body THEN RAISE EXCEPTION 'Settlement contract changed: %',signature;END IF;
  EXECUTE updated;
 END LOOP;
 body:=pg_get_functiondef('public.settle_dev_ticket(uuid,jsonb)'::regprocedure);
 updated:=replace(body,' AND closes_at+interval ''6 hours''<=clock_timestamp()','');
 IF updated=body THEN RAISE EXCEPTION 'Worker settlement gate changed';END IF;
 EXECUTE updated;
 body:=pg_get_functiondef('boff_dev_internal.effective_communications(jsonb)'::regprocedure);
 updated:=replace(body,'coalesce((p_choices->kind->>''email'')::boolean,true)','coalesce((p_choices->kind->>''email'')::boolean,kind<>''settled'')');
 IF updated=body THEN RAISE EXCEPTION 'Communication defaults changed';END IF;
 EXECUTE updated;
 body:=pg_get_functiondef('public.dev_notification_candidates(uuid)'::regprocedure);
 updated:=replace(body,'e.kind IN (''opening'',''settled'',''credit'',''confirmation'',''recap'',''monday_watch'')','e.kind IN (''opening'',''credit'',''confirmation'',''recap'',''monday_watch'')');
 updated:=replace(updated,'extract(hour from now() AT TIME ZONE ''America/New_York'')>=5','extract(hour from now() AT TIME ZONE ''America/New_York'')>=8');
 updated:=replace(updated,'((extract(isodow from now() AT TIME ZONE ''America/New_York'')=2 AND extract(hour from now() AT TIME ZONE ''America/New_York'')>=8) OR (extract(isodow from now() AT TIME ZONE ''America/New_York'')=3 AND extract(hour from now() AT TIME ZONE ''America/New_York'')<5))','boff_dev_internal.weekly_recap_due(now())');
 updated:=replace(updated,'AND EXISTS(SELECT FROM public.league_result_weeks x WHERE x.league_id=p_league AND x.nfl_season=r.nfl_season AND x.market_week=r.market_week-1 AND x.final)','');
 updated:=replace(updated,'c.league_id=p_league AND c.user_id=e.user_id AND c.event_key=e.key','(c.league_id=p_league OR e.kind IN (''opening'',''recap'',''monday_watch'')) AND c.user_id=e.user_id AND c.event_key=e.key');
 IF updated=body OR updated LIKE '%e.kind IN (''opening'',''settled'',''credit''%' OR updated NOT LIKE '%weekly_recap_due(now())%' THEN RAISE EXCEPTION 'Notification candidate contract changed';END IF;
 EXECUTE updated;
END $$;

CREATE OR REPLACE FUNCTION public.dev_weekly_settlement_candidates(p_league uuid,p_season integer,p_week integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Result worker required';END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') FROM (
  SELECT t.id,t.market_week,(SELECT jsonb_agg(jsonb_build_object('id',l.id,'status',l.status,'actual_value',l.actual_value,
   'result_evidence',l.result_evidence,'accepted_line',l.accepted_line,
   'settlement_context',sportsbook_private.expand_receipt_context(l.settlement_context,l.context_bundle_id)) ORDER BY l.leg_number)
   FROM public.ticket_legs l WHERE l.ticket_id=t.id) ticket_legs
  FROM public.tickets t WHERE t.league_id=p_league AND t.nfl_season=p_season AND t.market_week<=p_week
   AND t.user_wallet_id IS NOT NULL AND t.ticket_type IS DISTINCT FROM 'future' AND t.status IN ('OPEN','LOST')
   AND EXISTS(SELECT FROM public.ticket_legs l WHERE l.ticket_id=t.id AND l.status='OPEN')
  ORDER BY t.market_week,t.placed_at,t.id LIMIT 200
 ) t);
END $$;
REVOKE ALL ON FUNCTION public.dev_weekly_settlement_candidates(uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dev_weekly_settlement_candidates(uuid,integer,integer) TO service_role;

-- A fixed window starts on the first eligible settlement; subsequent tickets do not extend it.
CREATE TABLE boff_dev_internal.settlement_email_batches(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES auth.users(id),
 started_at timestamptz NOT NULL,send_after timestamptz NOT NULL,completed_at timestamptz,
 CHECK(send_after=started_at+interval '30 minutes')
);
CREATE INDEX settlement_email_batches_due ON boff_dev_internal.settlement_email_batches(send_after) WHERE completed_at IS NULL;
CREATE INDEX settlement_email_batches_user ON boff_dev_internal.settlement_email_batches(user_id,send_after) WHERE completed_at IS NULL;
CREATE INDEX settlement_email_batches_retention ON boff_dev_internal.settlement_email_batches(completed_at) WHERE completed_at IS NOT NULL;
CREATE TABLE boff_dev_internal.settlement_email_tickets(
 ticket_id uuid PRIMARY KEY REFERENCES public.tickets(id),batch_id uuid NOT NULL REFERENCES boff_dev_internal.settlement_email_batches(id),
 league_id uuid NOT NULL REFERENCES public.leagues(id)
);
CREATE INDEX settlement_email_tickets_batch ON boff_dev_internal.settlement_email_tickets(batch_id);
ALTER TABLE boff_dev_internal.notification_capture ADD COLUMN scope_leagues uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE boff_dev_internal.settlement_email_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE boff_dev_internal.settlement_email_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON boff_dev_internal.settlement_email_batches,boff_dev_internal.settlement_email_tickets FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION boff_dev_internal.queue_settlement_email() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE account uuid;batch uuid; BEGIN
 IF OLD.status<>'OPEN' OR NEW.status NOT IN ('WON','LOST','PUSH','VOIDED') OR NEW.settled_at IS NULL THEN RETURN NEW;END IF;
 SELECT user_id INTO account FROM public.user_wallets WHERE id=NEW.user_wallet_id;
 IF account IS NULL OR NOT EXISTS(SELECT FROM auth.users WHERE id=account AND email_confirmed_at IS NOT NULL)
 OR NOT EXISTS(SELECT FROM boff_dev_internal.participant_links WHERE league_id=NEW.league_id AND user_id=account)
 OR NOT coalesce((SELECT (boff_dev_internal.effective_communications(choices)->'settled'->>'email')::boolean
  FROM boff_dev_internal.notification_choices WHERE league_id=NEW.league_id AND user_id=account),false) THEN RETURN NEW;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(account::text,20261201));
 SELECT id INTO batch FROM boff_dev_internal.settlement_email_batches WHERE user_id=account AND completed_at IS NULL
  AND send_after>now() ORDER BY started_at LIMIT 1 FOR UPDATE;
 IF batch IS NULL THEN INSERT INTO boff_dev_internal.settlement_email_batches(user_id,started_at,send_after)
  VALUES(account,now(),now()+interval '30 minutes') RETURNING id INTO batch;END IF;
 INSERT INTO boff_dev_internal.settlement_email_tickets(ticket_id,batch_id,league_id) VALUES(NEW.id,batch,NEW.league_id) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION boff_dev_internal.queue_settlement_email() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER queue_settlement_email AFTER UPDATE OF status ON public.tickets FOR EACH ROW EXECUTE FUNCTION boff_dev_internal.queue_settlement_email();

CREATE FUNCTION public.dev_settlement_email_batches() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb:='[]'; b record; item record; reports jsonb; report jsonb; edition jsonb; ticket jsonb; BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Mail worker required';END IF;
 DELETE FROM boff_dev_internal.settlement_email_tickets WHERE batch_id IN (SELECT id FROM boff_dev_internal.settlement_email_batches WHERE completed_at<now()-interval '45 days' ORDER BY completed_at LIMIT 100);
 DELETE FROM boff_dev_internal.settlement_email_batches WHERE id IN (SELECT expired_batch.id FROM boff_dev_internal.settlement_email_batches expired_batch WHERE completed_at<now()-interval '45 days' AND NOT EXISTS(SELECT FROM boff_dev_internal.settlement_email_tickets WHERE batch_id=expired_batch.id) ORDER BY completed_at LIMIT 100);
 FOR b IN SELECT * FROM boff_dev_internal.settlement_email_batches WHERE completed_at IS NULL AND send_after<=now() ORDER BY send_after LIMIT 10 LOOP
  reports:='[]';
  FOR item IN SELECT t.*,l.name,l.sleeper_league_id,w.team_id FROM boff_dev_internal.settlement_email_tickets t
   JOIN public.leagues l ON l.id=t.league_id JOIN public.user_wallets w ON w.league_id=l.id AND w.user_id=b.user_id
   WHERE t.batch_id=b.id AND EXISTS(SELECT FROM auth.users WHERE id=b.user_id AND email_confirmed_at IS NOT NULL)
    AND EXISTS(SELECT FROM boff_dev_internal.participant_links WHERE league_id=l.id AND user_id=b.user_id)
    AND coalesce((SELECT (boff_dev_internal.effective_communications(choices)->'settled'->>'email')::boolean FROM boff_dev_internal.notification_choices WHERE league_id=l.id AND user_id=b.user_id),false)
   ORDER BY l.name,t.ticket_id LOOP
   edition:=boff_dev_internal.email_edition_for_user(item.league_id,b.user_id,'settled',NULL,item.ticket_id);
   ticket:=edition->'tickets'->0;
   IF ticket IS NULL THEN CONTINUE;END IF;
   SELECT jsonb_build_object('id',item.league_id,'name',item.name,'path','/'||item.sleeper_league_id,'teamId',item.team_id,
    'week',t.market_week,'details',true,'payload',book.payload,'edition',jsonb_build_object('tickets',jsonb_build_array(ticket))) INTO report
    FROM public.tickets t JOIN public.dev_current_book book ON book.league_id=t.league_id WHERE t.id=item.ticket_id;
   IF report IS NOT NULL THEN reports:=reports||jsonb_build_array(report);END IF;
  END LOOP;
  IF jsonb_array_length(reports)=0 THEN UPDATE boff_dev_internal.settlement_email_batches SET completed_at=now() WHERE id=b.id;
  ELSE result:=result||jsonb_build_array(jsonb_build_object('id',b.id,'userId',b.user_id,'reports',reports));END IF;
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.dev_settlement_email_batches() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dev_settlement_email_batches() TO service_role;

CREATE FUNCTION public.dev_capture_settlement_batch(p_batch uuid,p_subject text,p_html text,p_text text,p_leagues uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE b record; primary_league uuid; BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Mail worker required';END IF;
 SELECT * INTO STRICT b FROM boff_dev_internal.settlement_email_batches WHERE id=p_batch FOR UPDATE;
 IF b.completed_at IS NOT NULL OR b.send_after>now() THEN RETURN;END IF;
 IF cardinality(p_leagues) NOT BETWEEN 1 AND 12 OR EXISTS(SELECT FROM unnest(p_leagues) l
  WHERE NOT EXISTS(SELECT FROM boff_dev_internal.settlement_email_tickets WHERE batch_id=b.id AND league_id=l)
  OR NOT EXISTS(SELECT FROM boff_dev_internal.participant_links WHERE user_id=b.user_id AND league_id=l)
  OR NOT coalesce((SELECT (boff_dev_internal.effective_communications(choices)->'settled'->>'email')::boolean FROM boff_dev_internal.notification_choices WHERE user_id=b.user_id AND league_id=l),false)) THEN RETURN;END IF;
 SELECT t.league_id INTO primary_league FROM boff_dev_internal.settlement_email_tickets t
 WHERE t.batch_id=b.id AND EXISTS(SELECT FROM boff_dev_internal.participant_links WHERE league_id=t.league_id AND user_id=b.user_id)
 AND coalesce((SELECT (boff_dev_internal.effective_communications(choices)->'settled'->>'email')::boolean FROM boff_dev_internal.notification_choices WHERE league_id=t.league_id AND user_id=b.user_id),false)
 ORDER BY t.league_id LIMIT 1;
 IF primary_league IS NULL THEN UPDATE boff_dev_internal.settlement_email_batches SET completed_at=now() WHERE id=b.id;RETURN;END IF;
 PERFORM public.dev_capture_notification(primary_league,b.user_id,'settlement-batch:'||b.id,'settled',p_subject,p_html,p_text);
 IF EXISTS(SELECT FROM boff_dev_internal.notification_capture WHERE user_id=b.user_id AND event_key='settlement-batch:'||b.id) THEN
  UPDATE boff_dev_internal.notification_capture SET scope_leagues=p_leagues
   WHERE user_id=b.user_id AND event_key='settlement-batch:'||b.id;
  UPDATE boff_dev_internal.settlement_email_batches SET completed_at=now() WHERE id=b.id;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.dev_capture_settlement_batch(uuid,text,text,text,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dev_capture_settlement_batch(uuid,text,text,text,uuid[]) TO service_role;

-- Serialize combined scheduled captures so concurrent league workers cannot send duplicates.
DO $$ DECLARE body text; updated text;BEGIN
 body:=pg_get_functiondef('public.dev_email_switcher(uuid,text,integer,uuid)'::regprocedure);
 updated:=replace(body,'IF coalesce((choice->>''email'')::boolean,true) THEN',
  'IF coalesce((choice->>''email'')::boolean,true) AND (
   (p_kind=''recap'') OR
   (p_kind=''credit'' AND boff_dev_internal.credit_email_allowed((item->>''id'')::uuid,p_user)) OR
   (p_kind IN (''opening'',''monday_watch'') AND EXISTS(SELECT FROM public.dev_current_book live JOIN public.sportsbook_boards b ON b.id=live.board_id
    WHERE live.league_id=(item->>''id'')::uuid AND b.market_week=p_week AND b.status=''published'' AND live.valid_until>now() AND live.last_error IS NULL))
  ) THEN');
 IF updated=body THEN RAISE EXCEPTION 'Combined report eligibility contract changed';END IF;
 EXECUTE updated;
 body:=pg_get_functiondef('public.dev_capture_notification(uuid,uuid,text,text,text,text,text)'::regprocedure);
 updated:=replace(body,'BEGIN',E'BEGIN\n IF p_kind IN (''opening'',''recap'',''monday_watch'') THEN\n  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text||p_key,20261202));\n  IF EXISTS(SELECT FROM boff_dev_internal.notification_capture WHERE user_id=p_user AND event_key=p_key AND kind=p_kind) THEN RETURN;END IF;\n END IF;');
 EXECUTE updated;
END $$;
CREATE FUNCTION public.dev_capture_combined_report(p_league uuid,p_user uuid,p_key text,p_kind text,p_subject text,p_html text,p_text text,p_leagues uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR p_kind NOT IN ('opening','recap','monday_watch','credit')
 OR cardinality(p_leagues) NOT BETWEEN 1 AND 12 OR NOT p_league=ANY(p_leagues) THEN RAISE EXCEPTION 'Invalid report scope';END IF;
 IF EXISTS(SELECT FROM unnest(p_leagues) l WHERE NOT EXISTS(SELECT FROM boff_dev_internal.participant_links WHERE league_id=l AND user_id=p_user)
  OR NOT coalesce((SELECT (boff_dev_internal.effective_communications(choices)->p_kind->>'email')::boolean FROM boff_dev_internal.notification_choices WHERE league_id=l AND user_id=p_user),true)) THEN RETURN;END IF;
 PERFORM public.dev_capture_notification(p_league,p_user,p_key,p_kind,p_subject,p_html,p_text);
 UPDATE boff_dev_internal.notification_capture SET scope_leagues=p_leagues WHERE league_id=p_league AND user_id=p_user AND event_key=p_key;
END $$;
REVOKE ALL ON FUNCTION public.dev_capture_combined_report(uuid,uuid,text,text,text,text,text,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dev_capture_combined_report(uuid,uuid,text,text,text,text,text,uuid[]) TO service_role;

CREATE FUNCTION boff_dev_internal.communication_scope_allowed(p_user uuid,p_kind text,p_leagues uuid[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT FROM unnest(p_leagues) l WHERE NOT EXISTS(SELECT FROM boff_dev_internal.participant_links WHERE user_id=p_user AND league_id=l)
  OR NOT coalesce((SELECT (boff_dev_internal.effective_communications(choices)->p_kind->>'email')::boolean FROM boff_dev_internal.notification_choices WHERE user_id=p_user AND league_id=l),p_kind<>'settled'))
$$;
REVOKE ALL ON FUNCTION boff_dev_internal.communication_scope_allowed(uuid,text,uuid[]) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE body text;updated text;BEGIN
 IF to_regprocedure('public.production_claim_communications(integer)') IS NOT NULL THEN
  body:=pg_get_functiondef('public.production_claim_communications(integer)'::regprocedure);
  updated:=replace(body,'WHERE c.created_at>=baseline','WHERE (c.kind<>''settled'' OR c.event_key LIKE ''settlement-batch:%'') AND c.created_at>=baseline');
  updated:=replace(updated,'u.id=d.user_id AND u.deleted_at IS NULL AND (','u.id=d.user_id AND u.deleted_at IS NULL AND boff_dev_internal.communication_scope_allowed(d.user_id,c.kind,c.scope_leagues) AND (');
  IF updated=body THEN RAISE EXCEPTION 'Production delivery contract changed';END IF;
  EXECUTE updated;
  UPDATE sportsbook_private.communication_deliveries d SET status='skipped',last_error='Individual settlement emails replaced by grouped summaries',lease_until=NULL
  FROM boff_dev_internal.notification_capture c WHERE (d.league_id,d.user_id,d.event_key)=(c.league_id,c.user_id,c.event_key)
   AND c.kind='settled' AND c.event_key NOT LIKE 'settlement-batch:%' AND d.status IN ('pending','failed');
 END IF;
END $$;
NOTIFY pgrst,'reload schema';
