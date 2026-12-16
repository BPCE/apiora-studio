ALTER TYPE "public"."lint_job_status" ADD VALUE 'degraded' BEFORE 'failed';--> statement-breakpoint
DROP INDEX "lint_jobs_generation_unique";--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "protocol_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "publication_mode" text DEFAULT 'primary' NOT NULL;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "shadow_of_job_id" uuid;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "result_quality" text;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "result_diagnostics" jsonb;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "result_raw_diagnostics" jsonb;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "last_error_code" text;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "last_error_summary" text;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_shadow_of_job_id_lint_jobs_id_fk" FOREIGN KEY ("shadow_of_job_id") REFERENCES "public"."lint_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lint_jobs_shadow_unique" ON "lint_jobs" USING btree ("shadow_of_job_id","engine_id","policy_id","protocol_version") WHERE "lint_jobs"."publication_mode" = 'shadow';--> statement-breakpoint
CREATE UNIQUE INDEX "lint_jobs_generation_unique" ON "lint_jobs" USING btree ("project_id","generation") WHERE "lint_jobs"."publication_mode" = 'primary';--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_protocol_valid" CHECK ("lint_jobs"."protocol_version" > 0);--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_mode_valid" CHECK (("lint_jobs"."publication_mode" = 'primary' AND "lint_jobs"."shadow_of_job_id" IS NULL) OR ("lint_jobs"."publication_mode" = 'shadow' AND "lint_jobs"."shadow_of_job_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_quality_valid" CHECK ("lint_jobs"."result_quality" IS NULL OR "lint_jobs"."result_quality" IN ('complete','degraded','failed'));--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_shadow_result_valid" CHECK ("lint_jobs"."publication_mode" <> 'shadow' OR
      CASE "lint_jobs"."status"::text
        WHEN 'succeeded' THEN "lint_jobs"."result_quality" IS NOT DISTINCT FROM 'complete' AND "lint_jobs"."result_diagnostics" IS NOT NULL AND "lint_jobs"."result_raw_diagnostics" IS NOT NULL
        WHEN 'degraded' THEN "lint_jobs"."result_quality" IS NOT DISTINCT FROM 'degraded' AND "lint_jobs"."result_diagnostics" IS NOT NULL AND "lint_jobs"."result_raw_diagnostics" IS NOT NULL
        WHEN 'failed' THEN "lint_jobs"."result_quality" IS NOT DISTINCT FROM 'failed'
        ELSE true END);