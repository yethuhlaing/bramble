ALTER TABLE "film" ADD COLUMN "motion" text DEFAULT 'camera_move' NOT NULL;--> statement-breakpoint
ALTER TABLE "edition" ADD COLUMN "voice" text;--> statement-breakpoint
ALTER TABLE "edition" ADD COLUMN "duration_seconds" real;--> statement-breakpoint
CREATE UNIQUE INDEX "edition_read_along_voice_idx" ON "edition" ("book_id","voice") WHERE "medium" = 'read_along';