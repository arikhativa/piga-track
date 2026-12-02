import { transaction, transactionCategory } from "@piga/db/schema";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { createDb } from "../_shared/db.ts";

import { jsonResponse } from "../_shared/helper.ts";
import {
	type TransactionDataResponse,
	transactionDataRequestSchema,
} from "./schema.ts";

Deno.serve(async (req) => {
	if (req.method === "OPTIONS") {
		return jsonResponse("ok");
	}

	let db: ReturnType<typeof createDb> | undefined;

	try {
		db = createDb();

		const result = transactionDataRequestSchema.safeParse(await req.json());

		if (!result.success) {
			return jsonResponse(
				{
					error: "Invalid request",
					issues: result.error.issues,
				},
				400,
			);
		}

		const {
			dateRange,
			bucket,
			category_list,
			sub_category_list,
			tag_list,
			project_list,
		} = result.data;

		const conditions = [
			gte(transaction.transaction_at, new Date(dateRange.from)),
			lt(transaction.transaction_at, new Date(dateRange.to)),
		];

		if (category_list.length > 0) {
			conditions.push(inArray(transaction.category_id, category_list));
		}

		if (sub_category_list.length > 0) {
			conditions.push(inArray(transaction.sub_category_id, sub_category_list));
		}

		if (tag_list.length > 0) {
			conditions.push(inArray(transaction.tag_id, tag_list));
		}

		if (project_list.length > 0) {
			conditions.push(inArray(transaction.project_id, project_list));
		}

		const bucketExpression =
			bucket === "calendar_month"
				? sql<string>`to_char(date_trunc('month', ${transaction.transaction_at}), 'YYYY-MM')`
				: sql<string>`'total'::text`;

		const rows = await db
			.select({
				bucket: bucketExpression,
				total: sql<string>`coalesce(sum(${transaction.amount_nis}), 0)`,
			})
			.from(transaction)
			.innerJoin(
				transactionCategory,
				eq(transaction.category_id, transactionCategory.id),
			)
			.where(and(...conditions))
			.groupBy(bucketExpression, transactionCategory.id)
			.orderBy(bucketExpression);

		const totalsByBucket = new Map<
			string,
			{ income: number; expense: number }
		>();

		for (const { bucket, total } of rows) {
			const amount = Number(total);
			if (amount === 0) continue;

			const current = totalsByBucket.get(bucket) ?? { income: 0, expense: 0 };
			if (amount > 0) current.income += amount;
			else if (amount < 0) current.expense += amount;
			totalsByBucket.set(bucket, current);
		}

		const buckets: TransactionDataResponse["buckets"] = [];

		for (const [bucket, { income, expense }] of totalsByBucket) {
			if (income > 0) buckets.push({ bucket, amount: income, type: "income" });
			if (expense < 0)
				buckets.push({ bucket, amount: expense, type: "expense" });
		}

		const response: TransactionDataResponse = {
			total: buckets.reduce((sum, bucket) => sum + bucket.amount, 0),
			buckets,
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
