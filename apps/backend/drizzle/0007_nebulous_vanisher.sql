ALTER TABLE "rulesets" ADD COLUMN "repo_url" text;--> statement-breakpoint
ALTER TABLE "rulesets" ADD COLUMN "ref" text;--> statement-breakpoint
ALTER TABLE "rulesets" ADD COLUMN "entry_path" text;--> statement-breakpoint
ALTER TABLE "rulesets" ADD COLUMN "commit_sha" text;--> statement-breakpoint
ALTER TABLE "rulesets" ADD COLUMN "synced_at" timestamp with time zone;