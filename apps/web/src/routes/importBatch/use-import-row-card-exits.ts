import type { ImportRow } from "@piga/db/types";
import { useEffect, useState } from "react";

type RowFilter = (row: ImportRow) => boolean;
type Exit = { row: ImportRow; index: number; direction: "left" | "right" };

// Match the collapse offset and duration in --animate-data-table-card-collapse.
const EXIT_MS = 650 + 240;

export function useImportRowCardExits(
	rows: ImportRow[] | undefined,
	filterRows: RowFilter | undefined,
	updates: Record<number, { confirmed: boolean }>,
) {
	const [previous, setPrevious] = useState({ rows, filterRows, updates });
	const [exits, setExits] = useState<Exit[]>([]);

	if (
		rows !== previous.rows ||
		filterRows !== previous.filterRows ||
		updates !== previous.updates
	) {
		setPrevious({ rows, filterRows, updates });
		if (filterRows !== previous.filterRows || !rows || !filterRows) {
			setExits([]);
		} else {
			const currentById = new Map(rows.map((row) => [row.id, row]));
			const leaving = previous.rows
				?.filter(filterRows)
				.flatMap((before, index) => {
					const row = currentById.get(before.id);
					if (!row || filterRows(row)) return [];
					const update = previous.updates[row.id];
					if (update && !update.confirmed && !updates[row.id]) return [];
					const hidden =
						row.touched_by_user != null &&
						new Date(row.touched_by_user).getTime() === 0;
					if (!hidden && row.status === before.status) return [];
					const direction =
						!hidden && (row.status === "pending" || row.status === "duplicates")
							? "left"
							: "right";
					return [{ row, index, direction } satisfies Exit];
				});
			const retained = exits.filter(({ row }) => {
				const current = currentById.get(row.id);
				return !current || !filterRows(current);
			});
			if (leaving?.length || retained.length !== exits.length) {
				setExits([...retained, ...(leaving ?? [])]);
			}
		}
	}

	useEffect(() => {
		if (exits.length === 0) return;
		const reducedMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		const timeout = window.setTimeout(
			() => setExits([]),
			reducedMotion ? 690 : EXIT_MS,
		);
		return () => window.clearTimeout(timeout);
	}, [exits]);

	return exits;
}
