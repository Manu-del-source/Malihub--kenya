-- A private, transactional outbox. It stores only event identifiers and
-- non-personal commerce amounts; no customer names, emails, addresses or messages.
BEGIN;
CREATE TABLE public.admin_telegram_alerts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('REGISTRATION', 'ORDER_PLACED', 'PAYMENT_VERIFIED', 'SUPPORT_REQUESTED')),
  target_id UUID NOT NULL,
  order_number TEXT,
  amount_cents INTEGER,
  currency TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SENT')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  available_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMPTZ(6)
);
CREATE INDEX admin_telegram_alerts_status_available_at_idx ON public.admin_telegram_alerts(status, available_at);
ALTER TABLE public.admin_telegram_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_telegram_alerts FROM PUBLIC;

-- SECURITY INVOKER (default): the backend database owner writes the outbox
-- alongside its normal application writes. No new elevated role is granted.
CREATE FUNCTION public.queue_malihub_registration_alert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.auth_user_id IS NOT NULL AND NEW.role = 'BUYER' THEN
    INSERT INTO public.admin_telegram_alerts(id, kind, target_id)
    VALUES ('registration:' || NEW.id, 'REGISTRATION', NEW.id)
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_malihub_registration_alert AFTER INSERT ON public.users
FOR EACH ROW EXECUTE FUNCTION public.queue_malihub_registration_alert();

CREATE FUNCTION public.queue_malihub_order_alert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.status = 'PENDING' THEN
    INSERT INTO public.admin_telegram_alerts(id, kind, target_id, order_number, amount_cents, currency)
    VALUES ('order:' || NEW.id, 'ORDER_PLACED', NEW.id, NEW.order_number, NEW.total_cents, 'KES')
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_malihub_order_alert AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.queue_malihub_order_alert();

-- Only the existing provider-verified transition to SUCCESS (which also sets
-- paid_at) produces a payment alert. It is NOT a claim that delivery occurred.
CREATE FUNCTION public.queue_malihub_payment_alert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.provider = 'PAYSTACK' AND NEW.status = 'SUCCESS' AND OLD.status <> 'SUCCESS' AND NEW.paid_at IS NOT NULL THEN
    INSERT INTO public.admin_telegram_alerts(id, kind, target_id, order_number, amount_cents, currency)
    SELECT 'payment:' || NEW.id, 'PAYMENT_VERIFIED', NEW.order_id, o.order_number, NEW.amount_cents, NEW.currency
    FROM public.orders o WHERE o.id = NEW.order_id
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_malihub_payment_alert AFTER UPDATE OF status ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.queue_malihub_payment_alert();

CREATE FUNCTION public.queue_malihub_support_alert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.subject = 'MaliBot human support' THEN
    INSERT INTO public.admin_telegram_alerts(id, kind, target_id)
    VALUES ('support:' || NEW.id, 'SUPPORT_REQUESTED', NEW.id)
    ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_malihub_support_alert AFTER INSERT ON public.support_tickets
FOR EACH ROW EXECUTE FUNCTION public.queue_malihub_support_alert();
COMMIT;
