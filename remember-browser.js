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
  const result = await browserSession("forget", { device });
  const hint = localStorage.getItem(restoreHint);
  if (result?.forgotten && (hint === device || hint === "1")) localStorage.removeItem(restoreHint);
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
  localStorage.setItem(restoreHint, saved.device);
}

export async function restoreBrowser(supabase) {
  const hint = localStorage.getItem(restoreHint);
  if (!hint) return null;
  const restored = await browserSession("restore");
  if (!restored) {
    if (localStorage.getItem(restoreHint) === hint) localStorage.removeItem(restoreHint);
    forgetDeviceMarker();
    return null;
  }
  const { device, access_token, refresh_token } = restored;
  const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
  if (error || !data.session) return null;
  sessionStorage.setItem(deviceKey, device);
  if (localStorage.getItem(restoreHint) === hint) localStorage.setItem(restoreHint, device);
  return data.session;
}

export async function fetchWithDeviceRefresh(input, init) {
  const device = rememberedDevice();
  const response = await fetch(input, init);
  if (!device || !response.ok) return response;
  const requestUrl = new URL(input instanceof Request ? input.url : input, location.href);
  if (requestUrl.pathname !== "/auth/v1/token" || requestUrl.searchParams.get("grant_type") !== "refresh_token") return response;

  // Mirror only a refresh made by this tab, not auth events broadcast by other tabs.
  try {
    const { refresh_token: previousRefreshToken } = JSON.parse(init.body);
    const copy = response.clone();
    void copy.json().then(({ refresh_token: refreshToken }) => {
      if (refreshToken !== previousRefreshToken && rememberedDevice() === device) {
        return browserSession("update", { device, previousRefreshToken, refreshToken });
      }
    }).catch(() => {});
  } catch {}
  return response;
}
