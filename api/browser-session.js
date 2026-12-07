import { randomUUID } from "node:crypto";

const site = process.env.SUITEKY_SITE_ORIGIN || "https://suiteky.vercel.app";
const name = "__Secure-suiteky-device";
const lifetime = 14 * 24 * 60 * 60;
const tokenFormat = /^[a-zA-Z0-9_-]{6,256}$/;
const deviceFormat = /^[a-f0-9-]{36}$/;

function setDevice(response, value, remaining) {
  response.setHeader("Set-Cookie", `${name}=${value}; Path=/api/browser-session; Max-Age=${remaining}; HttpOnly; Secure; SameSite=Strict`);
}

function savedDevice(request) {
  const item = (request.headers.cookie ?? "").split(";").map(part => part.trim()).find(part => part.startsWith(name + "="));
  if (!item) return null;
  const [device, expiry, token] = item.slice(name.length + 1).split(".");
  const expires = Number(expiry);
  const remaining = Math.floor((expires - Date.now()) / 1000);
  return deviceFormat.test(device) && tokenFormat.test(token ?? "") && remaining > 0 && remaining <= lifetime
    ? { device, expires, token, remaining } : null;
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST" || request.headers.origin !== site) return response.status(403).end();
  if (!request.headers["content-type"]?.startsWith("application/json")) return response.status(415).end();
  const { action, device, refreshToken, previousRefreshToken } = request.body ?? {};
  const saved = savedDevice(request);

  if (action === "remember") {
    if (typeof refreshToken !== "string" || !tokenFormat.test(refreshToken)) return response.status(400).end();
    const id = randomUUID();
    setDevice(response, `${id}.${Date.now() + lifetime * 1000}.${refreshToken}`, lifetime);
    return response.status(200).json({ device: id });
  }
  if (action === "forget") {
    const forgotten = !saved || saved.device === device;
    if (saved && forgotten) setDevice(response, "", 0);
    return response.status(200).json({ forgotten });
  }
  if (action === "update") {
    if (!saved || saved.device !== device) return response.status(401).end();
    if (typeof refreshToken !== "string" || !tokenFormat.test(refreshToken)) return response.status(400).end();
    if (saved.token === refreshToken) return response.status(200).json({});
    if (saved.token !== previousRefreshToken) return response.status(409).end();
    setDevice(response, `${device}.${saved.expires}.${refreshToken}`, saved.remaining);
    return response.status(200).json({});
  }
  if (action !== "restore") return response.status(400).end();
  if (!saved) return response.status(401).end();

  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url ?? "") || !/^sb_publishable_[\w-]+$/.test(key ?? "")) {
    return response.status(503).end();
  }
  try {
    const result = await fetch(new URL("/auth/v1/token?grant_type=refresh_token", url), {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: saved.token }),
      signal: AbortSignal.timeout(6000)
    });
    if (!result.ok) {
      if (result.status === 400 || result.status === 401 || result.status === 403) {
        setDevice(response, "", 0);
        return response.status(401).end();
      }
      return response.status(503).end();
    }
    const { access_token, refresh_token } = await result.json();
    if (typeof access_token !== "string" || typeof refresh_token !== "string" || !tokenFormat.test(refresh_token)) {
      return response.status(503).end();
    }
    const remaining = Math.floor((saved.expires - Date.now()) / 1000);
    if (remaining <= 0) {
      setDevice(response, "", 0);
      return response.status(401).end();
    }
    setDevice(response, `${saved.device}.${saved.expires}.${refresh_token}`, remaining);
    return response.status(200).json({ device: saved.device, access_token, refresh_token });
  } catch {
    return response.status(503).end();
  }
}
