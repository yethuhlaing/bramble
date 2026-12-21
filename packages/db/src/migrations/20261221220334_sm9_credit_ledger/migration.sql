CREATE TABLE "credit_ledger" (
	"id" text PRIMARY KEY,
	"account_holder_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"kind" text NOT NULL,
	"credits" integer NOT NULL,
	"lot_credits" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp,
	"draws" jsonb DEFAULT '[]' NOT NULL,
	"refund_of" text,
	"reason" text NOT NULL,
	"subject_id" text,
	"idempotency_key" text NOT NULL UNIQUE,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "credit_ledger_holder_sequence_idx" ON "credit_ledger" ("account_holder_id","sequence");--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_account_holder_id_user_id_fkey" FOREIGN KEY ("account_holder_id") REFERENCES "user"("id") ON DELETE CASCADE;