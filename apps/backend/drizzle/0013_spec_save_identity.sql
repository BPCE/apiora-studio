ALTER TABLE "project_spec_revisions" ADD COLUMN "save_request_id" uuid;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD COLUMN "request_hash" text;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD COLUMN "expected_revision" bigint;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD CONSTRAINT "project_spec_revisions_save_request" UNIQUE("project_id","save_request_id");--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD CONSTRAINT "project_spec_revisions_save_identity" CHECK (
      ("project_spec_revisions"."save_request_id" IS NULL AND "project_spec_revisions"."request_hash" IS NULL AND "project_spec_revisions"."expected_revision" IS NULL)
      OR ("project_spec_revisions"."save_request_id" IS NOT NULL AND "project_spec_revisions"."request_hash" IS NOT NULL
        AND "project_spec_revisions"."request_hash" ~ '^[0-9a-f]{64}$' AND "project_spec_revisions"."expected_revision" IS NOT NULL
        AND "project_spec_revisions"."expected_revision" = "project_spec_revisions"."revision" - 1 AND "project_spec_revisions"."snapshot_key" IS NOT NULL));