CREATE TABLE "book_read" (
	"id" text PRIMARY KEY,
	"book_id" text NOT NULL,
	"read_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book_read" ADD CONSTRAINT "book_read_book_id_book_id_fkey" FOREIGN KEY ("book_id") REFERENCES "book"("id") ON DELETE CASCADE;