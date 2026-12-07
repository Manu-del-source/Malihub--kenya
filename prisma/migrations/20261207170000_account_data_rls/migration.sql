-- Narrow notification and wishlist read role; jobs still create notifications.
BEGIN;
DO $role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'malihub_account_access') THEN
    CREATE ROLE malihub_account_access NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'malihub_account_access'
    AND (rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
    OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member = (SELECT oid FROM pg_roles WHERE rolname = 'malihub_account_access')) THEN
    RAISE EXCEPTION 'Unexpected privileges on malihub_account_access';
  END IF;
END
$role$;
GRANT malihub_account_access TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO malihub_account_access;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.notifications, public.wishlists TO malihub_account_access;
GRANT UPDATE (is_read) ON public.notifications TO malihub_account_access;
DROP POLICY IF EXISTS account_notification_select ON public.notifications;
DROP POLICY IF EXISTS account_notification_update ON public.notifications;
DROP POLICY IF EXISTS account_wishlist_select ON public.wishlists;
CREATE POLICY account_notification_select ON public.notifications FOR SELECT TO malihub_account_access
  USING (user_id::text = current_setting('app.user_id', true));
CREATE POLICY account_notification_update ON public.notifications FOR UPDATE TO malihub_account_access
  USING (user_id::text = current_setting('app.user_id', true))
  WITH CHECK (user_id::text = current_setting('app.user_id', true) AND is_read);
CREATE POLICY account_wishlist_select ON public.wishlists FOR SELECT TO malihub_account_access
  USING (user_id::text = current_setting('app.user_id', true));
COMMIT;
