CREATE TYPE "public"."ruleset_source" AS ENUM('builtin', 'uploaded');--> statement-breakpoint
CREATE TABLE "rulesets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"source" "ruleset_source" DEFAULT 'uploaded' NOT NULL,
	"is_platform_default" boolean DEFAULT false NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rulesets_slug_unique" ON "rulesets" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "rulesets_one_platform_default" ON "rulesets" USING btree ("is_platform_default") WHERE "rulesets"."is_platform_default" = true;