ALTER TABLE "ruleset_promotions" ADD COLUMN "read_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ruleset_promotions" ADD COLUMN "read_failure" text;