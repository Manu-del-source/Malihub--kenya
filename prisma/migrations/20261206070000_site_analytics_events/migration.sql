CREATE TABLE "site_analytics_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "visitor_hash" TEXT NOT NULL,
  "event_name" TEXT NOT NULL,
  "page_path" TEXT NOT NULL,
  "referrer_host" TEXT,
  "device_type" TEXT NOT NULL DEFAULT 'unknown',
  "event_data" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "site_analytics_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "site_analytics_events_created_at_idx" ON "site_analytics_events"("created_at");
CREATE INDEX "site_analytics_events_event_name_created_at_idx" ON "site_analytics_events"("event_name", "created_at");
CREATE INDEX "site_analytics_events_visitor_hash_created_at_idx" ON "site_analytics_events"("visitor_hash", "created_at");
