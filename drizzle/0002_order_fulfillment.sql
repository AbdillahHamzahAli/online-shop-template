ALTER TABLE "order" ALTER COLUMN "courier" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "address" ADD COLUMN "subdistrict" text NOT NULL;--> statement-breakpoint
ALTER TABLE "address" ADD COLUMN "destination_id" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "subdistrict" text NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "destination_id" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "courier_service" text NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "weight_grams" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "expires_at" timestamp with time zone NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "shipped_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "order_expiry_idx" ON "order" USING btree ("expires_at") WHERE "order"."status" = 'pending_payment';--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_weight_check" CHECK ("order"."weight_grams" > 0);