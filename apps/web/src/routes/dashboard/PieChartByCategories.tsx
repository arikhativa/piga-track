import { Minus, Plus } from "lucide-react";
import { Spinner } from "#/components/admin/spinner";
import { PieChartCard } from "#/components/charts/PieChartCard";
import { useDashboardData } from "#/hooks/use-dashboard-data";
import type { DateRange } from "#/hooks/use-dashboard-date-range";

export function PieChartByCategories({
	dateRange,
	type,
	subCategoryPriority = false,
}: {
	dateRange: DateRange;
	type: "income" | "expenses";
	subCategoryPriority?: boolean;
}) {
	const { data, isSuccess } = useDashboardData(dateRange, subCategoryPriority);

	if (!isSuccess) return <Spinner />;

	const categories =
		type === "income" ? data.incomeCategories : data.expenseCategories;
	const chartData = new Map<string, number>();

	for (const { category, amount } of categories) {
		chartData.set(category, (chartData.get(category) ?? 0) + amount);
	}

	return (
		<PieChartCard
			palette={type}
			title={type === "income" ? "Income" : "Expenses"}
			icon={
				type === "income" ? (
					<Plus className=" bg-green-200 p-1 text-green-600 rounded-full" />
				) : (
					<Minus className="bg-pink-200 p-1 text-pink-600 rounded-full" />
				)
			}
			data={Object.fromEntries(chartData)}
		/>
	);
}
