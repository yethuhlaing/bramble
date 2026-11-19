CREATE TABLE "book" (
	"id" text PRIMARY KEY,
	"child_id" text NOT NULL,
	"story_id" text NOT NULL UNIQUE,
	"content" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "story" ADD COLUMN "text_retry_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "book" ADD CONSTRAINT "book_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "book" ADD CONSTRAINT "book_story_id_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "story"("id") ON DELETE CASCADE;