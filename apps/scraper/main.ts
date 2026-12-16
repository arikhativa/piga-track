import { CompanyTypes } from "israeli-bank-scrapers-core";
import type { Browser } from "puppeteer-core";
import { getBrowser } from "./browserSession.ts";
import { loadMaxCredential } from "./loadCredential.ts";
import { InteractiveMax } from "./interactiveMax.ts";

const schedule = Deno.env.get("MAX_CRON")?.trim() || "0 6 * * *";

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
    defaultTimeout: 20000,
    navigationRetryCount: 0,
  });
  scraper.onProgress((_company, { type }) =>
    console.info("MAX progress:", type)
  );

  const result = await scraper.scrape(credentials).catch(() => {
    throw new Error("Unexpected MAX scrape failure");
  });
  if (!result.success) {
    throw new Error(
      `MAX scrape failed: ${result.errorType ?? "UNKNOWN_ERROR"}`,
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
  console.info(
    "MAX transactions in the last seven days:",
    transactions.length,
  );
}

await runScrape().catch(() => console.error("MAX startup scrape failed"));
Deno.cron("Scrape MAX transactions", schedule, runScrape);
console.info(`MAX scraper scheduled: ${schedule} (UTC)`);
