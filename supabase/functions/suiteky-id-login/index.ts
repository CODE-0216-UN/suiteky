import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const site = Deno.env.get("SUITEKY_SITE_ORIGIN") ?? "https://suiteky.vercel.app";
const url = Deno.env.get("SUPABASE_URL") ?? "";
const clientKeys = Object.values(JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}")) as string[];
const secretKeys = Object.values(JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}")) as string[];
const legacyAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
if (legacyAnonKey) clientKeys.push(legacyAnonKey);
const serviceKey = secretKeys[0] ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = url && serviceKey ? createClient(url, serviceKey, options) : null;
const headers = {
  "Access-Control-Allow-Origin": site,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
  "Vary": "Origin",
};
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers });
const rejected = () => reply(401, { error: "Credentials could not be verified" });
const unavailable = () => reply(503, { error: "Sign-in is temporarily unavailable" });

Deno.serve(async request => {
  if (request.headers.get("origin") !== site) return rejected();
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, { error: "Use POST" });
  const key = request.headers.get("apikey") ?? "";
  if (!clientKeys.includes(key)) return rejected();
  if (!admin) return unavailable();

  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return rejected();
    if (Number(request.headers.get("content-length")) > 2048) return rejected();
    const raw = await request.text();
    if (raw.length > 2048) return rejected();
    const { id, password } = JSON.parse(raw);
    if (typeof id !== "string" || !/^SK-(?:[2-9A-HJ-NP-Z]{7}|[0-9A-F]{14})$/.test(id) ||
        typeof password !== "string" || !password || password.length > 256) return rejected();

    const target = await admin.rpc("suiteky_id_login_target", { p_login_id: id }).single();
    if (target.error) return unavailable();
    if (!target.data.allowed) return rejected();

    const account = await admin.auth.admin.getUserById(target.data.owner_id);
    const user = account.data.user;
    if (!user?.email_confirmed_at || !user.email) return rejected();
    const auth = createClient(url, key, options);
    const result = await auth.auth.signInWithPassword({ email: user.email, password });
    if (!result.data.session || result.data.user?.id !== user.id) return rejected();
    return reply(200, {
      access_token: result.data.session.access_token,
      refresh_token: result.data.session.refresh_token,
    });
  } catch {
    return rejected();
  }
});
