import { ProfilePage } from "./ProfilePage";
import { AccountAction } from "./Portal";
import { Projects } from "./ProjectTools";
import { InterviewRoom } from "./Interview";
window.addEventListener("hashchange", () => location.reload());
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import * as Y from "yjs";
import { runJava } from "./java";
import { language, runtime, languages } from "./languages.mjs";
import { Editor } from "./Editor";
import { ResizeHandle } from "./ResizeHandle";
import {
  Files,
  Search,
  History,
  Settings,
  Play,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FolderPlus,
  FolderOpen,
  Folder,
  FileText,
  Braces,
  X,
  PanelRight,
  UserPlus,
  CloudCheck,
  SendHorizontal,
  MessageSquare,
  Trash2,
  Maximize2,
  Minimize2,
  Terminal,
  CheckCircle2,
  Plus,
  Copy,
  Check,
  MoreHorizontal,
  RotateCcw,
  Download,
  ArrowUp,
  PenLine,
  SquarePen,
  Timer,
  Users,
  CodeXml,
  Smile,
  Wifi,
  ChevronUp,
  PanelLeft,
  FileCode,
  LoaderCircle,
  CircleAlert,
  Layers,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./style.css";
import "./polish.css";
import { Access, Dashboard, navigate, api, openProfile } from "./Portal";
type FileInfo = {
  path: string;
  key: string;
  history: { time: number; name: string }[];
};
type User = {
  id: string;
  name: string;
  color: string;
  role: string;
  avatar?: string;
};
type Message = User & {
  text: string;
  time: number;
  code?: string;
  sample?: boolean;
};
type Line = { points: number[]; color: string };
type Workspace = { id: string; name: string; invite?: string };
const storage = localStorage;
let rooms: Workspace[] = [];
const root = createRoot(document.getElementById("root")!);
async function boot() {
  const [route, invite, pass] = location.hash.slice(1).split("/");
  const { user, github, google, mail } = await api("me");
  if (["forgot", "reset", "verify", "delete-account"].includes(route)) {
    if (route === "delete-account" && !user) return navigate("login");
    if (invite) history.replaceState(null, "", "#" + route);
    return root.render(
      <AccountAction route={route} link={invite} user={user} />,
    );
  }
  const destination = location.hash.slice(1);
  const allowed =
    /^(?:interviews|profile|dashboard|(?:interview\/)?[a-f0-9-]{36}(?:\/[a-f0-9-]{36})?)$/;
  if (!user) {
    if (allowed.test(destination)) {
      sessionStorage.setItem("after-login", destination);
      return navigate("login");
    }
    if (!route) sessionStorage.removeItem("after-login");
    return root.render(
      <Access route={route} github={github} google={google} mail={mail} />,
    );
  }
  const next = sessionStorage.getItem("after-login");
  sessionStorage.removeItem("after-login");
  if (route === "dashboard" && next && next !== route && allowed.test(next))
    return navigate(next);
  if (route === "profile") return root.render(<ProfilePage user={user} />);
  if (route === "interview" && invite)
    return root.render(<InterviewRoom id={invite} pass={pass} />);
  const records = await api("rooms");
  rooms = records;
  if (/^[a-f0-9-]{36}$/.test(route))
    return root.render(<App room={{ id: route, invite, name: "" }} />);
  root.render(<Dashboard rooms={records} user={user} />);
}
function go(w: Workspace) {
  navigate(w.id);
}
function initial(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
}
function Avatar({ user }: { user: User }) {
  if (user.avatar)
    return <img className="avatar" src={"/api/photo/" + user.avatar} alt="" />;
  return (
    <span className="avatar" style={{ background: user.color }}>
      {initial(user.name)}
    </span>
  );
}
function Icon({ path }: { path: string }) {
  const lang = runtime(path);
  if (lang && lang.id !== "javascript")
    return (
      <b className={"langBadge " + lang.id}>
        {lang.id === "cpp" ? "C++" : lang.ext.toUpperCase()}
      </b>
    );
  return lang ? (
    <b className="js">JS</b>
  ) : path.endsWith(".json") ? (
    <Braces size={16} color="#f6bb69" />
  ) : path.endsWith(".md") ? (
    <FileText color="#80b4ff" size={16} />
  ) : (
    <FileCode size={16} color="#80b4ff" />
  );
}
const basename = (s: string) => s.split("/").pop();
const clock = (n: number) =>
  new Date(n).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
const docs = new Map<string, Y.Doc>();
const socket = io({ autoConnect: false, transports: ["websocket"] });
function App({ room }: { room: Workspace }) {
  const [entryKey, setEntry] = useState(""),
    [units, setUnits] = useState<string[]>([]);
  const [starter, setStarter] = useState(false),
    [inputTab, setInputTab] = useState(false),
    [inputs, setInputs] = useState<Record<string, string>>({});
  const [unsaved, markUnsaved] = useState(false);
  const [info, setInfo] = useState<any>(),
    [online, connect] = useState(false),
    [error, fail] = useState(""),
    [files, setFiles] = useState<FileInfo[]>([]),
    [folders, setFolders] = useState<string[]>([]),
    [people, setPeople] = useState<User[]>([]),
    [messages, setMessages] = useState<Message[]>([]),
    [lines, setLines] = useState<Line[]>([]);
  const entries = files.filter(
    (f) => runtime(f.path) && runtime(f.path)?.id !== "java",
  );
  const entry = entries.find((f) => f.key === entryKey);
  const entryLang = entry && runtime(entry.path)?.id;
  const compiled = entryLang === "c" || entryLang === "cpp";
  const siblings = compiled
    ? entries.filter((f) => f !== entry && runtime(f.path)?.id === entryLang)
    : [];
  const [active, select] = useState(""),
    [targetKey, setTargetKey] = useState(""),
    [tabs, setTabs] = useState<string[]>([]),
    [panel, side] = useState(innerWidth < 850 ? "" : "Files"),
    [right, setRight] = useState(innerWidth >= 1050 ? "Chat" : ""),
    [unread, setUnread] = useState(0),
    [closed, collapse] = useState(["tests"]),
    [dialog, modal] = useState(""),
    [input, type] = useState(""),
    [query, search] = useState(""),
    [msg, write] = useState(""),
    [emoji, smile] = useState(false);
  const [font, size] = useState(+(storage.font || 14)),
    [wrap, toggle] = useState(storage.wrap === "true"),
    [pos, position] = useState({ lineNumber: 1, column: 1 }),
    [output, show] = useState(true),
    [big, expand] = useState(false),
    [result, print] = useState<any>(),
    [busy, running] = useState(false),
    [toast, notify] = useState(""),
    [role, access] = useState("editor"),
    [deadline, setDeadline] = useState(0),
    [now, tick] = useState(Date.now());
  const end = useRef<HTMLDivElement>(null),
    pending = useRef<any[]>([]),
    [saving, sync] = useState(0);
  const file =
      files.find((f) => f.key === active) ??
      files.find((f) => f.key === tabs.at(-1)),
    readonly = info?.role === "viewer",
    me = people.find((p) => p.id === socket.id);
  const target =
    dialog === "Rename file" || dialog === "Delete file"
      ? files.find((f) => f.key === targetKey)
      : file;
  useEffect(() => {
    if ((dialog === "Rename file" || dialog === "Delete file") && !target) {
      modal("");
      notify("This file is no longer available.");
    }
  }, [dialog, target]);
  useEffect(() => {
    setInputTab(false);
  }, [file?.key, file?.path]);
  const action = (data: any, cb?: (r: any) => void) => {
    if (!socket.connected) return notify("Reconnect to continue");
    socket.emit("action", data, (r: any) =>
      r.error && !cb ? notify(r.error) : cb?.(r),
    );
  };
  function open(key: string) {
    select(key);
    setTabs((prev) => [...new Set([...prev, key])]);
    if (innerWidth < 850) side("");
  }
  function ask(d: string, value = "") {
    setStarter(false);
    type(value);
    modal(d);
  }
  function chooseEntry(key: string) {
    setEntry(key);
    const item = entries.find((f) => f.key === key);
    const lang = item && runtime(item.path)?.id;
    const choices = entries.filter(
      (f) => f.key !== key && runtime(f.path)?.id === lang,
    );
    const saved = storage.getItem("link:" + room.id + ":" + key);
    setUnits(
      saved === null
        ? choices.length <= 7
          ? choices.map((f) => f.key)
          : []
        : choices
            .filter((f) => saved.split(",").includes(f.key))
            .slice(0, 7)
            .map((f) => f.key),
    );
  }
  function configureProject() {
    if (readonly || busy || !online || !entries.length) return;
    const remembered = storage.getItem("entry:" + room.id);
    const next =
      entries.find((f) => f.key === remembered) ||
      entries.find((f) => f === file) ||
      entries[0];
    chooseEntry(next.key);
    ask("Run project");
  }
  function runProject() {
    if (
      !entry ||
      busy ||
      readonly ||
      !online ||
      unsaved ||
      pending.current.length
    )
      return;
    storage.setItem("entry:" + room.id, entry.key);
    if (compiled)
      storage.setItem("link:" + room.id + ":" + entry.key, units.join(","));
    modal("");
    running(true);
    show(true);
    expand(false);
    setInputTab(false);
    action(
      {
        type: "run",
        project: true,
        key: entry.key,
        path: entry.path,
        stdin: entryLang === "sql" ? "" : inputs[entry.key] || "",
        units: siblings.filter((f) => units.includes(f.key)).map((f) => f.key),
      },
      (r) => {
        print({ ...r, path: entry.path, project: true });
        running(false);
      },
    );
  }
  function run() {
    if (!file || busy || readonly || !online) return;
    if (!runtime(file.path))
      return notify("Choose a supported source file to run");
    setInputTab(false);
    running(true);
    show(true);
    expand(false);
    const source = docs.get(file.key)!.getText("code").toString();
    const stdin = inputs[file.key] || "";
    const done = (r: any) => {
      print({ ...r, path: file.path });
      running(false);
    };
    if (language(file.path) === "java")
      runJava(source, stdin)
        .then(done)
        .catch((e) => done({ error: e.message }));
    else
      action(
        { type: "run", key: file.key, path: file.path, source, stdin },
        done,
      );
  }
  useEffect(() => {
    const resize = () => {
      if (innerWidth < 1050) setRight("");
      if (innerWidth < 850) side("");
    };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    socket.auth = {
      ...room,
      key: room.id,
    };
    const delta = (p: any) =>
      Y.applyUpdate(docs.get(p.key)!, new Uint8Array(p.delta), "remote");
    function flush(p: any) {
      socket.emit("action", p, (r: any) => {
        if (r.error) {
          notify(r.error);
          markUnsaved(true);
        }
        pending.current = pending.current.filter((x) => x !== p);
        sync(pending.current.length);
      });
    }
    function init(key: string, state: string) {
      if (!docs.has(key)) {
        const doc = new Y.Doc();
        docs.set(key, doc);
        doc.on("update", (delta, origin) => {
          if (origin === "remote") return;
          const p = { key, type: "update", delta };
          pending.current.push(p);
          sync(pending.current.length);
          if (socket.connected) flush(p);
        });
      }
      delta({
        key,
        delta: Uint8Array.from(atob(state), (c) => c.charCodeAt(0)),
      });
    }
    function meta(r: any) {
      if (r.added) init(r.added.key, r.added.state);
      if (r.change) delta(r.change);
      setFiles(r.files);
      setTabs((prev) =>
        prev.filter((k) => r.files.some((f: FileInfo) => f.key === k)),
      );
      setFolders(r.folders);
    }
    let first = true;

    socket.on("connect", () =>
      socket.emit("join", (r: any) => {
        if (r.error) return fail(r.error);
        Object.keys(r.states).forEach((key) => init(key, r.states[key]));
        meta(r);
        setInfo(r);

        connect(true);
        setMessages(r.messages);
        setLines(r.lines);
        if (first) {
          if (r.preview) print({ ...r.preview, path: "src/twoSum.js" });
          const sorted = r.files
            .slice()
            .sort((a: FileInfo, b: FileInfo) =>
              a.path.endsWith("twoSum.js")
                ? -1
                : b.path.endsWith("twoSum.js")
                  ? 1
                  : 0,
            );
          const previous = history.state?.workspace;
          const restored =
            previous?.id === room.id && Array.isArray(previous.tabs)
              ? previous.tabs.filter((key: string) => docs.has(key))
              : null;
          select(
            restored
              ? restored.includes(previous.active)
                ? previous.active
                : restored.at(-1) || ""
              : sorted[0].key,
          );
          setTabs(
            restored ?? [
              sorted[0].key,
              ...r.files
                .filter(
                  (f: FileInfo) =>
                    f.path === "README.md" && f.key !== sorted[0].key,
                )
                .map((f: FileInfo) => f.key),
            ],
          );
          history.replaceState(null, "", "#" + room.id);
          first = false;
        }
        pending.current.forEach(flush);
      }),
    );
    socket.on("changed", () => navigate("dashboard"));
    socket.on("connect_error", (e) => {
      if (e.message === "Sign in again.") fail(e.message);
    });
    socket.on("disconnect", (reason) => {
      if (reason === "io server disconnect")
        fail("Your session or workspace permissions changed.");
      connect(false);
      running(false);
    });
    socket.on("people", setPeople);
    socket.on("meta", meta);
    socket.on("delta", delta);
    socket.on("board", setLines);
    socket.on("message", (m) => {
      setMessages((prev) => [...prev, m]);
      if (m.id !== socket.id) setUnread((n) => n + 1);
    });
    socket.connect();
  }, []);
  useEffect(() => {
    if (right === "Chat") setUnread(0);
    end.current?.scrollIntoView();
  }, [messages, right]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 2800);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (deadline) {
      const t = setInterval(() => tick(Date.now()), 500);
      return () => clearInterval(t);
    }
  }, [deadline]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") modal("");
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "Enter") {
          e.preventDefault();
          if (dialog === "Run project") runProject();
          else if (!dialog) e.shiftKey ? configureProject() : run();
        }
        if (e.key === "s") {
          e.preventDefault();
          save();
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function save() {
    if (!readonly && file)
      action({ type: "save", key: file.key }, (r) =>
        notify(r.error || "Checkpoint saved"),
      );
  }
  if (error)
    return (
      <center>
        {error} <button onClick={() => navigate("dashboard")}>Dashboard</button>
      </center>
    );
  if (!info)
    return (
      <center role="status">
        <LoaderCircle className="animate-spin" />
        Opening workspace…
      </center>
    );
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  function tree(prefix = "", depth = 0): React.ReactNode {
    const dirs = [
      ...new Set(
        [...folders.map((s) => s + "/"), ...files.map((f) => f.path)]
          .filter(
            (s) => s.startsWith(prefix) && s.slice(prefix.length).includes("/"),
          )
          .map((s) => prefix + s.slice(prefix.length).split("/")[0]),
      ),
    ];
    return (
      <>
        {dirs.sort().map((d) => (
          <React.Fragment key={d}>
            <button
              className="row"
              style={{ paddingLeft: 13 + depth * 15 }}
              onClick={() =>
                collapse(
                  closed.includes(d)
                    ? closed.filter((c) => c !== d)
                    : [...closed, d],
                )
              }
            >
              {closed.includes(d) ? (
                <>
                  <ChevronRight />
                  <Folder />
                </>
              ) : (
                <>
                  <ChevronDown />
                  <FolderOpen />
                </>
              )}
              {basename(d)}
            </button>
            {!closed.includes(d) && tree(d + "/", depth + 1)}
          </React.Fragment>
        ))}
        {files
          .filter(
            (f) => f.path.substring(0, f.path.lastIndexOf("/") + 1) === prefix,
          )
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((f) => (
            <div
              key={f.key}
              className={"row " + (f === file ? "selected" : "")}
              style={{ paddingLeft: 34 + depth * 21 }}
              onClick={() => open(f.key)}
            >
              <Icon path={f.path} />
              <span className="treeFileName">{basename(f.path)}</span>
              <FileActions
                file={f}
                readonly={readonly}
                download={() => {
                  const a = document.createElement("a");
                  a.download = basename(f.path)!;
                  a.href = URL.createObjectURL(
                    new Blob([docs.get(f.key)!.getText("code").toString()]),
                  );
                  a.click();
                  URL.revokeObjectURL(a.href);
                }}
                choose={(kind) => {
                  setTargetKey(f.key);
                  ask(kind, kind === "Rename file" ? f.path : "");
                }}
              />
            </div>
          ))}
      </>
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (dialog === "Run project") return runProject();
    if (!input.trim()) return;
    if (dialog === "New workspace")
      return go(await api("create", { name: input }));
    if (dialog === "Settings") {
      await api("profile", { name: input.trim() });
      storage.font = font;
      storage.wrap = wrap;
      location.reload();
      return;
    }
    if (dialog === "Session timer") {
      setDeadline(Date.now() + Number(input) * 60000);
      tick(Date.now());
      modal("");
      return;
    }
    action(
      {
        type: dialog === "Rename file" ? "rename" : "add",
        key: target?.key,
        path: input,
        folder: dialog === "New folder",
        starter: dialog === "New file" && starter,
      },
      (r) => {
        if (r.error) return notify(r.error);
        if (r.key) open(r.key);
        collapse([]);
        modal("");
      },
    );
  }
  const link = location.origin + "/#" + room.id + "/" + info.links?.[role];
  const lang = file ? language(file.path) : "";
  return (
    <div className="shell">
      <header>
        <button
          title="Workspace dashboard"
          onClick={() => navigate("dashboard")}
          className="brand"
        >
          <CodeXml strokeWidth={2.6} />
          CodeCollab
        </button>
        <span className="slash">/</span>
        <button className="project" onClick={() => ask("Workspaces")}>
          {info.name}
          <ChevronDown size={15} />
        </button>
        <Projects
          project={{
            id: room.id,
            name: info.name,
            owner: info.role === "owner",
            repo: info.repo,
            pending: !!saving || !online || unsaved,
          }}
        />
        <div className="runGroup">
          <button
            className="green run"
            title={
              !file
                ? "Open a file to run code"
                : runtime(file.path)
                  ? "Run " + runtime(file.path)?.label
                  : "This file type cannot run"
            }
            disabled={
              !file || readonly || busy || !online || !runtime(file.path)
            }
            onClick={run}
          >
            {busy ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <Play fill="currentColor" />
            )}
            {busy ? "Running" : "Run code"}
            <kbd>Ctrl ↵</kbd>
          </button>
          <button
            className="projectRun"
            title="Run project (Ctrl+Shift+Enter)"
            aria-label="Run project"
            disabled={readonly || busy || !online || !entries.length}
            onClick={configureProject}
          >
            <Layers />
            Run project
          </button>
        </div>
        <div className="flex items-center gap-3 ml-auto">
          <button
            title="Interview dashboard"
            className="modeJump"
            onClick={() => navigate("interviews")}
          >
            Interviews
          </button>
          <button
            className="personalTimer"
            title="Session timer"
            onClick={() => ask("Session timer", "30")}
          >
            <Timer />
            {deadline > 0 &&
              Math.floor(remaining / 60) +
                ":" +
                String(remaining % 60).padStart(2, "0")}
          </button>
          <button className="invite" onClick={() => ask("Invite people")}>
            <UserPlus />
            Invite
          </button>
          <button
            title="My profile"
            onClick={() => {
              history.replaceState(
                { workspace: { id: room.id, tabs, active: file?.key } },
                "",
                "#" + room.id,
              );
              openProfile();
            }}
          >
            {me && <Avatar user={me} />}
          </button>
        </div>
      </header>
      <main>
        <nav>
          {[
            ["Files", Files],
            ["Search", Search],
            ["History", History],
          ].map(([name, I]: any) => (
            <button
              key={name}
              title={name}
              className={panel === name ? "lit" : ""}
              onClick={() => {
                if (innerWidth < 850) setRight("");
                side(panel === name ? "" : name);
              }}
            >
              <I />
            </button>
          ))}
          <button
            className="mt-auto"
            title="Settings"
            onClick={() => ask("Settings", me?.name)}
          >
            <Settings />
          </button>
        </nav>
        {panel && (
          <aside className="explorerSide">
            <ResizeHandle name="explorer" label="file sidebar" edge="right" />
            <section className="pane">
              <div className="heading">
                {panel === "Files" ? "Explorer" : panel}
                <div className="ml-auto flex gap-3">
                  {panel === "Files" && !readonly && (
                    <>
                      <button title="New file" onClick={() => ask("New file")}>
                        <FilePlus2 />
                      </button>
                      <button
                        title="New folder"
                        onClick={() => ask("New folder")}
                      >
                        <FolderPlus />
                      </button>
                    </>
                  )}
                  <button title="Collapse sidebar" onClick={() => side("")}>
                    <PanelLeft />
                  </button>
                </div>
              </div>
              {panel === "Files" ? (
                tree()
              ) : panel === "Search" ? (
                <div className="p-3">
                  <input
                    autoFocus
                    placeholder="Search files and code"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  {files
                    .filter((f) =>
                      (f.path + " " + docs.get(f.key)!.getText("code"))
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    )
                    .map((f) => (
                      <button
                        key={f.key}
                        className="row"
                        onClick={() => open(f.key)}
                      >
                        {f.path}
                      </button>
                    ))}
                </div>
              ) : !file ? (
                <p className="p-4 muted">Open a file to see its checkpoints.</p>
              ) : (
                <div className="p-4">
                  <p>{basename(file.path)}</p>
                  {!readonly && (
                    <button className="invite my-4" onClick={save}>
                      <Plus />
                      Save checkpoint
                    </button>
                  )}
                  {!file.history.length && <small>No checkpoints yet</small>}
                  {file.history.map((h) => (
                    <button
                      disabled={readonly}
                      key={h.time}
                      className="row"
                      onClick={() => ask("Restore checkpoint", String(h.time))}
                    >
                      <RotateCcw />
                      {clock(h.time)} · {h.name}
                    </button>
                  ))}
                </div>
              )}
            </section>
            <ResizeHandle
              name="members"
              label="online members"
              edge="top"
              target=".members"
            />
            <section className="members">
              <div className="heading">
                Online <span className="count">{people.length}</span>
              </div>
              {people.map((p) => (
                <div className="person" key={p.id}>
                  <div className="relative">
                    <Avatar user={p} />
                    <i />
                  </div>
                  {p.name}
                  {p.id === socket.id ? " (you)" : ""}
                  <small className="ml-auto capitalize">{p.role}</small>
                </div>
              ))}
            </section>
          </aside>
        )}
        <article>
          <div className="tabs">
            <div className="flex overflow-auto">
              {tabs.map((k) => {
                const f = files.find((f) => f.key === k);
                return (
                  f && (
                    <div
                      key={k}
                      className={"tab " + (f === file ? "current" : "")}
                      onClick={() => open(k)}
                    >
                      <Icon path={f.path} />
                      {basename(f.path)}
                      <button
                        title="Close tab"
                        onClick={(e) => {
                          e.stopPropagation();
                          const rest = tabs.filter((x) => x !== k);
                          setTabs(rest);
                          if (file === f) select(rest.at(-1) ?? "");
                        }}
                      >
                        <X />
                      </button>
                    </div>
                  )
                );
              })}
            </div>
            <button
              title="New file"
              className="mx-3"
              disabled={readonly}
              onClick={() => ask("New file")}
            >
              <Plus />
            </button>
            <button
              className="ml-auto mr-4 chatToggle"
              title="Toggle chat panel"
              aria-expanded={!!right}
              onClick={() => {
                if (innerWidth < 850) side("");
                setRight(right && !unread ? "" : "Chat");
              }}
            >
              <PanelRight />
              {!!unread && (
                <span
                  className="unread"
                  aria-label={unread + " unread messages"}
                >
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </button>
          </div>
          {file ? (
            <>
              <div className="crumb">
                {file.path
                  .split("/")
                  .slice(0, -1)
                  .map((d) => (
                    <React.Fragment key={d}>
                      {d}
                      <ChevronRight />
                    </React.Fragment>
                  ))}
                <Icon path={file.path} />
                {basename(file.path)}
              </div>
              <Editor
                doc={docs.get(file.key)!}
                {...{ socket, file, position, font, wrap, people }}
                readOnly={readonly}
              />
            </>
          ) : (
            <div className="emptyEditor">
              <CodeXml size={40} />
              <h2>No files open</h2>
              <div>
                <button
                  className="invite"
                  onClick={() => {
                    if (innerWidth < 850) setRight("");
                    search("");
                    side("Search");
                  }}
                >
                  <Search />
                  Find a file
                </button>
                {!readonly && (
                  <button className="green" onClick={() => ask("New file")}>
                    <FilePlus2 />
                    New file
                  </button>
                )}
              </div>
            </div>
          )}
          <section
            className={"console " + (output ? (big ? "large" : "") : "shut")}
          >
            <ResizeHandle
              name="output"
              label="output panel"
              edge="top"
              onResize={() => {
                show(true);
                expand(false);
              }}
            />
            <div className="bar">
              <button
                className={!inputTab ? "output" : ""}
                onClick={() => {
                  setInputTab(false);
                  show(true);
                }}
              >
                <Terminal />
                Output
              </button>
              {file && lang !== "sql" && runtime(file.path) && (
                <button
                  className={inputTab ? "output" : ""}
                  onClick={() => {
                    setInputTab(true);
                    show(true);
                  }}
                >
                  Input{inputs[file.key] ? " •" : ""}
                </button>
              )}
              {result && !busy && !inputTab && (
                <span className={result.error ? "bad" : "success"}>
                  {result.error ? <CircleAlert /> : <CheckCircle2 />}
                  {result.error ? "Failed" : "Completed"}{" "}
                  {result.ms != null && " · " + result.ms + " ms"}
                </span>
              )}
              <div className="flex ml-auto gap-4">
                {!inputTab && result && !busy && (
                  <button
                    title="Copy output"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          [result.output, result.error]
                            .filter(Boolean)
                            .join("\n"),
                        );
                        notify("Output copied");
                      } catch {
                        notify("Select the output to copy it manually.");
                      }
                    }}
                  >
                    <Copy />
                  </button>
                )}
                {inputTab && file ? (
                  <button
                    title="Clear input"
                    onClick={() => setInputs({ ...inputs, [file.key]: "" })}
                  >
                    <Trash2 />
                  </button>
                ) : (
                  <button
                    title="Clear output"
                    disabled={busy || !result}
                    onClick={() => print(null)}
                  >
                    <Trash2 />
                  </button>
                )}
                <button
                  title="Resize output"
                  onClick={() => {
                    show(true);
                    expand(!big);
                  }}
                >
                  {big ? <Minimize2 /> : <Maximize2 />}
                </button>
                <button title="Toggle output" onClick={() => show(!output)}>
                  {output ? <ChevronDown /> : <ChevronUp />}
                </button>
              </div>
            </div>
            {file && output && inputTab && (
              <textarea
                className="stdin"
                aria-label="Standard input"
                maxLength={16000}
                placeholder="Enter input here before running, one line per value."
                value={inputs[file.key] || ""}
                onChange={(e) =>
                  setInputs({ ...inputs, [file.key]: e.target.value })
                }
              />
            )}{" "}
            {output && !inputTab && (
              <pre>
                {busy ? (
                  <span role="status" className="runningCode">
                    <LoaderCircle className="animate-spin" />
                    Running…
                  </span>
                ) : result ? (
                  <>
                    <span className="command">
                      <span>❯</span> {result.project && "Project · "}
                      {runtime(result.path)?.command} {result.path}
                    </span>
                    {"\n"}
                    {result.output}
                    <span className="bad">{result.error}</span>
                  </>
                ) : (
                  <span className="muted">
                    Run your code to see output here.
                  </span>
                )}
              </pre>
            )}
          </section>
        </article>
        {
          <aside className="right" style={{ display: right ? "flex" : "none" }}>
            <ResizeHandle name="chat" label="chat and whiteboard" edge="left" />
            <div className="switch">
              {["Chat", "Whiteboard"].map((r) => (
                <button
                  className={r === right ? "focused" : ""}
                  key={r}
                  onClick={() => setRight(r)}
                >
                  {r === "Chat" ? <MessageSquare /> : <PenLine />}
                  {r}
                  {r === "Chat" && unread > 0 && (
                    <span className="mint">({unread})</span>
                  )}
                </button>
              ))}
              <button
                className="ml-auto"
                title="Close panel"
                onClick={() => setRight("")}
              >
                <X />
              </button>
            </div>
            {!right ? null : right === "Chat" ? (
              <>
                <div className="chat">
                  <div className="divider">
                    {messages[0]?.sample ? "Sample discussion" : "Room chat"}
                  </div>
                  {messages.map((m, i) => (
                    <React.Fragment key={i}>
                      {!m.sample && messages[i - 1]?.sample && (
                        <div className="divider">Live chat</div>
                      )}
                      <div className="message">
                        <Avatar user={m} />
                        <div>
                          <strong>{m.name}</strong>
                          <small>{clock(m.time)}</small>
                          <p>{m.text}</p>
                          {m.code && <code>{m.code}</code>}
                        </div>
                      </div>
                    </React.Fragment>
                  ))}
                  {!messages.length && (
                    <p className="muted text-center">Start the conversation</p>
                  )}
                  <div ref={end} />
                </div>
                <form
                  className="compose"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (msg.trim()) {
                      action({ type: "chat", text: msg });
                      write("");
                      smile(false);
                    }
                  }}
                >
                  {emoji && (
                    <div className="emojis">
                      {["👍", "🎉", "🙌", "🔥", "🙂", "🚀"].map((x) => (
                        <button
                          type="button"
                          key={x}
                          onClick={() => {
                            write(msg + x);
                            smile(false);
                          }}
                        >
                          {x}
                        </button>
                      ))}
                    </div>
                  )}
                  <input
                    placeholder="Message the room…"
                    value={msg}
                    maxLength={2000}
                    onChange={(e) => write(e.target.value)}
                  />
                  <button
                    type="button"
                    title="Emoji"
                    onClick={() => smile(!emoji)}
                  >
                    <Smile />
                  </button>
                  <button
                    className="green"
                    title="Send message"
                    disabled={!online}
                  >
                    <SendHorizontal />
                  </button>
                </form>
              </>
            ) : (
              <Board
                lines={lines}
                send={(points) => action({ type: "draw", points })}
                disabled={readonly}
              />
            )}
          </aside>
        }
      </main>
      <footer>
        <span className={online ? "mint" : "bad"}>
          <Wifi />
          {online ? "Connected" : "Reconnecting"}
        </span>
        <span>
          <CloudCheck />
          {!online
            ? "Offline"
            : unsaved
              ? "Save failed"
              : saving
                ? "Saving…"
                : "All changes saved"}
        </span>
        {file && (
          <>
            <span className="ml-auto">
              Ln {pos.lineNumber}, Col {pos.column}
            </span>
            <span>
              Spaces: {["java", "python", "c", "cpp"].includes(lang) ? 4 : 2}
            </span>
            <span>UTF-8</span>
            <span>
              <Braces />
              {runtime(file.path)?.label || lang.toUpperCase()}
            </span>
          </>
        )}
      </footer>
      {dialog && (
        <div className="overlay" onMouseDown={() => modal("")}>
          <form
            className="modal"
            onMouseDown={(e) => e.stopPropagation()}
            onSubmit={submit}
          >
            <div className="flex mb-5">
              <h2>{dialog}</h2>
              <button
                title="Close"
                type="button"
                className="ml-auto"
                onClick={() => modal("")}
              >
                <X />
              </button>
            </div>
            {dialog === "Run project" ? (
              <div className="projectConfig">
                <label>
                  Entry file
                  <select
                    aria-label="Entry file"
                    autoFocus
                    value={entryKey}
                    onChange={(e) => chooseEntry(e.target.value)}
                  >
                    {!entry && <option value="">Choose an entry file</option>}
                    {entries.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  {compiled
                    ? "Workspace headers are included automatically. Select up to seven more source files to link."
                    : entryLang === "python"
                      ? "Import Python modules from the entry folder or workspace root."
                      : entryLang === "ruby"
                        ? "Load nearby Ruby files with require_relative."
                        : entryLang === "sql"
                          ? "Use .read db/schema.sql on its own line to load SQL from the workspace root."
                          : "Use relative imports for local JavaScript, TypeScript and JSON files."}
                </p>
                {siblings.length > 0 && (
                  <fieldset>
                    <legend>Link source files</legend>
                    {siblings.map((f) => (
                      <label key={f.key}>
                        <input
                          type="checkbox"
                          checked={units.includes(f.key)}
                          disabled={!units.includes(f.key) && units.length >= 7}
                          onChange={(e) =>
                            setUnits(
                              e.target.checked
                                ? [...units, f.key]
                                : units.filter((k) => k !== f.key),
                            )
                          }
                        />
                        {f.path}
                      </label>
                    ))}
                  </fieldset>
                )}
                {entry && entryLang !== "sql" && (
                  <label>
                    Standard input <small>Optional</small>
                    <textarea
                      aria-label="Project input"
                      rows={3}
                      maxLength={16000}
                      value={inputs[entry.key] || ""}
                      placeholder="One value per line"
                      onChange={(e) =>
                        setInputs({ ...inputs, [entry.key]: e.target.value })
                      }
                    />
                  </label>
                )}
                <small>
                  {unsaved
                    ? "Unsaved edits. Reconnect and sync before running."
                    : saving || !online
                      ? "Waiting for edits to sync…"
                      : "Runs synced files in a temporary environment. External packages are unavailable."}
                </small>
                <button
                  className="green"
                  disabled={
                    !entry || busy || readonly || !online || !!saving || unsaved
                  }
                >
                  <Play />
                  Start project
                </button>
              </div>
            ) : dialog === "Workspaces" ? (
              <>
                <button
                  type="button"
                  className="row mint"
                  onClick={() => navigate("dashboard")}
                >
                  Workspace dashboard
                </button>
                {rooms.map((w) => (
                  <button
                    key={w.id}
                    className="row"
                    type="button"
                    onClick={() => go(w)}
                  >
                    <Folder />
                    {w.name}
                    {w.id === room.id && <Check />}
                  </button>
                ))}
                <button
                  type="button"
                  className="green mt-4"
                  onClick={() => ask("New workspace")}
                >
                  <Plus />
                  New workspace
                </button>
              </>
            ) : dialog === "Invite people" ? (
              info.links ? (
                <>
                  <p>Anyone with this link can join as</p>
                  <select value={role} onChange={(e) => access(e.target.value)}>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <input
                    readOnly
                    onFocus={(e) => e.target.select()}
                    value={link}
                  />
                  <button
                    className="green mt-4"
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(link);
                        notify("Invite link copied");
                      } catch {
                        notify("Select the link to copy it manually");
                      }
                    }}
                  >
                    <Copy />
                    Copy link
                  </button>
                </>
              ) : (
                <p>Only the owner can create invitation links.</p>
              )
            ) : target &&
              (dialog === "Delete file" || dialog === "Restore checkpoint") ? (
              <>
                <p>
                  {dialog === "Delete file"
                    ? "Permanently delete " + target.path + "?"
                    : "Restore " +
                      target.path +
                      " for everyone? The current version will be saved first."}
                </p>
                <button
                  type="button"
                  className="green mt-4"
                  onClick={() => {
                    action({
                      type: dialog === "Delete file" ? "remove" : "restore",
                      time: Number(input),
                      key: target.key,
                    });
                    modal("");
                  }}
                >
                  Confirm
                </button>
              </>
            ) : (
              <>
                {dialog === "New file" && (
                  <label>
                    Language
                    <select
                      aria-label="Language"
                      value={runtime(input.trim())?.ext || ""}
                      onChange={(e) => {
                        const ext = e.target.value;
                        if (!ext) {
                          type("");
                          setStarter(false);
                          return;
                        }
                        const old = input.trim().replace(/\.[^/.]+$/, "");
                        const base =
                          !old || /^src\/main$/i.test(old)
                            ? "src/" + (ext === "java" ? "Main" : "main")
                            : old;
                        type(base + "." + ext);
                        setStarter(true);
                      }}
                    >
                      <option value="">Detect from extension</option>
                      {languages.map((l) => (
                        <option key={l.ext} value={l.ext}>
                          {l.label} (.{l.ext})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  {dialog === "Settings"
                    ? "Display name"
                    : dialog === "Session timer"
                      ? "Minutes on this device"
                      : dialog === "New workspace"
                        ? "Workspace name"
                        : "Path from workspace root"}
                  <input
                    type={dialog === "Session timer" ? "number" : "text"}
                    min="1"
                    max="240"
                    required
                    autoFocus
                    value={input}
                    placeholder={dialog === "New file" ? "src/example.js" : ""}
                    onChange={(e) => type(e.target.value)}
                  />
                </label>
                {dialog === "New file" && runtime(input.trim()) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={starter}
                      onChange={() => setStarter(!starter)}
                    />{" "}
                    Include starter code
                  </label>
                )}
                {dialog === "Settings" && (
                  <>
                    <label>
                      Editor font size
                      <select
                        value={font}
                        onChange={(e) => size(+e.target.value)}
                      >
                        {[12, 13, 14, 15, 16, 18, 20].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={wrap}
                        onChange={() => toggle(!wrap)}
                      />{" "}
                      Wrap long lines
                    </label>
                  </>
                )}
                <div className="flex gap-3 mt-5">
                  <button className="green">
                    {dialog === "Settings"
                      ? "Save"
                      : dialog === "Session timer"
                        ? "Start"
                        : "Continue"}
                  </button>
                  {dialog === "Session timer" && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeadline(0);
                        modal("");
                      }}
                    >
                      Stop timer
                    </button>
                  )}
                </div>
              </>
            )}
          </form>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button title="Dismiss notification" onClick={() => notify("")}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
function FileActions({
  file,
  readonly,
  download,
  choose,
}: {
  file: FileInfo;
  readonly: boolean;
  download: () => void;
  choose: (kind: "Rename file" | "Delete file") => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = React.useId();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const close = () => menu.current?.hidePopover();
    window.addEventListener("resize", close);
    document.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", close, true);
    };
  }, [shown]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="more"
        title="File actions"
        popoverTarget={id}
        aria-expanded={shown}
        onClick={(e) => e.stopPropagation()}
      >
        <MoreHorizontal />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="filePopover"
        role="group"
        aria-label={"Actions for " + file.path}
        onToggle={(e) => {
          const box = e.currentTarget;
          const opened = box.matches(":popover-open");
          setShown(opened);
          if (!opened || !trigger.current) {
            box.style.visibility = "";
            return;
          }
          const anchor = trigger.current.getBoundingClientRect();
          const left = Math.max(
            8,
            Math.min(anchor.left, innerWidth - box.offsetWidth - 8),
          );
          const top =
            anchor.bottom + 4 + box.offsetHeight <= innerHeight - 8
              ? anchor.bottom + 4
              : Math.max(8, anchor.top - box.offsetHeight - 4);
          box.style.left = left + "px";
          box.style.top = top + "px";
          box.style.visibility = "visible";
          box.querySelector("button")?.focus({ preventScroll: true });
        }}
        onClick={(e) => {
          e.stopPropagation();
          e.currentTarget.hidePopover();
        }}
      >
        {!readonly && (
          <button onClick={() => choose("Rename file")}>
            <SquarePen /> Rename or move
          </button>
        )}
        <button onClick={download}>
          <Download /> Download
        </button>
        {!readonly && (
          <button
            className="deleteAction"
            onClick={() => choose("Delete file")}
          >
            <Trash2 /> Delete
          </button>
        )}
      </div>
    </>
  );
}
function Board({
  lines,
  send,
  disabled,
}: {
  lines: Line[];
  send: (points: number[] | null) => void;
  disabled: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    [points, set] = useState<number[]>([]);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.clearRect(0, 0, 600, 900);
    for (const line of [...lines, { points, color: "#fff" }]) {
      ctx.strokeStyle = line.color;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < line.points.length; i += 2)
        ctx.lineTo(line.points[i], line.points[i + 1]);
      ctx.stroke();
    }
  }, [lines, points]);
  function xy(e: React.PointerEvent<HTMLCanvasElement>) {
    const b = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - b.left) * 600) / b.width,
      ((e.clientY - b.top) * 900) / b.height,
    ];
  }
  return (
    <div className="p-4 boardScroll">
      <canvas
        ref={ref}
        width={600}
        height={900}
        onPointerDown={(e) => {
          if (!disabled) {
            e.currentTarget.setPointerCapture(e.pointerId);
            set(xy(e));
          }
        }}
        onPointerMove={(e) => {
          if (points.length && points.length < 4000) set([...points, ...xy(e)]);
        }}
        onPointerUp={() => {
          if (points.length) send(points);
          set([]);
        }}
      />
      <button
        disabled={disabled}
        className="invite mt-4"
        onClick={() => send(null)}
      >
        <Trash2 />
        Clear board
      </button>
    </div>
  );
}
root.render(
  <center role="status">
    <LoaderCircle className="animate-spin" />
    Opening CodeCollab…
  </center>,
);
boot().catch((e) =>
  root.render(
    <center role="alert">
      {e.message}
      <button className="invite" onClick={() => location.reload()}>
        Try again
      </button>
    </center>,
  ),
);
