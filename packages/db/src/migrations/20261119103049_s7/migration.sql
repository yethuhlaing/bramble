CREATE TABLE "character_sheet" (
	"id" text PRIMARY KEY,
	"child_id" text NOT NULL,
	"profile_version_id" text NOT NULL,
	"image_key" text NOT NULL,
	"style_lora_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "character_sheet_profileVersionId_idx" ON "character_sheet" ("profile_version_id");--> statement-breakpoint
CREATE INDEX "character_sheet_childId_idx" ON "character_sheet" ("child_id");--> statement-breakpoint
ALTER TABLE "character_sheet" ADD CONSTRAINT "character_sheet_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "character_sheet" ADD CONSTRAINT "character_sheet_profile_version_id_profile_version_id_fkey" FOREIGN KEY ("profile_version_id") REFERENCES "profile_version"("id") ON DELETE CASCADE;