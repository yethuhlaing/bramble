CREATE TABLE "story_conversation" (
	"id" text PRIMARY KEY,
	"child_id" text NOT NULL,
	"title" text,
	"status" text DEFAULT 'open' NOT NULL,
	"transcript" jsonb DEFAULT '[]' NOT NULL,
	"brief" jsonb,
	"arc" jsonb,
	"scenario_id" text,
	"story_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "character_sheet" ALTER COLUMN "style_lora_id" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX "story_conversation_childId_idx" ON "story_conversation" ("child_id");--> statement-breakpoint
CREATE INDEX "story_conversation_storyId_idx" ON "story_conversation" ("story_id");--> statement-breakpoint
ALTER TABLE "story_conversation" ADD CONSTRAINT "story_conversation_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "story_conversation" ADD CONSTRAINT "story_conversation_scenario_id_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenario"("id");--> statement-breakpoint
ALTER TABLE "story_conversation" ADD CONSTRAINT "story_conversation_story_id_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "story"("id") ON DELETE SET NULL;