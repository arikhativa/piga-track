import type { ImportRow } from "@piga/db/types";
import { cn } from "cn";
import { useNavigate } from "ra-core";
import { Button } from "#/components/ui/button";
import type { RowAction } from "#/routes/importBatch/use-optimistic-row-actions";

interface ImportRowActionProps {
	record: ImportRow;

	isMobile: boolean;
	allowHideRows: boolean;
	isUpdating: boolean;
	onAction: (action: RowAction) => Promise<void>;
}

export function ImportRowAction({
	record,

	isMobile,
	allowHideRows,
	isUpdating,
	onAction,
}: ImportRowActionProps) {
	const navigate = useNavigate();

	const isPending = record.status === "pending";
	const matchId =
		record.status === "duplicates" ? record.duplicate_transaction_id : null;
	const buttonClassName = cn("border-border", isMobile && "flex-1");

	const hideButton =
		allowHideRows && !isPending ? (
			<Button
				type="button"
				size="sm"
				className={buttonClassName}
				variant="secondary"
				title="Hide"
				aria-label="Hide"
				disabled={isUpdating}
				onClick={() => onAction("hide_rows")}
			>
				Hide
			</Button>
		) : null;

	if (isPending || matchId) {
		return (
			<>
				<Button
					type="button"
					size="sm"
					className={buttonClassName}
					variant="green"
					title="Approve"
					disabled={isUpdating}
					onClick={() => onAction("merge")}
				>
					Approve
				</Button>

				<Button
					type="button"
					size="sm"
					variant="pink"
					className={buttonClassName}
					title="Drop"
					disabled={isUpdating}
					onClick={() => onAction("drop")}
				>
					Drop
				</Button>

				{matchId ? (
					<Button
						type="button"
						size="sm"
						variant="purple"
						className={buttonClassName}
						title="View Match"
						onClick={() => navigate(`/transaction/${matchId}`)}
					>
						View Match
					</Button>
				) : null}
				{hideButton}
			</>
		);
	}

	if (record.status === "merged" || record.status === "dropped") {
		return (
			<>
				<Button
					type="button"
					size="sm"
					variant="secondary"
					className={buttonClassName}
					title={isUpdating ? "Saving change…" : "Restore"}
					disabled={isUpdating}
					onClick={() => onAction("undo")}
				>
					Restore
				</Button>
				{hideButton}
			</>
		);
	}

	return hideButton;
}
