import { chromium } from "playwright";
import { member } from "./infra/test-account.mjs";
import assert from "node:assert/strict";
const base =
  "http://127.0.0.1:" + Number(process.env.CODECOLLAB_PORT || 3002) + "/";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
const p = await browser.newPage({
  permissions: ["clipboard-read", "clipboard-write"],
});
p.setDefaultTimeout(12000);
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const click = (name) => p.getByRole("button", { name, exact: true }).click();
async function layout(name, selector) {
  await p.locator(selector).first().waitFor();
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1366, 820, 390, 320]) {
    await p.setViewportSize({ width, height: 820 });
    await p.waitForTimeout(240);
    const overflow = await p
      .locator(selector)
      .first()
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    if (overflow > 1)
      errors.push(name + " at " + width + " overflow " + overflow);
    if (width !== 820)
      await p.screenshot({ path: "ui-" + name + width + ".png" });
  }
  await p.setViewportSize({ width: 1366, height: 820 });
}
try {
  await p.goto(base);
  await layout("home", ".intro");
  await click("Try next example");
  assert.equal(await p.locator(".sampleOutput code").innerText(), "[1, 2]");
  await click("Preview interview");
  await click("Preview release");
  await p.getByText("Candidate view").waitFor();
  assert.equal(await p.locator(".privateCase").count(), 0);
  await click("Reset preview");
  await layout("preview", ".intro");
  const { workspace } = await member(base, p);
  await p.goto(base + "#dashboard");
  await p.getByTitle("Pin workspace").click();
  await p.reload();
  await p.getByTitle("Unpin workspace").waitFor();
  await layout("dashboard", ".dashboard");
  await p.keyboard.press("/");
  assert(
    await p
      .getByPlaceholder("Search workspaces")
      .evaluate((el) => el === document.activeElement),
  );
  await p.keyboard.type("Algorithm");
  await p.keyboard.press("Enter");
  await p.getByTitle("Copy output").click();
  assert((await p.evaluate(() => navigator.clipboard.readText())).length > 0);
  assert(p.url().endsWith(workspace.id));
  await layout("editor", ".shell");
  await p.goto(base + "#interviews");
  await click("New interview");
  await p.getByText("Release to candidate").waitFor();
  await layout("builder", ".examShell");
  p.on("dialog", (d) => d.accept());
  await click("Release to candidate");
  await p.getByText(/Not started/).waitFor();
  await layout("live", ".examShell");
  await p.setViewportSize({ width: 390, height: 820 });
  await click("Code");
  assert(
    Math.abs(
      await p
        .locator(".codeSide")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().top -
            document.querySelector("header").getBoundingClientRect().bottom,
        ),
    ) < 3,
  );
  await click("Tests & notes");
  await click("Question");
  await p.goto(base + "#interviews");
  await p.locator('[data-status="Waiting"]').waitFor();
  await layout("interviews", ".dashboard");
  await click("Completed");
  await click("Clear filters");
  assert.deepEqual(errors, []);
  console.log(
    "Preview, pinning, dashboard search, copy output, mobile navigation and layout checks passed.",
  );
} finally {
  await browser.close();
}
