CREATE TABLE "rejected_payment_event" (
	"id" text PRIMARY KEY,
	"event_type" text NOT NULL,
	"order_id" text NOT NULL,
	"reason" text NOT NULL,
	"account_holder_id" text,
	"product_id" text,
	"received_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book" ADD COLUMN "watermark" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "rejected_payment_event_order_type_idx" ON "rejected_payment_event" ("order_id","event_type");