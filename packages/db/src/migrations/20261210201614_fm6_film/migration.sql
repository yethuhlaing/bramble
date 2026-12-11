CREATE TABLE "film" (
	"id" text PRIMARY KEY,
	"child_id" text NOT NULL,
	"story_id" text NOT NULL UNIQUE,
	"profile_version_id" text NOT NULL,
	"content" jsonb NOT NULL,
	"format" text NOT NULL,
	"voice" text NOT NULL,
	"mood" text NOT NULL,
	"ambience" boolean NOT NULL,
	"duration_seconds" real NOT NULL,
	"storage_key" text NOT NULL,
	"watermark" boolean NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "retry_of_story_id" text;--> statement-breakpoint
ALTER TABLE "story" ADD CONSTRAINT "story_retry_of_story_id_key" UNIQUE("retry_of_story_id");--> statement-breakpoint
CREATE INDEX "film_childId_idx" ON "film" ("child_id");--> statement-breakpoint
ALTER TABLE "story" ADD CONSTRAINT "story_retry_of_story_id_story_id_fkey" FOREIGN KEY ("retry_of_story_id") REFERENCES "story"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "film" ADD CONSTRAINT "film_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "film" ADD CONSTRAINT "film_story_id_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "story"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "film" ADD CONSTRAINT "film_profile_version_id_profile_version_id_fkey" FOREIGN KEY ("profile_version_id") REFERENCES "profile_version"("id");