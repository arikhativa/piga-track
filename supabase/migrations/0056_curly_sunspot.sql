-- Keep the original category IDs for expenses; move positive transactions to new income IDs.
DO $$
DECLARE
	split record;
	income_id integer;
BEGIN
	FOR split IN
		SELECT category.id, names.original, names.expense, names.income
		FROM public.transaction_category AS category
		JOIN (VALUES
			('מתנות', 'מתנות שנתתי', 'מתנות שקיבלתי'),
			('שכר דירה', 'שכר דירה ששילמתי', 'שכר דירה שקיבלתי')
		) AS names(original, expense, income) ON names.original = category.value
		WHERE category.parent_id IS NULL AND category.is_income AND category.is_expense
	LOOP
		IF EXISTS (SELECT 1 FROM public.transaction_category WHERE parent_id = split.id) THEN
			RAISE EXCEPTION 'Cannot split category "%": it has subcategories', split.original;
		END IF;

		UPDATE public.transaction_category
		SET value = split.expense
		WHERE id = split.id;

		INSERT INTO public.transaction_category (value)
		VALUES (split.income)
		RETURNING id INTO income_id;

		UPDATE public."transaction"
		SET category_id = income_id
		WHERE category_id = split.id AND COALESCE(amount_nis, amount) > 0;
	END LOOP;
END;
$$;--> statement-breakpoint
ALTER TABLE "transaction_category" DROP COLUMN "is_income";--> statement-breakpoint
ALTER TABLE "transaction_category" DROP COLUMN "is_expense";--> statement-breakpoint
-- Note: drizzle added this drop but we already did it on 0055_static-transaction-type.sql
-- ALTER TABLE "transaction_type" DROP COLUMN "base";
