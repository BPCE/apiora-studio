ALTER TABLE "guidelines" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
WITH ranked AS (
  SELECT
    id,
    (ROW_NUMBER() OVER (ORDER BY updated_at DESC) - 1)::integer AS next_position
  FROM "guidelines"
)
UPDATE "guidelines" AS g
SET "position" = ranked.next_position
FROM ranked
WHERE g.id = ranked.id;
