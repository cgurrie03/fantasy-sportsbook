-- Run ONLY inside BEGIN / ROLLBACK after the proposed migration on Development.
DO $$ DECLARE t record; account uuid; owner_id uuid; outcomes jsonb; response jsonb; wallet_balance numeric; batch uuid; deadline timestamptz; BEGIN
 IF public.application_environment_identity()->>'project_ref'<>'whlcnlacueweaqpsupqs' THEN RAISE EXCEPTION 'Development rehearsal only';END IF;
 IF boff_dev_internal.weekly_recap_due('2027-01-05T12:59:00Z') OR NOT boff_dev_internal.weekly_recap_due('2027-01-05T13:00:00Z')
 OR boff_dev_internal.weekly_recap_due('2027-07-06T11:59:00Z') OR NOT boff_dev_internal.weekly_recap_due('2027-07-06T12:00:00Z')
 THEN RAISE EXCEPTION 'Recap must begin at 8 AM Eastern in standard and daylight time';END IF;
 SELECT x.* INTO STRICT t FROM public.tickets x WHERE x.user_wallet_id IS NOT NULL AND x.ticket_type IS DISTINCT FROM 'future'
 AND (SELECT count(*) FROM public.ticket_legs WHERE ticket_id=x.id)>=2 LIMIT 1;
 SELECT user_id,balance INTO account,wallet_balance FROM public.user_wallets WHERE id=t.user_wallet_id;
 SELECT m.user_id INTO STRICT owner_id FROM sportsbook_private.platform_owner p JOIN public.league_memberships m ON m.id=p.membership_id;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);PERFORM set_config('request.jwt.claim.role','service_role',true);
 IF boff_dev_internal.effective_communications('{}')->'settled'->>'email'<>'false' THEN RAISE EXCEPTION 'Default settlement email must be off';END IF;
 INSERT INTO boff_dev_internal.notification_choices(league_id,user_id,choices) VALUES(t.league_id,account,'{"settled":{"email":true,"details":true}}')
 ON CONFLICT(league_id,user_id) DO UPDATE SET choices=excluded.choices;
 UPDATE public.tickets SET status='OPEN',settled_at=NULL,actual_payout=0 WHERE id=t.id;
 UPDATE public.ticket_legs SET status='OPEN',actual_value=NULL,result_evidence='' WHERE ticket_id=t.id;
 SELECT jsonb_agg(jsonb_build_object('id',id,'status',CASE WHEN n=1 THEN 'LOST' ELSE 'OPEN' END,'actual_value',CASE WHEN n=1 THEN 0 ELSE NULL END,'evidence','Rollback-only settlement rehearsal') ORDER BY n)
 INTO outcomes FROM (SELECT id,row_number()over(order by leg_number) n FROM public.ticket_legs WHERE ticket_id=t.id) x;
 response:=public.settle_dev_ticket(t.id,outcomes);
 IF response->>'status'<>'LOST' THEN RAISE EXCEPTION 'Lost leg must settle ticket with pending legs';END IF;
 IF NOT EXISTS(SELECT FROM public.ticket_legs WHERE ticket_id=t.id AND status='OPEN') THEN RAISE EXCEPTION 'Unplayed legs were fabricated';END IF;
 IF (SELECT balance FROM public.user_wallets WHERE id=t.user_wallet_id)<>wallet_balance THEN RAISE EXCEPTION 'Losing ticket changed balance';END IF;
 SELECT b.id,b.send_after INTO STRICT batch,deadline FROM boff_dev_internal.settlement_email_batches b JOIN boff_dev_internal.settlement_email_tickets i ON i.batch_id=b.id WHERE i.ticket_id=t.id;
 IF deadline<>transaction_timestamp()+interval '30 minutes' THEN RAISE EXCEPTION 'Collection window must start at settlement';END IF;
 response:=public.settle_dev_ticket(t.id,outcomes);
 IF response->>'duplicate'<>'true' OR (SELECT count(*) FROM boff_dev_internal.settlement_email_tickets WHERE ticket_id=t.id)<>1 THEN RAISE EXCEPTION 'Duplicate settlement is not idempotent';END IF;
 SELECT jsonb_agg(CASE WHEN x->>'status'='OPEN' THEN x||'{"status":"WON","actual_value":20}'::jsonb ELSE x END) INTO outcomes FROM jsonb_array_elements(outcomes) x;
 response:=public.settle_dev_ticket(t.id,outcomes);
 IF response->>'status'<>'LOST' OR EXISTS(SELECT FROM public.ticket_legs WHERE ticket_id=t.id AND status='OPEN')
 OR (SELECT balance FROM public.user_wallets WHERE id=t.user_wallet_id)<>wallet_balance THEN RAISE EXCEPTION 'Late leg grading changed settled loss or balance';END IF;
 IF jsonb_array_length(public.dev_settlement_email_batches())<>0 THEN RAISE EXCEPTION 'Email became due before collection window';END IF;
 UPDATE boff_dev_internal.settlement_email_batches SET started_at=now()-interval '31 minutes',send_after=now()-interval '1 minute' WHERE id=batch;
 IF jsonb_array_length(public.dev_settlement_email_batches())<>1 THEN RAISE EXCEPTION 'Due batch not returned';END IF;
 PERFORM public.dev_capture_settlement_batch(batch,'Rollback-only test','<p>Rollback-only test</p>','Rollback-only test',ARRAY[t.league_id]);
 IF NOT EXISTS(SELECT FROM boff_dev_internal.settlement_email_batches WHERE id=batch AND completed_at IS NOT NULL) THEN RAISE EXCEPTION 'Batch capture not completed';END IF;
 PERFORM public.dev_capture_settlement_batch(batch,'Duplicate','<p>Duplicate</p>','Duplicate',ARRAY[t.league_id]);
 IF (SELECT count(*) FROM boff_dev_internal.notification_capture WHERE event_key='settlement-batch:'||batch)<>1 THEN RAISE EXCEPTION 'Batch duplicated';END IF;
END $$;
