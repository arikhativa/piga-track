import {
	currency,
	type ImportRowInsert,
	importBatch,
	importRow,
	maxSyncTable,
	profile,
	transaction,
} from "@piga/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { loadTransactionClassifier } from "../_shared/transactionClassification.ts";
import type { DB } from "../_shared/types.ts";
import type { CreateImportBatchRequest, MaxBatch } from "./schema.ts";

export function createImportBatch(db: DB, body: CreateImportBatchRequest) {
	return db.transaction(async (tx) => {
		const [batch] = await tx
			.insert(importBatch)
			.values({
				batch_name: body.batch_name,
				import_profile_id: body.import_profile_id,
			})
			.returning();

		const rows = await insertRows(
			tx,
			body.rows.map((row) => ({ ...row, import_batch_id: batch.id })),
		);
		return { batch, rows };
	});
}

export function importMaxRows(db: DB, { entries }: MaxBatch) {
	return db.transaction(async (tx) => {
		const inserted = await tx
			.insert(maxSyncTable)
			.values(entries.map((entry) => entry.transaction))
			.onConflictDoNothing({ target: maxSyncTable.ref_nbr })
			.returning({ id: maxSyncTable.id, ref: maxSyncTable.ref_nbr });
		if (!inserted.length) return { inserted: 0 };

		const currencies = await tx
			.select({ id: currency.id, code: currency.iso_numeric_code })
			.from(currency);
		const profiles = await tx
			.select({ id: profile.id, cards: profile.credit_card })
			.from(profile);
		const byRef = new Map(
			entries.map((entry) => [entry.transaction.ref_nbr, entry]),
		);
		const rows = inserted.map(({ id, ref }) => {
			const entry = byRef.get(ref);
			if (!entry) throw new Error("Unknown MAX reference");
			const { payment_currency, short_card_number } = entry.transaction;
			const matches = currencies.filter((c) => c.code === payment_currency);
			if (matches.length !== 1) throw new Error("Unresolved MAX currency");
			const owners = profiles.filter(
				(p) =>
					short_card_number &&
					p.cards?.some((card) => card.trim() === short_card_number),
			);
			return {
				...entry.mappedImportRow,
				max_sync_table_id: id,
				currency_id: matches[0].id,
				profile_id: owners.length === 1 ? owners[0].id : null,
			};
		});
		await insertRows(tx, rows);
		return { inserted: rows.length };
	});
}

async function insertRows(tx: DB, input: ImportRowInsert[]) {
	const classify = await loadTransactionClassifier(tx);
	const rows = [];
	for (const row of input) {
		const classifiedRow = classify(row);

		const [duplicate] = await tx
			.select({ id: transaction.id })
			.from(transaction)
			.where(
				and(
					sql`${transaction.transaction_at}::date = ${row.date}`,
					eq(transaction.amount, row.amount),
					sql`${transaction.description} IS NOT DISTINCT FROM ${row.description ?? null}`,
				),
			)
			.limit(1);

		const [insertedRow] = await tx
			.insert(importRow)
			.values({
				...classifiedRow,
				profile_id: row.profile_id ?? null,
				status: duplicate ? "duplicates" : classifiedRow.status,

				duplicate_transaction_id: duplicate?.id ?? null,
			})
			.returning();

		rows.push(insertedRow);
	}
	return rows;
}
