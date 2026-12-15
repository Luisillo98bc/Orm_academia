CREATE TABLE "facebook_campaigns" (
    "cohort_id" UUID NOT NULL,
    "facebook_post_id" VARCHAR(100),
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "facebook_campaigns_pkey" PRIMARY KEY ("cohort_id"),
    CONSTRAINT "facebook_campaigns_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
