import { allow, claim, cached, invalidate } from "./shared.mjs";
import { randomUUID as uuid } from "node:crypto";
import { db, clean, valid } from "./database.mjs";
import { bank, starters, privateCase, summarize } from "./grading.mjs";
import { run } from "./runner.mjs";
import { languages } from "./languages.mjs";

const check = (ok, msg = "Action unavailable.") => {
  if (!ok) throw Error(msg);
};
const live = (q) => q && !q.ended && q.deadline > Date.now();
const current = (r) => r.rounds.at(-1);
// Keep the candidate payload independent of stored case metadata.
function visibleCases(cases, includeResults = false) {
  return cases
    .filter((t) => t.hidden === false)
    .map(({ input, expected, actual, error, pass }) => ({
      input,
      expected,
      hidden: false,
      ...(includeResults ? { actual, error, pass } : {}),
    }));
}
function startRound(q) {
  if (!q || q.started || q.ended) return false;
  q.started = Date.now();
  q.deadline = q.started + q.minutes * 60000;
  return true;
}
const makeLibrary = () =>
  bank.map((q) => ({
    title: q.title,
    level: q.level,
    topic: q.topic,
    prompt: q.prompt,
    minutes: 30,
    langs:
      q.topic === "SQL"
        ? ["sql"]
        : ["javascript", "python", "typescript", "cpp", "c", "ruby"],
    tests: Array.from({ length: 5 }, (_, i) => {
      const [input, expected] = i < 2 ? q.cases[i] : privateCase(q.id, i - 2);
      return { input, expected, hidden: i >= 2 };
    }),
  }));
function validate(d, release) {
  const title = clean(d.title, 100),
    prompt = clean(d.prompt, 8000);
  const langs = languages
    .map((l) => l.id)
    .filter((l) => d.langs?.includes(l) && l !== "java");
  check(
    Number.isInteger(d.minutes) && d.minutes >= 1 && d.minutes <= 180,
    "Use 1–180 minutes.",
  );
  check(
    langs.length && (!langs.includes("sql") || langs.length === 1),
    "Select at least one language. SQLite requires a separate question.",
  );
  check(Array.isArray(d.tests) && d.tests.length <= 12, "Use up to 12 cases.");
  const tests = d.tests.map((t) => {
    check(
      typeof t.input === "string" &&
        typeof t.expected === "string" &&
        t.input.length <= 2000 &&
        t.expected.length <= 2000,
      "Use up to 2,000 characters per test field.",
    );
    if (release && langs[0] === "sql")
      check(
        /^-?\d+(\s+-?\d+)*$/.test(t.input.trim()),
        "Enter space-separated integer scores.",
      );
    return { input: t.input, expected: t.expected, hidden: t.hidden === true };
  });
  if (release)
    check(
      title && prompt && tests.some((t) => !t.hidden),
      "Enter a title, a description and at least one visible case.",
    );
  return {
    title,
    prompt,
    langs,
    tests,
    minutes: d.minutes,
    level: ["Easy", "Medium", "Hard"].includes(d.level) ? d.level : "Unrated",
    topic: clean(d.topic, 32) || "General",
  };
}
export function interviewRoutes(app) {
  app.post("/api/interviews", async (req, res) => {
    const id = uuid();
    await db.interviewRoom.create({
      data: {
        id,
        host: req.uid,
        body: {
          invite: uuid(),
          hostName: req.auth.user.name,
          created: Date.now(),
          rounds: [],
          draft: makeLibrary()[0],
        },
      },
    });
    res.json({ id });
  });
  app.get("/api/interviews", async (req, res) => {
    const rows = await db.interviewRoom.findMany({
      where: { OR: [{ host: req.uid }, { candidate: req.uid }] },
      orderBy: { updated: "desc" },
    });
    res.json(
      rows.map(({ id, host, body: r }) => ({
        id,
        host: host === req.uid,
        created: r.created,
        person: host === req.uid ? r.candidateName : r.hostName,
        status: r.finished
          ? "Completed"
          : r.preparing || !current(r)?.started
            ? "Waiting"
            : live(current(r))
              ? "Live"
              : "Round ended",
        title:
          host === req.uid
            ? r.draft?.title || current(r)?.title
            : current(r)?.title,
      })),
    );
  });
}
async function change(id, fn) {
  return db.$transaction(async (t) => {
    const [row] =
      await t.$queryRaw`SELECT * FROM "InterviewRoom" WHERE id=${id} FOR UPDATE`;
    check(row, "Interview not found.");
    const value = await fn(row.body, row);
    await t.interviewRoom.update({
      where: { id },
      data: { candidate: row.candidate, body: row.body },
    });
    return value;
  });
}
function state(r, host) {
  const q = current(r);
  const common = {
    serverTime: Date.now(),
    host,
    person: host ? r.candidateName : r.hostName,
    finished: r.finished,
    waiting: !!r.preparing || !q,
  };
  if (host)
    return {
      ...common,
      invite: r.invite,
      draft: r.draft,
      rounds: r.rounds.map((q) => ({
        ...q,
        stats: q.stats || summarize(q.runs),
      })),
    };
  if (r.finished || common.waiting) return common;
  // Explicitly allow only released fields. Do not serialize drafts, hidden cases or notes.
  const {
    title,
    prompt,
    langs,
    deadline,
    id,
    ended,
    lang,
    code,
    revision,
    hints,
  } = q;
  return {
    ...common,
    round: {
      title,
      prompt,
      langs,
      deadline,
      id,
      ended,
      lang,
      code,
      revision,
      hints,
      tests: visibleCases(q.tests),
      submissions: q.runs
        .filter((x) => x.op === "submit")
        .map((x) => ({
          time: x.time,
          passed: x.results.filter((t) => t.pass).length,
          total: x.results.length,
        })),
    },
  };
}

export function interviewSocket(io, s, user) {
  const { key, invite } = s.handshake.auth;
  const uid = user.id;
  const group = "exam:" + key,
    channel = (host) => group + (host ? ":host" : ":candidate");
  let host,
    joined = false;
  const push = (r) => {
    for (const h of [true, false]) io.to(channel(h)).emit("state", state(r, h));
  };
  const presence = async () => {
    const peers = await io.in(group).fetchSockets();
    io.to(group).emit(
      "peers",
      peers.map((x) => x.data),
    );
  };
  s.on("disconnect", () => {
    if (joined) presence();
  });
  s.on("cursor", (p) => {
    if (
      joined &&
      !host &&
      typeof p?.key === "string" &&
      p.key.length <= 64 &&
      Number.isInteger(p?.line) &&
      Number.isInteger(p?.col)
    )
      s.to(channel(true)).emit("cursor", {
        id: s.id,
        key: p.key,
        line: p.line,
        col: p.col,
      });
  });
  async function join() {
    check(valid(key) && !joined, "Invalid interview.");
    const info = await change(key, (r, row) => {
      const owner = row.host === uid;
      if (owner && invite)
        throw Error(
          "This is your own invitation. Share it with a candidate in another browser profile.",
        );
      if (!owner && row.candidate !== uid) {
        check(
          !row.candidate && !r.finished && valid(invite) && invite === r.invite,
          "This invitation is invalid or already in use.",
        );
        row.candidate = uid;
        r.candidateName = user.name;
      }
      return owner;
    });
    host = info;
    s.data = {
      id: s.id,
      name: user.name,
      color: user.color,
      role: host ? "interviewer" : "candidate",
    };
    await s.join([group, channel(host)]);
    joined = true;
    // Join the candidate channel before checking for a pending release.
    // The same row lock serializes this check with releases and other tabs.
    let started = false;
    const room = host
      ? (await db.interviewRoom.findUnique({ where: { id: key } })).body
      : await change(key, (r) => {
          started = !r.finished && !r.preparing && startRound(current(r));
          return r;
        });
    if (started) push(room);
    const data = state(room, host);
    if (host) {
      const saved = await cached("problems:" + uid, 60, () =>
        db.savedProblem.findMany({ where: { host: uid } }),
      );
      data.library = [
        ...makeLibrary(),
        ...saved.map((t) => ({ ...t.body, saved: true })),
      ];
    } else io.to(channel(true)).emit("candidate", user.name);
    await presence();
    return data;
  }
  async function grade(p) {
    const release = await claim("grading:" + key);
    check(release, "Tests are already running.");
    try {
      const row = await db.interviewRoom.findFirst({
        where: { id: key, ...(host ? { host: uid } : { candidate: uid }) },
      });
      check(row, "Interview access changed.");
      const r = row.body;
      const q = current(r);
      check(
        !r.finished && !r.preparing && q?.id === p.id && live(q),
        "The round is closed.",
      );
      check(host ? p.op === "inspect" : p.op !== "inspect", "Wrong role.");
      check(
        host || p.revision === q.revision,
        "Wait for the solution to sync.",
      );
      const op = p.op;
      const tests =
        op === "custom"
          ? [
              {
                input: String(p.input || "").slice(0, 2000),
                expected: "",
                hidden: false,
              },
            ]
          : q.tests;
      check(
        await allow("cases:" + uid, 120, 60, tests.length),
        "Grading limit reached. Try again shortly.",
      );
      const attempt = {
        id: uuid(),
        op,
        lang: q.lang,
        time: Date.now(),
        code: q.code,
        results: [],
      };
      for (const t of tests) {
        const input = t.input.trim();
        let code = q.code;
        if (q.lang === "sql") {
          check(/^-?\d+(\s+-?\d+)*$/.test(input), "Enter integer scores.");
          code =
            "CREATE TABLE scores(points INTEGER NOT NULL); INSERT INTO scores VALUES " +
            input
              .split(/\s+/)
              .map((v) => "(" + v + ")")
              .join(",") +
            ";\n" +
            code;
        }
        const out = await run(
          q.lang,
          code,
          q.lang === "sql"
            ? ""
            : t.input + (t.input.endsWith("\n") ? "" : "\n"),
          uid,
        );
        if (out.error?.startsWith("Runner ")) throw Error(out.error);
        const actual = (out.output || "").trim();
        const result = {
          ...t,
          actual: actual.slice(0, 2500),
          error: (out.error || "").slice(0, 500),
          pass: !out.error && actual === t.expected.trim(),
        };
        attempt.results.push(result);
        io.to(channel(true)).emit("progress", { round: q.id, attempt });
        if (
          out.error?.includes("timed out") ||
          Date.now() - attempt.time > 55000
        )
          break;
      }
      while (attempt.results.length < tests.length)
        attempt.results.push({
          ...tests[attempt.results.length],
          pass: false,
          error: "Skipped after timeout",
          actual: "",
        });
      const updated = await change(key, (r) => {
        const saved = r.rounds.find((x) => x.id === q.id);
        saved.stats = summarize(
          [attempt],
          saved.stats || summarize(saved.runs),
        );
        saved.runs = [attempt, ...saved.runs].slice(0, 20);
        return r;
      });
      io.to(channel(true)).emit("state", state(updated, true));
      if (op === "submit")
        io.to(channel(false)).emit("state", state(updated, false));
      return {
        results: visibleCases(attempt.results, true),
        score:
          op === "submit"
            ? attempt.results.filter((t) => t.pass).length +
              " / " +
              tests.length
            : null,
      };
    } finally {
      await release();
    }
  }
  async function command(p) {
    check(typeof p?.op === "string", "Invalid interview action.");
    if (p.op === "join") return join();
    check(joined, "Join the room first.");
    if (["run", "custom", "submit", "inspect"].includes(p.op)) return grade(p);
    if (p.op === "library") {
      check(host);
      check(
        await allow("library:" + uid, 20),
        "Too many saved problems. Please wait a minute.",
      );
      const body = validate(p.draft, true);
      await db.savedProblem.create({ data: { id: uuid(), host: uid, body } });
      await invalidate("problems:" + uid);
      return { body: { ...body, saved: true } };
    }
    const result = await change(key, async (r, row) => {
      check(
        (host ? row.host : row.candidate) === uid,
        "Interview access changed.",
      );
      const q = current(r);
      if (p.op === "edit" || p.op === "language") {
        check(
          !host && !r.finished && !r.preparing && q?.id === p.id && live(q),
          "Editing is closed.",
        );
        check(
          q.revision === p.revision,
          "Code changed in another tab. Refresh before editing.",
        );
        if (p.op === "language") {
          check(q.langs.includes(p.lang));
          q.buffers[q.lang] = q.code;
          q.lang = p.lang;
          q.code = q.buffers[q.lang] ?? starters[q.lang];
        } else {
          check(
            typeof p.code === "string" && p.code.length <= 62000,
            "Solution exceeds 62,000 characters.",
          );
          q.code = p.code;
        }
        q.revision++;
        return r;
      }
      check(host && r.hostName, "Interviewer access required.");
      if (p.op === "notes") {
        const target = r.rounds.find((x) => x.id === p.id);
        check(
          target &&
            Number.isInteger(p.rating) &&
            p.rating >= 0 &&
            p.rating <= 5,
        );
        target.notes = clean(p.notes, 4000);
        target.rating = p.rating;
        return r;
      }
      check(!r.finished, "Interview completed.");
      if (p.op === "save" || p.op === "release") {
        check(!q || r.preparing, "This question was already released.");
        const draft = validate(p.draft, p.op === "release");
        r.draft = draft;
        if (p.op === "release") {
          const lang = draft.langs[0];
          r.rounds.push({
            ...draft,
            id: uuid(),
            started: 0,
            deadline: 0,
            code: starters[lang],
            lang,
            revision: 0,
            buffers: {},
            hints: [],
            runs: [],
            notes: "",
            rating: 0,
          });
          r.preparing = false;
          r.draft = null;
          if ((await io.in(channel(false)).fetchSockets()).length)
            startRound(current(r));
        }
      } else if (p.op === "finish") {
        check(q, "Release a question first.");
        r.finished = Date.now();
        if (!q.ended) q.ended = Math.min(q.deadline, r.finished);
        r.preparing = false;
        r.draft = null;
      } else {
        check(q && q.id === p.id && !r.preparing);
        if (p.op === "next") {
          check(r.rounds.length < 12, "Maximum of 12 rounds reached.");
          q.ended = q.ended || Math.min(Date.now(), q.deadline);
          r.preparing = true;
          r.draft = makeLibrary()[0];
        } else {
          check(live(q), "Round closed.");
          if (p.op === "extend") q.deadline += 300000;
          else if (p.op === "reduce") {
            const now = Date.now();
            q.deadline = Math.max(now, q.deadline - 60000);
            if (q.deadline === now) q.ended = now;
          } else if (p.op === "end") q.ended = Date.now();
          else if (p.op === "hint") {
            const text = clean(p.text, 600);
            check(
              text && q.hints.length < 100,
              "Enter a hint (up to 100 per round).",
            );
            q.hints.push({ text, time: Date.now() });
          } else throw Error("Unknown operation.");
        }
      }
      return r;
    });
    if (p.op === "edit") {
      const { id, code, revision } = current(result);
      s.to(group).emit("code", { id, code, revision });
      return { revision };
    }
    if (p.op === "save" || p.op === "notes")
      io.to(channel(true)).emit("state", state(result, true));
    else push(result);
    return {};
  }
  s.on("exam", async (p, ack) => {
    if (typeof ack !== "function") return;
    try {
      ack(await command(p));
    } catch (e) {
      ack({ error: e.code ? "Could not complete the request." : e.message });
    }
  });
}
