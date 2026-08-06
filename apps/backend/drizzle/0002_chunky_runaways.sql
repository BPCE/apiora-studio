CREATE TABLE "project_lint_state" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"linted_at" timestamp with time zone NOT NULL,
	"has_errors" boolean DEFAULT false NOT NULL,
	"diagnostics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ruleset_id" uuid
);
--> statement-breakpoint
ALTER TABLE "project_lint_state" ADD CONSTRAINT "project_lint_state_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;