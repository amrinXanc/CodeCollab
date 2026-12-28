import { checkInbox, readCode } from "./infra/test-account.mjs";
import sharp from "sharp";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
const email = randomUUID() + "@example.test",
  password = randomUUID();
const base = `http://127.0.0.1:${Number(process.env.CODECOLLAB_PORT || 3001)}/`;
async function page(url) {
  const p = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", console.error);
  await p.goto(url);
  return p;
}
const btn = (p, name) => p.getByRole("button", { name, exact: true });
async function register(p, address = email) {
  await btn(p, "Create account").click();
  await p.locator("[name=name]").fill("Demo Developer");
  await p.locator("[name=email]").fill(address);
  await p.locator("[name=password]").fill(password);
  await btn(p, "Create account").click();

  const field = p.locator("[name=code]");
  await field.waitFor();
  const code = await readCode(address);
  await field.fill(code === "000000" ? "000001" : "000000");
  await btn(p, "Verify and continue").click();
  await p.getByRole("alert").waitFor();
  await field.fill(code);
  await btn(p, "Verify and continue").click();
}
try {
  await checkInbox(base);
  const a = await page(base);
  await a.locator(".pitch").waitFor();
  await a.evaluate(() => document.fonts.ready);
  await a.screenshot({ path: "home.png" });
  await register(a);
  await a.locator(".userMenu").click();
  const buffer = await sharp({
    create: { width: 320, height: 240, channels: 3, background: "#334455" },
  })
    .png()
    .toBuffer();
  await a
    .locator("input[type=file]")
    .setInputFiles({ name: "profile.png", mimeType: "image/png", buffer });
  await btn(a, "Save changes").click();
  await a.getByText("Changes saved").waitFor();
  await a.reload();
  const photo = a.locator(".photoRow img");
  await photo.waitFor();
  await a.waitForFunction(
    () => document.querySelector(".photoRow img")?.naturalWidth === 192,
  );
  const firstPhoto = new URL(await photo.getAttribute("src"), base);
  assert.equal((await fetch(firstPhoto)).status, 401);
  await a.setViewportSize({ width: 360, height: 740 });
  assert(
    await a
      .locator(".profilePage")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await a
    .locator("input[type=file]")
    .setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer });
  await btn(a, "Save changes").click();
  await a.getByText("Changes saved").waitFor();
  assert.equal((await a.request.get(firstPhoto.href)).status(), 404);
  await a.setViewportSize({ width: 1366, height: 800 });
  await btn(a, "Remove photo").click();
  await btn(a, "Save changes").click();
  await a.getByText("Changes saved").waitFor();
  await a.reload();
  await btn(a, "Upload photo").waitFor();
  await btn(a, "Dashboard").click();
  await btn(a, "New workspace").click();
  await a.locator(".modal input").fill("Interview session");
  await btn(a, "Create workspace").click();
  await btn(a, "Invite").click();
  const url = await a.locator(".modal input").inputValue();
  const b = await page(url);
  await b.getByText("Welcome back").waitFor();
  await register(b, "second-" + email);
  await b.locator(".run:enabled").waitFor();
  await a.keyboard.press("Escape");
  await a.getByTitle("Workspace dashboard").click();
  await a.locator(".dashboard").waitFor();
  await a.screenshot({ path: "dashboard.png" });
  const card = a.locator(".room").filter({ hasText: "Interview session" });
  await card.getByTitle("Manage access").click();
  await a.locator(".member select").selectOption("viewer");
  await b.locator(".dashboard").waitFor();
  await btn(b, "Shared with me").click();
  await b.locator(".roomOpen").filter({ hasText: "Interview session" }).click();
  await b.locator(".run:disabled").waitFor();
  await a.locator(".modal").getByTitle("Close").click();
  await card.getByTitle("Rename workspace").click();
  await a.locator(".modal input").fill("Practice");
  await btn(a, "Save changes").click();
  await a.locator(".roomOpen").filter({ hasText: "Practice" }).waitFor();
  await a.locator(".userMenu").click();
  await btn(a, "Sign out").click();
  await btn(a, "Sign in").click();
  await a.locator("[name=email]").fill(email);
  await a.locator("[name=password]").fill(password);
  await btn(a, "Sign in").click();
  const saved = a.locator(".room").filter({ hasText: "Practice" });
  await saved.getByTitle("Delete workspace").click();
  await btn(a, "Delete permanently").click();
  await saved.waitFor({ state: "detached" });
  await a.locator(".roomOpen").first().waitFor();
  assert.equal(await a.locator(".roomOpen").count(), 1);
  console.log(
    "OTP, photo upload, replacement and removal, invite redirect, account, shared workspace, downgrade, rename, session and deletion passed.",
  );
} finally {
  await browser.close();
}
