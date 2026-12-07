-- Development-only: commissioner verification resends cannot deliver member mail.
DO $guard$ BEGIN
 IF public.application_environment_identity()->>'project_ref' IS DISTINCT FROM 'whlcnlacueweaqpsupqs' OR public.application_environment_identity()->>'environment' IS DISTINCT FROM 'development' THEN RAISE EXCEPTION 'Development environment required';END IF;
END $guard$;
DO $patch$
DECLARE body text;anchor text:=' PERFORM pg_advisory_xact_lock';
BEGIN
 body:=pg_get_functiondef('public.dev_member_verification_resend(uuid,uuid)'::regprocedure);
 IF strpos(body,'Verification delivery is disabled in Development.')=0 THEN
  IF strpos(body,anchor)=0 THEN RAISE EXCEPTION 'Verification resend guard anchor changed';END IF;
  EXECUTE replace(body,anchor,E' IF public.application_environment_identity()->>''environment''=''development'' THEN RAISE EXCEPTION ''Verification delivery is disabled in Development.'';END IF;\n'||anchor);
 END IF;
END $patch$;
