-- The service worker may fail closed after a pricing/publish error, without
-- being allowed to replace a book payload or accepted market terms via REST.
GRANT UPDATE(last_error,valid_until) ON public.dev_current_book TO service_role;
DO $$ BEGIN
 IF has_column_privilege('anon','public.dev_current_book','last_error','UPDATE')
 OR has_column_privilege('authenticated','public.dev_current_book','valid_until','UPDATE') THEN
  RAISE EXCEPTION 'Browser roles must not control board freshness';
 END IF;
END $$;
