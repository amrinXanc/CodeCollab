import { interviewSocket } from "./rooms.mjs";
import { db, init, room, clean, whereMember } from "./database.mjs";
import { accounts, enter } from "./accounts.mjs";
import { fileURLToPath } from "node:url";
import { runtime } from "./languages.mjs";
import { snapshot } from "./snapshot.mjs";
import express from "express";
import { Server } from "socket.io";
import { createServer } from "node:http";
import { randomUUID as id, randomBytes } from "node:crypto";
import fs from "node:fs";
import { browserPolicy, checkDeployment, trustedOrigin } from "./security.mjs";
import * as Y from "yjs";
import { files, sample } from "./seed.mjs";
import { run, workerReady, closeRunner } from "./runner.mjs";
import { redis, observe, prefix, httpLimit, allow, cached } from "./shared.mjs";
import { createHash } from "node:crypto";
import { isIP } from "node:net";

checkDeployment(process.env);
const app = express(),
  server = createServer({ headersTimeout: 15000, requestTimeout: 30000 }, app),
  io = new Server(server, {
    maxHttpBufferSize: 1000000,
    connectTimeout: 15000,
  });
app.disable("x-powered-by");
// Only enabled when Caddy is the sole published entry point and rewrites XFF.
const behindEdge = process.env.TRUST_EDGE === "1";
if (behindEdge) app.set("trust proxy", 1);
app.use(browserPolicy);
io.engine.use((req, res, next) =>
  trustedOrigin(req.headers) ? next() : next(Error("Invalid origin")),
);
// The bundled compiler hardcodes Main.java. Use the detected class name
// for its virtual source file without changing the user's Java source.
const workerSource = fs.readFileSync(
  new URL("./worker-java.js", import.meta.resolve("@live-codes/java-wasm")),
  "utf8",
);
const javaWorker = workerSource.replace(
  'addSourceFile("Main.java",',
  'addSourceFile(new URL(self.location.href).searchParams.get("file")||"Main.java",',
);
app.get("/api/java/worker-java.js", (_req, res) =>
  res.type("js").send(javaWorker),
);
app.use(
  "/api/java",
  express.static(
    fileURLToPath(new URL("./", import.meta.resolve("@live-codes/java-wasm"))),
  ),
);
app.use("/api", httpLimit);
app.use(
  express.json({ limit: "100kb", inflate: false }),
  express.static("dist"),
);
fs.mkdirSync(".data", { recursive: true });
const secret =
  process.env.JWT_SECRET ||
  (fs.existsSync(".data/key")
    ? fs.readFileSync(".data/key", "utf8")
    : randomBytes(32).toString("hex"));
if (!process.env.JWT_SECRET)
  fs.writeFileSync(".data/key", secret, { mode: 0o600 });
await init();
let pub, sub;
if (redis) {
  const { createAdapter } = await import("@socket.io/redis-adapter");
  pub = observe(redis.duplicate());
  sub = observe(redis.duplicate());
  await Promise.all([pub.connect(), sub.connect()]);
  io.adapter(createAdapter(pub, sub, { key: prefix + ":socket.io" }));
}
app.get("/health/live", (_, res) => res.json({ live: true }));
app.get("/health/ready", async (_, res) => {
  let ready = false;
  try {
    await db.$queryRawUnsafe("SELECT 1");
    ready = (!redis || (pub.isReady && sub.isReady)) && (await workerReady());
  } catch {}
  res
    .status(ready ? 200 : 503)
    .json({ ready, execution: redis ? "queue" : "local" });
});
const sampleSource = files["src/twoSum.js"];
const sampleKey =
  "preview:" + createHash("sha256").update(sampleSource).digest("hex");
const preview = () =>
  cached(sampleKey, 3600, () => run("javascript", sampleSource));
function encode(d) {
  return Buffer.from(Y.encodeStateAsUpdate(d)).toString("base64");
}
function doc(b) {
  const d = new Y.Doc();
  if (b) Y.applyUpdate(d, Buffer.from(b, "base64"));
  return d;
}
function file(path, value = "") {
  const d = doc();
  d.getText("code").insert(0, value);
  return { key: id(), path, state: encode(d), history: [] };
}
function create(owner, name, demo = false, project) {
  return room(
    id(),
    (r) => {
      Object.assign(r, {
        owner,
        name,
        editor: id(),
        viewer: id(),
        files: project
          ? project.files.map((f) => file(f.path, f.text))
          : demo
            ? Object.entries(files).map((p) => file(...p))
            : [file("src/main.js", 'console.log("Hello, CodeCollab!");')],
        folders: project?.folders || [],
        ...(project?.repo ? { repo: project.repo } : {}),
        messages: demo
          ? sample.map(([name, color, text, code], i) => ({
              name,
              color,
              text,
              code,
              time: Date.now() - (9 - i * 2) * 60000,
              sample: true,
            }))
          : [],
        lines: [],
      });
      return { id: r.id, name };
    },
    true,
  );
}
const identity = accounts(app, io, secret, create);
function meta(r) {
  return {
    files: r.files.map(({ key, path, history }) => ({
      key,
      path,
      history: history.map(({ name, time }) => ({ name, time })),
    })),
    folders: r.folders,
  };
}
io.use(async (s, next) => {
  let auth;
  try {
    const forwarded = s.handshake.headers["x-forwarded-for"];
    const client =
      behindEdge && typeof forwarded === "string" && isIP(forwarded)
        ? forwarded
        : s.handshake.address;
    if (!(await allow("connect:" + client, 120)))
      return next(Error("Too many connections. Try again shortly."));
    auth = await identity(s.handshake.headers);
  } catch {
    return next(Error("Service unavailable."));
  }
  if (!auth) return next(Error("Sign in again."));
  const { id, name, color, avatar } = auth.user;
  s.account = {
    user: { id, name, color, avatar },
    sid: auth.sid,
    expires: auth.expires,
  };
  next();
});
io.on("connection", (s) => {
  const { key, invite } = s.handshake.auth || {};
  const { user, sid, expires } = s.account;
  const uid = user.id;
  let role;
  s.join("user:" + uid);
  if (sid) {
    s.join("session:" + sid);
    const expiry = setTimeout(
      () => s.disconnect(),
      Math.max(0, expires - Date.now()),
    );
    s.once("disconnect", () => clearTimeout(expiry));
  }
  s.use(async ([event, p, ack], next) => {
    try {
      const expensive =
        (event === "action" && p?.type === "run") ||
        (event === "exam" &&
          ["inspect", "submit", "run", "custom"].includes(p?.op));
      const allowed =
        (await allow("socket:" + uid, 1500)) &&
        (!expensive || (await allow("run:" + uid, 30)));
      if (allowed) return next();
      if (typeof ack === "function")
        ack({ error: "Rate limit exceeded. Please wait." });
      else if (event === "join" && typeof p === "function")
        p({ error: "Too many requests." });
    } catch {
      if (typeof ack === "function") ack({ error: "Service unavailable." });
    }
  });
  if (s.handshake.auth?.mode === "interview")
    return interviewSocket(io, s, user);
  async function presence() {
    io.to(key).emit(
      "people",
      (await io.in(key).fetchSockets()).map((x) => x.data),
    );
  }
  s.on("join", async (ack) => {
    try {
      if (typeof ack !== "function") return;
      role = await enter(uid, key, invite);
      if (!role) {
        await s.leave(key);
        return ack({
          error: "This link is invalid. Ask the owner for an invite.",
        });
      }
      await s.join(key);
      const r = await room(key, (r) => r);
      if (
        (await db.membership.findUnique({ where: whereMember(uid, key) }))
          ?.role !== role
      ) {
        s.leave(key);
        role = null;
        return ack({ error: "Workspace access changed." });
      }
      s.data = {
        id: s.id,
        name: user.name,
        role,
        avatar: user.avatar,
        color: user.color,
      };
      ack({
        ...meta(r),

        preview: r.files.some(
          (f) =>
            f.path === "src/twoSum.js" &&
            doc(f.state).getText("code").toString() === files[f.path],
        )
          ? await preview()
          : null,
        name: r.name,
        role,
        links: role === "owner" ? { editor: r.editor, viewer: r.viewer } : null,
        repo: role === "owner" ? r.repo : undefined,
        states: Object.fromEntries(r.files.map((f) => [f.key, f.state])),
        messages: r.messages,
        lines: r.lines,
      });
      presence();
    } catch {
      ack({ error: "Unable to open workspace" });
    }
  });
  s.on("disconnect", () => {
    if (role) presence();
  });
  s.on("cursor", (p) => {
    if (
      role &&
      typeof p?.key === "string" &&
      p.key.length <= 64 &&
      Number.isSafeInteger(p.line) &&
      p.line > 0 &&
      Number.isSafeInteger(p.col) &&
      p.col > 0
    )
      s.to(key).volatile.emit("cursor", {
        key: p.key,
        line: p.line,
        col: p.col,
        id: s.id,
      });
  });
  s.on("action", async (p, ack) => {
    if (typeof ack !== "function") return;
    try {
      if (!p || typeof p.type !== "string")
        return ack({ error: "Invalid action." });
      if (!role || (role === "viewer" && p.type !== "chat"))
        throw Error("Read only");
      if (p.type === "run") {
        if (p.project === true) {
          const row = await db.workspace.findFirst({
            where: {
              id: key,
              members: {
                some: { userId: uid, role: { in: ["owner", "editor"] } },
              },
            },
            select: { body: true },
          });
          if (!row) throw Error("Read only");
          const { lang, source, project } = snapshot(
            row.body.files,
            p,
            (file) => doc(file.state).getText("code").toString(),
          );
          return ack(await run(lang, source, p.stdin, uid, project));
        }
        if (
          !["owner", "editor"].includes(
            (await db.membership.findUnique({ where: whereMember(uid, key) }))
              ?.role,
          )
        )
          throw Error("Read only");
        const path = await room(
          key,
          (r) => r.files.find((f) => f.key === p.key)?.path,
        );
        if (!path || path !== p.path)
          return ack({ error: "File changed. Run again." });
        const result = await run(runtime(path)?.id, p.source, p.stdin, uid);
        return ack(result);
      }
      const event = await room(
        key,
        (r) => {
          const f = r.files.find((f) => f.key === p.key);
          if (p.type === "chat") {
            const msg = {
              ...s.data,
              text: clean(p.text, 2000),
              time: Date.now(),
            };
            if (!msg.text) throw Error("Empty message");
            r.messages = [...r.messages.slice(-199), msg];
            return ["message", msg];
          }
          if (p.type === "draw") {
            if (p.points === null) r.lines = [];
            else if (
              Array.isArray(p.points) &&
              p.points.length <= 4000 &&
              p.points.every(Number.isFinite)
            )
              r.lines = [
                ...r.lines.slice(-499),
                { points: p.points, color: s.data.color },
              ];
            else throw Error("Invalid stroke");
            return ["board", r.lines];
          }
          if (p.type === "update" && f) {
            if (
              !(p.delta instanceof Uint8Array) ||
              !p.delta.length ||
              p.delta.length > 1000000
            )
              throw Error("Invalid file update");
            const d = doc(f.state);
            Y.applyUpdate(d, new Uint8Array(p.delta));
            f.state = encode(d);
            if (f.state.length > 2000000) throw Error("File too large");
            return ["delta", { key: f.key, delta: p.delta }];
          }
          if (p.type === "add" || (p.type === "rename" && f)) {
            if (p.type === "add" && r.files.length + r.folders.length >= 500)
              throw Error("Workspace file and folder limit reached");
            const path = clean(p.path, 120);
            if (
              !path ||
              path.split("/").some((x) => !x || x === ".." || x === ".") ||
              r.files.some(
                (x) =>
                  x.path === path ||
                  path.startsWith(x.path + "/") ||
                  x.path.startsWith(path + "/"),
              ) ||
              r.folders.includes(path)
            )
              throw Error("Choose a unique file or folder path");
            if (p.type === "rename") f.path = path;
            else if (p.folder) r.folders.push(path);
            else {
              const added = file(path, p.starter ? runtime(path)?.sample : "");
              r.files.push(added);
              return ["meta", { ...meta(r), added }];
            }
          } else if (p.type === "remove" && f && r.files.length > 1)
            r.files = r.files.filter((x) => x !== f);
          else if (f && (p.type === "save" || p.type === "restore")) {
            const d = doc(f.state),
              t = d.getText("code"),
              saved = f.history.find((x) => x.time === p.time);
            f.history.unshift({
              time: Date.now(),
              name: s.data.name,
              value: t.toString(),
            });
            f.history.length = Math.min(f.history.length, 30);
            if (p.type === "restore") {
              if (!saved) throw Error("Checkpoint expired");
              const vector = Y.encodeStateVector(d);
              t.delete(0, t.length);
              t.insert(0, saved.value);
              f.state = encode(d);
              return [
                "meta",
                {
                  ...meta(r),
                  change: {
                    key: f.key,
                    delta: Y.encodeStateAsUpdate(d, vector),
                  },
                },
              ];
            }
          } else throw Error("Keep at least one file in this workspace");
          return ["meta", meta(r)];
        },
        true,
        { uid, chat: p.type === "chat" },
      );
      const [type, data] = event;
      if (type === "delta") s.to(key).emit(type, data);
      else io.to(key).emit(type, data);
      ack({ key: data.added?.key });
    } catch (e) {
      ack({ error: e.message });
    }
  });
});
async function stop() {
  await new Promise((resolve) => io.close(resolve));
  await closeRunner();
  if (redis) await Promise.all([pub.close(), sub.close(), redis.close()]);
  await db.$disconnect();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
server.listen(
  Number(process.env.PORT || 3001),
  process.env.HOST || "127.0.0.1",
  () => console.log("CodeCollab listening on", server.address().port),
);
