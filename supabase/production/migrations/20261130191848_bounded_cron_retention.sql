BEGIN;
DO $$ BEGIN IF public.application_environment_identity()->>'project_ref' IS DISTINCT FROM 'bmvjcdgxwxqalaohpsnw' THEN RAISE EXCEPTION 'Wrong environment';END IF;END $$;
DO $$ DECLARE body text;anchor text:=$old$WITH due AS(SELECT d.runid FROM cron.job_run_details d JOIN cron.job j USING(jobid)
 WHERE (j.jobname LIKE 'boff-%' OR j.jobname='sportsbook-weekly-worker') AND d.end_time IS NOT NULL
 AND d.end_time<now()-CASE WHEN d.status='succeeded' THEN interval '7 days' ELSE interval '30 days' END
 ORDER BY d.end_time LIMIT 2000) DELETE FROM cron.job_run_details d USING due WHERE d.runid=due.runid$old$;replacement text:=$new$WITH due AS MATERIALIZED (SELECT d.ctid FROM cron.job_run_details d
 WHERE d.jobid IN(SELECT jobid FROM cron.job WHERE jobname LIKE 'boff-%' OR jobname='sportsbook-weekly-worker')
 AND d.end_time IS NOT NULL AND d.end_time<now()-CASE WHEN d.status='succeeded' THEN interval '7 days' ELSE interval '30 days' END
 ORDER BY d.end_time LIMIT 500) DELETE FROM cron.job_run_details d USING due WHERE d.ctid=due.ctid$new$;BEGIN
 body:=pg_get_functiondef('boff_dev_internal.storage_maintenance(integer)'::regprocedure);
 IF strpos(body,anchor)=0 THEN RAISE EXCEPTION 'Cron retention anchor changed';END IF;
 body:=replace(body,anchor,replacement);
 EXECUTE body;
END $$;
COMMIT;
