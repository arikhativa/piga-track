import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { getBrowser } from "./browserSession.ts";
import { scrapeMax } from "./interactiveMax.ts";
import { mapMaxTransactions } from "./mapping.ts";
import { loadMaxCredentials, pushMaxTransactions } from "./supabase.ts";

// Browser errors may contain URLs, credentials or page content. Log only known categories.
function failureReason(message = "") {
	if (/net::ERR_NAME_NOT_RESOLVED/i.test(message)) return "DNS failure";
	if (/net::ERR_/i.test(message)) return "network error";
	if (/protocolTimeout|\w+\.\w+ timed out/i.test(message)) {
		return "browser protocol timeout";
	}
	if (/navigation timeout/i.test(message)) return "navigation timeout";
	if (/timeout|timed out|waiting failed/i.test(message)) return "wait timeout";
	if (/target closed|session closed|browser has disconnected/i.test(message)) {
		return "browser disconnected";
	}
	if (/execution context was destroyed/i.test(message)) {
		return "page context lost";
	}
	if (/selector|no element found/i.test(message)) {
		return "page element not found";
	}
	return "unclassified error";
}

const desktop = Deno.args.includes("--desktop");
const configPath = join(homedir(), ".config", "piga-track", "scraper.env");

async function runScrape() {
	if (desktop) {
		const config = parseEnv(await Deno.readTextFile(configPath));
		for (const key of ["SUPABASE_URL", "SCRAPER_API_SECRET", "MAX_DAYS"]) {
			Deno.env.set(key, config[key] ?? (key === "MAX_DAYS" ? "7" : ""));
		}
	}
	const days = Number(Deno.env.get("MAX_DAYS") ?? 7);
	if (!Number.isSafeInteger(days) || days < 1) {
		throw new Error("MAX_DAYS must be a positive integer");
	}
	const credentials = await loadMaxCredentials();
	if (!credentials) {
		console.info("No enabled MAX source; skipping scrape");
		return;
	}
	const browser = await getBrowser().catch(() => {
		throw new Error(
			"Cannot launch Google Chrome. Check installation and desktop session.",
		);
	});
	const { transactions, start, end } = await scrapeMax(
		browser,
		days,
		credentials,
	)
		.catch((error: unknown) => {
			const reason = failureReason(error instanceof Error ? error.message : "");
			throw new Error(`MAX scrape failed: ${reason}`);
		})
		.finally(() => browser.close());
	const { entries, pending, invalid, fields } = mapMaxTransactions(
		transactions,
		start,
		end,
	);
	console.info("MAX mapping:", { ready: entries.length, pending, invalid });
	if (invalid) console.warn("Invalid MAX fields:", fields.join(", "));
	if (entries.length) {
		console.info("MAX uploading to create-import-batch/max:", entries.length);
		const inserted = await pushMaxTransactions(entries);
		console.info("MAX inserted:", inserted);
	}
	if (invalid) {
		throw new Error(`${invalid} completed MAX transactions failed validation`);
	}
}

await runScrape().catch((error: unknown) => {
	console.error(
		"MAX startup scrape failed:",
		error instanceof Error ? error.message : "Unknown error",
	);
	Deno.exitCode = 1;
	if (desktop && Deno.stdin.isTerminal()) {
		console.error(`Configuration: ${configPath}`);
		prompt("Press Enter to close");
	}
});
