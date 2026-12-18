import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import puppeteer, { type Browser } from "puppeteer-core";

const executablePath =
	Deno.env.get("CHROMIUM_PATH")?.trim() ||
	Deno.env
		.get("PATH")
		?.split(delimiter)
		.map((dir) => join(dir, "chromium"))
		.find((path) => existsSync(path));
if (!executablePath || !existsSync(executablePath)) {
	throw new Error("Set CHROMIUM_PATH to the Chromium executable");
}

// Snap Chromium cannot access arbitrary hidden directories under HOME.
const dataDir = executablePath.startsWith("/snap/")
	? join(homedir(), "snap/chromium/common")
	: Deno.env.get("XDG_DATA_HOME") || join(homedir(), ".local/share");
const userDataDir = join(dataDir, "piga-track/scraper-chromium");
let browser: Browser | undefined;

export async function getBrowser(): Promise<Browser> {
	if (browser?.connected) return browser;

	await Deno.mkdir(userDataDir, { recursive: true, mode: 0o700 });
	const env = Deno.env.toObject();
	delete env.SCRAPER_API_SECRET;
	delete env.SUPABASE_DB_URL;
	browser = await puppeteer.launch({
		env,
		executablePath,
		userDataDir,
		headless: false,
		// Allow the three-minute manual CAPTCHA wait to finish before the protocol times out.
		protocolTimeout: 210_000,
		args: ["--password-store=basic"],
	});
	return browser;
}
