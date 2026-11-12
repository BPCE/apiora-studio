ALTER TABLE "project_spec_revisions" ADD COLUMN "snapshot_bucket" text;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD COLUMN "snapshot_key" text;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD COLUMN "snapshot_version_id" text;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD COLUMN "snapshot_bytes" integer;--> statement-breakpoint
ALTER TABLE "project_spec_revisions" ADD CONSTRAINT "project_spec_revisions_snapshot_reference" CHECK (("project_spec_revisions"."snapshot_bucket" IS NULL AND "project_spec_revisions"."snapshot_key" IS NULL AND "project_spec_revisions"."snapshot_version_id" IS NULL AND "project_spec_revisions"."snapshot_bytes" IS NULL)
        OR ("project_spec_revisions"."snapshot_bucket" IS NOT NULL AND length("project_spec_revisions"."snapshot_bucket") > 0
          AND "project_spec_revisions"."snapshot_key" IS NOT NULL AND length("project_spec_revisions"."snapshot_key") > 0
          AND "project_spec_revisions"."snapshot_bytes" IS NOT NULL AND "project_spec_revisions"."snapshot_bytes" >= 0
          AND ("project_spec_revisions"."snapshot_version_id" IS NULL OR length("project_spec_revisions"."snapshot_version_id") > 0)));