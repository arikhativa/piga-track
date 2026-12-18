import { CompanyTypes } from "israeli-bank-scrapers-core";
import type { Browser } from "puppeteer-core";
import { getBrowser } from "./browserSession.ts";
import { InteractiveMax } from "./interactiveMax.ts";
import { mapMaxTransactions } from "./mapping.ts";
import { loadMaxCredential, pushMaxTransactions } from "./supabase.ts";

// 02:30 UTC stays within 04:00–06:00 in Israel year-round.
const schedule = Deno.env.get("MAX_CRON")?.trim() || "30 2 * * *";

// Browser errors may contain URLs, credentials or page content. Log only known categories.
function failureReason(message = "") {
	if (/net::ERR_NAME_NOT_RESOLVED/i.test(message)) return "DNS failure";
	if (/net::ERR_/i.test(message)) return "network error";
	if (/protocolTimeout|\w+\.\w+ timed out/i.test(message))
		return "browser protocol timeout";
	if (/navigation timeout/i.test(message)) return "navigation timeout";
	if (/timeout|timed out|waiting failed/i.test(message)) return "wait timeout";
	if (/target closed|session closed|browser has disconnected/i.test(message))
		return "browser disconnected";
	if (/execution context was destroyed/i.test(message))
		return "page context lost";
	if (/selector|no element found/i.test(message))
		return "page element not found";
	return "unclassified error";
}

async function scrapeMax(
	browser: Browser,
	credentials: { username: string; password: string },
) {
	const endDate = new Date();
	const startDate = new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);
	const scraper = new InteractiveMax({
		companyId: CompanyTypes.max,
		browser,
		skipCloseBrowser: true,
		startDate,
		// Recent transactions may be billed in next month's cycle.
		futureMonthsToScrape: 1,
		combineInstallments: false,
		includeRawTransaction: true,
		defaultTimeout: 20000,
		navigationRetryCount: 0,
	});
	scraper.onProgress((_company, { type }) =>
		console.info("MAX progress:", type),
	);

	const result = await scraper.scrape(credentials).catch((error: unknown) => {
		const reason = failureReason(error instanceof Error ? error.message : "");
		throw new Error(`Unexpected MAX scrape failure: ${reason}`);
	});
	if (!result.success) {
		throw new Error(
			`MAX scrape failed: ${result.errorType ?? "UNKNOWN_ERROR"} (${failureReason(result.errorMessage)})`,
		);
	}
	if (!Array.isArray(result.accounts)) {
		throw new Error("MAX returned invalid accounts");
	}
	return result.accounts.flatMap(({ txns }) => {
		if (!Array.isArray(txns)) {
			throw new Error("MAX returned invalid transactions");
		}
		return txns.filter((transaction) => {
			const date = Date.parse(transaction.date);
			if (!Number.isFinite(date)) {
				throw new Error("Invalid MAX transaction date");
			}
			return date >= startDate.getTime() && date <= endDate.getTime();
		});
	});
}

async function runScrape() {
	const browser = await getBrowser();
	const credentials = await loadMaxCredential();
	if (!credentials) {
		console.info("No enabled MAX source; skipping scrape");
		return;
	}
	const transactions = await scrapeMax(browser, credentials);
	console.info("MAX transactions in date range:", transactions.length);
	const { entries, pending, invalid, fields } =
		mapMaxTransactions(transactions);
	console.info("MAX mapping:", { ready: entries.length, pending, invalid });
	if (invalid) console.warn("Invalid MAX fields:", fields.join(", "));
	if (entries.length) {
		console.info("MAX uploading to create-import-batch/max:", entries.length);
		const inserted = await pushMaxTransactions(entries);
		console.info("MAX inserted:", inserted);
	}
	if (invalid)
		throw new Error(`${invalid} completed MAX transactions failed validation`);
}

await runScrape().catch((error: unknown) => {
	console.error(
		"MAX startup scrape failed:",
		error instanceof Error ? error.message : "Unknown error",
	);
});

Deno.cron(
	"Scrape MAX transactions",
	schedule,
	{ backoffSchedule: [] },
	runScrape,
);
console.info(`MAX scraper scheduled: ${schedule} (UTC)`);
