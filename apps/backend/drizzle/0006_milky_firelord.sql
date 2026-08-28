ALTER TABLE "projects" ADD COLUMN "active_ruleset_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_active_ruleset_id_rulesets_id_fk" FOREIGN KEY ("active_ruleset_id") REFERENCES "public"."rulesets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "projects_active_ruleset_idx" ON "projects" USING btree ("active_ruleset_id");