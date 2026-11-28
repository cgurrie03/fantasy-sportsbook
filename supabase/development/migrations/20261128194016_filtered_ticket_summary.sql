DO $$ BEGIN IF public.application_environment_identity()->>'project_ref' IS DISTINCT FROM 'whlcnlacueweaqpsupqs' THEN RAISE EXCEPTION 'Wrong release target';END IF;END $$;
BEGIN;
DO $$
DECLARE body text;old_summary text;new_summary text;
BEGIN
 body:=pg_get_functiondef('public.dev_ticket_history_page(uuid,boolean,text,integer,uuid,text,text,jsonb,integer)'::regprocedure);
 old_summary:=$old$(SELECT jsonb_build_object('count',count(*),'openStake',coalesce(sum(stake) FILTER(WHERE status='OPEN'),0)) FROM scope)$old$;
 new_summary:=$new$(SELECT jsonb_build_object(
  'count',count(*),'openStake',coalesce(sum(stake) FILTER(WHERE status='OPEN'),0),
  'openCount',count(*) FILTER(WHERE status='OPEN'),'wonCount',count(*) FILTER(WHERE status='WON'),
  'lostCount',count(*) FILTER(WHERE status='LOST'),'pushCount',count(*) FILTER(WHERE status='PUSH'),
  'voidCount',count(*) FILTER(WHERE status='VOIDED'),'totalStaked',coalesce(sum(stake),0),
  'returns',coalesce(sum(actual_payout) FILTER(WHERE status='WON'),0),
  'netProfit',coalesce(sum(CASE WHEN status='WON' THEN actual_payout-stake WHEN status='LOST' THEN -stake ELSE 0 END),0)
 ) FROM filtered)$new$;
 IF strpos(body,old_summary)=0 THEN RAISE EXCEPTION 'Ticket summary anchor changed';END IF;
 EXECUTE replace(body,old_summary,new_summary);
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
