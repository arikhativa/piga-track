ALTER TABLE "transaction_category" DROP COLUMN "is_income";--> statement-breakpoint
ALTER TABLE "transaction_category" DROP COLUMN "is_expense";--> statement-breakpoint
-- Note: drizzle added this drop but we already did it on 0055_static-transaction-type.sql
-- ALTER TABLE "transaction_type" DROP COLUMN "base";
