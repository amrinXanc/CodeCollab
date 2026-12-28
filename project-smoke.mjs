import { member } from "./infra/test-account.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pack, unpack } from "./projects.mjs";
const base =
  "http://127.0.0.1:" + Number(process.env.CODECOLLAB_PORT || 3002) + "/";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  page.setDefaultTimeout(14000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).last().click();
  await member(base, page);
  await page.goto(base + "#dashboard");
  await click("Import project");
  const project = {
    files: [
      { path: "src/hello.py", text: "print(12345)\n" },
      { path: "docs/note.txt", text: "Document" },
    ],
    folders: ["empty"],
  };
  const { data } = await pack(project);
  await page.locator('input[type="file"]').setInputFiles({
    name: "example.zip",
    mimeType: "application/zip",
    buffer: data,
  });
  await click("Import project");
  await click("Open workspace");
  await page.locator(".run:enabled").waitFor();
  const id = new URL(page.url()).hash.slice(1);
  await page.getByTitle("Project tools").click();
  const downloading = page.waitForEvent("download");
  await click("Download ZIP");
  const d = await downloading;
  assert.deepEqual(await unpack(await readFile(await d.path())), {
    ...project,
    skipped: [],
  });
  console.log("ZIP browser round trip passed");
  await click("GitHub");
  await page
    .getByPlaceholder("owner/repository or GitHub URL")
    .fill("octocat/Hello-World");
  await page
    .getByPlaceholder("Fine-grained personal access token")
    .fill("mock-token-example");
  let reviewed = false,
    submitted = false;
  await page.route("**/api/projects/" + id + "/*", async (route) => {
    const req = route.request(),
      data = req.postDataJSON();
    assert.equal(data.githubToken, "mock-token-example");
    if (req.url().endsWith("/review")) {
      reviewed = true;
      await route.fulfill({
        json: {
          repo: data.repo,
          private: false,
          branch: "main",
          base: "1234567",
          revision: "mock",
          files: project.files.map((f) => ({ ...f, change: "Added" })),
          skipped: [],
        },
      });
    } else {
      assert.deepEqual(data.paths, ["src/hello.py"]);
      assert.equal(data.message, "Example change");
      submitted = true;
      await route.fulfill({
        json: {
          name: "codecollab/test",
          url: "https://github.com/octocat/Hello-World",
        },
      });
    }
  });
  await click("Review changes");
  await page.getByLabel("Include src/hello.py").check();
  await page.getByPlaceholder("Describe your changes").fill("Example change");
  page.on("dialog", (d) => d.accept());
  await click("Commit & push (1)");
  await page.getByText("Branch published", { exact: true }).waitFor();
  assert(reviewed && submitted);
  console.log(
    "GitHub review, selection and confirmation passed with simulated publication",
  );
} finally {
  await browser.close();
}
