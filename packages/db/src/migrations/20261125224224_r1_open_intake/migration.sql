CREATE TABLE "situation_signal" (
	"id" text PRIMARY KEY,
	"situation_text" text NOT NULL,
	"age_band" text,
	"nearest_slug" text,
	"confidence" real,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "situation_text" text;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "mapping" jsonb;--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "blueprint" jsonb;--> statement-breakpoint
ALTER TABLE "profile_version" ADD COLUMN "lexicon" jsonb DEFAULT '[]' NOT NULL;