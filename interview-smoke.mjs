import { member } from "./infra/test-account.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
const page = async () => {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(18000);
  p.on("pageerror", console.error);
  return p;
};
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
let a, b;
try {
  a = await page();
  const target = `http://127.0.0.1:${Number(process.env.CODECOLLAB_PORT || 3001)}/#interviews`;
  await member(target, a);
  await a.goto(target);
  await click(a, "New interview");
  await click(a, "Invite candidate");
  const url = await a.getByLabel("Candidate link").inputValue();
  await click(a, "Close");
  b = await page();
  await member(target, b);
  let frames = "";
  b.on("websocket", (ws) =>
    ws.on("framereceived", ({ payload }) => {
      frames += payload;
    }),
  );
  await b.goto(url);
  await b.getByText("Waiting for your interviewer").waitFor();
  await a.getByLabel("Filter difficulty").selectOption("Hard");
  assert.equal(await a.locator(".catalogList button").count(), 3);
  await a.getByLabel("Filter topic").selectOption("Stacks");
  await a.getByText("Largest histogram rectangle", { exact: true }).waitFor();
  await a.getByLabel("Filter topic").selectOption("");
  await a.getByLabel("Filter difficulty").selectOption("");
  await click(a, "Custom problem");
  await a.locator(".questionTags select").selectOption("Medium");
  await a.locator(".questionTags input").fill("Private math");
  await a.getByLabel("Question title").fill("Double a number");
  await a
    .getByLabel("Problem description")
    .fill("Read an integer. Output twice its value.");
  await a.getByLabel("Duration in minutes").fill("17");
  const cases = a.locator(".editCase");
  for (const [i, [input, out]] of [
    ["5", "10"],
    ["84713", "169426"],
  ].entries()) {
    await cases.nth(i).locator("textarea").first().fill(input);
    await cases.nth(i).locator("textarea").last().fill(out);
  }
  await click(a, "Save to library");
  await a.getByText("Saved to library", { exact: true }).waitFor();
  await click(a, "My saved");
  await a.getByLabel("Search questions").fill("Double");
  await a.locator(".catalogList").getByText("Double a number").waitFor();
  await a.getByLabel("Search questions").fill("");
  await click(a, "My saved");
  await click(a, "Save draft");
  await a.getByText("Draft saved").waitFor();
  await a.screenshot({ path: "prepare.png" });
  await b.reload();
  await b.getByText("Waiting for your interviewer").waitFor();
  assert(
    !/Double a number|84713|169426|minutes|deadline|draft|library/.test(frames),
  );
  await click(a, "Candidate preview");
  assert(!(await a.locator(".composeQuestion").innerText()).includes("84713"));
  a.on("dialog", (d) => d.accept());
  await click(a, "Release to candidate");
  await b.getByText("Double a number").waitFor();
  await b.locator(".view-lines").click();
  await b.keyboard.press("Control+a");
  await b.keyboard.insertText("console.log(Number(stdin)*2);");
  await a
    .locator(".view-lines")
    .getByText(/Number/)
    .first()
    .waitFor();
  await click(b, "Submit");
  await b.getByText("2 / 2 tests passed").waitFor();
  await a
    .locator(".controlSide")
    .getByText("169426", { exact: true })
    .first()
    .waitFor();
  await a.getByLabel("Hint", { exact: true }).fill("Check the constraints.");
  await click(a, "Send hint");
  await b.locator(".hintBanner").waitFor();
  await a.screenshot({ path: "host.png" });
  await b.screenshot({ path: "candidate.png" });
  await click(a, "Notes");
  await a.getByLabel("Rating").selectOption("4");
  await a.getByLabel("Private notes").fill("PRIVATE_OBSERVATION");
  await click(a, "Save notes");
  await a.locator(".examNotes").filter({ hasText: "Saved" }).waitFor();
  await click(a, "+5 min");
  await b
    .locator(".examClock")
    .filter({ hasText: /2[12]:/ })
    .waitFor();
  assert.equal(await b.getByText("−1 min").count(), 0);
  await click(a, "−1 min");
  await b.locator(".examClock").filter({ hasText: /20:/ }).waitFor();
  await click(a, "Next question");
  await b.getByText("Waiting for your interviewer").waitFor();
  await b.goto("about:blank");
  await a.getByText("Waiting for candidate", { exact: true }).waitFor();
  await a.getByText("Palindrome check", { exact: true }).click();
  await a.getByLabel("Duration in minutes").fill("10");
  await click(a, "Release to candidate");
  await a
    .locator(".examClock")
    .filter({ hasText: "10:00 · Not started" })
    .waitFor();
  await a.reload();
  await a
    .locator(".examClock")
    .filter({ hasText: "10:00 · Not started" })
    .waitFor();
  await b.goto(url);
  await b.getByText("Palindrome check").waitFor();
  for (const p of [a, b])
    await p.locator(".examClock").filter({ hasText: "09:5" }).waitFor();
  await click(a, "Finish");
  await b.getByText("Interview complete").waitFor();
  await a.getByText("Interview report").waitFor();
  await a.reload();
  await a.locator(".reportMetrics").waitFor();
  assert.deepEqual(
    await a
      .locator(".reportMetrics strong")
      .allTextContents()
      .then((x) => x.filter((_, i) => i !== 1)),
    ["1 / 2", "1", "1", "4.0 / 5"],
  );
  await a.getByText("No submission", { exact: true }).waitFor();
  await a.getByText("Best submission · 2 / 2 tests passed").waitFor();
  await a.screenshot({ path: "report.png" });
  assert(
    !/84713|169426|PRIVATE_OBSERVATION|Private math|firstPass|Largest histogram rectangle/.test(
      frames,
    ),
  );
  console.log(
    "Private preparation, both timer start orders, hidden results, hints, timer adjustments and reports passed.",
  );
} catch (e) {
  for (const p of [a, b])
    if (p) console.log((await p.locator("body").innerText()).slice(0, 650));
  throw e;
} finally {
  await browser.close();
}
