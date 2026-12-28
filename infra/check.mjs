import { capture, member } from "./test-account.mjs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { io } from "socket.io-client";
import assert from "node:assert/strict";
import pg from "pg";
import * as Y from "yjs";
import { services } from "./windows.mjs";
if (process.platform === "win32" && !process.env.TEST_DATABASE_URL)
  await services();
else {
  assert(
    process.env.TEST_DATABASE_URL && process.env.TEST_REDIS_URL,
    "Set TEST_DATABASE_URL and TEST_REDIS_URL",
  );
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.REDIS_URL = process.env.TEST_REDIS_URL;
}
const namespace = "cc_test_" + randomBytes(9).toString("hex");
const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
await admin.connect();
await admin.query("CREATE DATABASE " + namespace);
const tempUrl = new URL(process.env.DATABASE_URL);
tempUrl.pathname = "/" + namespace;
const env = {
  ...process.env,
  DATABASE_URL: tempUrl.href,
  SMTP_URL: "smtp://mailpit:1025",
  MAIL_FROM: "accounts@codecollab.test",
  APP_URL: "http://127.0.0.1",
  CC_NAMESPACE: namespace,
  PORT: "0",
  HOST: "127.0.0.1",
  JWT_SECRET: randomBytes(32).toString("hex"),
};
const children = [],
  sockets = [];
function start(script) {
  const child = spawn(
    process.execPath,
    ["--import", new URL("./mock-mail.mjs", import.meta.url).href, script],
    {
      env,
      windowsHide: true,
      stdio: ["ignore", "pipe", "inherit", "ipc"],
    },
  );
  capture(child);
  children.push(child);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("Timeout launching " + script)),
      75000,
    );
    child.once("exit", () => {
      clearTimeout(timer);
      reject(Error(script + " stopped"));
    });
    child.stdout.on("data", (d) => {
      const m = String(d).match(/listening on (\d+)|Execution worker ready/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1] ? "http://127.0.0.1:" + m[1] : child);
      }
    });
  });
}
async function connect(url, cookie, key, invite) {
  const s = io(url, {
    extraHeaders: { cookie },
    auth: { key, invite },
    transports: ["websocket"],
  });
  sockets.push(s);
  const joined = await s.timeout(35000).emitWithAck("join");
  assert(!joined.error, joined.error);
  return { s, joined, send: (p) => s.timeout(35000).emitWithAck("action", p) };
}

const health = async (url) => (await fetch(url + "/health/ready")).status;
async function kill(c) {
  if (c.exitCode === null && !c.signalCode) {
    const exited = once(c, "exit");
    c.kill();
    await exited;
  }
}
try {
  const [a, b] = await Promise.all([start("server.mjs"), start("server.mjs")]);
  assert.equal(await health(a), 503);
  const w = await start("worker.mjs");
  assert.equal(await health(b), 200);
  const { cookie, workspace, user } = await member(a);
  const first = await connect(a, cookie, workspace.id);
  const second = await connect(
    b,
    (await member(b)).cookie,
    workspace.id,
    first.joined.links.editor,
  );
  assert(first.joined.preview.output);
  assert.deepEqual(second.joined.preview, first.joined.preview);
  const f = first.joined.files[0],
    key = f.key;
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Buffer.from(first.joined.states[key], "base64"));
  const vector = Y.encodeStateVector(doc);
  doc.getText("code").insert(0, "// across servers\n");
  const received = once(second.s, "delta", {
    signal: AbortSignal.timeout(12000),
  });
  await first.send({
    type: "update",
    key,
    delta: Y.encodeStateAsUpdate(doc, vector),
  });
  assert.equal((await received)[0].key, key);
  const run = (client, n) =>
    client.send({
      type: "run",
      key,
      path: f.path,
      source: "console.log(" + n + ")",
    });
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => run(i % 2 ? first : second, i)),
  );
  results.forEach((r, i) => assert.equal(r.output, i + "\n", r.error));
  console.log(
    "Two APIs, shared database, Redis edit delivery and 8 queued runs passed",
  );
  const other = await connect(b, cookie, workspace.id);
  const { createClient } = await import("redis");
  const client = createClient({ url: env.REDIS_URL });
  await client.connect();
  try {
    const uid = user.id;
    assert.equal(await client.get(namespace + ":rate:run:" + uid), "4");
    const pending = namespace + ":pending:" + uid;
    assert.equal(await client.zCard(pending), 0);
    await client.zAdd(
      pending,
      Array.from({ length: 4 }, (_, i) => ({
        score: Date.now() + 40000,
        value: "reserved-" + i,
      })),
    );
    assert.match((await run(other, 89)).error, /Runner busy/);
    await client.del(pending);
    assert.equal((await client.keys(namespace + ":cache:preview:*")).length, 1);
    await client.set(namespace + ":rate:run:" + uid, "29", { EX: 30 });
    assert.equal((await run(other, 90)).output, "90\n");
    assert.match((await run(first, 91)).error, /Rate limit/);
    await kill(w);
    for (let i = 0; i < 14 && (await health(a)) === 200; i++) await delay(1000);
    assert.equal(await health(a), 503);
    assert.match((await run(second, 92)).error, /unavailable/);
    await start("worker.mjs");
    assert.equal((await run(second, 93)).output, "93\n");
    console.log("Distributed limits, cache, worker outage and restart passed");
  } finally {
    await client.close();
  }
} finally {
  sockets.forEach((s) => s.disconnect());
  await Promise.all(children.map(kill));
  await admin.query("DROP DATABASE " + namespace + " WITH (FORCE)");
  await admin.end();
  const { createClient } = await import("redis");
  const r = createClient({ url: env.REDIS_URL });
  await r.connect();
  const keys = await r.keys(namespace + ":*");
  if (keys.length) await r.unlink(keys);
  await r.close();
}
