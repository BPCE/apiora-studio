CREATE TYPE "public"."project_status" AS ENUM('draft', 'in_progress', 'review', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."project_step" AS ENUM('info', 'needs', 'paths', 'modeling', 'security', 'endpoints');--> statement-breakpoint
CREATE TYPE "public"."project_type" AS ENUM('rest', 'asyncapi', 'arazzo');--> statement-breakpoint
CREATE TYPE "public"."spec_family" AS ENUM('openapi', 'asyncapi', 'arazzo');--> statement-breakpoint
CREATE TABLE "project_step_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"step" "project_step" NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"draft_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"project_type" "project_type" DEFAULT 'rest' NOT NULL,
	"spec_family" "spec_family" DEFAULT 'openapi' NOT NULL,
	"spec_version" text DEFAULT '3.0.3' NOT NULL,
	"document_version" text DEFAULT '1.0.0' NOT NULL,
	"status" "project_status" DEFAULT 'draft' NOT NULL,
	"current_step" "project_step" DEFAULT 'info' NOT NULL,
	"current_revision_id" uuid,
	"draft_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "project_step_drafts" ADD CONSTRAINT "project_step_drafts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_step_drafts_project_step_unique" ON "project_step_drafts" USING btree ("project_id","step");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_workspace_slug_unique" ON "projects" USING btree ("workspace_id","slug");--> statement-breakpoint
CREATE INDEX "projects_workspace_updated_idx" ON "projects" USING btree ("workspace_id","updated_at");