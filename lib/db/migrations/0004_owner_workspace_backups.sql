BEGIN;
-- A private, account-owned backup, NOT a shared team workspace or transaction ledger.
CREATE TABLE public.owner_workspace_backups (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 2000000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.owner_workspace_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_workspace_backups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_workspace_backups FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_workspace_backups TO authenticated;
CREATE POLICY owner_backup_select ON public.owner_workspace_backups FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY owner_backup_insert ON public.owner_workspace_backups FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY owner_backup_update ON public.owner_workspace_backups FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY owner_backup_delete ON public.owner_workspace_backups FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));
COMMIT;