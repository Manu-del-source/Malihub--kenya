CREATE TABLE "admin_push_subscriptions" (
  "endpoint" TEXT PRIMARY KEY,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "admin_push_subscriptions_user_id_idx" ON "admin_push_subscriptions"("user_id");
ALTER TABLE "admin_push_subscriptions" ENABLE ROW LEVEL SECURITY;
