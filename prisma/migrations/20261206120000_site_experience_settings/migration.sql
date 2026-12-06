CREATE TABLE "site_experience_settings" (
  "id" VARCHAR(191) NOT NULL DEFAULT 'global',
  "season" VARCHAR(32) NOT NULL DEFAULT 'none',
  "message" VARCHAR(120),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "site_experience_settings_pkey" PRIMARY KEY ("id")
);
