import "@supabase/functions-js/edge-runtime.d.ts";
import { timingSafeEqual } from "node:crypto";
import { withSupabase } from "@supabase/server";
import { createDb } from "../_shared/db.ts";
import { jsonResponse } from "../_shared/helper.ts";
import { createImportBatch, importMaxRows } from "./handlers.ts";
import { createImportBatchSchema, maxBatchSchema } from "./schema.ts";

async function handle(req: Request, scraper: boolean) {
	const body = await req.json().catch(() => null);
	const result = scraper
		? maxBatchSchema.safeParse(body)
		: createImportBatchSchema.safeParse(body);
	if (!result.success) return jsonResponse({ error: "Invalid request" }, 400);
	if (!Deno.env.get("SUPABASE_DB_URL"))
		return jsonResponse({ error: "Database configuration missing" }, 500);
	const db = createDb();
	try {
		const data = result.data;
		return jsonResponse(
			"entries" in data
				? await importMaxRows(db, data)
				: await createImportBatch(db, data),
			201,
		);
	} catch {
		return jsonResponse({ error: "Failed to create import batch" }, 500);
	} finally {
		await db.$client.end();
	}
}

const manual = withSupabase({ auth: "user" }, (req: Request) =>
	handle(req, false),
);

Deno.serve((req) => {
	if (req.method === "OPTIONS") return jsonResponse("ok");
	if (req.method !== "POST")
		return jsonResponse({ error: "Method not allowed" }, 405);
	if (!new URL(req.url).pathname.endsWith("/max")) return manual(req);

	const secret = Deno.env.get("SCRAPER_API_SECRET")?.trim();
	if (!secret) return jsonResponse({ error: "Service unavailable" }, 503);
	const encoder = new TextEncoder();
	const expected = encoder.encode(`Bearer ${secret}`);
	const provided = encoder.encode(req.headers.get("authorization") ?? "");
	if (
		provided.length !== expected.length ||
		!timingSafeEqual(provided, expected)
	) {
		return jsonResponse({ error: "Unauthorized" }, 401);
	}
	return handle(req, true);
});
