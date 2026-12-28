import { member } from "./infra/test-account.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pack } from "./projects.mjs";
import { samples } from "./infra/project-samples.mjs";
import { io } from "socket.io-client";
import * as Y from "yjs";

const base = "http://127.0.0.1:" + Number(process.env.CODECOLLAB_PORT || 3002);
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
const sockets = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  page.setDefaultTimeout(36000);
  const { cookie } = await member(base, page);
  const files = samples.flatMap(([, sources]) =>
    Object.entries(sources).map(([path, text]) => ({ path, text })),
  );
  const { data } = await pack({ files, folders: [] });
  const upload = await page.request.post(
    base + "/api/projects/zip?name=Project%20checks",
    {
      data,
      headers: { "Content-Type": "application/zip" },
    },
  );
  assert.ok(upload.ok());
  const { id: key } = await upload.json();
  await page.goto(base + "/#" + key);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const configure = async (path) => {
    await button("Run project").click();
    await page.getByLabel("Entry file").selectOption({ label: path });
  };
  async function start(expected) {
    await button("Start project").click();
    await page.locator(".projectRun:enabled").waitFor();
    const output = await page.locator(".console pre").innerText();
    assert.ok(
      output.includes("Project") && output.trim().endsWith(expected),
      output,
    );
    assert.ok(await page.locator(".console .success").isVisible(), output);
  }
  for (const [name, sources] of samples) {
    await configure(Object.keys(sources)[0]);
    if (name === "C") await page.getByLabel("other.c").uncheck();
    if (name !== "SQLite") await page.getByLabel("Project input").fill("21");
    await start("42");
    console.log(name, "browser run passed");
  }
  await configure("src/main.c");
  assert.equal(await page.getByLabel("other.c").isChecked(), false);
  await page.keyboard.press("Escape");
  async function join(cookie, invite) {
    const socket = io(base, {
      extraHeaders: { cookie },
      auth: { key, invite },
      transports: ["websocket"],
    });
    sockets.push(socket);
    const state = await socket.timeout(10000).emitWithAck("join");
    assert.ok(!state.error, state.error);
    return {
      state,
      action: (p) => socket.timeout(35000).emitWithAck("action", p),
    };
  }
  const owner = await join(cookie);
  const editor = await join(
    (await member(base)).cookie,
    owner.state.links.editor,
  );
  const viewer = await join(
    (await member(base)).cookie,
    owner.state.links.viewer,
  );
  const entry = editor.state.files.find((f) => f.path === "src/main.py");
  const request = {
    type: "run",
    project: true,
    path: entry.path,
    key: entry.key,
    stdin: "21",
  };
  assert.match((await viewer.action(request)).error, /Read only/);
  const helper = editor.state.files.find((f) => f.path === "src/calc.py");
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(editor.state.states[helper.key], "base64"));
  const before = Y.encodeStateVector(doc);
  const code = doc.getText("code");
  code.insert(code.length, " + 1");
  const response = await editor.action({
    type: "update",
    key: helper.key,
    delta: Y.encodeStateAsUpdate(doc, before),
  });
  assert.ok(!response.error, response.error);
  await configure(entry.path);
  await start("43");
  console.log(
    "Link selection, viewer restrictions and synced collaborator edits passed",
  );
} finally {
  sockets.forEach((s) => s.disconnect());
  await browser.close();
}
