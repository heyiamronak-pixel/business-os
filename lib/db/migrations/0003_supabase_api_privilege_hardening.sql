BEGIN;
-- The normalized business tables and identity helpers belong to the verified API,
-- not the browser-facing Data API. Supabase default grants must be explicit.
REVOKE ALL ON TABLE public.app_users, public.businesses, public.business_memberships,
 public.user_preferences, public.branches, public.audit_logs, public.products,
 public.customers, public.sales, public.sale_items, public.inventory_movements,
 public.expenses, public.revenue_targets, public.business_tasks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_current_user_id(), public.app_is_business_member(uuid),
 public.app_is_business_creator(uuid), public.app_has_business_role(uuid, public.membership_role[]),
 public.app_sync_authenticated_user(uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_current_user_id(), public.app_is_business_member(uuid),
 public.app_is_business_creator(uuid), public.app_has_business_role(uuid, public.membership_role[]),
 public.app_sync_authenticated_user(uuid,text,text,text) TO business_sutra_runtime;
ALTER FUNCTION public.app_current_user_id() SET search_path = '';
COMMIT;