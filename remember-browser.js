const deviceKey = "suiteky-remembered-device";
const restoreHint = "suiteky-try-device-restore";
const lock = "suiteky-remembered-session";

export function rememberedDevice() {
  return sessionStorage.getItem(deviceKey);
}

export function forgetDeviceMarker() {
  sessionStorage.removeItem(deviceKey);
}

export async function forgetBrowser() {
  const device = rememberedDevice();
  if (!device) return;
  await browserSession("forget", { device });
  localStorage.removeItem(restoreHint);
  forgetDeviceMarker();
}

export async function browserSession(action, fields = {}) {
  const request = async () => {
    const response = await fetch("/api/browser-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...fields }),
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 401) return null;
    if (!response.ok) throw new Error("Device session request failed");
    return response.json();
  };
  return navigator.locks ? navigator.locks.request(lock, request) : request();
}

export async function rememberBrowser(session) {
  const saved = await browserSession("remember", { refreshToken: session.refresh_token });
  if (!saved?.device) throw new Error("Could not remember this browser");
  sessionStorage.setItem(deviceKey, saved.device);
  localStorage.setItem(restoreHint, "1");
}

export async function restoreBrowser(supabase) {
  if (localStorage.getItem(restoreHint) !== "1") return null;
  const restored = await browserSession("restore");
  if (!restored) {
    localStorage.removeItem(restoreHint);
    return null;
  }
  const { device, access_token, refresh_token } = restored;
  const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error || !data.session) return null;
  sessionStorage.setItem(deviceKey, device);
  return data.session;
}
