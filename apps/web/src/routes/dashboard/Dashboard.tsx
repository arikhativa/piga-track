import { Translate } from "ra-core";
import { Breadcrumb } from "#/components/admin";
import { Spinner } from "#/components/admin/spinner";
import { useDashboardData } from "#/hooks/use-dashboard-data";
import { useDashboardDateRange } from "#/hooks/use-dashboard-date-range";
import { Balance } from "#/routes/dashboard/Balance";
import { BalanceByCategory } from "#/routes/dashboard/BalanceByCategory";
import { BarChartFilter } from "#/routes/dashboard/BarChartFilter";
import { BarChartSection } from "#/routes/dashboard/BarChartSection";
import { DashboardFilters } from "#/routes/dashboard/DashboardFilters";
import { DashboardSection } from "#/routes/dashboard/DashboardSection";
import { PieChartByCategories } from "#/routes/dashboard/PieChartByCategories";

export function Dashboard() {
	const [dateRange, setDateRange] = useDashboardDateRange();
	const { data, isPending, error } = useDashboardData(dateRange);

	if (isPending) {
		return (
			<div
				className="flex min-h-64 items-center justify-center"
				role="status"
				aria-label="Loading dashboard"
			>
				<Spinner size="large" />
			</div>
		);
	}

	if (error && !data) {
		throw error;
	}

	return (
		<>
			<Breadcrumb>
				<Breadcrumb.PageItem>
					<Translate i18nKey="ra.page.dashboard"></Translate>
				</Breadcrumb.PageItem>
			</Breadcrumb>
			<article className="py-6 flex flex-col gap-4">
				<DashboardFilters value={dateRange} onChange={setDateRange} />
				<div className="grid min-w-0 gap-4 xl:grid-cols-2">
					<div className="flex min-w-0 flex-col gap-4">
						<Balance dateRange={dateRange} />
						<BarChartSection dateRange={dateRange} />
					</div>
					<div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
						<PieChartByCategories dateRange={dateRange} type="expenses" />
						<PieChartByCategories
							subCategoryPriority
							dateRange={dateRange}
							type="income"
						/>
					</div>
					<BalanceByCategory
						className="min-w-0 xl:col-span-2"
						dateRange={dateRange}
					/>
				</div>

				<div className="flex flex-col md:grid grid-cols-2 md:gap-8 ">
					<DashboardSection title="Last 6 months by category">
						<BarChartFilter dateRange={dateRange} />
					</DashboardSection>
				</div>
			</article>
		</>
	);
}
