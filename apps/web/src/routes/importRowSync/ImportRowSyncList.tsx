import type { ImportRow } from "@piga/db/types";
import { useState } from "react";
import {
	importRowSyncListParams,
	importRowVisibilityCutoff,
} from "#/hooks/use-import-row-sync";
import { useIsMobile } from "#/hooks/use-mobile";
import { List } from "@/components/admin";
import { ImportRowDataTable } from "../importBatch/ImportRowDataTable";
import { type ImportRowSyncTab, ImportRowSyncTabs } from "./ImportRowSyncTabs";
import { RunAutoSyncButton } from "./RunAutoSyncButton";

const visibilityCutoff = Date.parse(importRowVisibilityCutoff);
const filters = {
	pending: (row: ImportRow) =>
		(row.status === "pending" || row.status === "duplicates") &&
		(row.touched_by_user == null ||
			new Date(row.touched_by_user).getTime() > 0),
	"recently-decided": (row: ImportRow) =>
		(row.status === "merged" || row.status === "dropped") &&
		row.touched_by_user != null &&
		new Date(row.touched_by_user).getTime() >= visibilityCutoff,
};

export const ImportRowSyncList = () => {
	const isMobile = useIsMobile();
	const [tab, setTab] = useState<ImportRowSyncTab>("pending");

	return (
		<List
			cardOnMobile
			pagination={!isMobile}
			title={""}
			actions={
				<div className="flex w-full flex-wrap items-center justify-between gap-2 md:justify-end">
					<ImportRowSyncTabs value={tab} onChange={setTab} />
					<RunAutoSyncButton />
				</div>
			}
			perPage={importRowSyncListParams.pagination.perPage}
			sort={importRowSyncListParams.sort}
			filter={importRowSyncListParams.filter}
		>
			<ImportRowDataTable allowHideRows filterRows={filters[tab]} />
		</List>
	);
};
