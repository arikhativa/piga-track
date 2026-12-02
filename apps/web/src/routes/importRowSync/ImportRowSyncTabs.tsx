import { useListContext } from "ra-core";
import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs";

export type ImportRowSyncTab = "pending" | "recently-decided";

export function ImportRowSyncTabs({
	value,
	onChange,
}: {
	value: ImportRowSyncTab;
	onChange: (value: ImportRowSyncTab) => void;
}) {
	const { onUnselectItems } = useListContext();

	return (
		<Tabs
			value={value}
			onValueChange={(next) => {
				if (next !== "pending" && next !== "recently-decided") return;
				onUnselectItems();

				onChange(next);
			}}
		>
			<TabsList aria-label="Import row status">
				<TabsTrigger value="pending">Pending</TabsTrigger>
				<TabsTrigger value="recently-decided">Recently decided</TabsTrigger>
			</TabsList>
		</Tabs>
	);
}
