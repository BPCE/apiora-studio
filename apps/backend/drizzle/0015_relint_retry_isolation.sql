ALTER TABLE "ruleset_promotions" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "ruleset_promotions" ADD COLUMN "available_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "ruleset_promotions" ADD CONSTRAINT "ruleset_promotions_parent_id_ruleset_promotions_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."ruleset_promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ruleset_promotions_retry_unique" ON "ruleset_promotions" USING btree ("parent_id","target_project_id");