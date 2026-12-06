ALTER TABLE "story" ADD COLUMN "form" text DEFAULT 'book' NOT NULL;--> statement-breakpoint
ALTER TABLE "story_conversation" ADD COLUMN "form" text DEFAULT 'book' NOT NULL;