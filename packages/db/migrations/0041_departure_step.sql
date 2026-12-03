CREATE TABLE "departure_step" (
	"trip_id" uuid NOT NULL,
	"step" text NOT NULL,
	"done_at" timestamp with time zone NOT NULL,
	CONSTRAINT "departure_step_trip_id_step_pk" PRIMARY KEY("trip_id","step"),
	CONSTRAINT "departure_step_valid" CHECK ("departure_step"."step" in ('passport', 'entryRules', 'flights', 'stays', 'vaccines', 'insurance', 'cards', 'transfers', 'esim', 'documents', 'packing', 'checkin', 'offline'))
);
--> statement-breakpoint
ALTER TABLE "departure_step" ADD CONSTRAINT "departure_step_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE cascade ON UPDATE no action;