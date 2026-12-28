import { member } from "./infra/test-account.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { languages } from "./languages.mjs";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(24000);
  p.on("pageerror", console.error);
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 300));
  });
  const base = `http://127.0.0.1:${Number(process.env.CODECOLLAB_PORT || 3001)}/`;
  const { workspace } = await member(base, p);
  await p.goto(base + "#" + workspace.id);
  async function verify(value) {
    await p.locator(".run").click();
    await p.locator(".run:enabled").waitFor();
    const output = await p.locator("pre").innerText();
    console.log(output.slice(0, 400));
    assert(output.includes(value));
    assert(await p.locator(".success").isVisible());
  }
  for (const l of [...languages].sort(
    (a, b) => Number(b.id === "java") - Number(a.id === "java"),
  )) {
    await p.getByTitle("New file").first().click();
    await p.getByLabel("Language").selectOption(l.ext);
    await p.locator(".modal .green").click();
    await p
      .locator(".current")
      .filter({ hasText: "." + l.ext })
      .waitFor();
    await verify("Hello, CodeCollab!");
    if (l.id === "java" || l.id === "python") {
      await p.locator(".view-lines").click();
      await p.keyboard.press("Control+a");
      await p.keyboard.insertText(
        l.id === "java"
          ? "import java.util.Scanner; public class Example { public static void main(String[] args){ Scanner sc = new Scanner(System.in); System.out.println(sc.nextInt()*2); }}"
          : "print(int(input())*2)",
      );
      await p.getByText("Input", { exact: true }).click();
      await p.locator(".stdin").fill("1234\n");
      await verify("2468");
    }
  }
} finally {
  await browser.close();
}
