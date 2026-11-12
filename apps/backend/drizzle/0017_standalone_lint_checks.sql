ALTER TABLE "lint_jobs" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lint_jobs" ALTER COLUMN "generation" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lint_jobs" ALTER COLUMN "spec_revision" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "check_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lint_jobs_check_request_unique" ON "lint_jobs" USING btree ("workspace_id","request_id") WHERE "lint_jobs"."project_id" IS NULL;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_input_shape" CHECK (("lint_jobs"."project_id" IS NOT NULL AND "lint_jobs"."generation" IS NOT NULL AND "lint_jobs"."spec_revision" IS NOT NULL AND "lint_jobs"."workspace_id" IS NULL AND "lint_jobs"."check_snapshot" IS NULL AND "lint_jobs"."expires_at" IS NULL) OR ("lint_jobs"."project_id" IS NULL AND "lint_jobs"."generation" IS NULL AND "lint_jobs"."spec_revision" IS NULL AND "lint_jobs"."workspace_id" IS NOT NULL AND "lint_jobs"."check_snapshot" IS NOT NULL AND "lint_jobs"."expires_at" IS NOT NULL AND "lint_jobs"."publication_mode" = 'primary'));