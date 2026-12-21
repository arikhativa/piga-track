import { homedir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

export function getBrowser() {
	const env = Deno.env.toObject();
	delete env.SCRAPER_API_SECRET;
	return puppeteer.launch({
		env,
		executablePath: "/usr/bin/google-chrome",
		userDataDir: join(
			homedir(),
			".local",
			"share",
			"piga-track",
			"scraper-chrome",
		),
		headless: false,
		defaultViewport: null,
	});
}
