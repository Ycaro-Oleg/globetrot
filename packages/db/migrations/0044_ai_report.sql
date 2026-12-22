CREATE TABLE "ai_report" (
	"proposal_id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_report_reason_valid" CHECK ("ai_report"."reason" in ('wrong', 'unsafe', 'offensive', 'other')),
	CONSTRAINT "ai_report_note_length" CHECK (char_length("ai_report"."note") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "ai_report" ADD CONSTRAINT "ai_report_proposal_id_ai_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."ai_proposal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_report_created_at_idx" ON "ai_report" USING btree ("created_at");