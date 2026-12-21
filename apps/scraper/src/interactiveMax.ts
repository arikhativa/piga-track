/// <reference lib="dom" />
import type { Browser, Page } from "puppeteer-core";
import { z } from "zod";

const loginUrl = "https://www.max.co.il/login";
const responseSchema = z.object({
	result: z.object({
		transactions: z.array(z.record(z.string(), z.unknown())),
	}),
});

async function fetchMonth(page: Page, month: Date) {
	const url = new URL(
		"https://onlinelcapi.max.co.il/api/registered/transactionDetails/getTransactionsAndGraphs",
	);
	url.searchParams.set(
		"filterData",
		JSON.stringify({
			userIndex: -1,
			cardIndex: -1,
			monthView: true,
			date: `${month.getFullYear()}-${month.getMonth() + 1}-01`,
			dates: { startDate: "0", endDate: "0" },
			bankAccount: { bankAccountIndex: -1, cards: null },
		}),
	);
	url.searchParams.set("firstCallCardIndex", "-1");
	const data = await page.evaluate(async (endpoint) => {
		const response = await fetch(endpoint, {
			credentials: "include",
			redirect: "error",
		});
		if (!response.ok) throw new Error("MAX transactions request failed");
		return response.json();
	}, url.href);
	return responseSchema.parse(data).result.transactions;
}

async function login(
	page: Page,
	{ username, password }: { username: string; password: string },
) {
	await page.goto(loginUrl, { waitUntil: "domcontentloaded" });
	console.info(
		"Waiting for MAX login. Complete any security checks in Chrome.",
	);
	const state = await page.waitForFunction(
		(url) => {
			if (location.origin !== new URL(url).origin) return false;
			if (/^\/homepage\/personal\/?$/.test(location.pathname)) return "home";
			if (
				/^\/login\/?$/.test(location.pathname) &&
				document.querySelector("#login-password-link")?.checkVisibility()
			) {
				return "login";
			}
			return false;
		},
		{ polling: 500, timeout: 0 },
		loginUrl,
	);
	if ((await state.jsonValue()) === "login") {
		if (await (await page.$("#closePopup"))?.isVisible()) {
			await page.click("#closePopup");
		}
		await page.click("#login-password-link");
		const form = "#login-password.tab-pane.active app-user-login-form";
		for (
			const [selector, value] of [
				["#user-name", username],
				["#password", password],
			]
		) {
			const field = await page.waitForSelector(`${form} ${selector}`, {
				visible: true,
			});
			if (
				!field ||
				!/^https:\/\/www\.max\.co\.il\/login\/?(?:[?#]|$)/.test(page.url())
			) {
				throw new Error("Unexpected MAX login page");
			}
			await field.asLocator().fill(value);
		}
		await page.click(`${form} .general-button.send-me-code`);
	}
}

export async function scrapeMax(
	browser: Browser,
	days: number,
	credentials: { username: string; password: string },
) {
	const [page] = await browser.pages();
	await login(page, credentials);
	await page.waitForFunction(
		() =>
			location.origin === "https://www.max.co.il" &&
			/^\/homepage\/personal\/?$/.test(location.pathname),
		{ polling: 500, timeout: 0 },
	);

	const end = new Date();
	const start = new Date(
		end.getFullYear(),
		end.getMonth(),
		end.getDate() - days + 1,
	);
	if (Number.isNaN(start.getTime())) throw new Error("Invalid MAX date range");
	const transactions = [];
	// Recent purchases may be billed in next month's cycle.
	const last = new Date(end.getFullYear(), end.getMonth() + 1, 1);
	const month = new Date(start.getFullYear(), start.getMonth(), 1);
	for (; month <= last; month.setMonth(month.getMonth() + 1)) {
		transactions.push(...(await fetchMonth(page, month)));
	}
	return { transactions, start, end };
}
