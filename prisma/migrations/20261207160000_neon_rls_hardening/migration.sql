-- Dedicated row-level enforcement for the address book, plus default-deny
-- coverage of newer server-only tables. Keep owner-backed jobs unchanged.
-- Run before deploying code using malihub_address_access. No Neon Auth DDL.
BEGIN;
ALTER TABLE public.auth_session_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_price_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_invitation_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_experience_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_leads ENABLE ROW LEVEL SECURITY;

-- This role cannot log in or inherit privileges. The trusted application
-- connection explicitly switches to it only after resolving a verified user.
DO $role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'malihub_address_access') THEN
    CREATE ROLE malihub_address_access NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'malihub_address_access'
      AND (rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
  ) OR EXISTS (
    SELECT 1 FROM pg_auth_members WHERE member = (SELECT oid FROM pg_roles WHERE rolname = 'malihub_address_access')
  ) THEN
    RAISE EXCEPTION 'Unexpected privileges on malihub_address_access';
  END IF;
END
$role$;
GRANT malihub_address_access TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO malihub_address_access;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_addresses TO malihub_address_access;

-- Allow a reviewed manual production application before Prisma records it.
-- On reapplication replace only these four policies atomically.
DROP POLICY IF EXISTS address_owner_select ON public.delivery_addresses;
DROP POLICY IF EXISTS address_owner_insert ON public.delivery_addresses;
DROP POLICY IF EXISTS address_owner_update ON public.delivery_addresses;
DROP POLICY IF EXISTS address_owner_delete ON public.delivery_addresses;

CREATE POLICY address_owner_select ON public.delivery_addresses
  FOR SELECT TO malihub_address_access
  USING (user_id::text = current_setting('app.user_id', true));
CREATE POLICY address_owner_insert ON public.delivery_addresses
  FOR INSERT TO malihub_address_access
  WITH CHECK (user_id::text = current_setting('app.user_id', true)
    AND ((is_default AND default_key = user_id::text AND default_key IS NOT NULL)
      OR (NOT is_default AND default_key IS NULL)));
CREATE POLICY address_owner_update ON public.delivery_addresses
  FOR UPDATE TO malihub_address_access
  USING (user_id::text = current_setting('app.user_id', true))
  WITH CHECK (user_id::text = current_setting('app.user_id', true)
    AND ((is_default AND default_key = user_id::text AND default_key IS NOT NULL)
      OR (NOT is_default AND default_key IS NULL)));
CREATE POLICY address_owner_delete ON public.delivery_addresses
  FOR DELETE TO malihub_address_access
  USING (user_id::text = current_setting('app.user_id', true));

-- The other seven tables deliberately have no client policies; only
-- trusted server operations may access them. Do not grant write access
-- to the existing read-only probe role.
COMMIT;
