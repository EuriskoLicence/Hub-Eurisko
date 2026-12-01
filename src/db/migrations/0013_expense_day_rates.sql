CREATE TABLE IF NOT EXISTS "expense_category_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"amount" numeric(10, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_category_rates_category_id_valid_from_unique" UNIQUE("category_id","valid_from")
);
--> statement-breakpoint
ALTER TABLE "expense_categories" ADD COLUMN IF NOT EXISTS "is_day_based" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "expense_category_rates" ADD CONSTRAINT "expense_category_rates_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
