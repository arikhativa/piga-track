import type { mapMaxTransactions } from "./mapping.ts";

async function request(path: string, body?: string): Promise<unknown> {
  const url = Deno.env.get("SUPABASE_URL")?.trim();
  const key = Deno.env.get("SCRAPER_API_SECRET")?.trim();
  if (!url || !key) {
    throw new Error("Set SUPABASE_URL and SCRAPER_API_SECRET");
  }

  const endpoint = new URL(`/functions/v1/${path}`, url);
  if (
    endpoint.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
  ) {
    throw new Error("SUPABASE_URL must use HTTPS outside localhost");
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) {
      throw new Error(
        `Supabase Edge Function ${path} is unavailable`,
      );
    }
    throw new Error(
      `Supabase ${path} request failed (HTTP ${response.status})`,
    );
  }

  return response.json().catch(() => {
    throw new Error(`Invalid Supabase ${path} response`);
  });
}

export async function pushMaxTransactions(
  rows: ReturnType<typeof mapMaxTransactions>["entries"],
) {
  if (!rows.length) return 0;
  const data = await request(
    "create-import-batch/max",
    JSON.stringify({ source: "max", entries: rows }),
  );
  if (
    !data || typeof data !== "object" || !("inserted" in data) ||
    typeof data.inserted !== "number" || !Number.isInteger(data.inserted) ||
    data.inserted < 0 || data.inserted > rows.length
  ) {
    throw new Error("Invalid MAX sync response");
  }
  return data.inserted;
}

export async function loadMaxCredential() {
  const data = await request("get-auth-sync-credentials");
  if (data === null) return null;
  if (
    typeof data !== "object" || !("username" in data) ||
    !("password" in data) ||
    typeof data.username !== "string" || !data.username.trim() ||
    typeof data.password !== "string" || !data.password.trim()
  ) {
    throw new Error("Invalid MAX credentials");
  }
  return { username: data.username.trim(), password: data.password };
}
