// Configuration-only probe. Never expose keys, URLs, credentials, or user data.
// A configured response is not proof of database connectivity or security.
const runtime = globalThis as typeof globalThis & {
  Netlify?: { env?: { get?: (key: string) => string | undefined } };
};
const readEnv = (key: string) => runtime.Netlify?.env?.get?.(key) ?? process.env[key];

export default async (request: Request) => {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  };
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405, headers: { ...headers, allow: "GET" },
    });
  }

  let validUrl = false;
  try {
    const url = new URL(readEnv("SUPABASE_URL") ?? "");
    validUrl = url.protocol === "https:" && !url.username && !url.password;
  } catch { /* Missing or invalid configuration. */ }
  const configured = validUrl && Boolean(readEnv("SUPABASE_ANON_KEY")?.trim());
  return new Response(JSON.stringify({
    status: configured ? "configured" : "not_configured",
    scope: "configuration_only",
  }), { status: configured ? 200 : 503, headers });
};

export const config = { path: "/api/integration-health" };
