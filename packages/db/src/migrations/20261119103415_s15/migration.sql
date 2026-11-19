CREATE TABLE "generation_event" (
	"id" text PRIMARY KEY,
	"request_id" text NOT NULL,
	"child_id" text NOT NULL,
	"kind" text NOT NULL,
	"skeleton_version_id" text,
	"inputs" jsonb NOT NULL,
	"outputs" jsonb,
	"outcome" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "generation_event_childId_idx" ON "generation_event" ("child_id");--> statement-breakpoint
CREATE INDEX "generation_event_requestId_idx" ON "generation_event" ("request_id");--> statement-breakpoint
ALTER TABLE "generation_event" ADD CONSTRAINT "generation_event_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;