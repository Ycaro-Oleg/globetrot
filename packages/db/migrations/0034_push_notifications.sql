CREATE TABLE "push_notice" (
	"user_id" text NOT NULL,
	"ref" text NOT NULL,
	"kind" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_notice_user_id_ref_kind_pk" PRIMARY KEY("user_id","ref","kind")
);
--> statement-breakpoint
ALTER TABLE "user_preference" ADD COLUMN "trip_notifications" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "push_notice" ADD CONSTRAINT "push_notice_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;