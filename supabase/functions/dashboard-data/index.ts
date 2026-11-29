import { transaction, transactionCategory } from "@piga/db/schema";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { createDb } from "../_shared/db.ts";
import { jsonResponse } from "../_shared/helper.ts";
import type { DB } from "../_shared/types.ts";
import { type DashboardResponse, dashboardRequestSchema } from "./schema.ts";

Deno.serve(async (req) => {
	if (req.method === "OPTIONS") {
		return jsonResponse("ok");
	}

	let db: ReturnType<typeof createDb> | undefined;

	try {
		db = createDb();

		const result = dashboardRequestSchema.safeParse(await req.json());

		if (!result.success) {
			return jsonResponse(
				{
					error: "Invalid request",
					issues: result.error.issues,
				},
				400,
			);
		}

		const { from, to, subCategoryPriority } = result.data;
		const childCategory = alias(transactionCategory, "child_category");
		const categoryId = subCategoryPriority
			? sql<number>`coalesce(${childCategory.id}, ${transactionCategory.id})`
			: transactionCategory.id;
		const category = subCategoryPriority
			? sql<string>`coalesce(${childCategory.value}, ${transactionCategory.value})`
			: transactionCategory.value;

		const rows = await db
			.select({
				categoryId,
				category,
				isIncome: transactionCategory.is_income,
				isExpense: transactionCategory.is_expense,

				// Used for income-only / expense-only categories.
				total: sql<string>`
					coalesce(sum(${transaction.amount_nis}), 0)
				`,

				// Used for categories that are both.
				positive: sql<string>`
					coalesce(
						sum(
							case
								when ${transaction.amount_nis} > 0
								then ${transaction.amount_nis}
								else 0
							end
						),
						0
					)
				`,

				negative: sql<string>`
					coalesce(
						sum(
							case
								when ${transaction.amount_nis} < 0
								then ${transaction.amount_nis}
								else 0
							end
						),
						0
					)
				`,
			})
			.from(transaction)
			.innerJoin(
				transactionCategory,
				eq(transaction.category_id, transactionCategory.id),
			)
			.leftJoin(
				childCategory,
				and(
					eq(transaction.sub_category_id, childCategory.id),
					eq(childCategory.parent_id, transactionCategory.id),
				),
			)
			.where(
				and(
					gte(transaction.transaction_at, new Date(from)),
					lt(transaction.transaction_at, new Date(to)),
				),
			)
			.groupBy(
				categoryId,
				category,
				transactionCategory.is_income,
				transactionCategory.is_expense,
			);

		let income = 0;
		let expenses = 0;

		const incomeCategories: DashboardResponse["incomeCategories"] = [];
		const expenseCategories: DashboardResponse["expenseCategories"] = [];

		for (const row of rows) {
			const total = Number(row.total);
			const positive = Number(row.positive);
			const negative = Number(row.negative);

			// Both income + expense:
			// split positive and negative transactions.
			if (row.isIncome && row.isExpense) {
				if (positive !== 0) {
					income += positive;

					incomeCategories.push({
						categoryId: row.categoryId,
						category: row.category,
						isBoth: true,
						amount: positive,
					});
				}

				if (negative !== 0) {
					expenses += negative;

					expenseCategories.push({
						categoryId: row.categoryId,
						category: row.category,
						isBoth: true,
						amount: negative,
					});
				}

				continue;
			}

			// Income only:
			// sum all transactions.
			if (row.isIncome) {
				income += total;

				if (total !== 0) {
					incomeCategories.push({
						categoryId: row.categoryId,
						category: row.category,
						amount: total,
					});
				}
			}

			// Expense only:
			// sum all transactions.
			if (row.isExpense) {
				expenses += total;

				if (total !== 0) {
					expenseCategories.push({
						categoryId: row.categoryId,
						category: row.category,
						amount: total,
					});
				}
			}
		}

		const monthly = await getMonthly(db, new Date(to));

		const [{ balance }] = await db
			.select({
				balance: sql<string>`coalesce(sum(${transaction.amount_nis}), 0)`,
			})
			.from(transaction)
			.where(
				and(
					gte(transaction.transaction_at, new Date(from)),
					lt(transaction.transaction_at, new Date(to)),
				),
			);

		const response: DashboardResponse = {
			balance: Number(balance),
			income,
			expenses,
			incomeCategories,
			expenseCategories,
			monthly,
		};

		return jsonResponse(response);
	} catch (error) {
		console.error(error);

		return jsonResponse(
			{
				error: error instanceof Error ? error.message : "Unknown error",
			},
			500,
		);
	} finally {
		await db?.$client.end();
	}
});

async function getMonthly(db: DB, inputDate: Date) {
	const from = new Date(
		Date.UTC(inputDate.getUTCFullYear(), inputDate.getUTCMonth() - 5, 1),
	);

	const to = new Date(
		Date.UTC(inputDate.getUTCFullYear(), inputDate.getUTCMonth() + 1, 1),
	);

	const transactionMonth = sql`
		date_trunc('month', ${transaction.transaction_at})
	`;

	const monthlyRows = await db
		.select({
			month: sql<string>`to_char(${transactionMonth}, 'YYYY-MM')`,

			categoryId: transactionCategory.id,
			isIncome: transactionCategory.is_income,
			isExpense: transactionCategory.is_expense,

			total: sql<string>`
				coalesce(sum(${transaction.amount_nis}), 0)
			`,

			positive: sql<string>`
				coalesce(
					sum(
						case
							when ${transaction.amount_nis} > 0
							then ${transaction.amount_nis}
							else 0
						end
					),
					0
				)
			`,

			negative: sql<string>`
				coalesce(
					sum(
						case
							when ${transaction.amount_nis} < 0
							then ${transaction.amount_nis}
							else 0
						end
					),
					0
				)
			`,
		})
		.from(transaction)
		.innerJoin(
			transactionCategory,
			eq(transaction.category_id, transactionCategory.id),
		)
		.where(
			and(
				gte(transaction.transaction_at, from),
				lt(transaction.transaction_at, to),
			),
		)
		.groupBy(
			transactionMonth,
			transactionCategory.id,
			transactionCategory.is_income,
			transactionCategory.is_expense,
		)
		.orderBy(transactionMonth);

	const monthly = new Map<string, { income: number; expenses: number }>();

	for (const row of monthlyRows) {
		const current = monthly.get(row.month) ?? {
			income: 0,
			expenses: 0,
		};

		const total = Number(row.total);
		const positive = Number(row.positive);
		const negative = Number(row.negative);

		// Both income + expense:
		// split positive and negative.
		if (row.isIncome && row.isExpense) {
			current.income += positive;
			current.expenses += negative;
		}

		// Income only:
		// use the signed total.
		if (row.isIncome && !row.isExpense) {
			current.income += total;
		}

		// Expense only:
		// use the signed total.
		if (row.isExpense && !row.isIncome) {
			current.expenses += total;
		}

		monthly.set(row.month, current);
	}

	return [...monthly.entries()].map(([month, values]) => ({
		month,
		income: values.income,
		expenses: values.expenses,
	}));
}
