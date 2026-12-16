import { timingSafeEqual } from "node:crypto";
import { autoSyncConf } from "@piga/db/schema";
import { and, eq, ilike } from "drizzle-orm";
import { pgSchema, text, uuid } from "drizzle-orm/pg-core";
import { createDb } from "../_shared/db.ts";

const secrets = pgSchema("vault")
	.view("decrypted_secrets", {
		id: uuid("id"),
		value: text("decrypted_secret"),
	})
	.existing();

function json(body: unknown, status = 200) {
	return Response.json(body, {
		status,
		headers: { "Cache-Control": "no-store" },
	});
}

async function loadMaxCredentials() {
	const db = createDb();
	try {
		const [source] = await db
			.select({ config: autoSyncConf.public_config, secret: secrets.value })
			.from(autoSyncConf)
			.leftJoin(secrets, eq(secrets.id, autoSyncConf.credentials_secret_id))
			.where(
				and(
					eq(autoSyncConf.isEnabled, true),
					ilike(autoSyncConf.srcName, "max"),
				),
			)
			.limit(1);
		if (!source) return null;

		const username = source.config.username;
		const credentials: unknown = JSON.parse(source.secret ?? "null");
		if (
			typeof username !== "string" ||
			!username.trim() ||
			!credentials ||
			typeof credentials !== "object" ||
			!("password" in credentials) ||
			typeof credentials.password !== "string" ||
			!credentials.password.trim()
		) {
			throw new Error("Invalid MAX credentials");
		}
		return { username: username.trim(), password: credentials.password };
	} finally {
		await db.$client.end();
	}
}

Deno.serve(async (req) => {
	if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
	const secret = Deno.env.get("SCRAPER_API_SECRET")?.trim();
	if (!secret) return json({ error: "Service unavailable" }, 503);

	const encoder = new TextEncoder();
	const expected = encoder.encode(`Bearer ${secret}`);
	const provided = encoder.encode(req.headers.get("authorization") ?? "");
	if (
		provided.length !== expected.length ||
		!timingSafeEqual(provided, expected)
	) {
		return json({ error: "Unauthorized" }, 401);
	}

	try {
		return json(await loadMaxCredentials());
	} catch {
		// Database and JSON errors may contain decrypted secret values.
		return json({ error: "Credentials unavailable" }, 500);
	}
});
