CREATE TABLE "scenario" (
	"id" text PRIMARY KEY,
	"slug" text NOT NULL UNIQUE,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"blurb" text NOT NULL,
	"age_bands" jsonb NOT NULL,
	"sensitive" boolean DEFAULT false NOT NULL,
	"live_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "skeleton_version" (
	"id" text PRIMARY KEY,
	"scenario_id" text NOT NULL,
	"kind" text NOT NULL,
	"version" integer NOT NULL,
	"content" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp,
	"sample_approved_at" timestamp,
	"sample_notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "scenario_category_idx" ON "scenario" ("category");--> statement-breakpoint
CREATE INDEX "skeleton_version_scenarioId_idx" ON "skeleton_version" ("scenario_id");--> statement-breakpoint
CREATE UNIQUE INDEX "skeleton_version_scenarioId_kind_version_idx" ON "skeleton_version" ("scenario_id","kind","version");--> statement-breakpoint
ALTER TABLE "skeleton_version" ADD CONSTRAINT "skeleton_version_scenario_id_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenario"("id") ON DELETE CASCADE;