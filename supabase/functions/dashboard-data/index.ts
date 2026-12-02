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
				total: sql<string>`coalesce(sum(${transaction.amount_nis}), 0)`,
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
			.groupBy(categoryId, category);

		let income = 0;
		let expenses = 0;

		const incomeCategories: DashboardResponse["incomeCategories"] = [];
		const expenseCategories: DashboardResponse["expenseCategories"] = [];

		for (const { categoryId, category, total } of rows) {
			const amount = Number(total);
			if (amount > 0) {
				income += amount;
				incomeCategories.push({ categoryId, category, amount });
			} else if (amount < 0) {
				expenses += amount;
				expenseCategories.push({ categoryId, category, amount });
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

	const transactionMonth = sql`date_trunc('month', ${transaction.transaction_at})`;

	const monthlyRows = await db
		.select({
			month: sql<string>`to_char(${transactionMonth}, 'YYYY-MM')`,
			total: sql<string>`coalesce(sum(${transaction.amount_nis}), 0)`,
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
		.groupBy(transactionMonth, transactionCategory.id)
		.orderBy(transactionMonth);

	const monthly = new Map<string, { income: number; expenses: number }>();

	for (const { month, total } of monthlyRows) {
		const current = monthly.get(month) ?? { income: 0, expenses: 0 };
		const amount = Number(total);
		if (amount > 0) current.income += amount;
		else if (amount < 0) current.expenses += amount;
		monthly.set(month, current);
	}

	return [...monthly.entries()].map(([month, values]) => ({
		month,
		...values,
	}));
}
