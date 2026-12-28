import fs from "node:fs";
import { join } from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createConnection } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const dir = join(process.env.LOCALAPPDATA || ".", "CodeCollab", "infra");
const bin = join(
  dir,
  "node_modules",
  "@embedded-postgres",
  "windows-x64",
  "native",
  "bin",
);
const cluster = join(dir, "pgdata");
const redisExe = join(
  dir,
  "redis",
  "Redis-8.12.2-Windows-x64-msys2",
  "redis-server.exe",
);
const secrets = join(dir, "services.json");
const options = { cwd: dir, windowsHide: true };
const portOpen = (port) =>
  new Promise((resolve) => {
    const s = createConnection(port, "127.0.0.1");
    s.once("connect", () => {
      s.destroy();
      resolve(true);
    });
    s.once("error", () => resolve(false));
  });
async function check(port) {
  for (let i = 0; i < 60; i++) {
    if (await portOpen(port)) return;
    await sleep(250);
  }
  throw Error(
    "Could not start local service on " + port + " (check logs in " + dir + ")",
  );
}
export async function services() {
  if (process.platform !== "win32")
    throw Error("This local launcher is Windows-only");
  if (!fs.existsSync(secrets)) {
    if (fs.existsSync(cluster))
      throw Error("Restore the original local credentials before starting");
    const key = () => randomBytes(32).toString("hex");
    fs.writeFileSync(secrets, JSON.stringify({ pg: key(), redis: key() }), {
      flag: "wx",
      mode: 0o600,
    });
  }
  const credentials = JSON.parse(fs.readFileSync(secrets));
  if (!fs.existsSync(join(cluster, "PG_VERSION"))) {
    const pw = join(dir, "init.pass");
    fs.writeFileSync(pw, credentials.pg + "\n", { mode: 0o600 });
    try {
      execFileSync(
        join(bin, "initdb.exe"),
        [
          "-D",
          cluster,
          "-U",
          "collab",
          "--pwfile=" + pw,
          "-A",
          "scram-sha-256",
          "-E",
          "UTF8",
          "--locale=C",
        ],
        { ...options, stdio: "inherit" },
      );
    } finally {
      fs.unlinkSync(pw);
    }
  }
  if (!(await portOpen(55432))) {
    execFileSync(
      join(bin, "pg_ctl.exe"),
      [
        "start",
        "-D",
        cluster,
        "-l",
        join(dir, "pg.log"),
        "-o",
        "-h 127.0.0.1 -p 55432",
        "-w",
      ],
      { ...options, stdio: "inherit" },
    );
  }
  if (!(await portOpen(56379))) {
    const conf = join(dir, "redis-local.conf");
    fs.writeFileSync(
      conf,
      [
        "bind 127.0.0.1",
        "port 56379",
        "protected-mode yes",
        "requirepass " + credentials.redis,
        "maxmemory 256mb",
        "maxmemory-policy noeviction",
        "appendonly yes",
        "appendfsync everysec",
        "logfile redis.log",
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
    const child = spawn(redisExe, ["redis-local.conf"], {
      ...options,
      stdio: "ignore",
      detached: true,
    });
    child.unref();
  }
  await Promise.all([check(55432), check(56379)]);
  process.env.DATABASE_URL =
    "postgresql://collab:" + credentials.pg + "@127.0.0.1:55432/postgres";
  process.env.REDIS_URL =
    "redis://:" + credentials.redis + "@127.0.0.1:56379/0";
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await services();
  console.log("Local database and queue are listening.");
}
