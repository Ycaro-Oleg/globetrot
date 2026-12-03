CREATE TABLE "departure_notice" (
	"trip_id" uuid NOT NULL,
	"step" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "departure_notice_trip_id_step_pk" PRIMARY KEY("trip_id","step"),
	CONSTRAINT "departure_notice_step_valid" CHECK ("departure_notice"."step" in ('passport', 'entryRules', 'flights', 'stays', 'vaccines', 'insurance', 'cards', 'transfers', 'esim', 'documents', 'packing', 'checkin', 'offline'))
);
--> statement-breakpoint
ALTER TABLE "user_preference" ADD COLUMN "departure_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "departure_notice" ADD CONSTRAINT "departure_notice_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE cascade ON UPDATE no action;