CREATE TABLE "ruleset_active_versions" (
	"ruleset_id" uuid PRIMARY KEY NOT NULL,
	"version_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ruleset_promotions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ruleset_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"include_implicit" boolean NOT NULL,
	"cursor" uuid,
	"target_project_id" uuid,
	"reason" text DEFAULT 'promotion' NOT NULL,
	"lease_token" uuid,
	"lease_expires_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD COLUMN "bundle_bucket" text;--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD COLUMN "bundle_key" text;--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD COLUMN "bundle_version_id" text;--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD COLUMN "bundle_content_hash" text;--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD COLUMN "bundle_bytes" bigint;--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD COLUMN "commit_sha" text;--> statement-breakpoint
CREATE UNIQUE INDEX "ruleset_versions_identity_unique" ON "ruleset_versions" USING btree ("ruleset_id","id");--> statement-breakpoint
ALTER TABLE "ruleset_active_versions" ADD CONSTRAINT "ruleset_active_versions_ruleset_id_rulesets_id_fk" FOREIGN KEY ("ruleset_id") REFERENCES "public"."rulesets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruleset_active_versions" ADD CONSTRAINT "ruleset_active_versions_ruleset_id_version_id_ruleset_versions_ruleset_id_id_fk" FOREIGN KEY ("ruleset_id","version_id") REFERENCES "public"."ruleset_versions"("ruleset_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruleset_promotions" ADD CONSTRAINT "ruleset_promotions_ruleset_id_rulesets_id_fk" FOREIGN KEY ("ruleset_id") REFERENCES "public"."rulesets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruleset_promotions" ADD CONSTRAINT "ruleset_promotions_target_project_id_projects_id_fk" FOREIGN KEY ("target_project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ruleset_promotions" ADD CONSTRAINT "ruleset_promotions_ruleset_id_version_id_ruleset_versions_ruleset_id_id_fk" FOREIGN KEY ("ruleset_id","version_id") REFERENCES "public"."ruleset_versions"("ruleset_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ruleset_promotions_pending" ON "ruleset_promotions" USING btree ("created_at","id");--> statement-breakpoint
ALTER TABLE "ruleset_versions" ADD CONSTRAINT "ruleset_versions_object_valid" CHECK (("ruleset_versions"."bundle_bucket" IS NULL AND "ruleset_versions"."bundle_key" IS NULL AND "ruleset_versions"."bundle_content_hash" IS NULL AND "ruleset_versions"."bundle_bytes" IS NULL AND "ruleset_versions"."bundle_version_id" IS NULL) OR ("ruleset_versions"."bundle_bucket" IS NOT NULL AND "ruleset_versions"."bundle_key" IS NOT NULL AND "ruleset_versions"."bundle_content_hash" IS NOT NULL AND "ruleset_versions"."bundle_content_hash" ~ '^[0-9a-f]{64}$' AND "ruleset_versions"."bundle_bytes" IS NOT NULL AND "ruleset_versions"."bundle_bytes" > 0));