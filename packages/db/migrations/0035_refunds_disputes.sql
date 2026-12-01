CREATE TABLE "payment_issue" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"payment_ref" text NOT NULL,
	"provider_event_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_issue_provider_event_id_unique" UNIQUE("provider_event_id"),
	CONSTRAINT "payment_issue_kind_valid" CHECK ("payment_issue"."kind" in ('refund', 'partial-refund', 'dispute'))
);
--> statement-breakpoint
ALTER TABLE "credit_ledger" DROP CONSTRAINT "credit_ledger_reason_valid";--> statement-breakpoint
ALTER TABLE "trip_pass" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "payment_issue_created_at_idx" ON "payment_issue" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_reason_valid" CHECK ("credit_ledger"."reason" in ('top-up', 'pip', 'grant', 'refund'));