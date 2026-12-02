import type { ImportRow, Profile } from "@piga/db/types";
import { useListContext, useNotify, useRefresh } from "ra-core";
import { useEffect, useMemo, useRef, useState } from "react";
import { importRowAction } from "#/lib/importer/importRowAction";

export type RowAction = "merge" | "drop" | "undo" | "hide_rows";
type RowPatch = Partial<
	Pick<ImportRow, "status" | "transaction_id" | "touched_by_user">
>;

const actionLabels: Record<RowAction, string> = {
	merge: "approval",
	drop: "drop",
	undo: "restore",
	hide_rows: "hide",
};

function getPatch(row: ImportRow, action: RowAction): RowPatch {
	switch (action) {
		case "merge":
			return {
				status: "merged",
				transaction_id: null,
				touched_by_user: new Date(),
			};
		case "drop":
			return { status: "dropped", touched_by_user: new Date() };
		case "undo":
			return {
				status: row.duplicate_transaction_id == null ? "pending" : "duplicates",
				transaction_id: null,
			};
		case "hide_rows":
			return { touched_by_user: new Date(0) };
	}
}

export function useOptimisticRowActions(profileId: Profile["id"] | undefined) {
	const refresh = useRefresh();
	const notify = useNotify();
	const { data: rows } = useListContext<ImportRow>();
	const [updates, setUpdates] = useState<
		Record<number, { patch: RowPatch; confirmed: boolean }>
	>({});
	const inFlight = useRef(new Set<number>());

	useEffect(() => {
		if (!rows || Object.keys(updates).length === 0) return;
		const rowsById = new Map(rows.map((row) => [row.id, row]));
		const settledIds = Object.keys(updates)
			.map(Number)
			.filter((id) => {
				const { patch, confirmed } = updates[id];
				if (!confirmed) return false;
				const row = rowsById.get(id);
				if (!row) return true;
				if (patch.status === undefined) {
					return (
						row.touched_by_user != null &&
						new Date(row.touched_by_user).getTime() === 0
					);
				}
				return (
					row.status === patch.status &&
					(patch.transaction_id === undefined ||
						row.transaction_id === patch.transaction_id)
				);
			});
		if (settledIds.length === 0) return;
		setUpdates((current) => {
			const next = { ...current };
			for (const id of settledIds) delete next[id];
			return next;
		});
	}, [rows, updates]);

	const actOnRow = async (row: ImportRow, action: RowAction) => {
		const { id } = row;
		if (inFlight.current.has(id) || updates[id] || !profileId) return;
		inFlight.current.add(id);
		const optimisticPatch = getPatch(row, action);
		setUpdates((current) => ({
			...current,
			[id]: { patch: optimisticPatch, confirmed: false },
		}));

		try {
			const response = await importRowAction({
				import_row_ids: [id],
				...(action === "hide_rows" ? {} : { profileId }),
				...(action === "drop"
					? { action: "set_status", value: "dropped" }
					: { action }),
			});
			let patch = optimisticPatch;
			if (action === "merge") {
				const transactionId = response.data.rows[0]?.id;
				if (response.data.action !== "merge" || transactionId == null) {
					throw new Error("Merge response did not include a transaction ID");
				}
				patch = { ...patch, transaction_id: transactionId };
			}
			setUpdates((current) => ({
				...current,
				[id]: { patch, confirmed: true },
			}));
		} catch {
			setUpdates((current) => {
				const next = { ...current };
				delete next[id];
				return next;
			});
			notify(
				`Could not confirm the ${actionLabels[action]}. Refresh to check the row before retrying.`,
				{ type: "error" },
			);
		} finally {
			inFlight.current.delete(id);
			refresh();
		}
	};

	const displayedRows = useMemo(
		() =>
			Object.keys(updates).length === 0
				? rows
				: rows?.map((row) =>
						updates[row.id] ? { ...row, ...updates[row.id].patch } : row,
					),
		[rows, updates],
	);

	return { displayedRows, updates, actOnRow };
}
