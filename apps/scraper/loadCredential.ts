export async function loadMaxCredential() {
  const url = Deno.env.get("SUPABASE_URL")?.trim();
  const key = Deno.env.get("SCRAPER_API_SECRET")?.trim();
  if (!url || !key) {
    throw new Error("Set SUPABASE_URL and SCRAPER_API_SECRET");
  }

  const endpoint = new URL("/functions/v1/get-auth-sync-credentials", url);
  if (
    endpoint.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
  ) {
    throw new Error("SUPABASE_URL must use HTTPS outside localhost");
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) {
      throw new Error(
        "Supabase Edge Function get-auth-sync-credentials is unavailable",
      );
    }
    throw new Error(
      `Supabase credential request failed (HTTP ${response.status})`,
    );
  }

  const data: unknown = await response.json().catch(() => {
    throw new Error("Invalid Supabase credential response");
  });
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
