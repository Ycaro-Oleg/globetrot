ALTER TABLE "pass_credit" DROP CONSTRAINT "pass_credit_reason_valid";--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "provider" text DEFAULT 'stripe' NOT NULL;--> statement-breakpoint
ALTER TABLE "pass_credit" ADD CONSTRAINT "pass_credit_reason_valid" CHECK ("pass_credit"."reason" in ('referral', 'purchase'));--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_provider_valid" CHECK ("subscription"."provider" in ('stripe', 'app_store', 'play_store'));