CREATE TABLE "pin_connection" (
	"id" uuid PRIMARY KEY NOT NULL,
	"trip_id" uuid NOT NULL,
	"from_destination_id" uuid NOT NULL,
	"to_destination_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"mode" text,
	"label" text,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pin_connection_kind_valid" CHECK ("pin_connection"."kind" in ('alternate', 'custom')),
	CONSTRAINT "pin_connection_mode_valid" CHECK ("pin_connection"."mode" is null or "pin_connection"."mode" in ('flight', 'train', 'bus', 'car', 'boat', 'walk', 'other')),
	CONSTRAINT "pin_connection_label_length" CHECK ("pin_connection"."label" is null or ("pin_connection"."label" = btrim("pin_connection"."label") and char_length("pin_connection"."label") between 1 and 60)),
	CONSTRAINT "pin_connection_two_stops" CHECK ("pin_connection"."from_destination_id" <> "pin_connection"."to_destination_id"),
	CONSTRAINT "pin_connection_position_not_negative" CHECK ("pin_connection"."position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "pin_connection" ADD CONSTRAINT "pin_connection_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pin_connection_trip_id_position_idx" ON "pin_connection" USING btree ("trip_id","position");