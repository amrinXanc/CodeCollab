import { member } from "./infra/test-account.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const base = `http://127.0.0.1:${Number(process.env.CODECOLLAB_PORT || 3001)}/`;
  const page = async (url) => {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.on("pageerror", (e) => console.error(e));
    p.setDefaultTimeout(7000);
    const { workspace } = await member(base, p);
    await p.goto(url === base ? base + "#" + workspace.id : url);
    await p.locator(".monaco-editor").first().waitFor();
    await p.waitForTimeout(700);
    return p;
  };
  const a = await page(base);
  await a.screenshot({ path: "desktop.png" });
  await a.getByText("Invite", { exact: true }).click();
  const b = await page(await a.locator(".modal input").inputValue());
  await a.locator("select").selectOption("viewer");
  const c = await page(await a.locator(".modal input").inputValue());
  assert(await c.locator(".run").isDisabled());
  await a.keyboard.press("Escape");
  await a.locator(".view-lines").click();
  await a.keyboard.press("Control+End");
  await a.keyboard.type("; console.log(4567)");
  await b.locator(".view-lines").getByText(/4567/).first().waitFor();
  await b.locator(".run").click();
  await b
    .locator("pre")
    .getByText(/4567/)
    .or(b.locator("pre").filter({ hasText: "4567" }))
    .first()
    .waitFor();
  await c.getByTitle("Close panel").click();
  await b.locator(".compose input").fill("Ready for review");
  await b.keyboard.press("Enter");
  await c.locator(".unread").waitFor();
  await c.getByTitle("Toggle chat panel").click();
  await c.getByText("Ready for review").waitFor();
  await c.locator(".unread").waitFor({ state: "hidden" });
  await b.context().setOffline(true);
  await b.getByText("Reconnecting").waitFor();
  async function append(p, str) {
    await p.locator(".view-lines").click();
    await p.keyboard.press("Control+End");
    await p.keyboard.type(str);
  }
  await append(b, "; // offlineEdit");
  await append(a, "; // onlineEdit");
  await b.context().setOffline(false);
  await b.getByText("Connected", { exact: true }).waitFor();
  await a
    .locator(".view-lines")
    .getByText(/offlineEdit/)
    .first()
    .waitFor();
  await b
    .locator(".view-lines")
    .getByText(/onlineEdit/)
    .first()
    .waitFor();
  const closeTabs = async (p) => {
    const close = p.getByTitle("Close tab");
    const count = await close.count();
    assert(count > 0);
    for (let i = count; i > 0; i--) {
      await close.last().click();
      assert.equal(await close.count(), i - 1);
    }
    await p.getByText("No files open", { exact: true }).waitFor();
    assert.equal(await p.locator(".monaco-editor").count(), 0);
    assert(await p.locator(".run").isDisabled());
  };
  await closeTabs(b);
  assert(await a.locator(".tab.current").isVisible());
  await b.getByTitle("History").click();
  await b.getByText("Open a file to see its checkpoints.").waitFor();
  await b.getByText("Find a file", { exact: true }).click();
  await b.getByText("src/twoSum.js", { exact: true }).click();
  await b
    .locator(".view-lines")
    .getByText(/onlineEdit/)
    .first()
    .waitFor();
  await closeTabs(b);
  await b.locator(".emptyEditor .green").click();
  await b
    .locator(
      ".modal input[type=text], .modal input[placeholder='src/example.js']",
    )
    .first()
    .fill("fresh.js");
  await b.getByRole("button", { name: "Continue", exact: true }).click();
  await b.locator(".tab.current").filter({ hasText: "fresh.js" }).waitFor();
  await closeTabs(c);
  assert.equal(await c.locator(".emptyEditor .green").count(), 0);
  console.log(
    "Closing every tab, reopening edits, independent sessions and new files passed",
  );
  await a.setViewportSize({ width: 390, height: 800 });
  await a.waitForTimeout(500);
  await a.screenshot({ path: "phone.png" });
  console.log("Editor, viewer, runner and chat passed");
} finally {
  await browser.close();
}
