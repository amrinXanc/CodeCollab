import { member } from "./infra/test-account.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
const base =
  "http://127.0.0.1:" + Number(process.env.CODECOLLAB_PORT || 3002) + "/";
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  hasTouch: true,
});
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const el = (selector) => page.locator(selector).first();
const measure = async (selector, axis) =>
  (await el(selector).boundingBox())[axis];
const close = (a, b) =>
  assert(Math.abs(a - b) < 3, "Expected " + b + ", measured " + a);
async function drag(name, selector, dx, dy, sign) {
  const handle = el(".grip-" + name);
  await handle.waitFor({ state: "visible" });
  const axis = dx ? "width" : "height";
  const before = await measure(selector, axis);
  const box = await handle.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
  const after = await measure(selector, axis);
  console.log(name, before, after);
  close(after, before + sign * (dx || dy));
  return after;
}
try {
  const { workspace } = await member(base, page);
  await page.goto(base + "#" + workspace.id);
  await el(".monaco-editor").waitFor();
  const w = await drag("explorer", ".explorerSide", 60, 0, 1);
  const r = await drag("chat", ".right", -50, 0, -1);
  const h = await drag("output", ".console", 0, -72, -1);
  await drag("members", ".members", 0, -42, -1);
  await page.getByTitle("Toggle output").click();
  close(await measure(".console", "height"), 43);
  await page.getByTitle("Toggle output").click();
  close(await measure(".console", "height"), h);
  await page.getByTitle("Resize output", { exact: true }).click();
  assert((await measure(".console", "height")) > h);
  await page.getByTitle("Resize output", { exact: true }).click();
  await page.reload();
  await el(".monaco-editor").waitFor();
  close(await measure(".explorerSide", "width"), w);
  close(await measure(".right", "width"), r);
  close(await measure(".console", "height"), h);
  await el(".grip-explorer").press("ArrowRight");
  close(await measure(".explorerSide", "width"), w + 10);
  await el(".grip-explorer").dblclick();
  assert((await measure(".explorerSide", "width")) < w);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByTitle("Files", { exact: true }).click();
  await drag("explorer", ".explorerSide", 20, 0, 1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "#interviews");
  await page
    .getByRole("button", { name: "New interview", exact: true })
    .click();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Release to candidate" }).click();
  await el(".liveGrid .monaco-editor").waitFor();
  await drag("question", ".questionSide", 45, 0, 1);
  await drag("controls", ".controlSide", -52, 0, -1);
  await page.setViewportSize({ width: 390, height: 800 });
  await drag("questionHeight", ".questionSide", 0, -25, 1);
  await el(".grip-editorHeight").scrollIntoViewIfNeeded();
  await drag("editorHeight", ".codeSide", 0, -40, 1);
  assert.deepEqual(errors, []);
  console.log("Panel resizing passed");
} finally {
  await browser.close();
}
