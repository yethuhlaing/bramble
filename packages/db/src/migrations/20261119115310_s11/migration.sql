CREATE TABLE "edition" (
	"id" text PRIMARY KEY,
	"book_id" text NOT NULL,
	"medium" text NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "edition" ADD CONSTRAINT "edition_book_id_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "book"("id") ON DELETE CASCADE;