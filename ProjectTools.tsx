import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  FileArchive,
  GitBranch,
  Upload,
  X,
  Check,
  ArrowRight,
} from "lucide-react";
import { api, navigate } from "./Portal";
import "./projects.css";
type Project = {
  id: string;
  name: string;
  owner: boolean;
  repo?: string;
  pending: boolean;
};
type Review = {
  repo: string;
  branch: string;
  base: string;
  revision: string;
  private: boolean;
  files: { path: string; text: string; change: string }[];
  skipped: string[];
};
type ImportResult = { id: string; count: number; skipped: string[] };

async function fileRequest(path: string, body?: File) {
  const r = await fetch("/api/projects/" + path, {
    method: "POST",
    body,
    headers: {
      ...(body ? { "Content-Type": "application/zip" } : {}),
    },
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => ({}))).error || "Could not transfer project.",
    );
  return r;
}
function Skipped({ items }: { items: string[] }) {
  return items.length ? (
    <details className="skipFiles">
      <summary>{items.length} excluded entries</summary>
      {items.map((s, i) => (
        <div key={i}>{s}</div>
      ))}
    </details>
  ) : null;
}
export function Projects({ project }: { project?: Project }) {
  const [open, show] = useState(false);
  return (
    <>
      <button
        title={project ? "Project tools" : "Import project"}
        className={project ? "projectTools" : "invite"}
        onClick={() => show(true)}
      >
        {project ? (
          <FileArchive />
        ) : (
          <>
            <Upload />
            Import project
          </>
        )}
      </button>
      {open &&
        createPortal(
          <Transfer project={project} close={() => show(false)} />,
          document.body,
        )}
    </>
  );
}
function Transfer({
  project,
  close,
}: {
  project?: Project;
  close: () => void;
}) {
  const [git, choose] = useState(false),
    [repo, editRepo] = useState(project?.repo || ""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [notice, notify] = useState(""),
    [review, setReview] = useState<Review>(),
    [selected, setSelected] = useState<string[]>([]),
    [message, edit] = useState(""),
    [published, publish] = useState<{ url: string; name: string }>(),
    [imported, complete] = useState<ImportResult>();
  const key = useRef<HTMLInputElement>(null),
    file = useRef<HTMLInputElement>(null);
  const title = published
    ? "Branch published"
    : imported
      ? "Workspace created"
      : review
        ? "Review changes"
        : project
          ? "Project tools"
          : "Import project";
  const syncing = !!project?.pending;
  async function run(fn: () => Promise<void>) {
    warn("");
    notify("");
    wait(true);
    try {
      await fn();
    } catch (e: any) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  async function download() {
    const r = await fileRequest(project!.id + "/download");
    const a = document.createElement("a"),
      url = URL.createObjectURL(await r.blob());
    a.href = url;
    a.download = project!.name.replace(/[^a-zA-Z0-9._-]+/g, "-") + ".zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    const n = Number(r.headers.get("X-Skipped-Files"));
    notify(n ? "ZIP downloaded. " + n + " files excluded." : "ZIP downloaded.");
  }
  async function submit() {
    if (!git) {
      if (project) return download();
      const zip = file.current?.files?.[0];
      if (!zip || zip.size > 8388608) throw Error("Select a ZIP up to 8 MiB.");
      const response = await fileRequest(
        "zip?name=" + encodeURIComponent(zip.name.replace(/\.zip$/i, "")),
        zip,
      );
      complete(await response.json());
      return;
    }
    const githubToken = key.current?.value.trim();
    if (githubToken && !window.isSecureContext)
      throw Error("Use HTTPS or localhost to send a GitHub token.");
    const params = { repo, githubToken };
    if (!project) {
      complete(await api("projects/github", params));
      return;
    }
    const path = "projects/" + project.id + "/";
    if (!review) {
      setReview(await api(path + "review", params));
      setSelected([]);
      return;
    }
    if (!githubToken)
      throw Error("Enter a GitHub token with Contents write access.");
    if (
      !confirm(
        "Publish " +
          selected.length +
          " selected files to a new branch of " +
          review.repo +
          "?",
      )
    )
      return;
    publish(
      await api(path + "push", {
        ...params,
        revision: review.revision,
        message,
        paths: selected,
      }),
    );
  }
  return (
    <div
      className="overlay transferShade"
      onMouseDown={(e) => {
        if (!busy && e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) close();
      }}
    >
      <form
        className="modal transfer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault();
          run(submit);
        }}
      >
        <div className="transferHead">
          <h2>{title}</h2>
          <button type="button" title="Close" disabled={busy} onClick={close}>
            <X />
          </button>
        </div>
        {published ? (
          <>
            <p>
              Committed to {published.name}. Your default branch is unchanged.
            </p>
            <a
              className="green"
              href={published.url}
              target="_blank"
              rel="noreferrer"
            >
              Open on GitHub <ArrowRight />
            </a>
          </>
        ) : imported ? (
          <>
            <p>
              {imported.count} text {imported.count === 1 ? "file" : "files"}{" "}
              imported into a new workspace.
            </p>
            <Skipped items={imported.skipped} />
            <button
              type="button"
              className="green"
              onClick={() => navigate(imported.id)}
            >
              Open workspace <ArrowRight />
            </button>
          </>
        ) : (
          <>
            {!review && (
              <div className="transferTabs">
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={!git}
                  onClick={() => {
                    choose(false);
                    warn("");
                    notify("");
                  }}
                >
                  <FileArchive />
                  ZIP archive
                </button>
                {(!project || project.owner) && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={git}
                    onClick={() => {
                      choose(true);
                      warn("");
                      notify("");
                    }}
                  >
                    <GitBranch />
                    GitHub
                  </button>
                )}
              </div>
            )}
            {!git ? (
              project ? (
                <p>
                  Download the synced text files and empty folders in{" "}
                  <strong>{project.name}</strong>. Chat, checkpoints and common
                  credential files are excluded.
                </p>
              ) : (
                <>
                  <label>
                    Project archive
                    <input
                      type="file"
                      accept=".zip,application/zip"
                      ref={file}
                      required
                    />
                  </label>
                  <p>
                    Up to 8 MiB zipped, 200 UTF-8 files, 256 KiB per file and 2
                    MiB of source. Binary files, dependency folders and common
                    credential files are skipped. Check for secrets before
                    importing.
                  </p>
                </>
              )
            ) : (
              <>
                {!review && (
                  <label>
                    GitHub repository
                    <input
                      autoFocus
                      required
                      value={repo}
                      disabled={busy}
                      onChange={(e) => editRepo(e.target.value)}
                      placeholder="owner/repository or GitHub URL"
                    />
                  </label>
                )}
                {review && (
                  <>
                    <p>
                      <strong>{review.repo}</strong> ·{" "}
                      {review.private ? "Private" : "Public"} · {review.branch}{" "}
                      @ {review.base.slice(0, 7)}
                    </p>
                    <p>
                      Expand a file to inspect its full contents. Only selected
                      files go to a new branch. Remote files are never deleted.
                    </p>
                    <div className="changeList">
                      {!review.files.length && (
                        <p>No publishable changes found.</p>
                      )}
                      {review.files.map((f) => (
                        <div key={f.path}>
                          <input
                            type="checkbox"
                            disabled={busy}
                            aria-label={"Include " + f.path}
                            checked={selected.includes(f.path)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked
                                  ? [...selected, f.path]
                                  : selected.filter((x) => x !== f.path),
                              )
                            }
                          />
                          <details>
                            <summary>
                              {f.path} <small>{f.change}</small>
                            </summary>
                            <pre>{f.text}</pre>
                          </details>
                        </div>
                      ))}
                    </div>
                    <Skipped items={review.skipped} />
                    <label>
                      Commit message
                      <input
                        required
                        maxLength={200}
                        value={message}
                        onChange={(e) => edit(e.target.value)}
                        placeholder="Describe your changes"
                      />
                    </label>
                  </>
                )}
                <label>
                  GitHub token{" "}
                  {review ? "" : "(optional for public repositories)"}
                  <input
                    type="password"
                    ref={key}
                    autoComplete="off"
                    placeholder="Fine-grained personal access token"
                    required={!!review}
                  />
                </label>
                <p>
                  Use a{" "}
                  <a
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noreferrer"
                  >
                    repository token
                  </a>{" "}
                  with Contents read access for private imports or write access
                  to publish. CodeCollab does not save it.
                </p>
                {!review && (
                  <p>
                    {project
                      ? "Compare synced files with the default branch. You choose what to publish after review."
                      : "Import the default branch into a new workspace. The same limits apply as for ZIP files."}
                  </p>
                )}
              </>
            )}
            {syncing && <p>Wait for your edits to sync first.</p>}
            {notice && (
              <p role="status">
                <Check />
                {notice}
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="transferFoot">
              {review && (
                <button
                  type="button"
                  className="invite"
                  disabled={busy}
                  onClick={() => {
                    setReview(undefined);
                    warn("");
                  }}
                >
                  Back
                </button>
              )}
              <button
                className="green"
                disabled={busy || syncing || (!!review && !selected.length)}
              >
                {busy ? (
                  "Working…"
                ) : review ? (
                  "Commit & push (" + selected.length + ")"
                ) : !project ? (
                  "Import project"
                ) : git ? (
                  "Review changes"
                ) : (
                  <>
                    <Download />
                    Download ZIP
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
