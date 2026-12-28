import { checkInbox, readCode } from "./infra/test-account.mjs";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const base =
  "http://127.0.0.1:" + Number(process.env.CODECOLLAB_PORT || 3002) + "/";
const inbox = "http://127.0.0.1:8025/api/v1/";
const email = randomUUID() + "@example.test",
  password = randomUUID(),
  next = randomUUID();
async function link(kind) {
  for (let i = 0; i < 25; i++) {
    const messages = await (
      await fetch(inbox + "search?query=" + encodeURIComponent("to:" + email))
    ).json();
    for (const message of messages.messages) {
      const text = (await (await fetch(inbox + "message/" + message.ID)).json())
        .Text;
      const url = text
        .split(/\s+/)
        .find((line) => line.startsWith(base + "#" + kind + "/"));
      if (url) return url;
    }
    await delay(400);
  }
  throw Error("Missing local " + kind + " email");
}
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const page = await browser.newPage(),
    p = await browser.newPage();
  for (const tab of [page, p]) tab.setDefaultTimeout(12000);
  const fill = (tab, name, value) =>
    tab.locator('[name="' + name + '"]').fill(value);
  const click = (tab, name) =>
    tab.getByRole("button", { name, exact: true }).click();
  const api = (tab, route, data) =>
    tab.request.post(base + "api/" + route, { data });
  await checkInbox(base);
  await page.goto(base + "#register");
  await fill(page, "name", "Test account");
  await fill(page, "email", email);
  await fill(page, "password", password);
  await click(page, "Create account");
  await page.locator("[name=code]").waitFor();
  await fill(page, "code", await readCode(email));
  await click(page, "Verify and continue");
  await page.locator(".userMenu").click();
  await page.getByLabel("Display name").fill("Updated name");
  await click(page, "Save changes");
  await page.getByText("Changes saved").waitFor();
  assert.equal(
    (await (await page.request.get(base + "api/me")).json()).user.name,
    "Updated name",
  );
  await p.goto(base + "#login");
  await click(p, "Forgot password?");
  await fill(p, "email", email);
  await click(p, "Send reset link");
  await p.getByText("Check your inbox", { exact: true }).waitFor();
  const reset = await link("reset");
  await p.goto(reset);
  await fill(p, "password", next);
  await fill(p, "repeat", next);
  await click(p, "Save new password");
  await p.getByText("Password updated", { exact: true }).waitFor();
  assert.equal((await page.request.get(base + "api/rooms")).status(), 401);
  assert.equal(
    (
      await api(p, "auth/reset", { link: reset.split("/").pop(), password })
    ).status(),
    400,
  );
  assert.equal((await api(p, "auth/login", { email, password })).status(), 401);
  await click(p, "Back to sign in");
  await fill(p, "email", email);
  await fill(p, "password", next);
  await click(p, "Sign in");
  await p.locator(".userMenu").click();
  await click(p, "Delete account");
  await fill(p, "password", password);
  await fill(p, "confirm", "DELETE");
  await click(p, "Permanently delete account");
  await p.getByRole("alert").waitFor();
  await fill(p, "password", next);
  await click(p, "Permanently delete account");
  await p.locator(".pitch").waitFor();
  assert.equal(
    (await api(p, "auth/login", { email, password: next })).status(),
    401,
  );
  console.log(
    "Local inbox, verification, profile update, reset, token reuse rejection, session revocation and account deletion passed.",
  );
} finally {
  await browser.close();
}
