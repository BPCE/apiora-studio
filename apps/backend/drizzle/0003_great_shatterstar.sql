DROP TABLE "project_step_drafts" CASCADE;--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "current_revision_id";--> statement-breakpoint
ALTER TABLE "projects" DROP COLUMN "draft_version";--> statement-breakpoint
DROP TYPE "public"."project_status";