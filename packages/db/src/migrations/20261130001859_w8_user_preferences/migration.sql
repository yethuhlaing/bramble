CREATE TABLE "user_preferences" (
	"user_id" text PRIMARY KEY,
	"always_avoid_topics" jsonb DEFAULT '[]' NOT NULL,
	"always_avoid_words" jsonb DEFAULT '[]' NOT NULL,
	"notify_story_ready" boolean DEFAULT true NOT NULL,
	"unsubscribe_token" text NOT NULL UNIQUE,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;