-- Keep Development's economical dispatch gate, but wake for a due email batch.
DO $$ DECLARE body text;updated text;BEGIN
 IF to_regprocedure('boff_dev_internal.request_live_refresh()') IS NOT NULL THEN
  body:=pg_get_functiondef('boff_dev_internal.request_live_refresh()'::regprocedure);
  updated:=replace(body,'if not exists(select 1 from public.dev_live_cache where key=''nfl'' and next_refresh_at<=now() and lease_until<=now()) then return null; end if;',
   'if not exists(select 1 from public.dev_live_cache where key=''nfl'' and next_refresh_at<=now() and lease_until<=now())
    and not exists(select 1 from boff_dev_internal.settlement_email_batches where completed_at is null and send_after<=now()) then return null; end if;');
  IF updated=body THEN RAISE EXCEPTION 'Development dispatch gate changed';END IF;
  EXECUTE updated;
 END IF;
END $$;
