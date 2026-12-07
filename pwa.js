const standalone = matchMedia("(display-mode: standalone)");
const installHelp = document.querySelector("#pwa-install-help");
let installPrompt;
let installedThisVisit = false;

function updateInstallUi() {
  document.documentElement.toggleAttribute("data-app-installed", standalone.matches || navigator.standalone === true || installedThisVisit);
}

standalone.addEventListener("change", updateInstallUi);
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
});
window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  installedThisVisit = true;
  updateInstallUi();
});
updateInstallUi();

function showInstallHelp() {
  const bangla = document.documentElement.lang === "bn";
  document.querySelector("#pwa-install-title").textContent = bangla ? "SUITEKY ইনস্টল করো" : "Install SUITEKY";
  document.querySelector("#pwa-install-apple").textContent = bangla
    ? "iPhone বা iPad-এ Safari খুলে Share → Add to Home Screen বেছে নাও। Open as Web App দেখা গেলে চালু করে Add চাপো।"
    : "On iPhone or iPad, open Safari and choose Share → Add to Home Screen. Turn on Open as Web App if shown, then tap Add.";
  document.querySelector("#pwa-install-other").textContent = bangla
    ? "Android-এ Chrome-এর ⋮ মেনু থেকে Install app বা Add to home screen চাপো। কম্পিউটারে Chrome বা Edge-এর অ্যাড্রেস বারে ইনস্টল আইকন খোঁজো।"
    : "On Android, open Chrome’s ⋮ menu and choose Install app or Add to home screen. On a computer, look for the install icon in Chrome or Edge’s address bar.";
  document.querySelector("#pwa-install-close").textContent = bangla ? "বন্ধ করো" : "Close";
  if (!installHelp.open) installHelp.showModal();
}

document.addEventListener("click", async event => {
  const button = event.target.closest("[data-pwa-install]");
  if (!button) return;
  const prompt = installPrompt;
  if (!prompt) return showInstallHelp();

  installPrompt = undefined;
  button.disabled = true;
  try {
    await prompt.prompt();
  } catch {
    showInstallHelp();
  } finally {
    button.disabled = false;
  }
});

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Register after the first page's assets have finished loading.
  const register = () => { void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {}); };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
