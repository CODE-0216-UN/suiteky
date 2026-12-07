import { createClient } from "@supabase/supabase-js";
import { createLedgerStorage, ledgerDatabase, preferencesKey, readPreferencesString, setLedgerStorage } from "./ledger-storage.js";
import { fetchWithDeviceRefresh, forgetBrowser, forgetDeviceMarker, rememberBrowser, rememberedDevice, restoreBrowser } from "./remember-browser.js";
import "./pwa.js";
import "./guide.js";

const view = document.querySelector("#auth-screen");
const app = document.querySelector("#ledger-app");
const content = document.querySelector("#auth-content");
const title = document.querySelector("#auth-title");
const authSkeleton = document.querySelector("#auth-skeleton");
const ledgerSkeleton = document.querySelector("#ledger-skeleton");
const description = document.querySelector("#auth-description");
const message = document.querySelector("#auth-message");
const cloudBar = document.querySelector("#cloud-bar");
const cloudStatus = document.querySelector("#cloud-status");
const cloudRetry = document.querySelector("#cloud-retry");
const cloudBackup = document.querySelector("#cloud-backup");
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const recoveryKey = "suiteky-password-recovery";
const googlePasswordKey = "suiteky-google-password";
const googleRememberKey = "suiteky-google-remember";
const home = new URL("/", location.origin).href;
const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? "";
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) && /^sb_publishable_[\w-]+$/.test(key);
const supabase = configured ? createClient(url, key, {
  global: { fetch: fetchWithDeviceRefresh },
  auth: {
    storage: authStorage(),
    flowType: "pkce",
    detectSessionInUrl: false,
    experimental: { appendPkceFlowIdToRedirects: true }
  }
}) : null;

let googleAvailability;
let email = "";
let identifier = "";
let user;
let storage;
let busy = false;
let accountAction = false;
let resetFromAccount = false;
let passwordChanged = false;

function authStorage() {
  const pkceLifetimeMs = 60 * 60 * 1000;
  const isPkceKey = key => key.endsWith("-code-verifier");

  // Email links can open in a new tab. Share short-lived PKCE state for those links.
  return {
    getItem(key) {
      if (isPkceKey(key)) {
        try {
          const item = JSON.parse(localStorage.getItem(key));
          if (item?.expiresAt > Date.now() && typeof item.value === "string") return item.value;
          if (item !== null) localStorage.removeItem(key);
        } catch {}
      }
      return sessionStorage.getItem(key);
    },
    setItem(key, value) {
      if (isPkceKey(key)) {
        try {
          localStorage.setItem(key, JSON.stringify({ value, expiresAt: Date.now() + pkceLifetimeMs }));
          sessionStorage.removeItem(key);
          return;
        } catch {}
      }
      sessionStorage.setItem(key, value);
    },
    removeItem(key) {
      if (isPkceKey(key)) {
        try { localStorage.removeItem(key); } catch {}
      }
      sessionStorage.removeItem(key);
    }
  };
}

function preferences() {
  try { return JSON.parse(readPreferencesString()) ?? {}; } catch { return {}; }
}
const phrase = (en, bn) => (app.hidden ? preferences().language : document.documentElement.lang) === "bn" ? bn : en;
const labels = {
  waiting: ["Checking your session", "সেশন যাচাই হচ্ছে"],
  setup: ["SUITEKY setup needed", "SUITEKY সেটআপ বাকি"],
  login: ["Sign in to SUITEKY", "SUITEKY-তে লগইন"],
  signup: ["Create an account", "অ্যাকাউন্ট তৈরি করো"],
  "verify-start": ["Verify your email", "ইমেইল যাচাই করো"],
  confirm: ["Enter your verification code", "যাচাইয়ের কোড লেখো"],
  request: ["Reset your password", "পাসওয়ার্ড রিসেট করো"],
  "check-email": ["Check your email", "ইমেইল দেখো"],
  "check-verification": ["Check your email", "ইমেইল দেখো"],
  recover: ["Enter the reset code", "রিসেট কোড লিখো"],
  password: ["Set a new password", "নতুন পাসওয়ার্ড দাও"],
  reauth: ["Confirm your Google account", "Google অ্যাকাউন্টটি নিশ্চিত করো"],
  finish: ["Password changed", "পাসওয়ার্ড বদলেছে"],
  blocked: ["Your ledger could not open", "হিসাব খোলা যায়নি"],
  expired: ["Your session ended", "সেশনের মেয়াদ শেষ"],
  resume: ["Couldn’t restore your sign-in", "আগের লগইন চালু করা যায়নি"],
};
const field = (label, attrs) => `<label class="form-field">${label}<input ${attrs} required></label>`;
const emailField = (credential = false) => field(phrase("Email address", "ইমেইল ঠিকানা"),
  `type="email" name="email" autocomplete="${credential ? "username" : "email"}" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="you@example.com"`);
const loginField = () => field(phrase("SUITEKY ID or email", "SUITEKY আইডি বা ইমেইল"),
  'type="text" name="identifier" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254"');
function passwordField(fresh) {
  const id = fresh ? "new-password" : "current-password";
  return `<div class="form-field auth-password">
    <label for="${id}">${phrase("Password", "পাসওয়ার্ড")}</label>
    <div class="auth-password-input">
      <input id="${id}" type="password" name="password" autocomplete="${id}" spellcheck="false" autocapitalize="none" ${fresh ? 'minlength="15" maxlength="72" aria-describedby="auth-password-hint"' : 'maxlength="256"'} required>
      <button class="auth-password-toggle" type="button" data-password-toggle aria-controls="${id}" aria-label="${phrase("Show password", "পাসওয়ার্ড দেখাও")}">${phrase("Show", "দেখাও")}</button>
    </div>
  </div>`;
}
const codeField = () => field(phrase("Email code", "ইমেইল কোড"),
  'type="text" name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9০-৯]{6,10}" maxlength="10"');
const submit = (en, bn) => `<button class="button primary" type="submit">${phrase(en, bn)}</button>`;
const action = (name, en, bn, style = "auth-link") => `<button class="${style}" type="button" data-auth="${name}">${phrase(en, bn)}</button>`;
const form = (name, fields, en, bn) => `<form class="auth-form" data-auth-form="${name}">${fields}${submit(en, bn)}</form>`;
const links = (...actions) => `<div class="auth-links">${actions.join("")}</div>`;
const passwordHint = () => `<p class="form-help" id="auth-password-hint">${phrase("Use at least 15 characters. A long passphrase works well.", "অন্তত ১৫ অক্ষর দাও। কয়েকটি শব্দ মিলিয়ে পাসওয়ার্ড বানাতে পারো।")}</p>`;
const back = () => action("back", resetFromAccount ? "Back to settings" : "Back to sign in", resetFromAccount ? "সেটিংসে ফেরো" : "লগইনে ফেরো");
const options = { redirectTo: home };
const idFormat = /^SK-(?:[2-9A-HJ-NP-Z]{7}|[0-9A-F]{14})$/;
const shortId = /^[2-9A-HJ-NP-Z]{7}$/;
const hasGoogle = account => account?.identities?.some(identity => identity.provider === "google") === true;

function googleButton(name) {
  return `<button class="button auth-google" type="button" data-auth="${name}">
    <span class="google-mark" aria-hidden="true"><img class="google-mark-light" src="/brand/google-light.png" alt=""><img class="google-mark-dark" src="/brand/google-dark.png" alt=""></span>
    <span>${phrase("Continue with Google", "Google দিয়ে চালিয়ে যাও")}</span>
  </button>`;
}

async function signInWithGoogle(remember) {
  if (!remember) {
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options });
    if (error) throw error;
    return;
  }
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google", options: { ...options, skipBrowserRedirect: true }
  });
  if (error || !data.url || !data.flowId) throw error ?? new Error("Google sign-in failed");
  sessionStorage.setItem(googleRememberKey, JSON.stringify({ flow: data.flowId, expires: Date.now() + 10 * 60_000 }));
  location.assign(data.url);
}

async function renewWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { ...options, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } }
  });
  if (error || !data.url || !data.flowId) throw error ?? new Error("Google verification failed");
  sessionStorage.setItem(googlePasswordKey, JSON.stringify({ id: user.id, flow: data.flowId, expires: Date.now() + 10 * 60_000 }));
  location.assign(data.url);
}

function syncGoogleOption() {
  const alternative = content.querySelector(".auth-alternative");
  if (!alternative) return;
  // Supabase publishes the enabled sign-in methods without requiring a session.
  googleAvailability ??= fetch(new URL("/auth/v1/settings", url), {
    headers: { apikey: key },
    signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(4500) : undefined
  }).then(async response => response.ok && (await response.json()).external?.google === true).catch(() => false);
  void googleAvailability.then(available => {
    if (!alternative.isConnected) return;
    alternative.hidden = !available;
    content.querySelector(".auth-create-account").hidden = available;
  });
}

function setPasswordVisibility(control, visible) {
  const password = document.getElementById(control.getAttribute("aria-controls"));
  password.type = visible ? "text" : "password";
  control.textContent = visible ? phrase("Hide", "লুকাও") : phrase("Show", "দেখাও");
  control.setAttribute("aria-label", visible ? phrase("Hide password", "পাসওয়ার্ড লুকাও") : phrase("Show password", "পাসওয়ার্ড দেখাও"));
}

function notify(text, error = false) {
  message.textContent = text;
  message.dataset.error = String(error);
  message.hidden = !text;
}

function authTheme() {
  const { theme, language } = preferences();
  document.documentElement.lang = language === "bn" ? "bn" : "en";
  const dark = theme === "dark" || ((!theme || theme === "system") && systemDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0e151d" : "#f1f6f2";
}
systemDark.addEventListener("change", () => { if (!view.hidden) authTheme(); });

function screen(name, notice = "", error = false) {
  document.querySelector("#editor").close();
  app.hidden = true;
  view.hidden = false;
  ledgerSkeleton.hidden = true;
  authSkeleton.hidden = name !== "waiting";
  authTheme();
  document.querySelector("#auth-credit-label").textContent = phrase("Project by", "প্রকল্প");
  document.querySelector("#auth-brand-heading").textContent = phrase("Your personal ledger", "তোমার ব্যক্তিগত হিসাব");
  document.querySelector("#auth-brand-description").textContent = phrase("Track your cash, spending, loans and investments.", "ক্যাশ, খরচ, ধার ও বিনিয়োগের হিসাব রাখো।");
  if (name === "waiting") {
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    status.textContent = phrase(...labels.waiting);
    title.replaceChildren(status);
  } else title.textContent = phrase(...labels[name]);
  let detail = "";
  let body = "";
  switch (name) {
    case "setup":
      detail = phrase("Connect a Supabase project to enable accounts.", "অ্যাকাউন্ট চালু করতে Supabase প্রজেক্ট সংযুক্ত করো।");
      break;
    case "login":
      detail = phrase("Use your SUITEKY password with your ID or email.", "আইডি বা ইমেইলের সঙ্গে SUITEKY-এর পাসওয়ার্ড ব্যবহার করো।");
      body = `<div class="auth-alternative" hidden>${googleButton("google")}
          <div class="auth-divider">${phrase("or sign in with a password", "অথবা পাসওয়ার্ড দিয়ে লগইন করো")}</div>
        </div>`
        + form("login", loginField() + passwordField(false) + `<label class="auth-remember">
          <input type="checkbox" name="remember">${phrase("Keep me signed in on this device", "এই ডিভাইসে লগইন রাখা হোক")}</label>`, "Sign in", "লগইন করো")
        + `<div class="auth-account-links">${action("request", "Forgot password?", "পাসওয়ার্ড ভুলে গেছ?")}${action("verify-start", "Verify email", "ইমেইল যাচাই করো")}</div>
          ${action("signup", "Create account", "অ্যাকাউন্ট তৈরি করো", "auth-link auth-create-account")}`;
      break;
    case "signup":
      detail = phrase("Set a password for SUITEKY. After creating the account, check your email for the verification link.", "SUITEKY-এর জন্য পাসওয়ার্ড দাও। অ্যাকাউন্ট তৈরি হলে ইমেইলে যাচাইয়ের লিংক দেখো।");
      body = form("signup", emailField(true) + passwordField(true) + passwordHint(), "Send verification email", "যাচাইয়ের ইমেইল পাঠাও") + links(back());
      break;
    case "verify-start":
      detail = phrase("Enter the address you signed up with to request a verification email.", "যে ইমেইল দিয়ে অ্যাকাউন্ট খুলেছ, যাচাইয়ের ইমেইল পেতে সেটি লেখো।");
      body = form("verify-start", emailField(), "Send verification email", "যাচাইয়ের ইমেইল পাঠাও")
        + links(action("confirm", "I have a code", "আমার কাছে কোড আছে"), back());
      break;
    case "confirm":
      detail = phrase("If the latest verification email includes a code, enter it below.", "সবশেষ যাচাইয়ের ইমেইলে কোড থাকলে নিচে লেখো।");
      body = form("confirm", emailField() + codeField(), "Verify email", "ইমেইল যাচাই করো")
        + links(action("resend", "Resend verification email", "যাচাইয়ের ইমেইল আবার পাঠাও"), back());
      break;
    case "request":
      detail = phrase("Enter the email address you use for SUITEKY.", "SUITEKY-তে যে ইমেইল ব্যবহার করো, সেটি লেখো।");
      body = form("request", emailField(), "Send reset email", "রিসেট ইমেইল পাঠাও")
        + links(action("recover", "I already have a code", "আমার কাছে কোড আছে"), back());
      break;
    case "check-email":
    case "check-verification": {
      const reset = name === "check-email";
      detail = reset
        ? phrase("If this address can receive reset email, check the inbox and spam folder. Open the latest reset link in this browser to set a new password.", "এই ঠিকানায় রিসেট ইমেইল পাঠানো সম্ভব হলে ইনবক্স ও স্প্যাম ফোল্ডার দেখো। নতুন পাসওয়ার্ড দিতে এই ব্রাউজারেই সবশেষ রিসেট লিংকটি খোলো।")
        : phrase("If a verification email can be sent to this address, check the inbox and spam folder. Open the latest verification link in this browser.", "এই ঠিকানায় যাচাইয়ের ইমেইল পাঠানো সম্ভব হলে ইনবক্স ও স্প্যাম ফোল্ডার দেখো। এই ব্রাউজারেই সবশেষ যাচাইয়ের লিংকটি খোলো।");
      body = `<p class="auth-email-address"></p>` + (reset
        ? links(action("request", "Change email or try again", "ইমেইল বদলাও বা আবার চেষ্টা করো"),
          action("recover", "Use a reset code", "রিসেট কোড ব্যবহার করো"), back())
        : links(action("resend", "Resend verification email", "যাচাইয়ের ইমেইল আবার পাঠাও"),
          action("verify-start", "Change email", "ইমেইল বদলাও"),
          action("confirm", "Use a verification code", "যাচাইয়ের কোড ব্যবহার করো"), back()));
      break;
    }
    case "reauth":
      detail = phrase("Choose the Google account linked to this ledger before setting a password.", "পাসওয়ার্ড দেওয়ার আগে এই হিসাবের সঙ্গে যুক্ত Google অ্যাকাউন্টটি বেছে নাও।");
      body = googleButton("google-password") + links(back(), action("request", "Use email recovery", "ইমেইল দিয়ে রিসেট করো"));
      break;
    case "recover":
      detail = phrase("If your latest reset email includes a code, enter it below.", "সবশেষ রিসেট ইমেইলে কোড থাকলে নিচে লেখো।");
      body = form("recover", emailField() + codeField(), "Verify reset code", "রিসেট কোড যাচাই করো")
        + links(action("request", "Request another email", "আবার রিসেট ইমেইল চাও"), back());
      break;
    case "password":
      detail = phrase("You’ll sign in again after setting your new password.", "নতুন পাসওয়ার্ড দেওয়ার পর আবার লগইন করতে হবে।");
      body = form("password", passwordField(true) + passwordHint(), "Save new password", "নতুন পাসওয়ার্ড সেভ করো")
        + links(action("cancel-reset", "Cancel reset", "রিসেট বাতিল করো"));
      break;
    case "finish":
      detail = phrase("Finish signing out to sign in with your new password.", "সাইন আউট শেষ করে নতুন পাসওয়ার্ড দিয়ে লগইন করো।");
      body = action("complete-reset", "Finish signing out", "সাইন আউট শেষ করো", "button primary");
      break;
    case "blocked":
      body = links(action("load", "Try again", "আবার চেষ্টা করো"), action("cancel-reset", "Sign out", "লগআউট"));
      break;
    case "expired":
      body = (storage?.isDirty() ? action("backup", "Download unsaved ledger", "সেভ না হওয়া হিসাব ডাউনলোড করো", "button quiet") : "")
        + links(action("reopen", "Sign in again", "আবার লগইন করো"));
      break;
    case "resume":
      detail = phrase("Check your connection and try again to reopen your ledger.", "হিসাব খুলতে ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করো।");
      body = action("reopen", "Try again", "আবার চেষ্টা করো", "button primary")
        + links(action("login", "Go to sign in", "লগইন পেজে যাও"));
      break;
  }
  content.innerHTML = body;
  const inbox = content.querySelector(".auth-email-address");
  if (inbox) inbox.textContent = email;
  const identifierInput = content.querySelector('input[name="identifier"]');
  if (identifierInput) identifierInput.value = identifier || email;
  const install = document.querySelector(".auth-install");
  install.hidden = name !== "login";
  install.textContent = phrase("Install SUITEKY", "SUITEKY ইনস্টল করো");
  const language = document.querySelector("#auth-language");
  language.hidden = name !== "login";
  language.value = document.documentElement.lang;
  language.setAttribute("aria-label", phrase("Language", "ভাষা"));
  const guide = document.querySelector("#auth-guide");
  guide.hidden = name === "waiting";
  guide.textContent = phrase("App guide", "ব্যবহার গাইড");
  description.hidden = !detail;
  description.textContent = detail;
  syncGoogleOption();
  const emailInput = content.querySelector('input[name="email"]');
  if (emailInput) {
    emailInput.value = email;
    emailInput.readOnly = resetFromAccount;
  }
  notify(notice, error);
  if (name !== "waiting") title.focus({ preventScroll: true });
}

function setBusy(value) {
  busy = value;
  content.querySelectorAll("button, input").forEach(element => { element.disabled = value; });
  document.querySelector("#auth-language").disabled = value;
  content.setAttribute("aria-busy", String(value));
}
function saveFile() {
  const backup = storage?.backup();
  if (!backup) return;
  const url = URL.createObjectURL(new Blob([backup], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "suiteky-unsaved-backup.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const syncText = {
  saved: ["Synced to your account", "অ্যাকাউন্টে সিঙ্ক হয়েছে"],
  saving: ["Saving to your account…", "অ্যাকাউন্টে সেভ হচ্ছে…"],
  error: ["Save failed. Retry or download your changes.", "সেভ হয়নি। আবার চেষ্টা করো বা পরিবর্তনের কপি নামাও।"],
  conflict: ["Another tab or device saved first. Download your changes before reloading.", "অন্য ট্যাব বা ডিভাইস আগে সেভ করেছে। রিলোডের আগে পরিবর্তনের কপি নামাও।"],
  tooLarge: ["This ledger is too large to sync. Download a copy.", "হিসাবটি সিঙ্কের জন্য বড় হয়ে গেছে। একটি কপি নামাও।"]
};
function paintSync(status) {
  cloudBar.dataset.state = status;
  cloudStatus.textContent = phrase(...syncText[status]);
  cloudRetry.hidden = status !== "error";
  cloudRetry.textContent = phrase("Retry save", "আবার সেভ করো");
  cloudBackup.hidden = !["error", "conflict", "tooLarge"].includes(status);
  cloudBackup.textContent = phrase("Download changes", "পরিবর্তনের কপি নামাও");
}
cloudRetry.addEventListener("click", () => { void storage?.flush(); });
cloudBackup.addEventListener("click", saveFile);

async function accountId(ownerId) {
  const accounts = supabase.from("suiteky_accounts");
  const read = () => accounts.select("short_login_id,login_id").eq("owner_id", ownerId).maybeSingle();
  let { data, error } = await read();
  if (!data && !error) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await accounts.upsert({ owner_id: ownerId }, { onConflict: "owner_id", ignoreDuplicates: true });
      if (result.error?.code === "23505") continue;
      if (!result.error) ({ data, error } = await read());
      break;
    }
  }
  const id = data?.short_login_id ?? data?.login_id;
  return !error && idFormat.test(id) ? id : "";
}

async function openLedger() {
  screen("waiting");
  const { data, error } = await supabase.auth.getUser();
  if (error?.name === "AuthRetryableFetchError" || !navigator.onLine) {
    screen("blocked", phrase("Connect to the internet to open your ledger, then try again.", "হিসাব খুলতে ইন্টারনেট সংযোগ দিয়ে আবার চেষ্টা করো।"), true);
    return;
  }
  if (error || !data.user?.email || !data.user.email_confirmed_at) {
    screen("login", phrase("Sign in with a verified email to open your ledger.", "হিসাব খুলতে যাচাইকৃত ইমেইল দিয়ে লগইন করো।"), true);
    return;
  }
  user = data.user;
  document.querySelector("#ledger-loading-status").textContent = phrase("Opening your ledger…", "তোমার হিসাব খোলা হচ্ছে…");
  view.hidden = true;
  ledgerSkeleton.hidden = false;
  try {
    const db = ledgerDatabase(supabase, user.id);
    const [ledger, id] = await Promise.all([db.read(), accountId(user.id).catch(() => "")]);
    storage = createLedgerStorage({ ...ledger, save: db.save, onStatus: paintSync });
    setLedgerStorage(storage);
    app.dataset.email = user.email;
    app.dataset.loginId = id;
    app.dataset.remembered = String(Boolean(rememberedDevice()));
    await import("./app.js");
    ledgerSkeleton.hidden = true;
    app.hidden = false;
    paintSync(storage.status());
  } catch {
    screen("blocked", phrase("Check your connection and try again.", "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করো।"), true);
  }
}

function failure(error, fallback) {
  if (error?.code === "email_address_not_authorized") {
    return phrase("SUITEKY’s email service can only send to approved addresses right now.", "SUITEKY থেকে এখন শুধু অনুমোদিত ঠিকানায় ইমেইল পাঠানো যায়।");
  }
  if (error?.code === "over_email_send_rate_limit") {
    return phrase("The email limit was reached. Check your latest email, or try again later.", "ইমেইল পাঠানোর সীমা পূর্ণ হয়েছে। সবশেষ ইমেইলটি দেখো অথবা পরে আবার চেষ্টা করো।");
  }
  if (error?.status === 429 || error?.code?.includes("rate_limit")) {
    return phrase("Too many attempts. Wait a few minutes and try again.", "অনেকবার চেষ্টা করা হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করো।");
  }
  if (error?.name === "AuthRetryableFetchError" || error instanceof TypeError) {
    return phrase("Check your connection and try again.", "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করো।");
  }
  return fallback;
}

async function signOut(scope = "local") {
  const { error } = await supabase.auth.signOut({ scope });
  if (error) {
    const { data } = await supabase.auth.getSession();
    if (scope === "global" || data.session) throw error;
  }
  storage?.dispose();
  await forgetBrowser().catch(forgetDeviceMarker);
  sessionStorage.removeItem(recoveryKey);
  sessionStorage.removeItem(googlePasswordKey);
  sessionStorage.removeItem(googleRememberKey);
  history.replaceState(null, "", "/");
  location.reload();
}

async function send(actionName, data) {
  email = String(data.get("email") ?? email).trim();
  const password = data.get("password");
  if ((actionName === "signup" || actionName === "password") &&
      ([...password].length < 15 || new TextEncoder().encode(password).length > 72)) {
    notify(phrase("Use at least 15 characters and at most 72 UTF-8 bytes.", "অন্তত ১৫ অক্ষর ও সর্বোচ্চ ৭২ UTF-8 বাইটের পাসওয়ার্ড দাও।"), true);
    return;
  }

  let result;
  switch (actionName) {
    case "login":
      identifier = String(data.get("identifier")).trim();
      const normalized = identifier.toUpperCase();
      const submittedId = shortId.test(normalized) ? `SK-${normalized}` : normalized;
      if (idFormat.test(submittedId)) {
        const { data: tokens, error } = await supabase.functions.invoke("suiteky-id-login", {
          body: { id: submittedId, password }
        });
        if (error) {
          const status = error.context?.status;
          if (status === 401) return notify(phrase("Check your sign-in ID and password.", "লগইন আইডি ও পাসওয়ার্ডটি দেখে আবার চেষ্টা করো।"), true);
          return notify(phrase("ID sign-in is unavailable right now. Try Google or your email.", "এখন আইডি দিয়ে লগইন করা যাচ্ছে না। Google অথবা ইমেইল দিয়ে চেষ্টা করো।"), true);
        }
        result = await supabase.auth.setSession(tokens);
      } else if (identifier.includes("@")) {
        email = identifier;
        result = await supabase.auth.signInWithPassword({ email, password });
      } else {
        return notify(phrase("Enter your SUITEKY ID or email address.", "তোমার SUITEKY আইডি বা ইমেইল ঠিকানা লেখো।"), true);
      }
      if (!result.error) {
        if (data.has("remember") && result.data.session) await rememberBrowser(result.data.session).catch(() => {});
        return openLedger();
      }
      if (result.error.code === "email_not_confirmed") {
        return screen("check-verification", phrase("Verify your email before signing in.", "লগইনের আগে ইমেইল যাচাই করো।"), true);
      }
      return notify(failure(result.error, phrase("Sign-in failed. Check your sign-in ID and password.", "লগইন হয়নি। আইডি বা ইমেইল এবং পাসওয়ার্ড দেখে আবার চেষ্টা করো।")), true);
    case "signup":
      result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: home } });
      if (result.data?.session) {
        await supabase.auth.signOut({ scope: "local" });
        return screen("setup", phrase("Turn on Confirm email in Supabase before enabling signups.", "সাইনআপ চালু করার আগে Supabase-এ Confirm email চালু করো।"), true);
      }
      if (result.error && result.error.code !== "user_already_exists") {
        const fallback = result.error.code === "weak_password"
          ? phrase("Choose a stronger password.", "আরও শক্তিশালী পাসওয়ার্ড দাও।")
          : phrase("Could not start signup. Try again later.", "সাইনআপ শুরু হয়নি। পরে আবার চেষ্টা করো।");
        return notify(failure(result.error, fallback), true);
      }
      return screen("check-verification");
    case "verify-start": {
      const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: home } });
      if (error) return notify(failure(error, phrase("Could not send the verification email. Try again later.", "যাচাইয়ের ইমেইল পাঠানো যায়নি। পরে আবার চেষ্টা করো।")), true);
      return screen("check-verification");
    }
    case "confirm":
    case "recover":
      result = await supabase.auth.verifyOtp({
        email, token: String(data.get("code")).trim().replace(/[০-৯]/g, digit => "০১২৩৪৫৬৭৮৯".indexOf(digit)),
        type: actionName === "confirm" ? "email" : "recovery"
      });
      if (result.error || !result.data?.session) {
        return notify(failure(result.error, phrase("That code could not be verified. Check the latest code or request a new one.", "কোড যাচাই হয়নি। সবশেষ কোডটি দেখো বা নতুন কোড চাও।")), true);
      }
      if (actionName === "confirm") return openLedger();
      sessionStorage.setItem(recoveryKey, result.data.session.user.id);
      storage?.dispose();
      return screen("password");
    case "request":
      result = await supabase.auth.resetPasswordForEmail(email, options);
      if (result.error?.code === "email_address_not_authorized") {
        return notify(phrase("SUITEKY’s email service couldn’t send a reset email to this address.", "SUITEKY-এর ইমেইল সেবা এই ঠিকানায় রিসেট ইমেইল পাঠাতে পারেনি।"), true);
      }
      if (result.error) return notify(failure(result.error, phrase("The request could not be sent. Try again later.", "রিকোয়েস্ট পাঠানো যায়নি। পরে আবার চেষ্টা করো।")), true);
      return screen("check-email");
    case "password":
      result = await supabase.auth.updateUser({ password });
      if (result.error) {
        return notify(failure(result.error, phrase("The password could not be saved. Try a different passphrase or request a fresh code.", "পাসওয়ার্ড সেভ হয়নি। অন্য পাসওয়ার্ড দাও বা নতুন কোড চাও।")), true);
      }
      passwordChanged = true;
      screen("finish");
      return signOut("global");
  }
}

document.querySelector("#auth-language").addEventListener("change", event => {
  const current = content.querySelector('form[data-auth-form="login"]');
  identifier = current.elements.identifier.value;
  const password = current.elements.password.value;
  const remember = current.elements.remember.checked;
  localStorage.setItem(preferencesKey, JSON.stringify({ ...preferences(), language: event.target.value }));
  screen("login");
  const next = content.querySelector('form[data-auth-form="login"]');
  next.elements.password.value = password;
  next.elements.remember.checked = remember;
  event.target.focus();
});

content.addEventListener("submit", async event => {
  const name = event.target.dataset.authForm;
  if (!name) return;
  event.preventDefault();
  if (busy) return;
  const passwordToggle = event.target.querySelector("[data-password-toggle]");
  if (passwordToggle) setPasswordVisibility(passwordToggle, false);
  const data = new FormData(event.target);
  const submitButton = event.target.querySelector('button[type="submit"]');
  const submitLabel = submitButton.textContent;
  submitButton.textContent = name === "login" ? phrase("Signing in…", "লগইন হচ্ছে…") : phrase("Please wait…", "অপেক্ষা করো…");
  setBusy(true);
  try {
    await send(name, data);
  } catch (error) {
    notify(failure(error, phrase("The request could not be completed. Try again.", "রিকোয়েস্ট শেষ হয়নি। আবার চেষ্টা করো।")), true);
  } finally {
    submitButton.textContent = submitLabel;
    setBusy(false);
  }
});

content.addEventListener("click", async event => {
  if (busy) return;
  const passwordToggle = event.target.closest("[data-password-toggle]");
  if (passwordToggle) {
    const input = document.getElementById(passwordToggle.getAttribute("aria-controls"));
    setPasswordVisibility(passwordToggle, input.type === "password");
    return;
  }
  const target = event.target.closest("[data-auth]");
  if (!target) return;
  const name = target.dataset.auth;
  const field = content.querySelector('input[name="email"]');
  const loginInput = content.querySelector('input[name="identifier"]');
  if (loginInput) {
    identifier = loginInput.value.trim();
    if (identifier.includes("@")) email = identifier;
  }
  email = field?.value.trim() ?? email;
  setBusy(true);
  try {
    if (name === "google-password") {
      await renewWithGoogle();
    } else if (name === "google") {
      await signInWithGoogle(content.querySelector('input[name="remember"]').checked);
    } else if (name === "resend") {
      if (!email || (field && !field.validity.valid)) {
        notify(phrase("Enter your email address first.", "আগে ইমেইল ঠিকানা লিখো।"), true);
      } else {
        const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: home } });
        if (error) throw error;
        screen("check-verification", phrase("If this signup is eligible, we’ll send another verification email.", "এই অ্যাকাউন্টের জন্য সম্ভব হলে আবার যাচাইয়ের ইমেইল পাঠাব।"));
      }
    } else if (name === "back") {
      if (resetFromAccount && storage) {
        resetFromAccount = false;
        view.hidden = true;
        app.hidden = false;
        document.querySelector("#account-reset")?.focus();
      } else screen("login");
    } else if (name === "cancel-reset" || name === "complete-reset") {
      await signOut(passwordChanged ? "global" : "local");
    } else if (name === "load") {
      await openLedger();
    } else if (name === "backup") {
      saveFile();
    } else if (name === "reopen") {
      location.reload();
    } else {
      screen(name);
    }
  } catch (error) {
    const fallback = name === "google" || name === "google-password"
      ? phrase("Google sign-in is unavailable. Try email or check the Google provider setup.", "Google লগইন চালু নেই। ইমেইল ব্যবহার করো বা Google সেটআপ দেখো।")
      : phrase("The request could not be completed. Try again.", "রিকোয়েস্ট শেষ হয়নি। আবার চেষ্টা করো।");
    notify(failure(error, fallback), true);
  } finally {
    setBusy(false);
  }
});

app.addEventListener("click", async event => {
  const target = event.target.closest("#account-signout, #account-reset, #account-copy-id, #account-remember");
  if (!target || accountAction) return;
  accountAction = true;
  target.disabled = true;
  const status = document.querySelector("#account-message");
  try {
    if (target.id === "account-remember") {
      if (rememberedDevice()) {
        await forgetBrowser();
        target.textContent = phrase("Keep me signed in", "লগইন রাখা হোক");
        status.textContent = phrase("This device will ask you to sign in again after closing the app.", "অ্যাপ বন্ধ করার পরে এই ডিভাইসে আবার লগইন করতে হবে।");
      } else {
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) throw error ?? new Error("No active session");
        await rememberBrowser(data.session);
        target.textContent = phrase("Forget this device", "লগইন রাখা বন্ধ করো");
        status.textContent = phrase("This device will stay signed in for up to 14 days.", "এই ডিভাইসে সর্বোচ্চ ১৪ দিন লগইন থাকবে।");
      }
      app.dataset.remembered = String(Boolean(rememberedDevice()));
      return;
    }
    if (target.id === "account-copy-id") {
      await navigator.clipboard.writeText(app.dataset.loginId);
      status.textContent = phrase("SUITEKY ID copied.", "SUITEKY আইডি কপি হয়েছে।");
      return;
    }
    await storage.flush();
    if (storage.isDirty()) {
      status.textContent = phrase("Some changes are unsaved. Use Download changes to keep a copy before leaving.", "কিছু পরিবর্তন সেভ হয়নি। বের হওয়ার আগে পরিবর্তনের কপি নামাও।");
      const leave = confirm(phrase("Leave with unsaved changes? Choose Cancel to stay and download a copy.", "সেভ না করেই বের হবে? কপি নামাতে Cancel চাপো।"));
      if (!leave) return;
    }
    if (target.id === "account-signout") await signOut();
    else {
      resetFromAccount = true;
      email = user.email;
      screen(hasGoogle(user) ? "reauth" : "request");
    }
  } catch (error) {
    status.textContent = failure(error, phrase("That action could not be completed. Try again.", "কাজটি শেষ করা যায়নি। আবার চেষ্টা করো।"));
  } finally {
    target.disabled = false;
    accountAction = false;
  }
});
app.addEventListener("change", event => {
  if (event.target.id === "settings-language") queueMicrotask(() => paintSync(storage.status()));
});

window.addEventListener("beforeunload", event => {
  if (!storage?.isDirty()) return;
  event.preventDefault();
  event.returnValue = "";
});

async function start() {
  const params = new URLSearchParams(location.search);
  const callback = params.has("code") || params.has("error") || params.has("error_code") || params.has("error_description") || params.has("sb_flow_id");
  if (callback) history.replaceState(null, "", "/" + location.hash);
  if (!supabase) return screen("setup");
  screen("waiting");

  supabase.auth.onAuthStateChange(event => {
    if (event !== "SIGNED_OUT" || !user) return;
    // The SDK also broadcasts events from other tabs. Confirm this tab lost its session.
    queueMicrotask(async () => {
      if (accountAction || busy || app.hidden) return;
      const { data } = await supabase.auth.getSession();
      if (data.session?.user.id === user.id) return;
      screen("expired", phrase("Sign in again to continue.", "চালিয়ে যেতে আবার লগইন করো।"));
    });
  });

  if (callback) {
    const code = params.get("code");
    const flowId = params.get("sb_flow_id");
    const pendingPassword = JSON.parse(sessionStorage.getItem(googlePasswordKey) ?? "null");
    const pendingRemember = JSON.parse(sessionStorage.getItem(googleRememberKey) ?? "null");
    sessionStorage.removeItem(googleRememberKey);
    if (pendingPassword?.flow === flowId) sessionStorage.removeItem(googlePasswordKey);
    const result = code && !params.has("error")
      ? await supabase.auth.exchangeCodeForSession(code, flowId === null ? undefined : { flowId })
      : null;
    if (!result?.data.session || result.error) {
      if (params.get("error_code") === "otp_expired") {
        return screen("login", phrase("This email link expired or was already used. Request a new email.", "ইমেইলের লিংকটির মেয়াদ শেষ হয়েছে অথবা আগে ব্যবহার করা হয়েছে। নতুন ইমেইল চাও।"), true);
      }
      return screen("login", phrase("This link could not be completed. Request a new email and open its link in the same browser.", "লিংকটি দিয়ে কাজ শেষ হয়নি। নতুন ইমেইল চাও এবং একই ব্রাউজারে তার লিংক খোলো।"), true);
    }
    if (result.data.redirectType === "recovery") {
      sessionStorage.setItem(recoveryKey, result.data.session.user.id);
      return screen("password");
    }
    if (pendingPassword?.flow === flowId && pendingPassword.expires > Date.now()) {
      const account = result.data.session.user;
      if (account.id !== pendingPassword.id || !hasGoogle(account) || !account.email_confirmed_at) {
        await supabase.auth.signOut({ scope: "local" });
        return screen("login", phrase("Choose the Google account linked to your ledger.", "তোমার হিসাবের সঙ্গে যুক্ত Google অ্যাকাউন্টটি বেছে নাও।"), true);
      }
      sessionStorage.setItem(recoveryKey, account.id);
      return screen("password");
    }
    if (pendingRemember?.flow === flowId && pendingRemember.expires > Date.now()) {
      await rememberBrowser(result.data.session).catch(() => {});
    }
  }
  const { data } = await supabase.auth.getSession();
  let activeSession = data.session;
  if (!activeSession && !callback) {
    try {
      activeSession = await restoreBrowser(supabase);
    } catch {
      return screen("resume");
    }
  }
  if (!activeSession) {
    sessionStorage.removeItem(recoveryKey);
    return screen("login");
  }
  if (sessionStorage.getItem(recoveryKey) === activeSession.user.id) return screen("password");
  await openLedger();
}
void start().catch(() => screen("blocked", phrase("Could not check your session. Try again.", "সেশন যাচাই হয়নি। আবার চেষ্টা করো।"), true));
