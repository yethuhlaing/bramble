CREATE TABLE "page" (
	"id" text PRIMARY KEY,
	"story_id" text NOT NULL,
	"page_number" integer NOT NULL,
	"beat_id" text NOT NULL,
	"variant_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "story" (
	"id" text PRIMARY KEY,
	"child_id" text NOT NULL,
	"scenario_id" text NOT NULL,
	"skeleton_version_id" text NOT NULL,
	"profile_version_id" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"intake_answers" jsonb NOT NULL,
	"failure_reason" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "page_storyId_pageNumber_idx" ON "page" ("story_id","page_number");--> statement-breakpoint
CREATE INDEX "story_childId_idx" ON "story" ("child_id");--> statement-breakpoint
ALTER TABLE "page" ADD CONSTRAINT "page_story_id_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "story"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "story" ADD CONSTRAINT "story_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "story" ADD CONSTRAINT "story_scenario_id_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenario"("id");--> statement-breakpoint
ALTER TABLE "story" ADD CONSTRAINT "story_skeleton_version_id_skeleton_version_id_fkey" FOREIGN KEY ("skeleton_version_id") REFERENCES "skeleton_version"("id");--> statement-breakpoint
ALTER TABLE "story" ADD CONSTRAINT "story_profile_version_id_profile_version_id_fkey" FOREIGN KEY ("profile_version_id") REFERENCES "profile_version"("id");