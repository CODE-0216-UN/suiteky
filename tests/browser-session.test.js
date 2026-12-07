import assert from "node:assert/strict";
import { test } from "node:test";
import handleDeviceSession from "../api/browser-session.js";

const origin = process.env.SUITEKY_SITE_ORIGIN || "https://suiteky.vercel.app";

async function post(body, cookie = "", requestOrigin = origin) {
  const headers = {};
  const response = {
    setHeader(name, value) { headers[name] = value; },
    status(code) { this.code = code; return this; },
    json(value) { this.body = value; },
    end() {}
  };
  await handleDeviceSession({
    method: "POST",
    headers: { origin: requestOrigin, cookie, "content-type": "application/json" },
    body
  }, response);
  return { ...response, headers, cookie: headers["Set-Cookie"]?.split(";")[0] };
}

test("a stale refresh cannot replace a newer remembered session", async () => {
  const initial = await post({ action: "remember", refreshToken: "fixture-first" });
  const device = initial.body.device;
  assert.match(initial.headers["Set-Cookie"], /HttpOnly; Secure; SameSite=Strict/);
  const update = await post({
    action: "update", device, previousRefreshToken: "fixture-first", refreshToken: "fixture-second"
  }, initial.cookie);
  assert.equal(update.code, 200);
  assert.match(update.cookie, /fixture-second$/);
  assert.equal(update.cookie.split(".")[1], initial.cookie.split(".")[1]);
  const stale = await post({
    action: "update", device, previousRefreshToken: "fixture-first", refreshToken: "fixture-third"
  }, update.cookie);
  assert.equal(stale.code, 409);
  assert.equal(stale.cookie, undefined);
  const duplicate = await post({
    action: "update", device, previousRefreshToken: "fixture-first", refreshToken: "fixture-second"
  }, update.cookie);
  assert.equal(duplicate.code, 200);
  assert.equal(duplicate.cookie, undefined);
});

test("forgetting an old tab leaves the browser’s new session alone", async () => {
  const first = await post({ action: "remember", refreshToken: "fixture-first" });
  const second = await post({ action: "remember", refreshToken: "fixture-second" }, first.cookie);
  const oldTab = await post({ action: "forget", device: first.body.device }, second.cookie);
  assert.equal(oldTab.body.forgotten, false);
  assert.equal(oldTab.cookie, undefined);
  const wrongOrigin = await post({ action: "forget", device: second.body.device }, second.cookie, "https://example.invalid");
  assert.equal(wrongOrigin.code, 403);
  assert.equal(wrongOrigin.cookie, undefined);
  const currentTab = await post({ action: "forget", device: second.body.device }, second.cookie);
  assert.equal(currentTab.body.forgotten, true);
  assert.match(currentTab.headers["Set-Cookie"], /Max-Age=0/);
});
