ALTER TABLE "story" ADD COLUMN "brief" jsonb;--> statement-breakpoint
ALTER TABLE "story" ALTER COLUMN "scenario_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "story" ALTER COLUMN "skeleton_version_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "story" ALTER COLUMN "intake_answers" SET DEFAULT '{}';