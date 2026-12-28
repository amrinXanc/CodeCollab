import { InterviewDashboard } from "./Interview";
import { Projects } from "./ProjectTools";
import { useState, useEffect, useRef } from "react";
import {
  CodeXml,
  Pin,
  Timer,
  EyeOff,
  RotateCcw,
  ArrowRight,
  Plus,
  Link2,
  Search,
  FolderCode,
  Users,
  Check,
  ChevronDown,
  Trash2,
  PenLine,
  X,
  FileCode,
  Terminal,
  Play,
  Copy,
  Settings,
  CloudCheck,
  Clock3,
  ArrowUpRight,
  PanelsTopLeft,
} from "lucide-react";
import "./portal.css";

export type Profile = {
  name: string;
  id: string;
  avatar?: string | null;
  verified: boolean;
  mail: boolean;
  email: string | null;
  provider: string;
  color: string;
};
export type Room = {
  id: string;
  name: string;
  role: string;
  opened: string;
  people: number;
  files: number;
};
type Member = { role: string; user: Profile };
export async function api(path: string, data?: object) {
  const response = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await response
    .json()
    .catch(() => ({ error: "Could not reach the server." }));
  if (!response.ok) throw Error(result.error || "Please try again.");
  return result;
}
export function navigate(hash: string) {
  location.hash = hash;
  location.reload();
}
export function openProfile() {
  history.pushState({ profileFrom: location.hash.slice(1) }, "", "#profile");
  location.reload();
}
export function Logo() {
  return (
    <div className="brand">
      <CodeXml strokeWidth={2.6} />
      CodeCollab
    </div>
  );
}
function Demo({
  exam,
  mode,
}: {
  exam: boolean;
  mode: (value: boolean) => void;
}) {
  const [released, release] = useState(false),
    [example, setExample] = useState(0);
  const samples = [
    { nums: [2, 7, 11], target: 9 },
    { nums: [3, 2, 4], target: 6 },
    { nums: [1, 5, 8], target: 9 },
  ];
  const { nums, target } = samples[example];
  const seen = new Map<number, number>();
  let pair: number[] = [];
  for (const [i, n] of nums.entries()) {
    const j = seen.get(target - n);
    if (j !== undefined) {
      pair = [j, i];
      break;
    }
    seen.set(n, i);
  }
  return (
    <div
      className="demo"
      id="preview"
      role="region"
      aria-label="Interactive product preview"
    >
      <div className="demoTitle">
        <span />
        <span />
        <span />
        <strong>Preview</strong>
        <button aria-pressed={!exam} onClick={() => mode(false)}>
          <FolderCode />
          Collab
        </button>
        <button aria-pressed={exam} onClick={() => mode(true)}>
          <Users />
          Interview
        </button>
      </div>
      {exam ? (
        <div className="examSample">
          <div className="sampleMeta">
            <span>{released ? "Candidate view" : "Private draft"}</span>
            <span>
              <Timer /> 20 min
            </span>
          </div>
          <h2>Two Sum</h2>
          <p>Return the indices of two numbers that add up to the target.</p>
          <div className="sampleCase">
            <b>Example</b>
            <code>[2, 7, 11] · target 9</code>
            <code>→ [0, 1]</code>
          </div>
          {released ? (
            <p role="status">
              The candidate can now read the problem and start coding. Hidden
              cases stay private.
            </p>
          ) : (
            <div className="sampleCase privateCase">
              <b>
                <EyeOff /> Hidden
              </b>
              <code>[3, 2, 4] · target 6</code>
              <code>→ [1, 2]</code>
            </div>
          )}
          <button
            className={released ? "invite" : "green"}
            onClick={() => release(!released)}
          >
            {released ? (
              <>
                <RotateCcw />
                Reset preview
              </>
            ) : (
              <>
                Preview release <ArrowRight />
              </>
            )}
          </button>
        </div>
      ) : (
        <>
          <div className="demoTabs">
            <b>PY</b> solution.py
            <span>
              <CloudCheck /> Synced
            </span>
          </div>
          <div className="snippet">
            {[
              <>
                <em>def</em> <b>two_sum</b>(nums, target)<i>:</i>
              </>,
              <> seen = {"{}"}</>,
              <>
                {" "}
                <em>for</em> i, n <em>in</em> <b>enumerate</b>(nums)<i>:</i>
                <mark>Alex</mark>
              </>,
              <> diff = target - n</>,
              <>
                {" "}
                <em>if</em> diff <em>in</em> seen<i>:</i>
              </>,
              <>
                {" "}
                <em>return</em> [seen[diff], i]
              </>,
              <>
                {" "}
                seen[n] = i<mark>Maya</mark>
              </>,
              " ",
              <>
                <b>print</b>(two_sum([<u>{nums.join(", ")}</u>], <u>{target}</u>
                ))
              </>,
            ].map((line, i) => (
              <div key={i}>
                <small>{i + 1}</small>
                {" ".repeat([0, 3, 3, 7, 7, 11, 7, 0, 0][i])}
                {line}
              </div>
            ))}
          </div>
          <div className="demoOut">
            <Terminal />
            Output{" "}
            <span>
              <Check /> Completed
            </span>
          </div>
          <div className="sampleOutput">
            <code aria-live="polite">[{pair.join(", ")}]</code>
            <button onClick={() => setExample((example + 1) % samples.length)}>
              <Play />
              Try next example
            </button>
          </div>
        </>
      )}
    </div>
  );
}
export function Access({
  route,
  github,
  google,
  mail,
}: {
  route: string;
  github: boolean;
  google: boolean;
  mail: boolean;
}) {
  const signup = route === "register";
  const [previewExam, setPreviewExam] = useState(false);
  const [challenge, setChallenge] = useState<{
    challenge: string;
    email: string;
  } | null>(null);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  function received(r: { challenge: string; email: string }) {
    setChallenge(r);
    setSeconds(60);
    setBusy(false);
    setError("");
  }
  async function resend() {
    setBusy(true);
    setError("");
    try {
      received(await api("auth/resend", { challenge: challenge?.challenge }));
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }
  const [error, setError] = useState(
      route === "oauth-error"
        ? "Sign-in could not be completed. Please try again."
        : route === "existing-account"
          ? "This email already has an account. Use your original sign-in method."
          : "",
    ),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const values = Object.fromEntries(new FormData(e.currentTarget));
      const result = challenge
        ? await api("auth/confirm", {
            challenge: challenge.challenge,
            code: values.code,
          })
        : await api("auth/" + (signup ? "register" : "login"), values);
      if (result.challenge) return received(result);
      navigate("dashboard");
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }
  const home = !(
    signup ||
    route === "login" ||
    route === "oauth-error" ||
    route === "existing-account"
  );
  return (
    <div className="portal intro">
      <div className="frame">
        <div className="top">
          <button onClick={() => navigate("")}>
            <Logo />
          </button>
          <div className="grow" />
          {home ? (
            <>
              <button onClick={() => navigate("interviews")}>Interviews</button>
              <button onClick={() => navigate("login")}>Sign in</button>
              <button className="invite" onClick={() => navigate("register")}>
                Create account
              </button>
            </>
          ) : (
            <button onClick={() => navigate("")}>← Back</button>
          )}
        </div>
        {home ? (
          <div className="hero">
            <div className="pitch">
              <div className="kicker">
                <span />
                LIVE COLLABORATION
              </div>
              <h1>
                Write code.
                <br />
                <strong>Build together.</strong>
              </h1>
              <p>
                Share an editor with friends, run a project, or host a timed
                coding interview. All in your browser.
              </p>
              <div className="actions">
                <button className="green" onClick={() => navigate("register")}>
                  Get started <ArrowRight />
                </button>
                <button
                  className="previewLink"
                  onClick={() => {
                    setPreviewExam(!previewExam);
                    document
                      .getElementById("preview")
                      ?.scrollIntoView({ block: "center" });
                  }}
                >
                  <PanelsTopLeft />
                  {previewExam ? "Preview collab" : "Preview interview"}
                </button>
              </div>
              {error && <p className="bad">{error}</p>}
            </div>
            <Demo exam={previewExam} mode={setPreviewExam} />
          </div>
        ) : challenge ? (
          <form
            key={challenge.challenge}
            className="authCard"
            onSubmit={submit}
          >
            <h2>Check your email</h2>
            <p>
              Enter the six-digit code sent to{" "}
              <strong>{challenge.email}</strong>. It expires in 10 minutes.
            </p>
            <label>
              Verification code
              <input
                className="otpField"
                autoFocus
                required
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="000000"
              />
            </label>
            {error && (
              <p className="bad" role="alert">
                {error}
              </p>
            )}
            <button className="green" disabled={busy}>
              {busy ? "Checking..." : "Verify and continue"}
            </button>
            <small>
              <button
                type="button"
                disabled={busy || seconds > 0}
                onClick={resend}
              >
                {seconds ? "Resend in " + seconds + "s" : "Resend code"}
              </button>
            </small>
            <small>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setChallenge(null);
                  setError("");
                }}
              >
                Start over
              </button>
            </small>
          </form>
        ) : (
          <form className="authCard" onSubmit={submit}>
            <h2>{signup ? "Create your account" : "Welcome back"}</h2>
            <p>
              {signup && !mail
                ? "Use a connected account to sign up."
                : signup
                  ? "We will send a six-digit code to verify your email."
                  : sessionStorage.getItem("after-login")
                    ? "Sign in to continue to your invitation or workspace."
                    : "Sign in to your workspaces."}
            </p>
            {(google || github) && (
              <>
                {google && (
                  <button
                    type="button"
                    className="invite"
                    onClick={() => location.assign("/api/google")}
                  >
                    Continue with Google
                  </button>
                )}
                {github && (
                  <button
                    type="button"
                    className="invite"
                    onClick={() => location.assign("/api/github")}
                  >
                    Continue with GitHub
                  </button>
                )}
                {(!signup || mail) && (
                  <div className="divider">or use email</div>
                )}
              </>
            )}
            {(!signup || mail) && (
              <>
                {signup && (
                  <label>
                    Display name
                    <input
                      name="name"
                      required
                      maxLength={24}

                      autoComplete="name"
                      placeholder="Your name"
                    />
                  </label>
                )}
                <label>
                  Email
                  <input
                    name="email"
                    required
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={signup ? 10 : 1}
                    maxLength={256}
                    autoComplete={signup ? "new-password" : "current-password"}
                    placeholder={
                      signup ? "At least 10 characters" : "Your password"
                    }
                  />
                </label>
                {!signup && mail && (
                  <button
                    type="button"
                    className="accountLink"
                    onClick={() => navigate("forgot")}
                  >
                    Forgot password?
                  </button>
                )}
                {error && (
                  <p className="bad" role="alert">
                    {error}
                  </p>
                )}
                <button className="green" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : signup
                      ? "Create account"
                      : "Sign in"}
                  <ArrowRight />
                </button>
              </>
            )}
            <small>
              {signup ? "Already registered?" : "New to CodeCollab?"}{" "}
              <button
                type="button"
                onClick={() => navigate(signup ? "login" : "register")}
              >
                {signup ? "Sign in" : "Create account"}
              </button>
            </small>
          </form>
        )}
      </div>
    </div>
  );
}
export function Face({
  name,
  color,
  avatar,
}: Pick<Profile, "name" | "color" | "avatar">) {
  if (avatar)
    return <img className="avatar" src={"/api/photo/" + avatar} alt="" />;
  return (
    <span className="avatar" style={{ background: color }}>
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function Dashboard({ user, rooms }: { user: Profile; rooms: Room[] }) {
  const [dialog, show] = useState(""),
    [search, query] = useState(""),
    [filter, choose] = useState("Recent"),
    [error, warn] = useState(""),
    [value, type] = useState(""),
    [room, pick] = useState<Room>(),
    [members, list] = useState<Member[]>([]),
    [busy, wait] = useState(false),
    [links, link] = useState<any>(),
    [copied, copy] = useState("");
  const exam = location.hash === "#interviews";
  const pinKey = "pins:" + user.id;
  const [pins, setPins] = useState(
    () =>
      new Set((localStorage.getItem(pinKey) || "").split(",").filter(Boolean)),
  );
  function pin(id: string) {
    const next = new Set(pins);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPins(next);
    localStorage.setItem(pinKey, [...next].join(","));
  }
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.key !== "/" ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        dialog ||
        exam ||
        document.querySelector(".overlay") ||
        (e.target as HTMLElement)?.matches(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      e.preventDefault();
      searchField.current?.focus();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [dialog, exam]);
  const visible = rooms
    .filter(
      (r) =>
        (filter === "Recent" ||
          (filter === "My workspaces") === (r.role === "owner")) &&
        r.name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => Number(pins.has(b.id)) - Number(pins.has(a.id)));
  async function perform(fn: () => Promise<void>) {
    warn("");
    wait(true);
    try {
      await fn();
    } catch (e: any) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  function open(d: string, r?: Room) {
    pick(r);
    warn("");
    show(d);
    type(d === "Rename workspace" ? r!.name : "");
    copy("");
    list([]);
    link(null);
    if (d === "Manage access")
      perform(async () => {
        const data = await api("manage", { op: "members", key: r!.id });
        list(data.members);
        link(data);
      });
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await perform(async () => {
      const name = value.trim();
      if (dialog === "New workspace")
        return navigate((await api("create", { name })).id);
      if (dialog === "Join workspace") {
        const token = name.split("#").pop()!;
        if (!/^[\da-f-]{36}\/[\da-f-]{36}$/.test(token))
          throw Error("Paste a full workspace invitation link.");
        return navigate(token);
      }

      await api("manage", {
        op: dialog === "Delete workspace" ? "delete" : "rename",
        name,
        key: room?.id,
      });
      location.reload();
    });
  }
  return (
    <div className="portal dashboard">
      <div className="frame">
        <div className="top">
          <Logo />
          <div className="grow" />
          <button className="userMenu" title="My profile" onClick={openProfile}>
            <Face {...user} />
            <span>{user.name}</span>
            <ChevronDown />
          </button>
        </div>
        <div className="modeNav">
          <button
            className={!exam ? "chosen" : ""}
            onClick={() => navigate("dashboard")}
          >
            <FolderCode />
            Collab
          </button>
          <button
            className={exam ? "chosen" : ""}
            onClick={() => navigate("interviews")}
          >
            <Users />
            Interview
          </button>
        </div>
        {exam ? (
          <InterviewDashboard />
        ) : (
          <>
            <div className="dashHeading">
              <div>
                <h1>Workspaces</h1>
                <p>
                  {rooms.length === 0
                    ? "Create a project or join a teammate."
                    : `${rooms.filter((r) => r.role === "owner").length} owned · ${rooms.filter((r) => r.role !== "owner").length} shared with you`}
                </p>
              </div>
              <div className="actions">
                <Projects />
                <button
                  className="invite"
                  onClick={() => open("Join workspace")}
                >
                  <Link2 />
                  Join workspace
                </button>
                <button className="green" onClick={() => open("New workspace")}>
                  <Plus />
                  New workspace
                </button>
              </div>
            </div>
            <div className="filters">
              {["Recent", "My workspaces", "Shared with me"].map((label, i) => {
                const Icon = [Clock3, FolderCode, Users][i];
                return (
                  <button
                    key={label}
                    className={filter === label ? "activeFilter" : ""}
                    onClick={() => choose(label)}
                  >
                    <Icon />
                    {label}
                  </button>
                );
              })}
              <label className="search">
                <Search />
                <input
                  type="search"
                  ref={searchField}
                  aria-label="Search workspaces"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && visible.length === 1)
                      navigate(visible[0].id);
                  }}
                  placeholder="Search workspaces"
                  value={search}
                  onChange={(e) => query(e.target.value)}
                />
                {!search && <kbd>/</kbd>}
              </label>
            </div>
            <div className="roomGrid">
              {visible.map((r) => (
                <section
                  key={r.id}
                  className={"room" + (pins.has(r.id) ? " pinned" : "")}
                >
                  <button className="roomOpen" onClick={() => navigate(r.id)}>
                    <div className="tile">
                      <FolderCode />
                    </div>
                    <span className="tag">{r.role}</span>
                    <ArrowUpRight />
                    <h2>{r.name}</h2>
                    <div className="facts">
                      <FileCode />
                      {r.files} {r.files === 1 ? "file" : "files"}
                      <Users />
                      {r.people} {r.people === 1 ? "member" : "members"}
                    </div>
                  </button>
                  <div className="roomBottom">
                    <button
                      className="pin"
                      aria-pressed={pins.has(r.id)}
                      title={
                        pins.has(r.id) ? "Unpin workspace" : "Pin workspace"
                      }
                      onClick={() => pin(r.id)}
                    >
                      <Pin />
                    </button>
                    <small>
                      Opened{" "}
                      {new Date(r.opened).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </small>
                    {r.role === "owner" && (
                      <>
                        <button
                          title="Manage access"
                          onClick={() => open("Manage access", r)}
                        >
                          <Users />
                        </button>
                        <button
                          title="Rename workspace"
                          onClick={() => open("Rename workspace", r)}
                        >
                          <PenLine />
                        </button>
                        <button
                          title="Delete workspace"
                          onClick={() => open("Delete workspace", r)}
                        >
                          <Trash2 />
                        </button>
                      </>
                    )}
                  </div>
                </section>
              ))}
            </div>
            {!visible.length && (
              <div className="empty">
                <PanelsTopLeft />
                <h2>{search ? "No matches" : "No workspaces here yet"}</h2>
                <p>
                  {search
                    ? "Try another workspace name."
                    : filter === "Shared with me"
                      ? "Join a workspace using an invitation link."
                      : "Create a workspace to start coding."}
                </p>
              </div>
            )}
          </>
        )}
      </div>
      {dialog && (
        <div className="overlay" onMouseDown={() => show("")}>
          <form
            className="modal"
            onSubmit={submit}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex mb-5">
              <h2>{dialog}</h2>
              <button
                type="button"
                title="Close"
                className="ml-auto"
                onClick={() => show("")}
              >
                <X />
              </button>
            </div>
            {dialog === "Manage access" ? (
              <>
                <p>{room?.name}</p>
                {links && (
                  <div className="actions">
                    {["editor", "viewer"].map((role) => (
                      <button
                        key={role}
                        className="invite"
                        type="button"
                        onClick={() =>
                          perform(async () => {
                            await navigator.clipboard.writeText(
                              location.origin +
                                "/#" +
                                room?.id +
                                "/" +
                                links[role],
                            );
                            copy(role);
                          })
                        }
                      >
                        {copied === role ? <Check /> : <Copy />} {role} link
                      </button>
                    ))}
                  </div>
                )}
                {members.map((m) => (
                  <div className="member" key={m.user.id}>
                    <Face {...m.user} />
                    {m.user.name}
                    {m.role === "owner" ? (
                      <small>Owner</small>
                    ) : (
                      <select
                        aria-label={"Role for " + m.user.name}
                        disabled={busy}
                        value={m.role}
                        onChange={(e) =>
                          perform(async () => {
                            const role = e.target.value;
                            if (
                              role === "remove" &&
                              !confirm(
                                "Remove " +
                                  m.user.name +
                                  " from this workspace?",
                              )
                            )
                              return;
                            const data = await api("manage", {
                              key: room!.id,
                              op: "role",
                              target: m.user.id,
                              role,
                            });
                            list(data.members);
                            link(data);
                            copy("");
                          })
                        }
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                        <option value="remove">Remove</option>
                      </select>
                    )}
                  </div>
                ))}
                <p>
                  Changing access replaces both invitation links. Share the new
                  links with anyone who hasn’t joined yet.
                </p>
              </>
            ) : (
              <>
                {dialog === "Delete workspace" ? (
                  <p>
                    Delete <b>{room?.name}</b> and all its files, checkpoints
                    and messages for everyone? This cannot be undone.
                  </p>
                ) : (
                  <label>
                    {dialog === "Join workspace"
                      ? "Invitation link"
                      : "Workspace name"}
                    <input
                      autoFocus
                      required
                      maxLength={dialog === "Join workspace" ? 500 : 40}
                      value={value}
                      onChange={(e) => type(e.target.value)}
                    />
                  </label>
                )}
                <div className="actions">
                  <button
                    disabled={
                      busy || (!value.trim() && dialog !== "Delete workspace")
                    }
                    className={
                      dialog === "Delete workspace" ? "danger" : "green"
                    }
                  >
                    {dialog === "Delete workspace"
                      ? "Delete permanently"
                      : dialog === "Join workspace"
                        ? "Join"
                        : dialog === "New workspace"
                          ? "Create workspace"
                          : "Save changes"}
                  </button>
                </div>
              </>
            )}
            {error && (
              <p className="bad" role="alert">
                {error}
              </p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

export function AccountAction({
  route,
  link,
  user,
}: {
  route: string;
  link?: string;
  user: Profile | null;
}) {
  const [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [done, finish] = useState(false);
  const deleting = route === "delete-account",
    reset = route === "reset",
    forgot = route === "forgot";
  const title = deleting
    ? "Delete account"
    : reset
      ? "Reset password"
      : forgot
        ? "Forgot password?"
        : "Verify email";
  const description = deleting
    ? "This permanently removes your account, owned workspaces, hosted interviews and saved questions. Your contributions to others’ workspaces and interview reports may remain."
    : reset
      ? "Choose a new password. You’ll be signed out on all devices."
      : forgot
        ? "Enter the email you used to create your account."
        : "Confirm your email address to finish verification.";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (reset && data.password !== data.repeat)
      return warn("The passwords do not match.");
    warn("");
    wait(true);
    try {
      await api(deleting ? "account/delete" : "auth/" + route, {
        ...data,
        link,
      });
      if (deleting) {
        localStorage.removeItem("token");
        return navigate("");
      }
      finish(true);
    } catch (e: any) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  const back = user ? "dashboard" : "login";
  return (
    <div className="portal intro">
      <div className="frame">
        <div className="top">
          <button onClick={() => navigate(back)}>
            <Logo />
          </button>
          <div className="grow" />
          <button onClick={() => navigate(back)}>Cancel</button>
        </div>
        <form className="authCard" onSubmit={submit}>
          {done ? (
            <>
              <h2>
                {forgot
                  ? "Check your inbox"
                  : reset
                    ? "Password updated"
                    : "Email verified"}
              </h2>
              <p role="status">
                {forgot
                  ? "If this email has a password account, a reset link will arrive shortly. It expires in 30 minutes."
                  : reset
                    ? "Sign in with your new password."
                    : "You can return to CodeCollab."}
              </p>
              <button
                type="button"
                className="green"
                onClick={() => navigate(reset ? "login" : back)}
              >
                {reset || !user ? "Back to sign in" : "Go to dashboard"}
              </button>
            </>
          ) : (
            <>
              <h2>{title}</h2>
              <p>{description}</p>
              {forgot && (
                <label>
                  Email
                  <input
                    required
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </label>
              )}
              {reset && (
                <>
                  <label>
                    New password
                    <input
                      type="password"
                      name="password"
                      autoComplete="new-password"
                      required
                      minLength={10}
                      maxLength={256}
                      placeholder="At least 10 characters"
                    />
                  </label>
                  <label>
                    Confirm password
                    <input
                      name="repeat"
                      type="password"
                      required
                      autoComplete="new-password"
                      maxLength={256}
                    />
                  </label>
                </>
              )}
              {deleting && (
                <>
                  {user?.provider === "Email" ? (
                    <label>
                      Current password
                      <input
                        required
                        type="password"
                        name="password"
                        autoComplete="current-password"
                        maxLength={256}
                      />
                    </label>
                  ) : (
                    <p>
                      For your protection, sign in within five minutes of
                      deleting your account.
                    </p>
                  )}
                  <label>
                    Type DELETE to confirm
                    <input
                      name="confirm"
                      required
                      pattern="DELETE"
                      autoComplete="off"
                    />
                  </label>
                </>
              )}
              {error && (
                <p className="bad" role="alert">
                  {error}
                </p>
              )}
              <button
                className={deleting ? "danger deleteFinal" : "green"}
                disabled={busy}
              >
                {busy
                  ? "Please wait…"
                  : deleting
                    ? "Permanently delete account"
                    : forgot
                      ? "Send reset link"
                      : reset
                        ? "Save new password"
                        : "Verify email"}
              </button>
              {reset && error && (
                <small>
                  <button type="button" onClick={() => navigate("forgot")}>
                    Request a new link
                  </button>
                </small>
              )}
            </>
          )}
        </form>
      </div>
    </div>
  );
}
