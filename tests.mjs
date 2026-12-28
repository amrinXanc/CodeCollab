import { capture, codes, member } from "./infra/test-account.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { io } from "socket.io-client";
import * as Y from "yjs";
import { allow } from "./shared.mjs";
import { run } from "./runner.mjs";
import { checkDeployment, trustedOrigin } from "./security.mjs";
test("external deployments require HTTPS, shared services and a configured mail sender", () => {
  const cfg = {
    APP_URL: "https://app.example.test",
    JWT_SECRET: "a".repeat(64),
    DATABASE_URL: "postgres://db",
    REDIS_URL: "redis://jobs",
  };
  assert.doesNotThrow(() => checkDeployment(cfg));
  for (const patch of [
    { APP_URL: "http://app.example.test" },
    { JWT_SECRET: "short" },
    { REDIS_URL: "" },
    { DATABASE_URL: "" },
    { SMTP_URL: "smtp://mailpit:1025" },
    { MAIL_FROM: "test@resend.dev" },
  ])
    assert.throws(() => checkDeployment({ ...cfg, ...patch }));
  assert.equal(trustedOrigin({ origin: cfg.APP_URL }, cfg.APP_URL), true);
  assert.equal(trustedOrigin({ origin: "null" }, cfg.APP_URL), false);
  assert.equal(
    trustedOrigin(
      { origin: "http://localhost:3002", host: "localhost:3002" },
      cfg.APP_URL,
    ),
    false,
  );
});
test("grading budgets reserve whole batches without charging rejected ones", async () => {
  const key = "budget-test-" + process.pid;
  assert.equal(await allow(key, 12, 60, 10), true);
  assert.equal(await allow(key, 12, 60, 3), false);
  assert.equal(await allow(key, 12, 60, 2), true);
  assert.equal(await allow(key, 12), false);
});
test("runner bounds inputs, diagnostics and output and recovers after errors", async () => {
  assert.match((await run("python", "x".repeat(64001))).error, /Source/);
  assert.match((await run("python", "", "x".repeat(16001))).error, /Input/);
  assert.equal(
    (await run("javascript", 'print("x".repeat(40000))')).output.length,
    32000,
  );
  assert.equal(
    (await run("javascript", 'throw Error("x".repeat(4000))')).error.length,
    2000,
  );
  assert.equal((await run("javascript", "print(42)")).output, "42\n");
});
test("QuickJS provides console output and interrupts runaway loops", async () => {
  assert.equal(
    (
      await run(
        "javascript",
        "console.log([1,2],typeof process,typeof require)",
      )
    ).output,
    "[1, 2] undefined undefined\n",
  );
  assert.match(
    (await run("javascript", "while(true){}")).error,
    /interrupted|timed out/,
  );
});
test(
  "concurrent edits, offline merge, viewer restrictions and checkpoint recovery",
  { timeout: 60000 },
  async (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "codecollab-test-"));
    const server = spawn(
      process.execPath,
      [
        "--import",
        new URL("./infra/mock-mail.mjs", import.meta.url).href,
        "--import",
        "data:text/javascript," +
          encodeURIComponent(`
        globalThis.fetch = async (url,opts) => {
          if(url==="https://oauth2.googleapis.com/token" && opts.body.get("code_verifier") && opts.body.get("code")==="sample")
            return Response.json({access_token:"mock"});
          if(url==="https://openidconnect.googleapis.com/v1/userinfo" && opts.headers.Authorization==="Bearer mock")
            return Response.json({sub:"test-id",email:"google@example.test",email_verified:true,name:"Demo"});
          throw Error("Unexpected request");
        };
      `),
        fileURLToPath(new URL("server.mjs", import.meta.url)),
      ],
      {
        cwd,
        env: {
          ...process.env,
          HOST: "127.0.0.1",
          PORT: "0",
          GOOGLE_CLIENT_ID: "test",
          GOOGLE_CLIENT_SECRET: "test",
          APP_URL: "http://127.0.0.1",
          SMTP_URL: "smtp://mailpit:1025",
          MAIL_FROM: "accounts@codecollab.test",
          DATABASE_URL: "",
          REDIS_URL: "",
        },
        stdio: ["ignore", "pipe", "inherit", "ipc"],
      },
    );
    capture(server);
    const clients = [];
    t.after(async () => {
      clients.forEach((s) => s.disconnect());
      if (server.exitCode === null) {
        server.kill();
        await once(server, "exit");
      }
      rmSync(cwd, { recursive: true, force: true });
    });
    const port = String((await once(server.stdout, "data"))[0])
      .trim()
      .split(" ")
      .at(-1);
    const url = "http://127.0.0.1:" + port;
    await t.test(
      "Google callback validates state and signs in with mocked provider",
      async () => {
        const start = await fetch(url + "/api/google", { redirect: "manual" });
        const query = new URL(start.headers.get("location")).searchParams;
        assert.equal(query.get("code_challenge_method"), "S256");
        const cookie = start.headers.get("set-cookie").split(";")[0];
        const callback = (state) =>
          fetch(url + "/api/google/callback?code=sample&state=" + state, {
            headers: { cookie },
            redirect: "manual",
          });
        assert.equal(
          (await callback("invalid")).headers.get("location"),
          "/#oauth-error",
        );
        const ok = await callback(query.get("state"));
        assert.equal(ok.headers.get("location"), "/#dashboard");
        const headers = {
          cookie: ok.headers
            .get("set-cookie")
            .split("cc_session=")[1]
            .split(";")[0],
        };
        headers.cookie = "cc_session=" + headers.cookie;
        const { user } = await (
          await fetch(url + "/api/me", { headers })
        ).json();
        assert.equal(user.provider, "Google");
        assert.equal(user.verified, true);
      },
    );
    const owner = await member(url);
    await t.test(
      "restrict browser origins and avoid reflecting JSON payloads",
      async () => {
        const headers = {
          cookie: owner.cookie,
          origin: "https://unrelated.example.test",
        };
        const denied = await fetch(url + "/api/create", {
          method: "POST",
          headers,
        });
        assert.equal(denied.status, 403);
        assert.match(denied.headers.get("cache-control"), /no-store/);
        assert.equal(denied.headers.get("x-frame-options"), "DENY");
        const bad = await fetch(url + "/api/create", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: '{"private-marker"',
        });
        assert.equal(bad.status, 400);
        assert.doesNotMatch(await bad.text(), /private-marker/);
        const socket = io(url, {
          transports: ["websocket"],
          reconnection: false,
          extraHeaders: headers,
          auth: { key: owner.workspace.id },
        });
        try {
          await once(socket, "connect_error", {
            signal: AbortSignal.timeout(5000),
          });
          assert.equal(socket.connected, false);
        } finally {
          socket.close();
        }
      },
    );
    await t.test(
      "signed-out socket connections are rejected in both modes",
      async () => {
        for (const mode of ["collab", "interview"]) {
          const socket = io(url, {
            transports: ["websocket"],
            reconnection: false,
            auth: { mode, key: owner.workspace.id, token: "old-guest-token" },
          });
          try {
            const [error] = await once(socket, "connect_error", {
              signal: AbortSignal.timeout(5000),
            });
            assert.match(error.message, /Sign in/);
          } finally {
            socket.close();
          }
        }
      },
    );
    async function enter({ cookie }, invite) {
      const socket = io(url, {
        extraHeaders: { cookie },
        auth: { invite, key: owner.workspace.id },
        transports: ["websocket"],
      });
      clients.push(socket);
      const state = await socket.timeout(12000).emitWithAck("join");
      return {
        socket,
        state,
        send: (data) => socket.timeout(10000).emitWithAck("action", data),
      };
    }
    const a = await enter(owner),
      user = await member(url),
      b = await enter(user, a.state.links.editor),
      v = await enter(await member(url), a.state.links.viewer);
    assert.equal(v.state.role, "viewer");
    assert.ok((await enter(user, "invalid")).state.error);
    const key = a.state.files[0].key;

    await t.test(
      "separate interview rooms protect preparation, hidden tests and feedback",
      async (t) => {
        const create = await fetch(url + "/api/interviews", {
          method: "POST",
          headers: { cookie: owner.cookie },
        });
        const { id } = await create.json();
        async function join(identity, invite, roomId = id) {
          const socket = io(url, {
            extraHeaders: { cookie: identity.cookie },
            auth: { key: roomId, mode: "interview", invite },
            transports: ["websocket"],
          });
          clients.push(socket);
          const send = (op, data = {}) =>
            socket.timeout(12000).emitWithAck("exam", { op, ...data });
          return { socket, send, state: await send("join") };
        }
        assert.equal(a.state.questions, undefined);
        const host = await join(owner);
        await t.test(
          "early release waits for a candidate and starts exactly once",
          async () => {
            const { id: other } = await (
              await fetch(url + "/api/interviews", {
                method: "POST",
                headers: { cookie: owner.cookie },
              })
            ).json();
            const interviewer = await join(owner, undefined, other);
            const released = once(interviewer.socket, "state");
            await interviewer.send("release", {
              draft: { ...host.state.library[0], minutes: 1 },
            });
            const pending = (await released)[0].rounds[0];
            assert.equal(pending.deadline, 0);
            const msg = { id: pending.id };
            assert.ok((await interviewer.send("reduce", msg)).error);
            assert.equal(
              (await join(owner, undefined, other)).state.rounds[0].started,
              0,
            );
            const started = once(interviewer.socket, "state");
            const late = await join(user, interviewer.state.invite, other);
            const round = (await started)[0].rounds[0];
            assert.ok(round.started > 0);
            assert.equal(round.deadline, round.started + 60000);
            assert.equal(late.state.round.deadline, round.deadline);
            assert.equal(
              (await join(user, undefined, other)).state.round.deadline,
              round.deadline,
            );
            const closed = once(late.socket, "state");
            await interviewer.send("reduce", msg);
            const end = (await closed)[0].round;
            assert.ok(end.ended);
            assert.equal(end.deadline, end.ended);
            assert.ok((await interviewer.send("extend", msg)).error);
          },
        );
        assert.ok(host.state.library.length >= 6);
        const candidate = await join(user, host.state.invite);
        assert.deepEqual(Object.keys(candidate.state).sort(), [
          "host",
          "person",
          "serverTime",
          "waiting",
        ]);
        assert.ok(
          (await join(await member(url), host.state.invite)).state.error,
        );
        const draft = {
          title: "Twice",
          prompt: "Print twice the input.",
          minutes: 14,
          langs: ["javascript"],
          tests: [
            { input: "4", expected: "8", hidden: false },
            { input: "98371", expected: "196742", hidden: true },
          ],
        };
        assert.deepEqual(await host.send("save", { draft }), {});
        assert.ok((await candidate.send("release", { draft })).error);
        assert.ok((await candidate.send("library", { draft })).error);
        const waiting = await join(user);
        assert.equal(waiting.state.draft, undefined);
        assert.equal(waiting.state.round, undefined);
        assert.ok(!JSON.stringify(waiting.state).includes("Twice"));
        const released = once(candidate.socket, "state");
        await host.send("release", { draft });
        const [state] = await released;
        const q = state.round;
        assert.equal(q.tests.length, 1);
        assert.equal(q.title, "Twice");
        assert.ok(!JSON.stringify(state).includes("98371"));
        const action = (op, data = {}) =>
          candidate.send(op, { id: q.id, ...data });
        assert.ok((await action("extend")).error);
        assert.ok((await action("reduce")).error);
        assert.ok(q.deadline > Date.now());
        assert.ok((await action("finish")).error);
        assert.ok((await action("inspect")).error);
        assert.ok((await action("notes", { notes: "no", rating: 1 })).error);
        await action("edit", { code: "console.log(+stdin * 2)", revision: 0 });
        const progress = [];
        host.socket.on("progress", (p) => progress.push(p));
        const result = await action("submit", { revision: 1 });
        assert.equal(result.score, "2 / 2");
        assert.equal(result.results.length, 1);
        assert.ok(!JSON.stringify(result).includes("196742"));
        const details = (await join(owner)).state.rounds[0].runs[0];
        assert.equal(details.results[1].actual, "196742");
        assert.equal(progress.length, 2);
        const msg = { id: q.id };
        await host.send("notes", { ...msg, notes: "PRIVATE", rating: 4 });
        await host.send("hint", { ...msg, text: "Think again" });
        await host.send("extend", msg);
        const refreshed = (await join(user)).state;
        assert.equal(refreshed.round.deadline, q.deadline + 300000);
        const reduced = once(candidate.socket, "state");
        await host.send("reduce", msg);
        assert.equal((await reduced)[0].round.deadline, q.deadline + 240000);
        assert.equal(refreshed.round.hints[0].text, "Think again");
        assert.ok(!/PRIVATE|98371|196742/.test(JSON.stringify(refreshed)));
        await host.send("next", msg);
        assert.ok((await action("submit", { revision: 1 })).error);
        assert.equal((await join(user)).state.round, undefined);
        await host.send("release", { draft: host.state.library.at(-1) });
        await host.send("finish");
        assert.ok((await join(user)).state.finished);
        const report = (await join(owner)).state;
        assert.equal(report.rounds.length, 2);
        assert.equal(report.rounds[0].notes, "PRIVATE");
      },
    );
    const added = await a.send({ type: "add", path: "test.txt" });
    const request = {
      type: "run",
      key: added.key,
      path: "test.txt",
      lang: "javascript",
      source: "print(int(input())*2)",
      stdin: "21",
    };
    assert.ok((await a.send(request)).error);
    await a.send({ type: "rename", key: added.key, path: "example.py" });
    assert.ok((await a.send(request)).error);
    assert.equal(
      (await a.send({ ...request, path: "example.py" })).output,
      "42\n",
    );
    const read = (state) => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, Buffer.from(state.states[key], "base64"));
      return doc;
    };
    const change = (state, str) => {
      const doc = read(state),
        vector = Y.encodeStateVector(doc);
      doc.getText("code").insert(0, str);
      return { key, type: "update", delta: Y.encodeStateAsUpdate(doc, vector) };
    };
    const editA = change(a.state, "A"),
      editB = change(b.state, "B");
    assert.ok((await v.send(editA)).error);
    assert.ok(
      (await v.send({ type: "run", source: "1", lang: "javascript" })).error,
    );
    await Promise.all([a.send(editA), b.send(editB)]);
    const latest = (await enter(owner)).state;
    const text = (state) => read(state).getText("code").toString();
    assert.match(text(latest), /^(AB|BA)\/\//);
    const meta = once(a.socket, "meta");
    await a.send({ type: "save", key });
    const time = (await meta)[0].files[0].history[0].time;
    b.socket.disconnect();
    const offline = change(latest, "C");
    await a.send(change(latest, "D"));
    const rejoined = await enter(user, a.state.links.editor);
    await rejoined.send(offline);
    assert.match(text((await enter(owner)).state), /^(CD|DC)(AB|BA)/);
    await a.send({ type: "restore", key, time });
    assert.equal(text((await enter(owner)).state), text(latest));
    await t.test(
      "registration requires one-time verification and supports logout",
      async () => {
        const post = (path, data, headers = {}) =>
          fetch(url + "/api/" + path, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...headers },
            body: JSON.stringify(data),
          });
        const account = {
          name: "Tester",
          email: "test@example.test",
          password: "local-test-password",
        };
        const reg = await post("auth/register", account);
        assert.equal(reg.status, 202);
        assert.equal(reg.headers.get("set-cookie"), null);
        const rooms = (headers) => fetch(url + "/api/rooms", { headers });
        assert.equal((await rooms({ "x-guest": owner.cookie })).status, 401);
        assert.equal((await post("guest", {})).status, 401);
        const { challenge } = await reg.json();
        const code = codes.get(account.email);
        assert.equal((await post("auth/resend", { challenge })).status, 429);
        const confirm = (code) => post("auth/confirm", { challenge, code });
        assert.equal(
          (await confirm(code === "123456" ? "654321" : "123456")).status,
          400,
        );
        const result = await confirm(code);
        assert.equal(result.status, 200);
        const cookie = result.headers.get("set-cookie").split(";")[0];
        assert.equal((await confirm(code)).status, 400);
        assert.equal((await rooms({ cookie })).status, 200);
        assert.equal(
          (
            await post(
              "manage",
              { op: "delete", key: owner.workspace.id },
              { cookie: user.cookie },
            )
          ).status,
          403,
        );
        assert.equal(
          (await post("auth/login", { ...account, password: "wrong" })).status,
          401,
        );
        assert.equal((await post("logout", {}, { cookie })).status, 200);
        assert.equal((await rooms({ cookie })).status, 401);
      },
    );
  },
);

import { bank, privateCase, summarize } from "./grading.mjs";
test("catalog includes categorized questions with generated hidden tests", () => {
  assert.equal(new Set(bank.map((q) => q.id)).size, 18);
  for (const q of bank) {
    assert.ok(q.topic && ["Easy", "Medium", "Hard"].includes(q.level));
    assert.ok(q.cases.length >= 2);
    for (let i = 0; i < 3; i++) {
      const [input, expected] = privateCase(q.id, i);
      assert.ok(input && expected && !expected.includes("NaN"));
    }
  }
});
test("scores track all submissions across history truncation and exclude checks", () => {
  const attempt = (op, time, score) => ({
    op,
    time,
    results: [{ pass: score > 0 }, { pass: score > 1 }],
  });
  let stats = summarize([
    attempt("inspect", 3, 2),
    attempt("run", 2, 2),
    attempt("submit", 1, 0),
  ]);
  assert.equal(stats.best, 0);
  assert.equal(stats.firstPass, null);
  stats = summarize([attempt("submit", 4, 2)], stats);
  for (let i = 5; i < 30; i++)
    stats = summarize([attempt("submit", i, 1)], stats);
  assert.deepEqual(stats, {
    submissions: 27,
    checks: 1,
    runs: 1,
    best: 2,
    latest: 1,
    firstPass: 4,
  });
});

import { pack, unpack, reviewProject } from "./projects.mjs";
test("ZIP keeps Unicode text, paths and empty directories while excluding private files", async () => {
  const project = {
    files: [
      { path: "src/file.txt", text: "hello\n\u03bb" },
      { path: ".env.local", text: "example" },
      { path: "vendor/credentials.json", text: "{}" },
    ],
    folders: ["empty"],
  };
  const zipped = await pack(project);
  assert.equal(zipped.skipped.length, 2);
  const result = await unpack(zipped.data);
  assert.deepEqual(result.files, [project.files[0]]);
  assert.deepEqual(result.folders, ["empty"]);
  await assert.rejects(unpack(Buffer.from("invalid")), /Invalid ZIP/);
});
test("GitHub review detects stale edits and pushes only selected files to a fresh branch", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.startsWith("https://api.github.com/repos/example/demo"));
    const path = url.slice("https://api.github.com/repos/example/demo".length);
    const body = options.body && JSON.parse(options.body);
    if (body) calls.push({ path, body });
    return Response.json(
      {
        "": { default_branch: "main", private: true },
        "/commits/main": { sha: "parent", commit: { tree: { sha: "tree" } } },
        "/git/trees/tree?recursive=1": {
          tree: [
            { path: "main.py", type: "blob", mode: "100755", sha: "old" },
            { path: "remote.txt", type: "blob", mode: "100644", sha: "remote" },
          ],
        },
        "/git/trees": { sha: "next-tree" },
        "/git/commits": { sha: "new-commit" },
        "/git/refs": {},
      }[path],
    );
  });
  const params = {
    repo: "example/demo",
    githubToken: "mock-token-example",
    paths: ["main.py"],
    message: "Change",
  };
  const project = {
    files: [
      { path: "main.py", text: "print(1)" },
      { path: ".env", text: "private" },
      { path: "notes.txt", text: "local" },
    ],
  };
  const review = await reviewProject(project, params);
  assert.deepEqual(
    review.files.map((f) => f.change),
    ["Modified", "Added"],
  );
  assert.deepEqual(review.skipped, [".env"]);
  const push = () =>
    reviewProject(project, { ...params, revision: review.revision }, true);
  project.files[0].text = "updated";
  await assert.rejects(push(), /changed/);
  assert.equal(calls.length, 0);
  project.files[0].text = "print(1)";
  const branch = await push();
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0].body, {
    base_tree: "tree",
    tree: [
      { path: "main.py", type: "blob", mode: "100755", content: "print(1)" },
    ],
  });
  assert.deepEqual(calls[1].body.parents, ["parent"]);
  assert.match(branch.name, /^codecollab\//);
  assert.deepEqual(calls[2].body, {
    ref: "refs/heads/" + branch.name,
    sha: "new-commit",
  });
});
