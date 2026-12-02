import type { ImportRow } from "@piga/db/types";
import { cn } from "cn";
import { capitalize } from "lodash";
import { useNavigate } from "ra-core";
import { useCallback } from "react";
import { Spinner } from "#/components/admin/spinner";
import { DataTableAmount } from "#/components/custom-ui/DataTableAmount";
import { ImportRowTransactionTypeCol } from "#/components/custom-ui/ImportRowTransactionTypeCol";
import { Badge } from "#/components/ui/badge";
import { useIsMobile } from "#/hooks/use-mobile";
import { useProfile } from "#/hooks/use-profile";
import { getRowStateVariant } from "#/lib/variant/getRowStateVariant";
import { BulkActionButtons } from "#/routes/importBatch/BulkActionButtons";
import { ImportRowCategory } from "#/routes/importBatch/ImportRowCategory";
import { ImportRowProject } from "#/routes/importBatch/ImportRowProject";
import { ImportRowSubCategory } from "#/routes/importBatch/ImportRowSubCategory";
import { useImportRowCardExits } from "#/routes/importBatch/use-import-row-card-exits";
import { useOptimisticRowActions } from "#/routes/importBatch/use-optimistic-row-actions";
import { ImportRowAction } from "#/routes/importRow/ImportRowAction";
import { ImportRowStatusAlert } from "#/routes/importRow/ImportRowStatusAlert";
import { ProfileFullName } from "#/routes/profile/ProfileFullName";
import { DataTable, DateField } from "@/components/admin";
import { ImportRowDescription } from "../importRow/ImportRowDescription";
import { ImportRowSyncEmpty } from "../importRowSync/ImportRowSyncEmpty";

export const ImportRowDataTable = ({
	allowHideRows = false,
	filterRows,
}: {
	allowHideRows?: boolean;
	filterRows?: (row: ImportRow) => boolean;
}) => {
	// TODO: we might not need this
	const { isSuccess, data: userProfile } = useProfile();
	const isMobile = useIsMobile();

	const navigate = useNavigate();

	const { displayedRows, updates, actOnRow } = useOptimisticRowActions(
		userProfile?.id,
	);
	const animateCards = isMobile && !!filterRows;
	const exits = useImportRowCardExits(
		displayedRows,
		animateCards ? filterRows : undefined,
		updates,
	);

	const navToRealTrans = useCallback(
		(record: ImportRow) => {
			if (record.status === "merged" && record.transaction_id != null) {
				navigate(`/transaction/${record.transaction_id}/show`);
			}
		},
		[navigate],
	);

	const navCellClass = (record: ImportRow) => {
		return record.status === "merged" && record.transaction_id != null
			? "cursor-pointer"
			: "cursor-default";
	};

	if (!isSuccess) return <Spinner />;

	const visibleRows = filterRows
		? displayedRows?.filter(filterRows)
		: displayedRows;
	const cardRows = exits.length ? [...(visibleRows ?? [])] : undefined;
	const exitingDirections = new Map<number, "left" | "right">();
	for (const { row, index, direction } of exits) {
		if (!cardRows || cardRows.some(({ id }) => id === row.id)) continue;
		exitingDirections.set(row.id, direction);
		cardRows.splice(index, 0, row);
	}

	return (
		<DataTable<ImportRow>
			data={cardRows ?? visibleRows}
			className={animateCards ? "overflow-x-clip" : undefined}
			rowInert={
				animateCards ? (row) => exitingDirections.has(row.id) : undefined
			}
			mobileCardHeaderDir="rtl"
			mobileCardHeaderClassName="!pb-3 grid grid-cols-[1fr_auto_1fr] items-center justify-items-start gap-x-2 border-b *:[direction:ltr] [&>:last-child]:justify-self-end"
			mobileCardFooterClassName="border-t !pt-2"
			mobileCardContentClassName="py-3 grid grid-cols-2"
			empty={<ImportRowSyncEmpty />}
			bulkActionButtons={
				Object.keys(updates).length > 0 ? (
					false
				) : (
					<BulkActionButtons
						profileId={userProfile.id}
						allowHideRows={allowHideRows}
						visibleRows={filterRows ? (visibleRows ?? []) : undefined}
					/>
				)
			}
			rowClassName={(row) => {
				let className = "cursor-default";

				if (row.status === "dropped") {
					className += " text-muted-foreground/30";
				}
				if (isMobile) {
					className += " pb-3 pt-3";
				}
				const direction = exitingDirections.get(row.id);
				if (!direction) return className;
				return cn(
					className,
					"motion-safe:animate-import-row-exit",
					direction === "left"
						? "[--row-exit-direction:-1]"
						: "[--row-exit-direction:1]",
				);
			}}
		>
			<DataTable.Col mobileCardHeader mobileHideLabel label="Owner">
				<ProfileFullName />
			</DataTable.Col>

			<DataTableAmount<ImportRow>
				mobileCardHeader
				mobileHideLabel
				cellClassName={navCellClass}
				onCellClick={navToRealTrans}
			/>

			<ImportRowTransactionTypeCol mobileHideLabel />

			<DataTable.Col
				className="flex flex-col items-start gap-.5"
				mobileCardHeader
				cellClassName={navCellClass}
				onCellClick={navToRealTrans}
				label={<span className="text-sm md:text-base">Date</span>}
			>
				<DateField locales="he-IL" source="date" />
			</DataTable.Col>

			<DataTable.Col
				mobileHideLabel
				className={isMobile ? "flex justify-end" : undefined}
				source="status"
				render={(record: ImportRow) => (
					<Badge variant={getRowStateVariant(record.status)}>
						{capitalize(record.status)}
					</Badge>
				)}
			/>

			<DataTable.Col
				// TODO this should only be in rtl
				cellClassName={(record: ImportRow) =>
					cn("text-right w-full md:w-auto ", navCellClass(record))
				}
				onCellClick={navToRealTrans}
				mobileHideLabel
				className="col-span-2 md:col-span-1"
				source="description"
				render={
					isMobile
						? (record: ImportRow) => (
								<ImportRowDescription>
									{record.description}
								</ImportRowDescription>
							)
						: undefined
				}
			></DataTable.Col>

			{isMobile && (
				<DataTable.Col
					mobileHideLabel
					source="status"
					className="col-span-2"
					cellClassName="w-full"
					render={(record: ImportRow) => (
						<ImportRowStatusAlert status={record.status} />
					)}
				/>
			)}

			<DataTable.Col
				label="Category"
				className="col-span-2 md:col-span-1"
				render={(record: ImportRow) => {
					return <ImportRowCategory record={record} />;
				}}
			></DataTable.Col>

			<DataTable.Col
				label="Sub Category"
				className="col-span-2 md:col-span-1"
				render={(record: ImportRow) => {
					return <ImportRowSubCategory record={record} />;
				}}
			></DataTable.Col>

			<DataTable.Col
				label="Project"
				className="col-span-2 md:col-span-1"
				render={(record: ImportRow) => {
					return <ImportRowProject record={record} />;
				}}
			></DataTable.Col>

			<DataTable.Col
				mobileCardFooter
				mobileHideLabel
				label="Action"
				headerClassName="md:flex md:items-center md:justify-center"
				cellClassName={
					isMobile
						? "flex w-full flex-row-reverse gap-2"
						: "flex items-center justify-center py-2 gap-4"
				}
				render={(record: ImportRow) => (
					<ImportRowAction
						record={record}
						isMobile={isMobile}
						allowHideRows={allowHideRows}
						isUpdating={!!updates[record.id]}
						onAction={(action) => actOnRow(record, action)}
					/>
				)}
			/>
		</DataTable>
	);
};
