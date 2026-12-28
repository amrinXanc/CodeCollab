import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { readCode } from "./infra/test-account.mjs";

// Trust the local preview certificate only in these disposable browser contexts.
const base = "https://localhost:8443/";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
async function signedIn() {
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(12000);
  const api = page.request;
  const get = async (path) => (await api.get(base + path)).json();
  assert.equal((await get("api/me")).localMail, true);
  assert.equal((await get("health/ready")).ready, true);
  const email = randomUUID() + "@example.test";
  const start = await api.post(base + "api/auth/register", {
    data: { email, password: randomUUID(), name: "Preview" },
  });
  assert.equal(start.status(), 202);
  const { challenge } = await start.json();
  const confirm = await api.post(base + "api/auth/confirm", {
    data: { challenge, code: await readCode(email, 18025) },
  });
  assert.equal(confirm.status(), 200);
  assert(
    (await page.context().cookies()).some(
      (c) => c.name === "cc_session" && c.secure && c.httpOnly,
    ),
  );
  const [room] = await get("api/rooms");
  let live = false;
  page.on("websocket", (ws) => {
    if (ws.url().startsWith("wss://localhost:8443/socket.io/"))
      ws.on("framereceived", () => (live = true));
  });
  return { page, room, live: () => live };
}
try {
  const a = await signedIn(),
    b = await signedIn();
  await a.page.goto(base + "#" + a.room.id);
  await a.page.getByRole("button", { name: "Invite", exact: true }).click();
  const invite = await a.page.locator(".modal input").inputValue();
  assert(invite.startsWith(base + "#"));
  await a.page.keyboard.press("Escape");
  await b.page.goto(invite);
  await b.page.locator(".compose input").fill("Secure preview");
  await b.page.keyboard.press("Enter");
  await a.page.getByText("Secure preview", { exact: true }).waitFor();
  assert(a.live() && b.live());
  await b.page.locator(".view-lines").click();
  await b.page.keyboard.press("Control+End");
  await b.page.keyboard.press("Enter");
  await b.page.keyboard.type("; console.log(80762)");
  await a.page.locator(".view-lines").getByText(/80762/).first().waitFor();
  await b.page.locator(".run").click();
  await b.page.locator(".console pre").filter({ hasText: "80762" }).waitFor();
  console.log(
    "HTTPS preview passed with email verification, secure cookies, WSS, invite, chat, shared edits and execution.",
  );
} finally {
  await browser.close();
}
