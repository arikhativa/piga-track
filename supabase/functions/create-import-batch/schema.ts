import { z } from "zod";

export * from "@piga/contracts/create-import-batch";

const amount = z.string().regex(/^-?\d+(?:\.\d{1,2})?$/);
const entry = z
	.object({
		transaction: z.object({
			ref_nbr: z.string().trim().min(1),
			actual_payment_amount: amount,
			payment_currency: z.int().min(1).max(999),
			purchase_date: z
				.union([z.iso.date(), z.iso.datetime({ local: true })])
				.transform(
					(value) => new Date(value.includes("T") ? `${value}Z` : value),
				),
			merchant_name: z.string(),
			comments: z.string(),
			plan_name: z.string(),
			short_card_number: z.string(),
			merchant_address: z.string(),
			deal_amount_ils: amount.nullable(),
		}),
		mappedImportRow: z.object({
			date: z.iso.date(),
			amount,
			description: z.string().nullable(),
			amount_nis: amount.nullable(),
		}),
	})
	.refine(
		({ transaction: tx, mappedImportRow: row }) =>
			row.date === tx.purchase_date.toISOString().slice(0, 10) &&
			Number(row.amount) === -Number(tx.actual_payment_amount) &&
			(tx.deal_amount_ils === null
				? row.amount_nis === null
				: row.amount_nis !== null &&
					Number(row.amount_nis) === -Number(tx.deal_amount_ils)),
	);

export const maxBatchSchema = z.object({
	source: z.literal("max"),
	entries: z
		.array(entry)
		.min(1)
		.max(1000)
		.refine(
			(rows) =>
				new Set(rows.map((row) => row.transaction.ref_nbr)).size ===
				rows.length,
		),
});
export type MaxBatch = z.output<typeof maxBatchSchema>;
