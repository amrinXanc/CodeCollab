import { chromium } from "playwright";
import { member } from "./infra/test-account.mjs";
import assert from "node:assert/strict";
const base =
  "http://127.0.0.1:" + Number(process.env.CODECOLLAB_PORT || 3002) + "/";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
const page = await browser.newPage({ viewport: { width: 1380, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(8000);
const title = (text) => page.getByTitle(text, { exact: true });
const row = (name) =>
  page.locator(".row").filter({
    has: page.locator(".treeFileName").getByText(name, { exact: true }),
  });
const menu = page.locator(".filePopover:popover-open");
async function showMenu(name) {
  const button = row(name).getByTitle("File actions");
  await row(name).hover();
  await button.click();
  await menu.waitFor();
  const rect = await menu.boundingBox(),
    anchor = await button.boundingBox();
  const layout = await menu.evaluate((panel) => {
    const bounds = panel.getBoundingClientRect();
    return {
      width: panel.clientWidth,
      contentWidth: panel.scrollWidth,
      items: [...panel.querySelectorAll("button")].map((button) => {
        const item = button.getBoundingClientRect();
        return {
          label: button.textContent.trim(),
          inside:
            item.left >= bounds.left &&
            item.right <= bounds.right &&
            item.top >= bounds.top &&
            item.bottom <= bounds.bottom &&
            item.bottom <= innerHeight &&
            item.top >= 0,
        };
      }),
    };
  });
  assert.equal(
    layout.contentWidth,
    layout.width,
    "Menu must not scroll horizontally",
  );
  assert.deepEqual(
    layout.items.map((i) => i.label),
    ["Rename or move", "Download", "Delete"],
  );
  assert(
    layout.items.every((i) => i.inside),
    "All actions must be visible before clicking or scrolling",
  );
  assert(
    rect.width < 200 &&
      rect.x >= 0 &&
      rect.x + rect.width <= page.viewportSize().width,
  );
  assert(
    Math.abs(rect.y - anchor.y - anchor.height) < 8 ||
      Math.abs(rect.y + rect.height - anchor.y) < 8,
  );
  assert.equal(await page.locator(".crumb button").count(), 0);
}
try {
  const { workspace } = await member(base, page);
  const url = base + "#" + workspace.id;
  await page.goto(url);
  await page
    .locator(".treeFileName")
    .getByText("utils.js", { exact: true })
    .click();
  const active = page.locator(".tab.current").filter({ hasText: "utils.js" });
  await active.waitFor();
  const tabs = await page.locator(".tab").allTextContents();
  for (const browserBack of [false, true]) {
    await title("My profile").click();
    await page.getByText("Back to workspace").waitFor();
    if (browserBack) await page.goBack();
    else await page.getByText("Back to workspace").click();
    await active.waitFor();
    assert.equal(page.url(), url);
    assert.deepEqual(await page.locator(".tab").allTextContents(), tabs);
  }
  await showMenu("twoSum.js");
  await active.waitFor();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  await showMenu("twoSum.js");
  await menu.getByText("Rename or move").click();
  const input = page.locator(".modal input");
  assert.equal(await input.inputValue(), "src/twoSum.js");
  await input.fill("src/renamed.js");
  await input.press("Enter");
  await showMenu("renamed.js");
  const file = page.waitForEvent("download");
  await menu.getByText("Download").click();
  assert.equal((await file).suggestedFilename(), "renamed.js");
  await showMenu("renamed.js");
  await menu.getByText("Delete").click();
  await page.locator(".modal").getByText("Confirm").click();
  await row("renamed.js").waitFor({ state: "detached" });
  await active.waitFor();
  await page.setViewportSize({ width: 320, height: 640 });
  if (!(await row("utils.js").isVisible())) await title("Files").click();
  await showMenu("utils.js");
  await page.mouse.click(310, 20);
  await menu.waitFor({ state: "hidden" });
  await page.goto(base + "#interviews");
  await title("My profile").click();
  await page.getByText("Back to interviews").click();
  await page.locator(".hub").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Profile return, tabs, anchored file actions, rename, download, deletion and mobile dismissal passed.",
  );
} finally {
  await browser.close();
}
