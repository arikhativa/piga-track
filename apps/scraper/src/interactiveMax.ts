/// <reference lib="dom" />
import Max from "israeli-bank-scrapers-core/lib/scrapers/max.js";

// Runs in Chromium, including after the challenge redirects back to MAX.
function loginState(origin: string, waiting: boolean) {
	const visible = (selector: string) =>
		Array.from(document.querySelectorAll(selector)).some(
			(element) =>
				element.getClientRects().length &&
				getComputedStyle(element).visibility !== "hidden",
		);
	const challenge =
		visible(
			'iframe[src*="captcha" i], iframe[src*="challenges.cloudflare.com"], iframe[title*="challenge" i], #challenge-running, #px-captcha',
		) ||
		/verify (that )?you are (a )?human|are you a robot|checking your browser|captcha|אני לא רובוט|אינך רובוט/i.test(
			// biome-ignore lint/performance/useDomNodeTextContent: Hidden CAPTCHA markup and scripts must not trigger a challenge.
			document.body?.innerText ?? "",
		);
	if (challenge) return waiting ? false : "challenge";
	return location.origin === origin &&
		visible(".personal-area > a.go-to-personal-area")
		? "ready"
		: false;
}

export class InteractiveMax extends Max.default {
	override async navigateTo(url: string) {
		// The default navigator rejects non-2xx challenge pages before user interaction.
		await this.page.goto(url, { waitUntil: "domcontentloaded" });
		const origin = new URL(url).origin;
		const state = await this.page.waitForFunction(
			loginState,
			{ polling: 500 },
			origin,
			false,
		);
		if ((await state.jsonValue()) === "ready") return;

		console.info(
			"MAX CAPTCHA detected. Solve it in Chromium within 5 minutes.",
		);
		await this.page.bringToFront();
		await this.page.waitForFunction(
			loginState,
			{ polling: 500, timeout: 300000 },
			origin,
			true,
		);
		console.info("MAX login page ready; resuming scrape");
	}
}
