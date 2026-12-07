ALTER TABLE "story" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "story_conversation" ADD COLUMN "voice" text;--> statement-breakpoint
ALTER TABLE "story_conversation" ADD COLUMN "ambience" boolean;--> statement-breakpoint
ALTER TABLE "story_conversation" ADD COLUMN "settings_confirmed" boolean DEFAULT false NOT NULL;