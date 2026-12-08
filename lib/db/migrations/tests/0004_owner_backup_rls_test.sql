-- CI only: mock Supabase Auth objects in the disposable PostgreSQL test instance.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE SET search_path='' AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
\ir ../0003_supabase_api_privilege_hardening.sql
\ir ../0004_owner_workspace_backups.sql
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.app_sync_authenticated_user(uuid,text,text,text)','execute') THEN RAISE EXCEPTION 'Identity RPC exposed'; END IF;
 IF has_table_privilege('anon','public.owner_workspace_backups','select') THEN RAISE EXCEPTION 'Anonymous backup access'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
INSERT INTO public.owner_workspace_backups(user_id,payload) VALUES ('11111111-1111-4111-8111-111111111111','{"test":1}');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.owner_workspace_backups) <> 1 THEN RAISE EXCEPTION 'Owner read failed'; END IF;
 BEGIN
  INSERT INTO public.owner_workspace_backups(user_id,payload) VALUES ('22222222-2222-4222-8222-222222222222','{}');
  RAISE EXCEPTION 'Cross-user insert allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.owner_workspace_backups) <> 0 THEN RAISE EXCEPTION 'Cross-user read allowed'; END IF;
 UPDATE public.owner_workspace_backups SET revision=2 WHERE user_id='11111111-1111-4111-8111-111111111111';
 IF FOUND THEN RAISE EXCEPTION 'Cross-user update allowed'; END IF;
END $$;
INSERT INTO public.owner_workspace_backups(user_id,payload) VALUES ('22222222-2222-4222-8222-222222222222','{"test":2}');
RESET ROLE;
