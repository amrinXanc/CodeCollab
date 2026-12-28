import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import * as Y from "yjs";
import { Editor } from "./Editor";
import { ResizeHandle } from "./ResizeHandle";
import { languages } from "./languages.mjs";
import { api, navigate } from "./Portal";
import {
  CodeXml,
  ArrowLeft,
  ArrowRight,
  FileCode,
  Users,
  ClipboardList,
  Clock,
  Send,
  Check,
  Play,
  Plus,
  Eye,
  EyeOff,
  Lightbulb,
  LockKeyhole,
  Trash2,
  Link2,
  BookOpen,
  Copy,
  Flag,
  ChevronRight,
  Timer,
  Search,
  LoaderCircle,
} from "lucide-react";
import "./interview.css";

type Case = {
  input: string;
  expected: string;
  hidden: boolean;
  pass?: boolean;
  error?: string;
  actual?: string;
};
type Problem = {
  level?: string;
  topic?: string;
  saved?: boolean;
  title: string;
  prompt: string;
  langs: string[];
  minutes: number;
  tests: Case[];
};
type Run = {
  id: string;
  time: number;
  op: string;
  lang: string;
  code: string;
  results: Case[];
};
type Round = Problem & {
  id: string;
  started: number;
  deadline: number;
  ended?: number;
  lang: string;
  revision: number;
  code: string;
  runs: Run[];
  stats: {
    runs: number;
    checks: number;
    submissions: number;
    best: number | null;
    latest: number | null;
    firstPass: number | null;
  };
  notes: string;
  rating: number;
  hints: { text: string; time: number }[];
  submissions: { time: number; passed: number; total: number }[];
};
type Session = {
  host: boolean;
  person: string;
  invite: string;
  finished: number;
  waiting: boolean;
  serverTime: number;
  rounds: Round[];
  round?: Round;
  draft: Problem;
};
type Cmd = (op: string, params?: object) => Promise<any>;
const label = (id: string) => languages.find((x) => x.id === id)?.label;
const clock = (n: number) =>
  new Date(n).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const duration = (s: number) =>
  String(Math.floor(s / 60)).padStart(2, "0") +
  ":" +
  String(s % 60).padStart(2, "0");
const empty = (): Problem => ({
  title: "",
  prompt: "",
  minutes: 30,
  langs: ["javascript", "python"],
  tests: [
    { input: "", expected: "", hidden: false },
    { input: "", expected: "", hidden: true },
  ],
});
const support = languages.filter((l) => l.id !== "java");
type Listing = {
  id: string;
  host: boolean;
  title: string;
  status: string;
  created: number;
  person: string;
};
export function InterviewDashboard() {
  const [rows, set] = useState<Listing[]>([]),
    [loading, setLoading] = useState(true),
    [filter, setFilter] = useState("All"),
    [search, setSearch] = useState(""),
    [err, error] = useState(""),
    [link, paste] = useState(""),
    [joining, join] = useState(false),
    [busy, wait] = useState(false);
  useEffect(() => {
    api("interviews")
      .then(set)
      .catch((e) => error(e.message))
      .finally(() => setLoading(false));
  }, []);
  async function create() {
    wait(true);
    try {
      navigate("interview/" + (await api("interviews", {})).id);
    } catch (e: any) {
      error(e.message);
      wait(false);
    }
  }
  const matches = rows.filter(
    (row) =>
      (filter === "All" ||
        (filter === "Completed") === (row.status === "Completed")) &&
      [
        row.title || "Interview room",
        row.person || "",
        row.host ? "Interviewer" : "Candidate",
      ].some((v) => v.toLowerCase().includes(search.trim().toLowerCase())),
  );
  return (
    <div className="hub">
      <div className="dashHeading">
        <div>
          <h1>Interviews</h1>
          <p>
            Prepare privately, then release each question when you’re ready.
          </p>
        </div>
        <div className="actions">
          <button className="invite" onClick={() => join(!joining)}>
            <Link2 />
            Join interview
          </button>
          <button disabled={busy} className="green" onClick={create}>
            <Plus />
            New interview
          </button>
        </div>
      </div>
      {joining && (
        <form
          className="joinExam"
          onSubmit={(e) => {
            e.preventDefault();
            const token = link.trim().split("#").pop()!;
            if (!/^interview\/[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(token))
              return error("Enter the candidate invitation link.");
            navigate(token);
          }}
        >
          <input
            placeholder="Paste candidate link"
            value={link}
            onChange={(e) => paste(e.target.value)}
          />
          <button className="green">Join</button>
        </form>
      )}
      {err && <p className="bad">{err}</p>}
      {loading ? (
        <div className="listLoading" role="status">
          <LoaderCircle className="animate-spin" />
          Loading interviews…
        </div>
      ) : !rows.length ? (
        err ? null : (
          <div className="introExam">
            <div className="tile">
              <ClipboardList />
            </div>
            <h2>Your first interview</h2>
            <p>
              Pick a problem or write your own. Invite one candidate and watch
              their solution develop in real time.
            </p>
            <button className="green" disabled={busy} onClick={create}>
              Prepare a question <ArrowRight />
            </button>
          </div>
        )
      ) : (
        <>
          <div className="filters">
            {["All", "Ongoing", "Completed"].map((label) => (
              <button
                key={label}
                aria-pressed={filter === label}
                className={filter === label ? "activeFilter" : ""}
                onClick={() => setFilter(label)}
              >
                {label}
              </button>
            ))}
            <label className="search">
              <Search />
              <input
                type="search"
                placeholder="Search interviews"
                aria-label="Search interviews"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          {!matches.length ? (
            <div className="empty">
              <h2>No matching interviews</h2>
              <button
                onClick={() => {
                  setSearch("");
                  setFilter("All");
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="examList">
              {matches.map((x) => (
                <button
                  key={x.id}
                  onClick={() => navigate("interview/" + x.id)}
                >
                  <div className="tile">
                    {x.host ? <ClipboardList /> : <FileCode />}
                  </div>
                  <div>
                    <b>{x.title || "Interview room"}</b>
                    <small>
                      {x.host ? "Interviewer" : "Candidate"} ·{" "}
                      {x.person || "Awaiting candidate"} ·{" "}
                      {new Date(x.created).toLocaleDateString()}
                    </small>
                  </div>
                  <span
                    data-status={x.status}
                    className={x.status === "Live" ? "mint" : ""}
                  >
                    {x.status}
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
function Prompt({ q }: { q: Problem }) {
  return (
    <div className="examPrompt">
      <h2>{q.title || "Untitled problem"}</h2>
      <p>{q.prompt || "Add your problem description."}</p>
      {q.tests
        .filter((x) => !x.hidden)
        .map((t, i) => (
          <div className="caseBox" key={i}>
            <b>Example {i + 1}</b>
            <small>{q.langs[0] === "sql" ? "Scores" : "Input"}</small>
            <pre>{t.input || "—"}</pre>
            <small>Expected output</small>
            <pre>{t.expected || "—"}</pre>
          </div>
        ))}
    </div>
  );
}
function Builder({
  draft,
  library,
  cmd,
  saveProblem,
}: {
  draft: Problem;
  library: Problem[];
  cmd: Cmd;
  saveProblem: (p: Problem) => void;
}) {
  const [q, edit] = useState(draft),
    [index, choose] = useState(-2),
    [query, search] = useState(""),
    [level, limit] = useState(""),
    [topic, filter] = useState(""),
    [savedOnly, mine] = useState(false),
    [preview, show] = useState(false),
    [status, message] = useState(""),
    [busy, wait] = useState(false);
  const topics = Array.from(
    new Set(library.map((p) => p.topic || "General")),
  ).sort();
  const matches = library
    .map((item, i) => ({ item, i }))
    .filter(
      ({ item }) =>
        (!level || (item.level || "Unrated") === level) &&
        (!topic || (item.topic || "General") === topic) &&
        (!savedOnly || item.saved) &&
        [item.title, item.topic, item.prompt]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    );
  function patch(data: Partial<Problem>) {
    edit({ ...q, ...data });
    message("Unsaved changes");
  }
  function change(i: number, fields: Partial<Case>) {
    patch({
      tests: q.tests.map((t, j) => (i === j ? { ...t, ...fields } : t)),
    });
  }
  function select(i: number) {
    if (status === "Unsaved changes" && !confirm("Replace unsaved changes?"))
      return;
    edit(i < 0 ? empty() : library[i]);
    choose(i);
    message("Unsaved changes");
    show(false);
  }
  async function send(op: string) {
    if (
      op === "release" &&
      !confirm(
        "Release this question? The timer starts when the candidate is in the room.",
      )
    )
      return;
    wait(true);
    try {
      const r = await cmd(op, { draft: q });
      if (op === "library") saveProblem(r.body);
      message(
        op === "save"
          ? "Draft saved"
          : op === "library"
            ? "Saved to library"
            : "Released",
      );
    } catch (e: any) {
      message(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="buildWrap">
      <div className="buildTitle">
        <div>
          <div className="overline">
            <LockKeyhole />
            INTERVIEWER ONLY
          </div>
          <h1>Prepare question</h1>
        </div>
        <button className="invite" onClick={() => show(!preview)}>
          {preview ? <ArrowLeft /> : <Eye />}
          {preview ? "Edit question" : "Candidate preview"}
        </button>
      </div>
      <div className="buildGrid">
        <aside>
          <h3>
            <BookOpen />
            Problem library
          </h3>
          <button
            className={"custom " + (index === -1 ? "picked" : "")}
            onClick={() => select(-1)}
          >
            <Plus />
            Custom problem
          </button>
          <div className="catalogFilters">
            <input
              type="search"
              aria-label="Search questions"
              placeholder="Search questions"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Filter difficulty"
              value={level}
              onChange={(e) => limit(e.target.value)}
            >
              <option value="">All difficulties</option>
              {["Easy", "Medium", "Hard", "Unrated"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select
              aria-label="Filter topic"
              value={topic}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All topics</option>
              {topics.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <div>
              <button aria-pressed={savedOnly} onClick={() => mine(!savedOnly)}>
                My saved
              </button>
              <span>{matches.length} found</span>
            </div>
          </div>
          <div className="catalogList">
            {!matches.length && (
              <p>
                No matching questions.{" "}
                <button
                  className="mint"
                  onClick={() => {
                    limit("");
                    filter("");
                    search("");
                    mine(false);
                  }}
                >
                  Clear filters
                </button>
              </p>
            )}
            {matches.map(({ item, i }) => (
              <button
                className={index === i ? "picked" : ""}
                key={i}
                onClick={() => select(i)}
              >
                <span>
                  <span>{item.title}</span>
                  <small>
                    <b data-level={item.level}>{item.level || "Unrated"}</b> ·{" "}
                    {item.topic || "General"}
                    {item.saved ? " · Saved" : ""}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </aside>
        <section className="composeQuestion">
          {preview ? (
            <Prompt q={q} />
          ) : (
            <>
              <label>
                Question title
                <input
                  maxLength={100}
                  value={q.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  placeholder="Give the problem a title"
                />
              </label>
              <div className="questionTags">
                <label>
                  Difficulty
                  <select
                    value={q.level || "Unrated"}
                    onChange={(e) => patch({ level: e.target.value })}
                  >
                    {["Unrated", "Easy", "Medium", "Hard"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Topic
                  <input
                    maxLength={32}
                    placeholder="General"
                    list="topics"
                    value={q.topic ?? ""}
                    onChange={(e) => patch({ topic: e.target.value })}
                  />
                  <datalist id="topics">
                    {topics.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </datalist>
                </label>
              </div>
              <label>
                Problem description
                <textarea
                  maxLength={8000}
                  rows={5}
                  placeholder="Describe the task, constraints and expected format…"
                  value={q.prompt}
                  onChange={(e) => patch({ prompt: e.target.value })}
                />
              </label>
              <div className="splitTitle">
                <h3>Test cases</h3>
                <button
                  className="mint"
                  disabled={q.tests.length >= 12}
                  onClick={() =>
                    patch({
                      tests: [
                        ...q.tests,
                        { input: "", expected: "", hidden: true },
                      ],
                    })
                  }
                >
                  <Plus />
                  Add case
                </button>
              </div>
              {q.langs[0] === "sql" && (
                <p>
                  Each input supplies space-separated integers for
                  scores(points).
                </p>
              )}
              {q.tests.map((t, i) => (
                <div className="editCase" key={i}>
                  <div className="splitTitle">
                    <b>Case {i + 1}</b>
                    <button
                      className={t.hidden ? "gold" : "mint"}
                      onClick={() => change(i, { hidden: !t.hidden })}
                    >
                      {t.hidden ? <EyeOff /> : <Eye />}
                      {t.hidden ? "Hidden" : "Visible"}
                    </button>
                    <button
                      title="Remove case"
                      onClick={() =>
                        patch({ tests: q.tests.filter((_, j) => j !== i) })
                      }
                    >
                      <Trash2 />
                    </button>
                  </div>
                  <div className="ioPair">
                    <label>
                      Input
                      <textarea
                        maxLength={2000}
                        rows={2}
                        value={t.input}
                        onChange={(e) => change(i, { input: e.target.value })}
                      />
                    </label>
                    <label>
                      Expected output
                      <textarea
                        maxLength={2000}
                        rows={2}
                        value={t.expected}
                        onChange={(e) =>
                          change(i, { expected: e.target.value })
                        }
                      />
                    </label>
                  </div>
                </div>
              ))}
            </>
          )}
        </section>
        <section className="release">
          <h3>
            <Timer />
            Round settings
          </h3>
          <label>
            Duration in minutes
            <input
              type="number"
              min="1"
              max="180"
              disabled={preview}
              value={q.minutes || ""}
              onChange={(e) => patch({ minutes: +e.target.value })}
            />
          </label>
          <h4>Allowed languages</h4>
          <div className="pills">
            {support.map((l) => (
              <button
                key={l.id}
                disabled={preview}
                className={q.langs.includes(l.id) ? "picked" : ""}
                onClick={() =>
                  patch({
                    langs:
                      l.id === "sql"
                        ? ["sql"]
                        : q.langs.includes(l.id)
                          ? q.langs.filter((x) => x !== l.id)
                          : [...q.langs.filter((x) => x !== "sql"), l.id],
                  })
                }
              >
                {q.langs.includes(l.id) && <Check />}
                {l.label}
              </button>
            ))}
          </div>
          <p>
            {q.tests.filter((x) => !x.hidden).length} visible ·{" "}
            {q.tests.filter((x) => x.hidden).length} hidden
          </p>
          <button
            className="invite"
            disabled={busy}
            onClick={() => send("save")}
          >
            Save draft
          </button>
          <button
            className="invite"
            disabled={busy}
            onClick={() => send("library")}
          >
            Save to library
          </button>
          <button
            className="green"
            disabled={busy}
            onClick={() => send("release")}
          >
            Release to candidate <ArrowRight />
          </button>
          <p role="status">
            {status ||
              "The timer starts once the question is released and the candidate is in the room."}
          </p>
        </section>
      </div>
    </div>
  );
}
function Results({ rows, custom = false }: { rows: Case[]; custom?: boolean }) {
  return (
    <>
      {rows.map((t, i) => (
        <div className="caseBox" key={i}>
          <div className="splitTitle">
            <b className={t.hidden ? "gold" : ""}>
              {t.hidden ? "Hidden" : "Visible"} case {i + 1}
            </b>
            {!custom && (
              <strong className={t.pass ? "mint" : "bad"}>
                {t.pass ? "Passed" : "Failed"}
              </strong>
            )}
          </div>
          <small>Input</small>
          <pre>{t.input || "—"}</pre>
          {!custom && (
            <>
              <small>Expected</small>
              <pre>{t.expected || "—"}</pre>
            </>
          )}
          <small>Actual output</small>
          <pre>
            {t.actual || "—"}
            {t.error && "\n" + t.error}
          </pre>
        </div>
      ))}
    </>
  );
}
function Notes({ q, cmd }: { q: Round; cmd: Cmd }) {
  const [notes, type] = useState(q.notes),
    [rating, rate] = useState(q.rating),
    [msg, set] = useState("");
  return (
    <div className="examNotes">
      <h3>
        <LockKeyhole />
        Private feedback
      </h3>
      <label>
        Rating
        <select
          value={rating}
          onChange={(e) => {
            rate(+e.target.value);
            set("");
          }}
        >
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <option value={n} key={n}>
              {n ? n + " / 5" : "Unrated"}
            </option>
          ))}
        </select>
      </label>
      <textarea
        aria-label="Private notes"
        rows={7}
        maxLength={4000}
        placeholder="Approach, communication and edge cases…"
        value={notes}
        onChange={(e) => {
          type(e.target.value);
          set("");
        }}
      />
      <button
        className="invite"
        onClick={async () => {
          try {
            await cmd("notes", { id: q.id, rating, notes });
            set("Saved");
          } catch (e: any) {
            set(e.message);
          }
        }}
      >
        Save notes
      </button>{" "}
      {msg}
    </div>
  );
}
function RunLog({ q, progress }: { q: Round; progress?: Run }) {
  const runs =
    progress && !q.runs.some((x) => x.id === progress.id)
      ? [progress, ...q.runs]
      : q.runs;
  return (
    <>
      {!runs.length && (
        <p>
          When code runs, each visible and hidden result will appear here. You
          can also run all cases independently.
        </p>
      )}
      {runs.map((r, i) => (
        <details key={r.id} open={i === 0}>
          <summary>
            {r.op === "inspect"
              ? "Interviewer check"
              : r.op === "submit"
                ? "Submission"
                : r.op === "custom"
                  ? "Custom input"
                  : "Candidate run"}{" "}
            · {clock(r.time)}
            <small>
              {label(r.lang)}{" "}
              {r.op !== "custom" &&
                " · " +
                  r.results.filter((x) => x.pass).length +
                  "/" +
                  q.tests.length +
                  " passed"}
            </small>
          </summary>
          <details>
            <summary>Code snapshot</summary>
            <pre>{r.code}</pre>
          </details>
          <Results rows={r.results} custom={r.op === "custom"} />
        </details>
      ))}
    </>
  );
}
const countLabel = (n: number, noun: string) =>
  n + " " + noun + (n === 1 ? "" : "s");
function Report({ data, cmd }: { data: Session; cmd: Cmd }) {
  if (!data.host)
    return (
      <div className="waiting">
        <div className="tile">
          <Check />
        </div>
        <h1>Interview complete</h1>
        <p>
          Your interviewer has ended the session. You can close this window.
        </p>
      </div>
    );
  const rated = data.rounds.filter((q) => q.rating > 0);
  const solved = data.rounds.filter(
    (q) => q.stats.best === q.tests.length,
  ).length;
  const elapsed = (q: Round) =>
    Math.max(0, Math.ceil(((q.ended || q.deadline) - q.started) / 1000));
  const total = (fn: (q: Round) => number) =>
    data.rounds.reduce((n, q) => n + fn(q), 0);
  const metrics = [
    ["Questions solved", solved + " / " + data.rounds.length],
    ["Time in rounds", duration(total(elapsed))],
    ["Submissions", total((q) => q.stats.submissions)],
    ["Hints sent", total((q) => q.hints.length)],
    [
      "Mean rating",
      rated.length
        ? (total((q) => q.rating) / rated.length).toFixed(1) + " / 5"
        : "Unrated",
    ],
  ];
  return (
    <div className="buildWrap">
      <div className="overline">
        <LockKeyhole />
        INTERVIEWER ONLY
      </div>
      <h1>Interview report</h1>
      <p>
        {data.person || "No candidate"} ·{" "}
        {countLabel(data.rounds.length, "question")} ·{" "}
        {new Date(data.finished).toLocaleString()}
      </p>
      <div className="reportMetrics">
        {metrics.map(([name, value]) => (
          <div key={name}>
            <span>{name}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p>
        A question counts as solved when one submission passes every test.
        Ratings exclude unrated questions.
      </p>
      {data.rounds.map((q, i) => (
        <div className="reportGrid" key={q.id}>
          <div>
            <h2>
              {i + 1}. {q.title}
            </h2>
            <p>
              {q.level || "Unrated"} · {q.topic || "General"} ·{" "}
              {q.started
                ? `${duration(elapsed(q))} elapsed of ${duration(Math.round((q.deadline - q.started) / 1000))}`
                : "Not started"}{" "}
              · {countLabel(q.hints.length, "hint")}
            </p>
            <div className="scoreStrip">
              <strong>
                {q.stats.best === null
                  ? "No submission"
                  : "Best submission · " +
                    q.stats.best +
                    " / " +
                    q.tests.length +
                    " tests passed"}
              </strong>
              {q.stats.latest !== null && (
                <span>
                  Latest · {q.stats.latest} / {q.tests.length}
                </span>
              )}
              <progress
                aria-label="Best submission"
                value={q.stats.best ?? 0}
                max={q.tests.length}
              />
              {q.stats.firstPass !== null && (
                <span>
                  First full pass after{" "}
                  {duration(Math.ceil((q.stats.firstPass - q.started) / 1000))}
                </span>
              )}
            </div>
            <p>
              {countLabel(q.stats.runs, "practice run")} ·{" "}
              {countLabel(q.stats.submissions, "submission")} ·{" "}
              {countLabel(q.stats.checks, "interviewer check")}
            </p>
            {q.hints.map((h) => (
              <p key={h.time}>
                {clock(h.time)} · {h.text}
              </p>
            ))}
            <details>
              <summary>Final code · {label(q.lang)}</summary>
              <pre>{q.code}</pre>
            </details>
            <h3 className="historyHeading">Execution history</h3>
            {q.stats.runs + q.stats.checks + q.stats.submissions > 20 && (
              <p>Showing the last 20 code snapshots.</p>
            )}
            {q.runs.length ? (
              <RunLog q={q} />
            ) : (
              <p>No code was run in this round.</p>
            )}
          </div>
          <Notes q={q} cmd={cmd} />
        </div>
      ))}
    </div>
  );
}

const noop = () => {};
function Coding({
  q,
  host,
  socket,
  cmd,
  peers,
  progress,
  seconds,
  online,
}: {
  q: Round;
  host: boolean;
  socket: Socket;
  cmd: Cmd;
  peers: any[];
  progress?: Run;
  seconds: number;
  online: boolean;
}) {
  const [doc] = useState(() => {
    const d = new Y.Doc();
    d.getText("code").insert(0, q.code);
    return d;
  });
  const [sync, setSync] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [hint, type] = useState(""),
    [tab, pick] = useState(host ? "Tests" : "Examples"),
    [result, display] = useState<any>(),
    [input, write] = useState("");
  const revision = useRef(q.revision),
    saving = useRef(false);
  useEffect(() => {
    if (host || (q.revision > revision.current && !saving.current)) {
      revision.current = q.revision;
      const t = doc.getText("code");
      if (t.toString() !== q.code)
        doc.transact(() => {
          t.delete(0, t.length);
          t.insert(0, q.code);
        }, "remote");
    }
  }, [q.code, q.revision, doc, host]);
  useEffect(() => {
    if (host) return;
    const t = doc.getText("code");
    let timer: number;
    async function flush() {
      if (saving.current) return;
      saving.current = true;
      try {
        for (;;) {
          const code = t.toString();
          const response = await cmd("edit", {
            id: q.id,
            revision: revision.current,
            code,
          });
          revision.current = response.revision;
          if (code === t.toString()) break;
        }
        setSync("");
      } catch (e: any) {
        setSync("Not saved");
        warn(e.message);
      } finally {
        saving.current = false;
      }
    }
    function update(_: any, origin: any) {
      if (origin === "remote") return;
      setSync("Saving…");
      clearTimeout(timer);
      timer = window.setTimeout(flush, 130);
    }
    doc.on("update", update);
    return () => {
      doc.off("update", update);
      clearTimeout(timer);
    };
  }, [doc, host, online]);
  const active = seconds > 0 && online;
  const disabled = !active || !!sync || busy;
  async function act(op: string, extra = {}) {
    warn("");
    wait(true);
    try {
      const r = await cmd(op, {
        id: q.id,
        revision: revision.current,
        ...extra,
      });
      if (op === "hint") type("");
      if (r.results && !host) {
        display({ ...r, custom: op === "custom" });
        pick("Output");
      }
      if (op === "inspect") pick("Tests");
    } catch (e: any) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  const last = q.hints.at(-1);
  const lang = languages.find((x) => x.id === q.lang)!;
  const file = { key: q.id, path: "solution." + lang.ext };
  return (
    <div className={"liveGrid " + (host ? "monitor" : "solve")}>
      <section className="questionSide">
        <div className="overline">
          <ClipboardList />
          QUESTION
        </div>
        <Prompt q={q} />
        {host && (
          <>
            <h3>
              <EyeOff />
              Hidden cases
            </h3>
            {q.tests
              .filter((t) => t.hidden)
              .map((t, i) => (
                <div key={i} className="caseBox">
                  <small>Input</small>
                  <pre>{t.input}</pre>
                  <small>Expected</small>
                  <pre>{t.expected}</pre>
                </div>
              ))}
          </>
        )}
      </section>
      <ResizeHandle
        name="question"
        label="question panel"
        edge="right"
        target=".questionSide"
      />
      <ResizeHandle
        name="questionHeight"
        label="question height"
        edge="bottom"
        target=".questionSide"
      />
      <section className="codeSide">
        <div className="fileLine">
          <FileCode />
          {host ? "Candidate’s live code" : file.path}
          <small>{host ? "Read only" : sync || "Synced"}</small>
          {host ? (
            <span>{lang.label}</span>
          ) : (
            <select
              aria-label="Language"
              disabled={disabled}
              value={q.lang}
              onChange={(e) => act("language", { lang: e.target.value })}
            >
              {q.langs.map((id) => (
                <option key={id} value={id}>
                  {label(id)}
                </option>
              ))}
            </select>
          )}
        </div>
        <Editor
          file={file}
          doc={doc}
          socket={socket}
          readOnly={host || !active}
          position={noop}
          font={14}
          wrap={true}
          people={peers}
        />
        {error && (
          <p role="alert" className="bad">
            {error}
          </p>
        )}
        {!host && last && (
          <div className="hintBanner">
            <Lightbulb /> {last.text}
          </div>
        )}
        <div className="runLine">
          {busy && <LoaderCircle className="animate-spin" />}
          {host ? (
            <>
              <button
                className="invite"
                disabled={!active}
                onClick={() => act("reduce")}
              >
                −1 min
              </button>
              <button
                className="invite"
                disabled={!active}
                onClick={() => act("extend")}
              >
                +5 min
              </button>
              <button
                className="green"
                disabled={disabled}
                onClick={() => act("inspect")}
              >
                <Play />
                Run all tests
              </button>
            </>
          ) : (
            <>
              <button
                className="invite"
                disabled={disabled}
                onClick={() => act("run")}
              >
                <Play />
                Run examples
              </button>
              <button
                className="green"
                disabled={disabled}
                onClick={() => act("submit")}
              >
                <Send />
                Submit
              </button>
            </>
          )}
        </div>
      </section>
      <ResizeHandle
        name="editorHeight"
        label="editor height"
        edge="bottom"
        target=".codeSide"
      />
      <ResizeHandle
        name="controls"
        label="interview controls"
        edge="left"
        target=".controlSide"
      />
      <section className="controlSide">
        <div className="examTabs">
          {(host
            ? ["Tests", "Hints", "Notes"]
            : ["Examples", "Input", "Output", "Hints"]
          ).map((t) => (
            <button
              key={t}
              className={t === tab ? "mint" : ""}
              onClick={() => pick(t)}
            >
              {t}
              {t === "Hints" && q.hints.length
                ? " (" + q.hints.length + ")"
                : ""}
            </button>
          ))}
        </div>
        <div className="panelBody">
          {host && (
            <div hidden={tab !== "Notes"}>
              <Notes q={q} cmd={cmd} />
            </div>
          )}
          {tab === "Tests" && <RunLog q={q} progress={progress} />}
          {tab === "Examples" && (
            <>
              <p>
                Run examples to test the visible inputs. Submit to score the
                full test suite.
              </p>
              {q.submissions.map((x) => (
                <div className="caseBox" key={x.time}>
                  Submission · {clock(x.time)}
                  <p>
                    {x.passed} / {x.total} passed
                  </p>
                </div>
              ))}
              {!q.submissions.length && <p>No submissions yet.</p>}
            </>
          )}
          {tab === "Input" && (
            <>
              <textarea
                aria-label="Custom input"
                value={input}
                rows={6}
                maxLength={2000}
                onChange={(e) => write(e.target.value)}
                placeholder="Enter custom input"
              />
              <button
                className="invite"
                disabled={disabled}
                onClick={() => act("custom", { input })}
              >
                Run input
              </button>
            </>
          )}
          {tab === "Output" &&
            (result ? (
              <>
                {result.score && <h3>{result.score} tests passed</h3>}
                <Results rows={result.results} custom={result.custom} />
              </>
            ) : (
              <p>Run code to see your output.</p>
            ))}
          {tab === "Hints" && (
            <>
              {!last && <p>No hints yet.</p>}
              {q.hints.map((h) => (
                <div key={h.time} className="caseBox">
                  <b>Hint · {clock(h.time)}</b>
                  <p>{h.text}</p>
                </div>
              ))}
            </>
          )}
        </div>
        {host && (
          <div className="hintSend">
            <textarea
              rows={2}
              aria-label="Hint"
              value={hint}
              maxLength={600}
              onChange={(e) => type(e.target.value)}
              placeholder="Give the candidate a hint…"
            />
            <button
              className="invite"
              disabled={!active || !hint.trim()}
              onClick={() => act("hint", { text: hint })}
            >
              <Lightbulb />
              Send hint
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
export function InterviewRoom({ id, pass }: { id: string; pass?: string }) {
  const [socket] = useState(() =>
    io({
      autoConnect: false,
      transports: ["websocket"],
      auth: {
        mode: "interview",
        key: id,
        invite: pass,
      },
    }),
  );
  const [data, set] = useState<Session>(),
    [online, connect] = useState(false),
    [error, warn] = useState(""),
    [library, store] = useState<Problem[]>([]),
    [peers, people] = useState<any[]>([]),
    [progress, track] = useState<{ round: string; attempt: Run }>(),
    [invite, share] = useState(false),
    [copied, copy] = useState(false);
  const [now, tick] = useState(Date.now()),
    offset = useRef(0);
  const cmd: Cmd = async (op, params = {}) => {
    if (!socket.connected) throw Error("Reconnect to continue.");
    const res = await socket
      .timeout(90000)
      .emitWithAck("exam", { op, ...params });
    if (res.error) throw Error(res.error);
    return res;
  };
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now() + offset.current), 400);
    function receive(s: Session) {
      offset.current = s.serverTime - Date.now();
      tick(s.serverTime);
      set(s);
    }
    socket.on("connect", async () => {
      try {
        const r = await cmd("join");
        receive(r);
        store(r.library || []);
        connect(true);
        warn("");
        history.replaceState(null, "", "#interview/" + id);
      } catch (e: any) {
        warn(e.message);
      }
    });
    socket.on("state", receive);
    socket.on("progress", track);
    socket.on("peers", people);
    socket.on("candidate", (name) =>
      set((prev) => (prev ? { ...prev, person: name } : prev)),
    );
    socket.on("code", ({ id, revision, code }) =>
      set((prev) => {
        if (!prev) return prev;
        const q = prev.host ? prev.rounds.at(-1) : prev.round;
        if (q?.id !== id || q!.revision >= revision) return prev;
        return prev.host
          ? {
              ...prev,
              rounds: [...prev.rounds.slice(0, -1), { ...q!, revision, code }],
            }
          : { ...prev, round: { ...q!, revision, code } };
      }),
    );
    socket.on("disconnect", (reason) => {
      connect(false);
      if (reason === "io server disconnect") warn("Your session has ended.");
    });
    socket.on("connect_error", (e) => warn(e.message));
    socket.connect();
    return () => {
      clearInterval(timer);
      socket.disconnect();
    };
  }, []);
  const back = () => navigate("interviews");
  if (!data)
    return (
      <center role={error ? "alert" : "status"}>
        {!error && <LoaderCircle className="animate-spin" />}
        {error || "Joining interview…"}{" "}
        <button onClick={back}>Back to interviews</button>
      </center>
    );
  const { host, finished, waiting } = data,
    q = host ? data.rounds.at(-1) : data.round;
  const link = location.origin + "/#interview/" + id + "/" + data.invite;
  const seconds =
    !q || q.ended ? 0 : Math.max(0, Math.ceil((q.deadline - now) / 1000));
  const peer = peers.find(
    (p) => p.role === (host ? "candidate" : "interviewer"),
  );
  async function control(op: string) {
    if (
      !confirm(
        op === "finish"
          ? "Finish this interview and close submissions?"
          : "Close this round and prepare the next question privately?",
      )
    )
      return;
    try {
      await cmd(op, { id: q?.id });
    } catch (e: any) {
      warn(e.message);
    }
  }
  return (
    <div className="examShell">
      <header>
        <button className="brand" title="Interview dashboard" onClick={back}>
          <CodeXml />
          CodeCollab
        </button>
        <span className="examRole">{host ? "Interviewer" : "Candidate"}</span>
        {!waiting && !finished && (
          <div
            className="examClock"
            role="timer"
            data-urgency={
              host && !q?.started
                ? "pending"
                : seconds <= 60
                  ? "critical"
                  : seconds <= 300
                    ? "low"
                    : "normal"
            }
          >
            <Timer />
            {host && q && !q.started
              ? `${duration(q.minutes * 60)} · Not started`
              : seconds
                ? duration(seconds)
                : "Time’s up"}
          </div>
        )}
        <div className="grow" />
        {!finished && (
          <span className={peer && online ? "mint peer" : "peer"}>
            {!online
              ? "Reconnecting…"
              : peer
                ? peer.name + " online"
                : host
                  ? "Waiting for candidate"
                  : "Interviewer offline"}
          </span>
        )}
        {host && !finished && (
          <>
            <button className="invite" onClick={() => share(true)}>
              <Link2 />
              Invite candidate
            </button>
            {q && !waiting && (
              <button className="invite" onClick={() => control("next")}>
                Next question
              </button>
            )}
            {q && (
              <button className="finish" onClick={() => control("finish")}>
                <Flag />
                Finish
              </button>
            )}
          </>
        )}
        {finished && (
          <button className="invite" onClick={back}>
            Back to interviews
          </button>
        )}
        {!finished && !waiting && (
          <div className="jumpPanels">
            {["Question", "Code", host ? "Tests & notes" : "Tests & hints"].map(
              (label, i) => (
                <button
                  key={label}
                  onClick={(e) => {
                    const header = e.currentTarget.closest("header")!;
                    const shell = header.parentElement!;
                    const section = shell.querySelectorAll(
                      ".liveGrid > section",
                    )[i];
                    if (section)
                      shell.scrollBy({
                        top:
                          section.getBoundingClientRect().top -
                          header.getBoundingClientRect().bottom,
                      });
                  }}
                >
                  {label}
                </button>
              ),
            )}
          </div>
        )}
      </header>
      {error && <div className="examError">{error}</div>}
      {finished ? (
        <Report data={data} cmd={cmd} />
      ) : waiting ? (
        host ? (
          <Builder
            draft={data.draft}
            library={library}
            cmd={cmd}
            saveProblem={(p) => store([...library, p])}
          />
        ) : (
          <div className="waiting">
            <div className="tile">
              <Clock />
            </div>
            <div className="overline">CANDIDATE WAITING ROOM</div>
            <h1>Waiting for your interviewer</h1>
            <p>
              The question will appear here automatically when your interviewer
              releases it.
            </p>
          </div>
        )
      ) : (
        q && (
          <Coding
            key={q.id + q.lang}
            {...{ q, host, socket, cmd, peers, seconds, online }}
            progress={progress?.round === q.id ? progress.attempt : undefined}
          />
        )
      )}
      {host && invite && (
        <div className="overlay" onMouseDown={() => share(false)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <h2>Invite candidate</h2>
            <p>
              One candidate can claim this link. Use a separate browser profile
              to try it yourself.
            </p>
            <input
              aria-label="Candidate link"
              readOnly
              onFocus={(e) => e.target.select()}
              value={link}
            />
            <div className="actions">
              <button
                className="green"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    copy(true);
                  } catch {
                    warn("Select and copy the invitation manually.");
                  }
                }}
              >
                <Copy />
                {copied ? "Copied" : "Copy link"}
              </button>
              <button onClick={() => share(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
