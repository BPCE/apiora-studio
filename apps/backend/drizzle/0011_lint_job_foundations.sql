CREATE TYPE "public"."lint_job_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'superseded');--> statement-breakpoint
CREATE TABLE "project_spec_revisions" (
	"project_id" uuid NOT NULL,
	"revision" bigint NOT NULL,
	"content_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_spec_revisions_project_id_revision_pk" PRIMARY KEY("project_id","revision"),
	CONSTRAINT "project_spec_revisions_positive" CHECK ("project_spec_revisions"."revision" > 0),
	CONSTRAINT "project_spec_revisions_hash" CHECK ("project_spec_revisions"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "ruleset_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ruleset_id" uuid NOT NULL,
	"bundle_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ruleset_versions_hash" CHECK ("ruleset_versions"."bundle_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "lint_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"generation" bigint NOT NULL,
	"spec_revision" bigint NOT NULL,
	"ruleset_version_id" uuid NOT NULL,
	"engine_id" text NOT NULL,
	"policy_id" text NOT NULL,
	"status" "lint_job_status" DEFAULT 'queued' NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"lease_owner" text,
	"lease_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "lint_jobs_generation_positive" CHECK ("lint_jobs"."generation" > 0),
	CONSTRAINT "lint_jobs_attempts_valid" CHECK ("lint_jobs"."max_attempts" > 0 AND "lint_jobs"."attempt_count" >= 0 AND "lint_jobs"."attempt_count" <= "lint_jobs"."max_attempts"),
	CONSTRAINT "lint_jobs_engine_policy_nonempty" CHECK (length(trim("lint_jobs"."engine_id")) > 0 AND length(trim("lint_jobs"."policy_id")) > 0),
	CONSTRAINT "lint_jobs_lease_valid" CHECK ((
    "lint_jobs"."status" = 'running' AND "lint_jobs"."lease_owner" IS NOT NULL AND length(trim("lint_jobs"."lease_owner")) > 0 AND "lint_jobs"."lease_token" IS NOT NULL AND "lint_jobs"."lease_expires_at" IS NOT NULL
  ) OR (
    "lint_jobs"."status" <> 'running' AND "lint_jobs"."lease_owner" IS NULL AND "lint_jobs"."lease_token" IS NULL AND "lint_jobs"."lease_expires_at" IS NULL
  )),
	CONSTRAINT "lint_jobs_finished_valid" CHECK (("lint_jobs"."status" IN ('queued', 'running')) = ("lint_jobs"."finished_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "spec_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "requested_generation" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "requested_job_id" uuid;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "published_generation" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "published_job_id" uuid;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "published_spec_revision" bigint;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "published_ruleset_version_id" uuid;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "published_engine_id" text;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD COLUMN "published_policy_id" text;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD CONSTRAINT "project_spec_revisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD CONSTRAINT "ruleset_versions_ruleset_id_rulesets_id_fk" FOREIGN KEY ("ruleset_id") REFERENCES "public"."rulesets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_ruleset_version_id_ruleset_versions_id_fk" FOREIGN KEY ("ruleset_version_id") REFERENCES "public"."ruleset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lint_jobs" ADD CONSTRAINT "lint_jobs_project_id_spec_revision_project_spec_revisions_project_id_revision_fk" FOREIGN KEY ("project_id","spec_revision") REFERENCES "public"."project_spec_revisions"("project_id","revision") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ruleset_versions_content_unique" ON "ruleset_versions" USING btree ("ruleset_id","bundle_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "lint_jobs_request_unique" ON "lint_jobs" USING btree ("project_id","request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lint_jobs_generation_unique" ON "lint_jobs" USING btree ("project_id","generation");--> statement-breakpoint
CREATE INDEX "lint_jobs_claim_idx" ON "lint_jobs" USING btree ("engine_id","available_at","created_at","id") WHERE "lint_jobs"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "lint_jobs_expired_idx" ON "lint_jobs" USING btree ("lease_expires_at","id") WHERE "lint_jobs"."status" = 'running';--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD CONSTRAINT "project_lint_state_requested_job_id_lint_jobs_id_fk" FOREIGN KEY ("requested_job_id") REFERENCES "public"."lint_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD CONSTRAINT "project_lint_state_published_job_id_lint_jobs_id_fk" FOREIGN KEY ("published_job_id") REFERENCES "public"."lint_jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD CONSTRAINT "project_lint_state_published_ruleset_version_id_ruleset_versions_id_fk" FOREIGN KEY ("published_ruleset_version_id") REFERENCES "public"."ruleset_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_spec_revision_nonnegative" CHECK ("projects"."spec_revision" >= 0);--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD CONSTRAINT "project_lint_state_generations_valid" CHECK ("project_lint_state"."published_generation" >= 0 AND "project_lint_state"."requested_generation" >= "project_lint_state"."published_generation");--> statement-breakpoint
-- Input identities are append-only; object storage/promotion is added in later lots.
CREATE FUNCTION "reject_lint_input_update"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Lint input identities are immutable' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "project_spec_revisions_immutable" BEFORE UPDATE ON "project_spec_revisions"
FOR EACH ROW EXECUTE FUNCTION "reject_lint_input_update"();
--> statement-breakpoint
CREATE TRIGGER "ruleset_versions_immutable" BEFORE UPDATE ON "ruleset_versions"
FOR EACH ROW EXECUTE FUNCTION "reject_lint_input_update"();
