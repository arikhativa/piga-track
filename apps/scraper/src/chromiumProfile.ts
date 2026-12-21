import { homedir } from "node:os";
import { join } from "node:path";

export const profile =
	Deno.env.get("CHROMIUM_PROFILE_DIR") ||
	join(
		Deno.env.get("XDG_DATA_HOME") || join(homedir(), ".local/share"),
		"piga-track/scraper-chromium",
	);

if (import.meta.main) {
	console.log(profile);
}
