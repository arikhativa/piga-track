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
	override getLoginOptions(
		credentials: Parameters<Max.default["getLoginOptions"]>[0],
	) {
		const options = super.getLoginOptions(credentials);
		// Replace MAX's sleep-and-retry fallback with one wait for the active form.
		options.preAction = async () => {
			const page = this.page;
			if (await (await page.$("#closePopup"))?.isVisible()) {
				await page.click("#closePopup");
			}
			await page.click(".personal-area > a.go-to-personal-area");
			console.info("MAX navigation: waiting for login options");
			const choice = await page.waitForFunction(() => {
				for (const selector of [
					".login-link#private",
					"#login-password-link",
				]) {
					const element = document.querySelector(selector);
					if (element?.checkVisibility({ visibilityProperty: true })) {
						return selector;
					}
				}
				return false;
			});
			if ((await choice.jsonValue()) === ".login-link#private") {
				await page.click(".login-link#private");
			}
			console.info("MAX navigation: waiting for password tab");
			await page.waitForSelector("#login-password-link", { visible: true });
			await page.click("#login-password-link");
			console.info("MAX navigation: waiting for login fields");
			await Promise.all(
				options.fields.map(({ selector }) =>
					page.waitForSelector(
						`#login-password.tab-pane.active app-user-login-form ${selector}`,
						{ visible: true },
					),
				),
			);
		};
		return options;
	}

	override async navigateTo(url: string) {
		// The default navigator rejects non-2xx challenge pages before user interaction.
		console.info("MAX navigation: loading login page");
		const response = await this.page.goto(url, {
			waitUntil: "domcontentloaded",
		});
		console.info("MAX login HTTP status:", response?.status() ?? "no response");
		console.info("MAX navigation: waiting for login page or CAPTCHA");
		const origin = new URL(url).origin;
		const state = await this.page.waitForFunction(
			loginState,
			{ polling: 500 },
			origin,
			false,
		);
		if ((await state.jsonValue()) === "ready") {
			console.info("MAX navigation: login page ready");
			return;
		}

		console.info(
			"MAX CAPTCHA detected. Solve it in Chromium within 3 minutes.",
		);
		await this.page.bringToFront();
		await this.page.waitForFunction(
			loginState,
			{ polling: 500, timeout: 180_000 },
			origin,
			true,
		);
		console.info("MAX login page ready; resuming scrape");
	}
}
