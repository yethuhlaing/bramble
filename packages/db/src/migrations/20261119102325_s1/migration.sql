CREATE TABLE "child" (
	"id" text PRIMARY KEY,
	"current_profile_version_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guardianship" (
	"id" text PRIMARY KEY,
	"child_id" text NOT NULL,
	"guardian_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_version" (
	"id" text PRIMARY KEY,
	"child_id" text NOT NULL,
	"name" text NOT NULL,
	"name_pronunciation" text,
	"age_band" text NOT NULL,
	"reading_level" text NOT NULL,
	"pronouns" text NOT NULL,
	"appearance" jsonb NOT NULL,
	"world_details" jsonb NOT NULL,
	"family_structure" text NOT NULL,
	"sensitivities" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "guardianship_childId_guardianId_idx" ON "guardianship" ("child_id","guardian_id");--> statement-breakpoint
CREATE INDEX "guardianship_guardianId_idx" ON "guardianship" ("guardian_id");--> statement-breakpoint
CREATE INDEX "profile_version_childId_idx" ON "profile_version" ("child_id");--> statement-breakpoint
ALTER TABLE "child" ADD CONSTRAINT "child_current_profile_version_id_profile_version_id_fkey" FOREIGN KEY ("current_profile_version_id") REFERENCES "profile_version"("id");--> statement-breakpoint
ALTER TABLE "guardianship" ADD CONSTRAINT "guardianship_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "guardianship" ADD CONSTRAINT "guardianship_guardian_id_user_id_fkey" FOREIGN KEY ("guardian_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "profile_version" ADD CONSTRAINT "profile_version_child_id_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "child"("id") ON DELETE CASCADE;