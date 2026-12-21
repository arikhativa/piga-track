import type { ImportRow } from "@piga/db/types";
import { type ReactNode, useState } from "react";

type RowFilter = (row: ImportRow) => boolean;
type Exit = { row: ImportRow; direction: "left" | "right" };
type CardInputs = {
	rows: ImportRow[];
	filterRows: RowFilter;
	updates: Record<number, { confirmed: boolean }>;
};
type CardState = CardInputs & {
	data: ImportRow[];
	exits: Map<number, Exit>;
};

function getExit(before: ImportRow, row: ImportRow): Exit | undefined {
	const hidden =
		row.touched_by_user != null &&
		new Date(row.touched_by_user).getTime() === 0;
	if (!hidden && row.status === before.status) return;

	const restored = row.status === "pending" || row.status === "duplicates";
	return { row, direction: !hidden && restored ? "left" : "right" };
}

function reconcileCards(
	previous: CardState | undefined,
	inputs: CardInputs,
	visibleRows: ImportRow[],
): CardState {
	const exits = new Map<number, Exit>();
	if (previous?.filterRows !== inputs.filterRows) {
		return { ...inputs, data: visibleRows, exits };
	}

	const currentById = new Map(inputs.rows.map((row) => [row.id, row]));
	const visibleIds = new Set(visibleRows.map((row) => row.id));
	const data = [...visibleRows];

	// Use the rendered positions, including cards that are already exiting.
	previous.data.forEach((before, index) => {
		const { id } = before;
		if (visibleIds.has(id)) return;

		let exit = previous.exits.get(id);
		if (!exit) {
			const row = currentById.get(id);
			const update = previous.updates[id];
			const rolledBack = update && !update.confirmed && !inputs.updates[id];
			if (!row || rolledBack) return;
			exit = getExit(before, row);
		}
		if (!exit) return;

		exits.set(id, exit);
		data.splice(index, 0, exit.row);
	});

	return { ...inputs, data, exits };
}

export function useImportRowCardExits(
	rows: ImportRow[] | undefined,
	filterRows: RowFilter | undefined,
	updates: CardInputs["updates"],
	enabled: boolean,
) {
	const visibleRows = filterRows ? rows?.filter(filterRows) : rows;
	const [cards, setCards] = useState<CardState>();

	if (!enabled || !rows || !filterRows || !visibleRows) {
		if (cards) setCards(undefined);
		return { visibleRows, tableProps: { data: visibleRows } };
	}

	let current = cards;
	if (
		current?.rows !== rows ||
		current.filterRows !== filterRows ||
		current.updates !== updates
	) {
		current = reconcileCards(cards, { rows, filterRows, updates }, visibleRows);
		setCards(current);
	}

	const finishExit = (exit: Exit) => {
		const { id } = exit.row;
		setCards((current) => {
			if (current?.exits.get(id) !== exit) return current;
			const exits = new Map(current.exits);
			exits.delete(id);
			return {
				...current,
				exits,
				data: current.data.filter((row) => row.id !== id),
			};
		});
	};

	const renderMobileCard = (row: ImportRow, card: ReactNode) => {
		const exit = current.exits.get(row.id);
		return (
			<div
				className="import-row-card grid min-h-0 grid-rows-[1fr]"
				data-exit-direction={exit?.direction}
				inert={!!exit}
				onAnimationEnd={(event) => {
					if (exit && event.target === event.currentTarget) finishExit(exit);
				}}
			>
				<div className="min-h-0 min-w-0">{card}</div>
			</div>
		);
	};

	return {
		visibleRows,
		tableProps: {
			data: current.data,
			className: "overflow-x-clip",
			renderMobileCard,
		},
	};
}
